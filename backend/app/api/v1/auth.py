"""Unified authentication, session rotation, student verification, recovery, OTP, MFA & invites."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pymongo import ReturnDocument

from app.core.config import (
    COOKIE_SECURE,
    DEPARTMENT_NAME,
    PUBLIC_PORTAL_URL,
    REQUIRE_PRIVILEGED_MFA,
    SESSION_IDLE_MINUTES,
    SESSION_TTL_HOURS,
)
from app.core.runtime_config import get_runtime_settings
from app.database.mongo import db
from app.dependencies.auth import (
    BLOCKED_STATUS_MESSAGES,
    compute_year_of_study,
    get_current_user,
    parse_semester_number,
    require_hod_or_admin,
    resolve_user_status,
    serialize_user,
    validate_session_row,
)
from app.schemas.auth import (
    AccountActivationCompleteRequest,
    AccountActivationOtpRequest,
    Credentials,
    DeviceOtpVerifyRequest,
    EmailChangeConfirmRequest,
    EmailChangeInitiateRequest,
    ForgotPasswordRequest,
    InviteAcceptRequest,
    InviteCreateRequest,
    MfaChallengeVerifyRequest,
    MfaDisableOrRegenRequest,
    PasswordChangeRequest,
    ReauthRequest,
    ResendOtpRequest,
    ResetPasswordRequest,
    StudentSignupRequest,
    UserPreferencesUpdate,
    VerifyOtpOrTokenRequest,
)
from app.security.auth import (
    digest_token,
    hash_password,
    login_limiter,
    new_session_token,
    otp_limiter,
    record_audit_log,
    record_auth_attempt,
    recovery_limiter,
    signup_limiter,
    validate_password_policy,
    verify_password,
)
from app.security.crypto import EncryptionUnavailableError, SecretDecryptionError
from app.security.email_service import get_email_provider_status, send_transactional_email
from app.security.trusted_devices import (
    DEVICE_TRUST_COOKIE,
    get_role_trust_days,
    issue_trusted_device,
    revoke_user_trusted_devices,
    validate_trusted_device,
)
from app.security.totp import (
    build_otpauth_uri,
    decrypt_mfa_secret,
    encrypt_mfa_secret,
    format_secret_for_manual_entry,
    generate_recovery_codes,
    generate_totp_secret,
    hash_recovery_code,
    verify_and_consume_recovery_code,
    verify_totp_code,
)

router = APIRouter(tags=['Authentication'])


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else 'unknown'


def _client_key(request: Request, ident: str) -> str:
    return f'{_client_ip(request)}:{ident.strip().lower()}'


def _parse_device_label(ua: str) -> str:
    low = (ua or '').lower()
    browser = 'Edge' if 'edg/' in low else 'Chrome' if 'chrome/' in low else 'Firefox' if 'firefox/' in low else 'Safari' if 'safari/' in low else 'Browser'
    os_name = 'Windows' if 'windows' in low else 'macOS' if 'macintosh' in low else 'Android' if 'android' in low else 'iOS' if ('iphone' in low or 'ipad' in low) else 'Linux' if 'linux' in low else 'Device'
    return f'{browser} on {os_name}'


def _issue_session_cookie(
    response: Response,
    request: Request,
    user: dict,
    *,
    rotate_token: str | None = None,
    mfa_verified: bool = False,
) -> None:
    from app.core.runtime_config import get_runtime_settings

    if rotate_token:
        db.sessions.delete_one({'_id': digest_token(rotate_token)})
    rt = get_runtime_settings()
    ttl_hours = int(rt.get('session_ttl_hours') or SESSION_TTL_HOURS)
    idle_mins = int(rt.get('session_idle_minutes') or SESSION_IDLE_MINUTES)
    token = new_session_token()
    now = datetime.now(timezone.utc)
    ua = (request.headers.get('user-agent') or 'Unknown client')[:160]
    ip = _client_ip(request)
    abs_exp = now + timedelta(hours=ttl_hours)
    idle_exp = min(abs_exp, now + timedelta(minutes=idle_mins))
    db.sessions.insert_one(
        {
            '_id': digest_token(token),
            'session_id': uuid.uuid4().hex[:16],
            'user_id': user['_id'],
            'user_agent': ua,
            'device_label': _parse_device_label(ua),
            'ip_address': ip,
            'mfa_verified': mfa_verified,
            'created_at': now,
            'last_activity_at': now,
            'idle_expires': idle_exp,
            'expires': abs_exp,
        }
    )
    response.set_cookie(
        'session',
        token,
        httponly=True,
        samesite='strict',
        secure=COOKIE_SECURE,
        max_age=ttl_hours * 3600,
    )


def _find_user_for_login(identifier: str) -> dict | None:
    ident = identifier.strip()
    by_uname = db.users.find_one({'username': ident})
    if by_uname:
        return by_uname
    lowered = ident.lower()
    if '@' in lowered:
        # Prefer explicitly verified email matches to avoid ambiguity
        verified_match = db.users.find_one({'email_lower': lowered, 'email_verified': True})
        if verified_match:
            return verified_match
        # Backward compatibility when legacy account has unique email set
        candidates = list(db.users.find({'$or': [{'email_lower': lowered}, {'email': ident}]}).limit(2))
        if len(candidates) == 1:
            return candidates[0]
        return None
    upper = ident.upper()
    candidates = list(
        db.users.find(
            {
                '$or': [
                    {'username': upper},
                    {'enrollment_number': upper},
                    {'faculty_id': upper},
                    {'employee_id': upper},
                ]
            }
        ).limit(2)
    )
    if len(candidates) == 1:
        return candidates[0]
    return None


def _mask_email(email: str) -> str:
    local, _, domain = (email or '').partition('@')
    if not domain:
        return email
    if len(local) <= 2:
        masked_local = local[0:1] + '*'
    else:
        masked_local = local[:2] + ('*' * min(5, len(local) - 2))
    return f'{masked_local}@{domain}'


def _issue_otp_verification(
    *,
    identifier: str,
    email: str,
    purpose: str,
    user_id=None,
    extra: dict | None = None,
    ttl_minutes: int | None = None,
    email_sent: bool = False,
) -> tuple[str, str, object, int, int]:
    """Store hashed OTP + hashed link token safely using runtime TTL & cooldown policy."""
    from app.core.runtime_config import get_runtime_settings

    rt = get_runtime_settings()
    ttl = int(ttl_minutes or rt.get('otp_expiry_minutes') or 10)
    cooldown = int(rt.get('otp_resend_cooldown_seconds') or 60)
    max_att = int(rt.get('otp_max_attempts') or 5)
    now = datetime.now(timezone.utc)
    raw_otp = f'{secrets.randbelow(900000) + 100000}'
    raw_token = secrets.token_urlsafe(32)
    doc = {
        'identifier': identifier.lower(),
        'email_lower': email.strip().lower(),
        'purpose': purpose,
        'user_id': user_id,
        'otp_hash': digest_token(f'{purpose}:{identifier.lower()}:{raw_otp}'),
        'token_hash': digest_token(raw_token),
        'attempts': 0,
        'max_attempts': max_att,
        'email_sent': email_sent,
        'resend_after': now + timedelta(seconds=cooldown),
        'used': False,
        'extra': extra or {},
        'created_at': now,
        'expires_at': now + timedelta(minutes=ttl),
    }
    res = db.email_verifications.insert_one(doc)
    return raw_otp, raw_token, res.inserted_id, ttl * 60, cooldown


# ==============================================================================
# Unified Login, MFA Verification, Session Rotation & Logout
# ==============================================================================


def _trusted_device_session_info(request: Request, user: dict) -> dict:
    raw_dt = request.cookies.get(DEVICE_TRUST_COOKIE)
    if not raw_dt:
        return {'trusted_device_active': False, 'trusted_device_expires_at': None}
    td = db.trusted_devices.find_one(
        {
            'token_hash': digest_token(raw_dt),
            'user_id': user['_id'],
            'revoked': False,
            'expires_at': {'$gt': datetime.now(timezone.utc)},
        },
        {'_id': 0, 'expires_at': 1},
    )
    if not td:
        return {'trusted_device_active': False, 'trusted_device_expires_at': None}
    exp = td.get('expires_at')
    return {
        'trusted_device_active': True,
        'trusted_device_expires_at': exp.isoformat() if isinstance(exp, datetime) else None,
    }


@router.post('/login')
def login(data: Credentials, request: Request, response: Response):
    ident = data.username.strip()
    ip = _client_ip(request)
    rate_key = _client_key(request, ident)
    login_limiter.check(rate_key)

    u = _find_user_for_login(ident)
    if u and resolve_user_status(u) == 'pending_activation' and not u.get('password'):
        record_auth_attempt(db, ident, ip, False, 'Pending activation', 'login')
        raise HTTPException(status_code=403, detail=BLOCKED_STATUS_MESSAGES['pending_activation'])

    valid = bool(u and verify_password(u.get('password') or '', data.password))
    if not valid:
        login_limiter.record_failure(rate_key)
        record_auth_attempt(db, ident, ip, False, 'Invalid credentials', 'login')
        raise HTTPException(status_code=401, detail='Invalid credentials')

    status = resolve_user_status(u)
    if status != 'active' or u.get('active', True) is False:
        record_auth_attempt(db, u['username'], ip, False, f'Blocked status={status}', 'login')
        raise HTTPException(status_code=403, detail=BLOCKED_STATUS_MESSAGES.get(status, 'Account has been deactivated'))

    login_limiter.reset(rate_key)
    rt = get_runtime_settings()
    trust_days = get_role_trust_days(u['role'], rt)
    trusted_doc = validate_trusted_device(db, request, u, rt)

    # Mandatory/enrolled MFA verification gate (skipped on valid trusted device for regular login, never for sensitive ops)
    if u.get('mfa_enabled'):
        if trusted_doc:
            old_tok = request.cookies.get('session')
            _issue_session_cookie(response, request, u, rotate_token=old_tok, mfa_verified=False)
            record_auth_attempt(db, u['username'], ip, True, 'Success (Trusted device)', 'login')
            record_audit_log(
                db,
                u['username'],
                u['role'],
                'auth.login',
                u['username'],
                f'IP={ip} trusted_device={trusted_doc["device_id"]}',
            )
            out = serialize_user(u)
            out['mfa_setup_recommended'] = False
            out['session_mfa_verified'] = False
            out['trusted_device_used'] = True
            out['trusted_device_active'] = True
            out['trusted_device_expires_at'] = trusted_doc['expires_at'].isoformat()
            return out

        for ck in ('session', 'device_challenge'):
            old_t = request.cookies.get(ck)
            if old_t:
                db.sessions.delete_one({'_id': digest_token(old_t)})
            response.delete_cookie(ck)

        challenge_tok = new_session_token()
        now = datetime.now(timezone.utc)
        db.sessions.insert_one(
            {
                '_id': digest_token(challenge_tok),
                'session_id': uuid.uuid4().hex[:16],
                'user_id': u['_id'],
                'mfa_pending': True,
                'trust_requested': bool(data.trust_device),
                'ip_address': ip,
                'user_agent': (request.headers.get('user-agent') or '')[:160],
                'created_at': now,
                'expires': now + timedelta(minutes=10),
            }
        )
        response.set_cookie(
            'mfa_challenge',
            challenge_tok,
            httponly=True,
            samesite='strict',
            secure=COOKIE_SECURE,
            max_age=600,
        )
        record_audit_log(db, u['username'], u['role'], 'auth.mfa_challenge', u['username'], f'IP={ip}')
        return {
            'mfa_challenge_required': True,
            'mfa_required': True,
            'username': u['username'],
            'role': u['role'],
            'trust_days': trust_days,
            'trust_requested': bool(data.trust_device),
            'message': 'Enter the 6-digit authenticator code or a single-use recovery code.',
        }

    # Device verification via Email OTP for verified accounts signing in without a valid trusted device
    email_cfg = get_email_provider_status()
    if u.get('email_verified') and u.get('email') and email_cfg['configured'] and not trusted_doc:
        otp_ttl = int(rt.get('otp_expiry_minutes') or 10)
        chall_tok = new_session_token()
        sid = uuid.uuid4().hex[:16]
        now = datetime.now(timezone.utc)
        raw_otp, _, ver_id, ttl_sec, cooldown_sec = _issue_otp_verification(
            identifier=u['username'],
            email=u['email'],
            purpose='device_verify',
            user_id=u['_id'],
            extra={'session_id': sid},
        )
        dev_label = _parse_device_label(request.headers.get('user-agent') or '')
        delivery = send_transactional_email(
            u['email'],
            'CSE-PORTAL Security Code: Verify Device Sign-In',
            f'A sign-in was initiated for {u["username"]} from {dev_label} (IP: {ip}).\nYour 6-digit verification code is: {raw_otp}\nThis code expires in {ttl_sec // 60} minutes.\nIf this was not you, reset your password immediately.',
        )
        if not delivery.sent:
            db.email_verifications.delete_one({'_id': ver_id})
            raise HTTPException(
                status_code=503 if not delivery.configured else 502,
                detail=f'Failed to deliver device verification code: {delivery.detail}',
            )
        db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
        db.email_verifications.delete_many(
            {'identifier': u['username'].lower(), 'purpose': 'device_verify', 'used': False, '_id': {'$ne': ver_id}}
        )
        for ck in ('session', 'mfa_challenge'):
            old_t = request.cookies.get(ck)
            if old_t:
                db.sessions.delete_one({'_id': digest_token(old_t)})
            response.delete_cookie(ck)

        db.sessions.insert_one(
            {
                '_id': digest_token(chall_tok),
                'session_id': sid,
                'user_id': u['_id'],
                'device_otp_pending': True,
                'trust_requested': bool(data.trust_device),
                'ip_address': ip,
                'user_agent': (request.headers.get('user-agent') or '')[:160],
                'created_at': now,
                'expires': now + timedelta(minutes=otp_ttl),
            }
        )
        response.set_cookie(
            'device_challenge',
            chall_tok,
            httponly=True,
            samesite='strict',
            secure=COOKIE_SECURE,
            max_age=otp_ttl * 60,
        )
        record_audit_log(db, u['username'], u['role'], 'auth.device_otp_challenge', u['username'], f'IP={ip}')
        return {
            'otp_challenge_required': True,
            'device_verification_required': True,
            'username': u['username'],
            'role': u['role'],
            'masked_email': _mask_email(u['email']),
            'expires_in_seconds': ttl_sec,
            'resend_cooldown_seconds': cooldown_sec,
            'trust_days': trust_days,
            'trust_requested': bool(data.trust_device),
            'message': f'Enter the 6-digit verification code sent to {_mask_email(u["email"])}.',
        }

    # Rotate any prior session cookie cleanly
    old_tok = request.cookies.get('session')
    _issue_session_cookie(response, request, u, rotate_token=old_tok, mfa_verified=False)
    record_auth_attempt(db, u['username'], ip, True, 'Success (Trusted device)' if trusted_doc else 'Success', 'login')
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'auth.login',
        u['username'],
        f'IP={ip}' + (f' trusted_device={trusted_doc["device_id"]}' if trusted_doc else ''),
    )
    out = serialize_user(u)
    out['mfa_setup_recommended'] = bool(u['role'] in ('admin', 'hod') and not u.get('mfa_enabled'))
    if REQUIRE_PRIVILEGED_MFA and out['mfa_setup_recommended']:
        out['mfa_enrollment_required'] = True
    out['session_mfa_verified'] = False
    out['trusted_device_used'] = bool(trusted_doc)
    out['trusted_device_active'] = bool(trusted_doc)
    out['trusted_device_expires_at'] = trusted_doc['expires_at'].isoformat() if trusted_doc else None
    return out


@router.post('/auth/mfa/verify')
def verify_mfa_challenge(data: MfaChallengeVerifyRequest, request: Request, response: Response):
    challenge_tok = request.cookies.get('mfa_challenge')
    ip = _client_ip(request)
    if not challenge_tok:
        raise HTTPException(status_code=401, detail='No active MFA verification challenge')
    row = db.sessions.find_one({'_id': digest_token(challenge_tok), 'mfa_pending': True})
    now = datetime.now(timezone.utc)
    if not row or row['expires'] <= now:
        if row:
            db.sessions.delete_one({'_id': row['_id']})
        raise HTTPException(status_code=401, detail='MFA challenge expired. Sign in again.')

    user = db.users.find_one({'_id': row['user_id']})
    if not user or resolve_user_status(user) != 'active':
        raise HTTPException(status_code=403, detail='Account is not active')

    rate_key = f'mfa:{ip}:{user["username"]}'
    otp_limiter.check(rate_key)

    enc_secret = user.get('mfa_secret_enc', '')
    if not enc_secret:
        raise HTTPException(status_code=500, detail='MFA configuration invalid')
    try:
        plain_secret = decrypt_mfa_secret(enc_secret, user['username'])
    except (EncryptionUnavailableError, SecretDecryptionError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    verified = verify_totp_code(plain_secret, data.code)
    used_recovery = False
    if not verified:
        verified = verify_and_consume_recovery_code(db, user['_id'], user['username'], data.code)
        used_recovery = verified

    if not verified:
        otp_limiter.record_failure(rate_key)
        record_auth_attempt(db, user['username'], ip, False, 'Invalid MFA code', 'mfa')
        raise HTTPException(status_code=401, detail='Invalid authenticator or recovery code')

    otp_limiter.reset(rate_key)
    db.sessions.delete_one({'_id': row['_id']})
    response.delete_cookie('mfa_challenge')
    _issue_session_cookie(response, request, user, mfa_verified=True)

    should_trust = data.trust_device if data.trust_device is not None else bool(row.get('trust_requested', False))
    td = (
        issue_trusted_device(
            db,
            response,
            request,
            user,
            get_runtime_settings(),
            method='mfa_recovery' if used_recovery else 'mfa_totp',
        )
        if should_trust
        else None
    )

    record_auth_attempt(db, user['username'], ip, True, 'MFA recovery' if used_recovery else 'MFA TOTP', 'mfa')
    record_audit_log(db, user['username'], user['role'], 'auth.mfa_verified', user['username'], 'recovery' if used_recovery else 'totp')
    out = serialize_user(user)
    out['used_recovery_code'] = used_recovery
    out['session_mfa_verified'] = True
    out['trusted_device_issued'] = bool(td)
    out['trusted_device_active'] = bool(td)
    out['trusted_device_expires_at'] = td['expires_at'].isoformat() if td else None
    return out


@router.post('/auth/device-verify')
def verify_device_otp_challenge(data: DeviceOtpVerifyRequest, request: Request, response: Response):
    challenge_tok = request.cookies.get('device_challenge')
    ip = _client_ip(request)
    if not challenge_tok:
        raise HTTPException(status_code=401, detail='No active device verification challenge')
    row = db.sessions.find_one({'_id': digest_token(challenge_tok), 'device_otp_pending': True})
    now = datetime.now(timezone.utc)
    if not row or row['expires'] <= now:
        if row:
            db.sessions.delete_one({'_id': row['_id']})
        raise HTTPException(status_code=401, detail='Device verification challenge expired. Sign in again.')

    user = db.users.find_one({'_id': row['user_id']})
    if not user or resolve_user_status(user) != 'active':
        raise HTTPException(status_code=403, detail='Account is not active')

    rate_key = f'devotp:{ip}:{user["username"]}'
    otp_limiter.check(rate_key)

    cand = db.email_verifications.find_one(
        {'identifier': user['username'].lower(), 'purpose': 'device_verify', 'used': False, 'email_sent': True},
        sort=[('created_at', -1)],
    )
    if not cand or cand['expires_at'] <= now:
        raise HTTPException(status_code=400, detail='Verification code expired. Request a new code or sign in again.')
    if cand.get('attempts', 0) >= cand.get('max_attempts', 5):
        raise HTTPException(status_code=429, detail='Too many incorrect verification attempts. Sign in again.')

    expected_hash = digest_token(f'device_verify:{user["username"].lower()}:{data.otp.strip()}')
    if not secrets.compare_digest(expected_hash, cand['otp_hash']):
        db.email_verifications.update_one({'_id': cand['_id']}, {'$inc': {'attempts': 1}})
        otp_limiter.record_failure(rate_key)
        record_auth_attempt(db, user['username'], ip, False, 'Invalid device OTP', 'device_otp')
        raise HTTPException(status_code=401, detail='Incorrect device verification code.')

    otp_limiter.reset(rate_key)
    db.email_verifications.update_one({'_id': cand['_id']}, {'$set': {'used': True, 'used_at': now}})
    db.sessions.delete_one({'_id': row['_id']})
    response.delete_cookie('device_challenge')
    _issue_session_cookie(response, request, user, mfa_verified=False)

    should_trust = data.trust_device if data.trust_device is not None else bool(row.get('trust_requested', False))
    td = (
        issue_trusted_device(db, response, request, user, get_runtime_settings(), method='email_otp')
        if should_trust
        else None
    )

    record_auth_attempt(db, user['username'], ip, True, 'Device OTP verified', 'device_otp')
    record_audit_log(db, user['username'], user['role'], 'auth.device_otp_verified', user['username'], f'trusted={bool(td)}')
    out = serialize_user(user)
    out['mfa_setup_recommended'] = bool(user['role'] in ('admin', 'hod') and not user.get('mfa_enabled'))
    out['session_mfa_verified'] = False
    out['trusted_device_issued'] = bool(td)
    out['trusted_device_active'] = bool(td)
    out['trusted_device_expires_at'] = td['expires_at'].isoformat() if td else None
    return out


@router.post('/auth/device-otp/resend')
def resend_device_otp_challenge(request: Request):
    challenge_tok = request.cookies.get('device_challenge')
    ip = _client_ip(request)
    if not challenge_tok:
        raise HTTPException(status_code=401, detail='No active device verification challenge')
    row = db.sessions.find_one({'_id': digest_token(challenge_tok), 'device_otp_pending': True})
    now = datetime.now(timezone.utc)
    if not row or row['expires'] <= now:
        raise HTTPException(status_code=401, detail='Device verification challenge expired. Sign in again.')

    user = db.users.find_one({'_id': row['user_id']})
    if not user or resolve_user_status(user) != 'active' or not user.get('email'):
        raise HTTPException(status_code=403, detail='Account cannot receive verification codes.')

    otp_limiter.check(f'devotp_res:{ip}:{user["username"]}')
    latest = db.email_verifications.find_one(
        {'identifier': user['username'].lower(), 'purpose': 'device_verify', 'used': False, 'email_sent': True},
        sort=[('created_at', -1)],
    )
    if latest and latest.get('resend_after') and latest['resend_after'] > now:
        wait_sec = max(1, int((latest['resend_after'] - now).total_seconds()))
        raise HTTPException(status_code=429, detail=f'Please wait {wait_sec}s before requesting another verification code.')

    raw_otp, _, ver_id, ttl_sec, cooldown_sec = _issue_otp_verification(
        identifier=user['username'],
        email=user['email'],
        purpose='device_verify',
        user_id=user['_id'],
        extra={'session_id': row.get('session_id', '')},
    )
    delivery = send_transactional_email(
        user['email'],
        'CSE-PORTAL Security Code (Resent)',
        f'Your new 6-digit device verification code for {user["username"]} is: {raw_otp}\nExpires in {ttl_sec // 60} minutes.',
    )
    if not delivery.sent:
        db.email_verifications.delete_one({'_id': ver_id})
        raise HTTPException(status_code=503 if not delivery.configured else 502, detail=delivery.detail)

    db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
    db.email_verifications.delete_many(
        {'identifier': user['username'].lower(), 'purpose': 'device_verify', 'used': False, '_id': {'$ne': ver_id}}
    )
    record_audit_log(db, user['username'], user['role'], 'auth.device_otp_resend', user['username'], f'IP={ip}')
    return {
        'ok': True,
        'masked_email': _mask_email(user['email']),
        'expires_in_seconds': ttl_sec,
        'resend_cooldown_seconds': cooldown_sec,
        'message': f'Fresh verification code dispatched to {_mask_email(user["email"])}.',
    }


@router.post('/auth/device/forget')
def forget_current_trusted_device(request: Request, response: Response, u=Depends(get_current_user)):
    raw_dt = request.cookies.get(DEVICE_TRUST_COOKIE)
    revoked_flag = False
    if raw_dt:
        now = datetime.now(timezone.utc)
        res = db.trusted_devices.update_one(
            {'token_hash': digest_token(raw_dt), 'user_id': u['_id'], 'revoked': False},
            {'$set': {'revoked': True, 'revoked_at': now, 'revocation_reason': 'user_forgot_device'}},
        )
        revoked_flag = bool(res.modified_count)
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    record_audit_log(db, u['username'], u['role'], 'device.forgotten', u['username'], f'revoked={revoked_flag}')
    return {'ok': True, 'revoked': revoked_flag}


@router.post('/auth/reauthenticate')
def reauthenticate(data: ReauthRequest, request: Request, u=Depends(get_current_user)):
    """Verify current user's password (and TOTP MFA when required) to unlock sensitive operations."""
    if not verify_password(u['password'], data.password):
        raise HTTPException(status_code=401, detail='Password confirmation failed')
    session_doc = getattr(request.state, 'session_doc', None)
    if not session_doc:
        raise HTTPException(status_code=401, detail='Session invalid')

    mfa_now_verified = bool(session_doc.get('mfa_verified', False))
    totp_input = (data.totp_code or '').strip()
    if u.get('mfa_enabled') and (not mfa_now_verified or totp_input):
        if not totp_input:
            raise HTTPException(status_code=401, detail='Valid 6-digit authenticator code required for MFA reauthentication.')
        enc_secret = u.get('mfa_secret_enc', '')
        try:
            plain_secret = decrypt_mfa_secret(enc_secret, u['username'])
        except (EncryptionUnavailableError, SecretDecryptionError) as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        if not (verify_totp_code(plain_secret, totp_input) or verify_and_consume_recovery_code(db, u['_id'], u['username'], totp_input)):
            raise HTTPException(status_code=401, detail='Invalid 6-digit authenticator or recovery code.')
        mfa_now_verified = True

    reauth_until = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.sessions.update_one(
        {'_id': session_doc['_id']},
        {'$set': {'reauth_until': reauth_until, 'mfa_verified': mfa_now_verified}},
    )
    record_audit_log(db, u['username'], u['role'], 'auth.reauthenticate', u['username'], f'mfa={mfa_now_verified}')
    return {'ok': True, 'reauth_until': reauth_until.isoformat(), 'mfa_verified': mfa_now_verified}


@router.get('/me')
def me(request: Request, u=Depends(get_current_user)):
    out = serialize_user(u)
    session_doc = getattr(request.state, 'session_doc', None) or {}
    reauth_until = session_doc.get('reauth_until')
    out['recently_reauthenticated'] = bool(
        reauth_until and reauth_until > datetime.now(timezone.utc)
    )
    out['session_mfa_verified'] = bool(session_doc.get('mfa_verified', False))
    out['mfa_setup_recommended'] = bool(u['role'] in ('admin', 'hod') and not u.get('mfa_enabled'))
    out.update(_trusted_device_session_info(request, u))
    return out


@router.get('/auth/session')
def check_session(request: Request):
    """Non-throwing session status check for public SPA bootstrap."""
    token = request.cookies.get('session')
    row = db.sessions.find_one({'_id': digest_token(token)}) if token else None
    valid_row, user, _ = validate_session_row(request, row)
    if not valid_row or not user:
        chall = request.cookies.get('mfa_challenge')
        has_mfa_pending = False
        if chall:
            crow = db.sessions.find_one({'_id': digest_token(chall), 'mfa_pending': True})
            has_mfa_pending = bool(crow and crow['expires'] > datetime.now(timezone.utc))
        dchall = request.cookies.get('device_challenge')
        has_device_pending = False
        if dchall:
            drow = db.sessions.find_one({'_id': digest_token(dchall), 'device_otp_pending': True})
            has_device_pending = bool(drow and drow['expires'] > datetime.now(timezone.utc))
        return {
            'authenticated': False,
            'user': None,
            'mfa_pending': has_mfa_pending,
            'device_otp_pending': has_device_pending,
        }

    out = serialize_user(user)
    reauth_until = valid_row.get('reauth_until')
    out['recently_reauthenticated'] = bool(
        reauth_until and reauth_until > datetime.now(timezone.utc)
    )
    out['session_mfa_verified'] = bool(valid_row.get('mfa_verified', False))
    out['mfa_setup_recommended'] = bool(user['role'] in ('admin', 'hod') and not user.get('mfa_enabled'))
    out.update(_trusted_device_session_info(request, user))
    return {'authenticated': True, 'user': out, 'mfa_pending': False, 'device_otp_pending': False}


@router.post('/logout')
def logout(request: Request, response: Response):
    # Normal logout revokes active sessions ONLY; valid trusted device cookie remains until expiry or explicit forget.
    token = request.cookies.get('session')
    chall = request.cookies.get('mfa_challenge')
    dchall = request.cookies.get('device_challenge')
    if token:
        db.sessions.delete_one({'_id': digest_token(token)})
    if chall:
        db.sessions.delete_one({'_id': digest_token(chall)})
    if dchall:
        db.sessions.delete_one({'_id': digest_token(dchall)})
    response.delete_cookie('session')
    response.delete_cookie('mfa_challenge')
    response.delete_cookie('device_challenge')
    return {'ok': True}


@router.post('/auth/logout-all')
def logout_all_devices(request: Request, response: Response, u=Depends(get_current_user)):
    res = db.sessions.delete_many({'user_id': u['_id']})
    td_count = revoke_user_trusted_devices(db, u['_id'], 'logout_all', actor=u['username'], actor_role=u['role'], username=u['username'])
    response.delete_cookie('session')
    response.delete_cookie('mfa_challenge')
    response.delete_cookie('device_challenge')
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    record_audit_log(db, u['username'], u['role'], 'auth.logout_all', u['username'], f'sessions={res.deleted_count} devices={td_count}')
    return {'ok': True, 'revoked': res.deleted_count, 'trusted_devices_revoked': td_count}


@router.post('/auth/change-password')
def change_password(data: PasswordChangeRequest, request: Request, response: Response, u=Depends(get_current_user)):
    if not verify_password(u['password'], data.current_password):
        raise HTTPException(status_code=400, detail='Current password is incorrect')
    validate_password_policy(data.new_password)
    now = datetime.now(timezone.utc)
    db.users.update_one(
        {'_id': u['_id']},
        {'$set': {'password': hash_password(data.new_password), 'updated_at': now}},
    )
    current_sess = getattr(request.state, 'session_doc', None)
    if data.revoke_other_sessions:
        query: dict = {'user_id': u['_id']}
        if current_sess:
            query['_id'] = {'$ne': current_sess['_id']}
        db.sessions.delete_many(query)
    # Revoke all trusted devices on password change
    revoke_user_trusted_devices(db, u['_id'], 'password_changed', actor=u['username'], actor_role=u['role'], username=u['username'])
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    # Rotate current session token on credential change
    old_tok = request.cookies.get('session')
    _issue_session_cookie(response, request, u, rotate_token=old_tok, mfa_verified=bool((current_sess or {}).get('mfa_verified')))
    record_audit_log(db, u['username'], u['role'], 'auth.password_change', u['username'])
    if u.get('email') and u.get('email_verified'):
        send_transactional_email(
            u['email'],
            'CSE-PORTAL Security Notice: Password Changed',
            f'Your portal account ({u["username"]}) password was updated at {now.isoformat()}. Trusted devices were revoked. If you did not authorize this, contact your administrator immediately.',
        )
    return {'ok': True}


# ==============================================================================
# Dynamic Academic Signup Options & Student-Only Verified Registration
# ==============================================================================


@router.get('/auth/signup-options')
def get_signup_options():
    """Return dynamic institutional structure options stored in MongoDB (no PII exposed)."""
    years = [y['year'] for y in db.academic_years.find({'active': True}, {'_id': 0}).sort('year', -1)]
    semesters = list(db.semesters.find({'active': True}, {'_id': 0}).sort('number', 1))
    divisions = list(db.divisions.find({'active': True}, {'_id': 0}).sort('code', 1))
    email_cfg = get_email_provider_status()
    return {
        'academic_years': years,
        'semesters': semesters,
        'divisions': divisions,
        'email_delivery_configured': email_cfg['configured'],
        'department': DEPARTMENT_NAME,
    }


@router.post('/auth/signup')
def student_signup(data: StudentSignupRequest, request: Request):
    from app.core.runtime_config import get_runtime_settings

    if not get_runtime_settings().get('student_signup_enabled', True):
        raise HTTPException(status_code=403, detail='Student self-registration is currently disabled by administrator policy.')
    ip = _client_ip(request)
    signup_limiter.check(ip)

    if data.password != data.confirm_password:
        raise HTTPException(status_code=422, detail='Password and confirmation do not match.')
    validate_password_policy(data.password)

    username = data.username.strip()
    enroll = data.enrollment_number.strip().upper()
    email_clean = data.registered_email.strip()
    email_lower = email_clean.lower()
    sem_num = parse_semester_number(data.semester)
    if not sem_num:
        raise HTTPException(status_code=422, detail='Valid semester selection (1-8) is required.')
    div_code = data.division.strip().upper()
    ay = data.academic_year.strip()
    batch = data.batch.strip()

    master = db.student_master.find_one({'enrollment_number': enroll})
    generic_mismatch = 'Institutional verification failed. Check your enrollment number, registered email, academic year, semester, and division against department records.'
    if not master:
        signup_limiter.record_failure(ip)
        record_auth_attempt(db, f'{username}|{email_lower}', ip, False, 'Enrollment not in student_master', 'signup')
        raise HTTPException(status_code=400, detail=generic_mismatch)

    master_sem = parse_semester_number(master.get('current_semester'))
    name_matches = master.get('full_name', '').strip().lower() == data.full_name.strip().lower()
    email_matches = master.get('registered_email_lower', '') == email_lower
    sem_matches = master_sem == sem_num
    div_matches = (master.get('division') or '').strip().upper() == div_code
    ay_matches = (master.get('academic_year') or '').strip() == ay
    master_batch = (master.get('batch') or '').strip().upper()
    batch_matches = (not master_batch) or (batch.upper() == master_batch)
    eligible_status = (master.get('academic_status') or 'active').lower() in {'active', 'backlog', 'repeat', 'promoted', 'lateral_entry'}

    if not (name_matches and email_matches and sem_matches and div_matches and ay_matches and batch_matches and eligible_status):
        signup_limiter.record_failure(ip)
        record_auth_attempt(db, username, ip, False, 'Master attribute mismatch', 'signup')
        raise HTTPException(status_code=400, detail=generic_mismatch)

    # Check existing account state safely:
    # - Active / pending_approval / suspended accounts block duplicate registration (409).
    # - Existing pending_verification for the SAME student identity allows safe retry/resumption!
    # - Stale claims referencing missing or rejected accounts are cleared automatically.
    now = datetime.now(timezone.utc)
    existing_by_student = db.users.find_one({'$or': [{'enrollment_number': enroll}, {'student_id': master['student_id']}]})
    if not existing_by_student and master.get('claimed_username'):
        existing_by_student = db.users.find_one({'username': master['claimed_username']})

    sem_doc = db.semesters.find_one({'number': sem_num}) or {}
    sem_label = sem_doc.get('name', f'Semester {sem_num}')
    year_of_study = compute_year_of_study(sem_num)
    user_id = None

    if existing_by_student:
        st_status = resolve_user_status(existing_by_student)
        if st_status == 'pending_verification':
            # Allow legitimate pending student owner to resume verification cleanly
            if existing_by_student['username'] != username and db.users.find_one({'username': username}):
                raise HTTPException(status_code=409, detail='Username is unavailable. Please choose another username.')
            db.users.update_one(
                {'_id': existing_by_student['_id']},
                {'$set': {'username': username, 'password': hash_password(data.password), 'updated_at': now}},
            )
            db.student_master.update_one(
                {'_id': master['_id']},
                {'$set': {'claimed_username': username, 'account_status': 'pending_verification', 'updated_at': now}},
            )
            user_id = existing_by_student['_id']
        elif st_status == 'rejected':
            # Allow re-application cleanly if previously rejected and master record still eligible
            db.users.delete_one({'_id': existing_by_student['_id']})
            existing_by_student = None
        else:
            raise HTTPException(status_code=409, detail='An account for this institutional identity is already registered.')

    if not user_id:
        if db.users.find_one({'username': username}):
            raise HTTPException(status_code=409, detail='Username is unavailable. Please choose another username.')
        user_doc = {
            'username': username,
            'role': 'student',
            'password': hash_password(data.password),
            'full_name': master['full_name'],
            'email': email_clean,
            'email_lower': email_lower,
            'email_verified': False,
            'status': 'pending_verification',
            'active': False,
            'student_id': master['student_id'],
            'enrollment_number': master['enrollment_number'],
            'roll_number': master.get('roll_number', ''),
            'department': master.get('department', DEPARTMENT_NAME),
            'admission_year': master.get('admission_year', ''),
            'academic_year': master['academic_year'],
            'batch': master.get('batch', batch),
            'semester': sem_label,
            'semester_num': sem_num,
            'year_of_study': year_of_study,
            'division': master['division'],
            'mfa_enabled': False,
            'created_at': now,
            'updated_at': now,
        }
        res = db.users.insert_one(user_doc)
        user_id = res.inserted_id
        db.student_master.update_one(
            {'_id': master['_id']},
            {'$set': {'claimed_username': username, 'account_status': 'pending_verification', 'updated_at': now}},
        )

    # Invalidate old unused signup OTPs and dispatch a fresh 10-minute OTP + link
    raw_otp, raw_token, ver_id, ttl_sec, cooldown_sec = _issue_otp_verification(
        identifier=email_lower,
        email=email_clean,
        purpose='signup_verify',
        user_id=user_id,
    )
    verify_url = f'{PUBLIC_PORTAL_URL}/auth?mode=verify&token={raw_token}'
    delivery = send_transactional_email(
        email_clean,
        'Verify your CSE-PORTAL student account',
        f'Hello {master["full_name"]},\n\nYour 6-digit verification code is: {raw_otp}\nOr open verification link: {verify_url}\nExpires in {ttl_sec // 60} minutes.',
    )
    if delivery.sent:
        db.email_verifications.delete_many(
            {'identifier': email_lower, 'purpose': 'signup_verify', 'used': False, '_id': {'$ne': ver_id}}
        )
        db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
    else:
        # Failed OTP dispatch must not leave an un-delivered OTP blocking cooldown
        db.email_verifications.delete_one({'_id': ver_id})

    signup_limiter.reset(ip)
    record_auth_attempt(db, username, ip, True, f'Signup pending verification (email_sent={delivery.sent})', 'signup')
    record_audit_log(db, username, 'student', 'auth.signup', master['student_id'], f'email_sent={delivery.sent}')
    return {
        'ok': True,
        'status': 'pending_verification',
        'masked_email': _mask_email(email_clean),
        'email_delivery_configured': delivery.configured,
        'email_sent': delivery.sent,
        'expires_in_seconds': ttl_sec if delivery.sent else 0,
        'resend_cooldown_seconds': cooldown_sec if delivery.sent else 0,
        'message': (
            f'Verification code sent to {_mask_email(email_clean)}. Expires in {ttl_sec // 60} minutes.'
            if delivery.sent
            else (
                'Pending registration saved, but transactional email delivery failed or is not configured on the server. '
                'Use Retry Delivery once email service is active without restarting registration.'
            )
        ),
    }


@router.post('/auth/verify-email')
def verify_email_otp_or_token(data: VerifyOtpOrTokenRequest, request: Request):
    ip = _client_ip(request)
    otp_limiter.check(ip)
    now = datetime.now(timezone.utc)

    record = None
    if data.token:
        tok_hash = digest_token(data.token.strip())
        record = db.email_verifications.find_one_and_update(
            {'token_hash': tok_hash, 'used': False, 'expires_at': {'$gt': now}},
            {'$set': {'used': True, 'used_at': now}},
        )
    elif data.email and data.otp:
        ident = data.email.strip().lower()
        cand = db.email_verifications.find_one(
            {'identifier': ident, 'purpose': 'signup_verify', 'used': False},
            sort=[('created_at', -1)],
        )
        if not cand or cand['expires_at'] <= now:
            otp_limiter.record_failure(ip)
            raise HTTPException(status_code=400, detail='Verification code expired or invalid.')
        if cand.get('attempts', 0) >= cand.get('max_attempts', 5):
            otp_limiter.record_failure(ip)
            raise HTTPException(status_code=429, detail='Maximum verification attempts exceeded. Request a new code.')

        expected_hash = digest_token(f'signup_verify:{ident}:{data.otp.strip()}')
        if not secrets.compare_digest(expected_hash, cand['otp_hash']):
            db.email_verifications.update_one({'_id': cand['_id']}, {'$inc': {'attempts': 1}})
            otp_limiter.record_failure(ip)
            raise HTTPException(status_code=400, detail='Incorrect verification code.')

        record = db.email_verifications.find_one_and_update(
            {'_id': cand['_id'], 'used': False},
            {'$set': {'used': True, 'used_at': now}},
        )
    else:
        raise HTTPException(status_code=422, detail='Provide a verification token or email + OTP code.')

    if not record:
        otp_limiter.record_failure(ip)
        raise HTTPException(status_code=400, detail='Invalid, used, or expired verification link.')

    from app.core.runtime_config import get_runtime_settings

    otp_limiter.reset(ip)
    user = db.users.find_one({'_id': record['user_id']})
    if not user:
        raise HTTPException(status_code=404, detail='Account no longer exists.')

    rt = get_runtime_settings()
    needs_approval = bool(rt.get('require_student_approval', True))
    if user['role'] == 'student' and resolve_user_status(user) == 'pending_verification':
        next_status = 'pending_approval' if needs_approval else 'active'
    else:
        next_status = resolve_user_status(user)

    db.users.update_one(
        {'_id': user['_id']},
        {'$set': {'email_verified': True, 'status': next_status, 'active': next_status == 'active', 'updated_at': now}},
    )
    if user.get('student_id'):
        db.student_master.update_one(
            {'student_id': user['student_id']},
            {'$set': {'account_status': next_status, 'updated_at': now}},
        )
    if next_status == 'pending_approval':
        db.notifications.insert_one(
            {
                'title': f'Student Approval Required: {user.get("full_name") or user["username"]}',
                'message': f'{user.get("enrollment_number", "")} verified email and is awaiting approval in Security Center / User Directory.',
                'target_role': 'hod',
                'priority': 'important',
                'created_by': 'system',
                'read_by': [],
                'created_at': now,
            }
        )
    record_audit_log(db, user['username'], user['role'], 'auth.email_verified', user['username'], f'status={next_status}')
    return {
        'ok': True,
        'status': next_status,
        'message': (
            'Email verified cleanly. Your student account is now pending HOD/Admin approval.'
            if next_status == 'pending_approval'
            else 'Email address verified.'
        ),
    }


@router.post('/auth/otp/resend')
def resend_verification_otp(data: ResendOtpRequest, request: Request):
    ip = _client_ip(request)
    otp_limiter.check(ip)
    ident = data.email.strip().lower()
    now = datetime.now(timezone.utc)

    latest = db.email_verifications.find_one(
        {'identifier': ident, 'purpose': data.purpose, 'used': False, 'email_sent': True},
        sort=[('created_at', -1)],
    )
    if latest and latest.get('resend_after') and latest['resend_after'] > now:
        wait_sec = max(1, int((latest['resend_after'] - now).total_seconds()))
        raise HTTPException(status_code=429, detail=f'Please wait {wait_sec}s before requesting a new verification code.')

    email_cfg = get_email_provider_status()
    if not email_cfg['configured']:
        raise HTTPException(
            status_code=503,
            detail='Transactional email service is not configured on the server. Contact your portal administrator.',
        )

    user = db.users.find_one({'email_lower': ident, 'status': 'pending_verification'})
    if not user:
        return {
            'ok': True,
            'email_delivery_configured': True,
            'email_sent': True,
            'masked_email': _mask_email(ident),
            'expires_in_seconds': 600,
            'resend_cooldown_seconds': 60,
            'message': 'If a pending verification record exists, a fresh verification code has been dispatched.',
        }

    raw_otp, raw_token, ver_id, ttl_sec, cooldown_sec = _issue_otp_verification(
        identifier=ident,
        email=user.get('email', ident),
        purpose=data.purpose,
        user_id=user['_id'],
    )
    verify_url = f'{PUBLIC_PORTAL_URL}/auth?mode=verify&token={raw_token}'
    delivery = send_transactional_email(
        user.get('email', ident),
        'CSE-PORTAL Verification Code (Resent)',
        f'Your new 6-digit verification code is: {raw_otp}\nVerification link: {verify_url}\nExpires in {ttl_sec // 60} minutes.',
    )
    if not delivery.sent:
        db.email_verifications.delete_one({'_id': ver_id})
        raise HTTPException(
            status_code=502,
            detail=f'Email provider failed to deliver verification code ({delivery.detail}). Previous OTP remains unchanged if still valid.',
        )

    # Only invalidate previous unused OTPs AFTER confirmed delivery of the new OTP
    db.email_verifications.delete_many(
        {'identifier': ident, 'purpose': data.purpose, 'used': False, '_id': {'$ne': ver_id}}
    )
    db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
    record_audit_log(db, user['username'], user['role'], 'auth.otp_resend', ident, f'provider={delivery.provider}')
    return {
        'ok': True,
        'email_delivery_configured': True,
        'email_sent': True,
        'masked_email': _mask_email(user.get('email', ident)),
        'expires_in_seconds': ttl_sec,
        'resend_cooldown_seconds': cooldown_sec,
        'message': f'A fresh 6-digit code was sent to {_mask_email(user.get("email", ident))}.',
    }


# ==============================================================================
# Forgot Password & Single-Use 15-Minute Recovery Tokens
# ==============================================================================


@router.post('/auth/forgot-password')
def forgot_password(data: ForgotPasswordRequest, request: Request):
    from app.core.runtime_config import get_runtime_settings

    rt = get_runtime_settings()
    if not rt.get('password_recovery_enabled', True):
        raise HTTPException(status_code=403, detail='Self-service password recovery is currently disabled.')

    ip = _client_ip(request)
    recovery_limiter.check(ip)
    recovery_limiter.record_failure(ip)

    ident = data.identifier.strip()
    user = db.users.find_one({'$or': [{'username': ident}, {'email_lower': ident.lower()}]})
    email_status = get_email_provider_status()

    generic_msg = 'If an active account with a verified email address exists, recovery instructions have been dispatched.'
    if not email_status['configured']:
        return {
            'ok': False,
            'email_delivery_configured': False,
            'message': 'Transactional email recovery is unavailable right now. Please try again later or contact support.',
        }

    if user and resolve_user_status(user) == 'active' and user.get('email') and user.get('email_verified'):
        reset_mins = int(rt.get('reset_token_expiry_minutes') or 15)
        raw_token = secrets.token_urlsafe(32)
        now = datetime.now(timezone.utc)
        db.password_reset_tokens.insert_one(
            {
                'token_hash': digest_token(raw_token),
                'user_id': user['_id'],
                'username': user['username'],
                'used': False,
                'created_at': now,
                'expires_at': now + timedelta(minutes=reset_mins),
            }
        )
        reset_link = f'{PUBLIC_PORTAL_URL}/auth?mode=reset&token={raw_token}'
        send_transactional_email(
            user['email'],
            'CSE-PORTAL Password Reset Request',
            f'A password reset was requested for {user["username"]}.\nOpen within {reset_mins} minutes (single use): {reset_link}\nNote: Any enabled MFA remains required on sign-in.',
        )
        record_audit_log(db, user['username'], user['role'], 'auth.recovery_requested', user['username'], f'IP={ip}')

    return {'ok': True, 'email_delivery_configured': True, 'message': generic_msg}


@router.post('/auth/reset-password')
def reset_password(data: ResetPasswordRequest, request: Request):
    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=422, detail='Passwords do not match.')
    validate_password_policy(data.new_password)

    now = datetime.now(timezone.utc)
    tok_hash = digest_token(data.token.strip())
    token_doc = db.password_reset_tokens.find_one_and_update(
        {'token_hash': tok_hash, 'used': False, 'expires_at': {'$gt': now}},
        {'$set': {'used': True, 'used_at': now}},
    )
    if not token_doc:
        raise HTTPException(status_code=400, detail='Recovery token is invalid, expired, or has already been used.')

    user = db.users.find_one({'_id': token_doc['user_id']})
    if not user or resolve_user_status(user) != 'active':
        raise HTTPException(status_code=403, detail='Account is not eligible for self-service recovery.')

    db.users.update_one(
        {'_id': user['_id']},
        {'$set': {'password': hash_password(data.new_password), 'updated_at': now}},
    )
    revoked = db.sessions.delete_many({'user_id': user['_id']})
    td_revoked = revoke_user_trusted_devices(
        db,
        user['_id'],
        'password_reset',
        actor=user['username'],
        actor_role=user['role'],
        username=user['username'],
    )
    record_audit_log(
        db,
        user['username'],
        user['role'],
        'auth.password_reset',
        user['username'],
        f'sessions_revoked={revoked.deleted_count} devices_revoked={td_revoked}',
    )
    if user.get('email') and user.get('email_verified'):
        send_transactional_email(
            user['email'],
            'CSE-PORTAL Security Alert: Password Reset Completed',
            f'The password for {user["username"]} was reset, {revoked.deleted_count} active session(s) and {td_revoked} trusted device(s) were revoked.',
        )
    return {'ok': True, 'message': 'Password reset successful. Sign in with your new password (and MFA if enabled).'}


# ==============================================================================
# TOTP MFA Enrollment, Verification & Recovery Codes
# ==============================================================================


@router.get('/auth/mfa/status')
def get_mfa_status(u=Depends(get_current_user)):
    remaining = db.mfa_recovery_codes.count_documents({'user_id': u['_id'], 'used': False})
    return {
        'mfa_enabled': bool(u.get('mfa_enabled', False)),
        'mfa_required': u['role'] in ('admin', 'hod'),
        'pending_setup': bool(u.get('mfa_pending_secret_enc')),
        'remaining_recovery_codes': remaining,
    }


@router.post('/auth/mfa/enroll')
def start_mfa_enrollment(u=Depends(get_current_user)):
    secret = generate_totp_secret()
    try:
        encrypted = encrypt_mfa_secret(secret, u['username'])
    except EncryptionUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    db.users.update_one(
        {'_id': u['_id']},
        {'$set': {'mfa_pending_secret_enc': encrypted, 'updated_at': datetime.now(timezone.utc)}},
    )
    record_audit_log(db, u['username'], u['role'], 'auth.mfa_enroll_start', u['username'])
    return {
        'otpauth_uri': build_otpauth_uri(secret, u['username']),
        'manual_secret': format_secret_for_manual_entry(secret),
        'message': 'Add this setup key to your authenticator app and confirm with a 6-digit code.',
    }


@router.post('/auth/mfa/activate')
def activate_mfa(data: MfaChallengeVerifyRequest, request: Request, response: Response, u=Depends(get_current_user)):
    enc = u.get('mfa_pending_secret_enc')
    if not enc:
        raise HTTPException(status_code=400, detail='Start MFA enrollment first before verifying a code.')
    try:
        plain_secret = decrypt_mfa_secret(enc, u['username'])
    except (EncryptionUnavailableError, SecretDecryptionError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    if not verify_totp_code(plain_secret, data.code):
        raise HTTPException(status_code=400, detail='Invalid 6-digit authenticator code.')

    now = datetime.now(timezone.utc)
    codes = generate_recovery_codes(8)
    db.mfa_recovery_codes.delete_many({'user_id': u['_id']})
    db.mfa_recovery_codes.insert_many(
        [
            {
                'user_id': u['_id'],
                'code_hash': hash_recovery_code(c, u['username']),
                'used': False,
                'created_at': now,
            }
            for c in codes
        ]
    )
    db.users.update_one(
        {'_id': u['_id']},
        {
            '$set': {'mfa_enabled': True, 'mfa_secret_enc': enc, 'updated_at': now},
            '$unset': {'mfa_pending_secret_enc': ''},
        },
    )
    revoke_user_trusted_devices(
        db,
        u['_id'],
        'mfa_enabled',
        actor=u['username'],
        actor_role=u['role'],
        username=u['username'],
    )
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    # Rotate session and elevate mfa_verified flag
    old_tok = request.cookies.get('session')
    _issue_session_cookie(response, request, u, rotate_token=old_tok, mfa_verified=True)
    record_audit_log(db, u['username'], u['role'], 'auth.mfa_activated', u['username'])
    return {'ok': True, 'mfa_enabled': True, 'recovery_codes': codes}


@router.post('/auth/mfa/recovery-codes/regenerate')
def regenerate_mfa_recovery_codes(data: MfaDisableOrRegenRequest, response: Response, u=Depends(get_current_user)):
    if not verify_password(u['password'], data.current_password):
        raise HTTPException(status_code=401, detail='Current password verification failed.')
    if not u.get('mfa_enabled'):
        raise HTTPException(status_code=400, detail='MFA must be enabled first.')
    now = datetime.now(timezone.utc)
    codes = generate_recovery_codes(8)
    db.mfa_recovery_codes.delete_many({'user_id': u['_id']})
    db.mfa_recovery_codes.insert_many(
        [
            {'user_id': u['_id'], 'code_hash': hash_recovery_code(c, u['username']), 'used': False, 'created_at': now}
            for c in codes
        ]
    )
    revoke_user_trusted_devices(
        db,
        u['_id'],
        'mfa_recovery_regenerated',
        actor=u['username'],
        actor_role=u['role'],
        username=u['username'],
    )
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    record_audit_log(db, u['username'], u['role'], 'auth.mfa_recovery_regen', u['username'])
    return {'ok': True, 'recovery_codes': codes}


@router.post('/auth/mfa/disable')
def disable_mfa(data: MfaDisableOrRegenRequest, response: Response, u=Depends(get_current_user)):
    if u['role'] in ('admin', 'hod'):
        raise HTTPException(status_code=403, detail='MFA is mandatory for Admin and HOD accounts.')
    if not verify_password(u['password'], data.current_password):
        raise HTTPException(status_code=401, detail='Current password verification failed.')
    now = datetime.now(timezone.utc)
    db.users.update_one(
        {'_id': u['_id']},
        {'$set': {'mfa_enabled': False, 'updated_at': now}, '$unset': {'mfa_secret_enc': '', 'mfa_pending_secret_enc': ''}},
    )
    db.mfa_recovery_codes.delete_many({'user_id': u['_id']})
    revoke_user_trusted_devices(
        db,
        u['_id'],
        'mfa_disabled',
        actor=u['username'],
        actor_role=u['role'],
        username=u['username'],
    )
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    record_audit_log(db, u['username'], u['role'], 'auth.mfa_disabled', u['username'])
    return {'ok': True, 'mfa_enabled': False}


# ==============================================================================
# Privileged Invitations (HOD / Faculty / Admin)
# ==============================================================================


@router.post('/admin/invitations')
def create_invitation(data: InviteCreateRequest, u=Depends(require_hod_or_admin)):
    if data.role in ('admin', 'hod') and u['role'] != 'admin':
        raise HTTPException(status_code=403, detail='Only Administrators can invite Admin or HOD accounts.')
    if u['role'] == 'hod' and data.department.strip() != u.get('department', DEPARTMENT_NAME):
        raise HTTPException(status_code=403, detail='HOD invitations are scoped to your department.')

    email_clean = data.email.strip()
    email_lower = email_clean.lower()
    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    exp = now + timedelta(hours=data.expires_hours)
    db.account_invitations.insert_one(
        {
            'token_hash': digest_token(raw_token),
            'role': data.role,
            'email': email_clean,
            'email_lower': email_lower,
            'full_name': data.full_name.strip(),
            'department': data.department.strip(),
            'designation': data.designation.strip(),
            'employee_id': data.employee_id.strip(),
            'invited_by': u['username'],
            'used': False,
            'created_at': now,
            'expires_at': exp,
        }
    )
    invite_url = f'{PUBLIC_PORTAL_URL}/auth?mode=invite&token={raw_token}'
    delivery = send_transactional_email(
        email_clean,
        f'CSE-PORTAL Invitation: {data.role.upper()} Account',
        f'You have been invited as {data.role.upper()} in {data.department.strip()}.\nAccept invitation before {exp.isoformat()}: {invite_url}',
    )
    record_audit_log(db, u['username'], u['role'], 'auth.invite_create', email_lower, f'role={data.role}')
    return {
        'ok': True,
        'email': email_clean,
        'role': data.role,
        'expires_at': exp.isoformat(),
        'email_delivery_configured': delivery.configured,
        'email_sent': delivery.sent,
        'manual_invite_link': None if delivery.sent else invite_url,
    }


@router.get('/auth/invitations/preview')
def preview_invitation(token: str):
    now = datetime.now(timezone.utc)
    doc = db.account_invitations.find_one({'token_hash': digest_token(token.strip()), 'used': False})
    if not doc or doc['expires_at'] <= now:
        raise HTTPException(status_code=404, detail='Invitation link is invalid or expired.')
    return {
        'role': doc['role'],
        'email': doc['email'],
        'full_name': doc.get('full_name', ''),
        'department': doc.get('department', DEPARTMENT_NAME),
        'designation': doc.get('designation', ''),
    }


@router.post('/auth/invitations/accept')
def accept_invitation(data: InviteAcceptRequest, request: Request, response: Response):
    if data.password != data.confirm_password:
        raise HTTPException(status_code=422, detail='Passwords do not match.')
    validate_password_policy(data.password)

    username = data.username.strip()
    if db.users.find_one({'username': username}):
        raise HTTPException(status_code=409, detail='Username already taken.')

    now = datetime.now(timezone.utc)
    inv = db.account_invitations.find_one_and_update(
        {'token_hash': digest_token(data.token.strip()), 'used': False, 'expires_at': {'$gt': now}},
        {'$set': {'used': True, 'used_at': now, 'accepted_username': username}},
    )
    if not inv:
        raise HTTPException(status_code=400, detail='Invitation link is invalid, expired, or already used.')

    user_doc = {
        'username': username,
        'role': inv['role'],
        'password': hash_password(data.password),
        'full_name': data.full_name.strip() or inv.get('full_name', ''),
        'email': inv['email'],
        'email_lower': inv['email_lower'],
        'email_verified': True,
        'department': inv.get('department', DEPARTMENT_NAME),
        'designation': inv.get('designation', ''),
        'employee_id': inv.get('employee_id', ''),
        'status': 'active',
        'active': True,
        'mfa_enabled': False,
        'created_at': now,
        'updated_at': now,
    }
    res = db.users.insert_one(user_doc)
    user_doc['_id'] = res.inserted_id
    _issue_session_cookie(response, request, user_doc, mfa_verified=False)
    record_audit_log(db, username, inv['role'], 'auth.invite_accept', inv['email_lower'], f'invited_by={inv["invited_by"]}')
    out = serialize_user(user_doc)
    out['mfa_setup_recommended'] = inv['role'] in ('admin', 'hod')
    return out


# ==============================================================================
# Bulk-Imported Institutional Account First-Login OTP Activation
# ==============================================================================


def _find_pending_activation_user(identifier: str) -> dict | None:
    clean = identifier.strip()
    if not clean:
        return None
    upper = clean.upper()
    lower = clean.lower()
    return db.users.find_one(
        {
            'status': 'pending_activation',
            'role': {'$in': ['student', 'faculty']},
            '$or': [
                {'username': clean},
                {'username': upper},
                {'enrollment_number': upper},
                {'faculty_id': upper},
                {'employee_id': upper},
                {'email_lower': lower},
            ],
        }
    )


@router.post('/auth/activate/send-otp')
def send_activation_otp(data: AccountActivationOtpRequest, request: Request):
    ip = _client_ip(request)
    otp_limiter.check(ip)

    email_cfg = get_email_provider_status()
    if not email_cfg['configured']:
        raise HTTPException(
            status_code=503,
            detail='Transactional email service is not configured on the server. Contact your portal administrator.',
        )

    user = _find_pending_activation_user(data.identifier)
    now = datetime.now(timezone.utc)
    if not user or not user.get('email'):
        otp_limiter.record_failure(ip)
        return {
            'ok': True,
            'email_delivery_configured': True,
            'email_sent': True,
            'masked_email': '',
            'expires_in_seconds': 600,
            'resend_cooldown_seconds': 60,
            'message': 'If a pending activation account matches that Enrollment/Faculty ID, an activation code has been dispatched to its institutional email.',
        }

    ident_key = user['username'].lower()
    latest = db.email_verifications.find_one(
        {'identifier': ident_key, 'purpose': 'account_activate', 'used': False, 'email_sent': True},
        sort=[('created_at', -1)],
    )
    if latest and latest.get('resend_after') and latest['resend_after'] > now:
        wait_sec = max(1, int((latest['resend_after'] - now).total_seconds()))
        raise HTTPException(status_code=429, detail=f'Please wait {wait_sec}s before requesting another activation code.')

    raw_otp, _, ver_id, ttl_sec, cooldown_sec = _issue_otp_verification(
        identifier=ident_key,
        email=user['email'],
        purpose='account_activate',
        user_id=user['_id'],
    )
    activate_url = f'{PUBLIC_PORTAL_URL}/auth?mode=activate&id={user["username"]}'
    delivery = send_transactional_email(
        user['email'],
        'Activate your CSE-PORTAL institutional account',
        (
            f'Hello {user.get("full_name") or user["username"]},\n\n'
            f'Your institutional {user["role"].title()} account ({user["username"]}) is ready for first-login activation.\n'
            f'Activation OTP: {raw_otp}\n'
            f'Valid for {ttl_sec // 60} minutes.\n\n'
            f'Activate here: {activate_url}\n'
        ),
    )
    if not delivery.sent:
        db.email_verifications.delete_one({'_id': ver_id})
        raise HTTPException(
            status_code=503 if not delivery.configured else 502,
            detail=delivery.detail or 'Failed to deliver activation OTP email.',
        )
    db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
    record_audit_log(db, user['username'], user['role'], 'auth.activation_otp_sent', user['email_lower'])
    return {
        'ok': True,
        'email_delivery_configured': True,
        'email_sent': True,
        'masked_email': _mask_email(user['email']),
        'expires_in_seconds': ttl_sec,
        'resend_cooldown_seconds': cooldown_sec,
        'message': f'Activation code sent to {_mask_email(user["email"])}. Expires in {ttl_sec // 60} minutes.',
    }


@router.post('/auth/activate/complete')
def complete_account_activation(
    data: AccountActivationCompleteRequest,
    request: Request,
    response: Response,
):
    if data.new_password != data.confirm_password:
        raise HTTPException(status_code=422, detail='Password and confirmation do not match.')
    validate_password_policy(data.new_password)

    ip = _client_ip(request)
    otp_limiter.check(ip)
    user = _find_pending_activation_user(data.identifier)
    if not user:
        otp_limiter.record_failure(ip)
        raise HTTPException(status_code=400, detail='Account not eligible for first-login activation or already activated.')

    pw_low = data.new_password.strip().lower()
    disallowed = {
        user['username'].lower(),
        (user.get('enrollment_number') or '').lower(),
        (user.get('faculty_id') or '').lower(),
        (user.get('employee_id') or '').lower(),
        (user.get('email_lower') or '').lower(),
    } - {''}
    if pw_low in disallowed:
        raise HTTPException(status_code=422, detail='Password cannot match your ID or registered email address.')

    ident_key = user['username'].lower()
    now = datetime.now(timezone.utc)
    cand = db.email_verifications.find_one(
        {'identifier': ident_key, 'purpose': 'account_activate', 'used': False, 'email_sent': True},
        sort=[('created_at', -1)],
    )
    if not cand or cand['expires_at'] <= now:
        raise HTTPException(status_code=400, detail='Activation code expired or not found. Request a new code.')
    if cand.get('attempts', 0) >= cand.get('max_attempts', 5):
        raise HTTPException(status_code=429, detail='Maximum activation attempts exceeded. Request a new code.')

    expected_hash = digest_token(f'account_activate:{ident_key}:{data.otp.strip()}')
    if not secrets.compare_digest(expected_hash, cand['otp_hash']):
        db.email_verifications.update_one({'_id': cand['_id']}, {'$inc': {'attempts': 1}})
        otp_limiter.record_failure(ip)
        raise HTTPException(status_code=400, detail='Incorrect activation verification code.')

    consumed = db.email_verifications.find_one_and_update(
        {'_id': cand['_id'], 'used': False},
        {'$set': {'used': True, 'used_at': now}},
    )
    if not consumed:
        raise HTTPException(status_code=400, detail='Activation code already consumed. Request a new code.')

    otp_limiter.reset(ip)
    updated_user = db.users.find_one_and_update(
        {'_id': user['_id']},
        {
            '$set': {
                'password': hash_password(data.new_password),
                'email_verified': True,
                'status': 'active',
                'active': True,
                'activated_at': now,
                'updated_at': now,
            }
        },
        return_document=True,
    )
    if user.get('student_id'):
        db.student_master.update_one(
            {'student_id': user['student_id']},
            {'$set': {'account_status': 'active', 'claimed_username': user['username'], 'updated_at': now}},
        )

    _issue_session_cookie(response, request, updated_user, mfa_verified=False)
    from app.core.runtime_config import get_runtime_settings

    rt = get_runtime_settings()
    trusted_doc = None
    if data.trust_device and get_role_trust_days(updated_user['role'], rt) > 0:
        trusted_doc = issue_trusted_device(db, response, request, updated_user, rt, method='activation_otp')

    record_auth_attempt(db, updated_user['username'], ip, True, 'First-login activation', 'activation')
    record_audit_log(db, updated_user['username'], updated_user['role'], 'auth.account_activated', updated_user['username'])
    out = serialize_user(updated_user)
    out['activated'] = True
    out['device_trusted'] = bool(trusted_doc)
    return out


# ==============================================================================
# Secure Self-Service Email Change & Theme Preferences
# ==============================================================================


@router.post('/profile/email/initiate')
def initiate_email_change(data: EmailChangeInitiateRequest, request: Request, u=Depends(get_current_user)):
    if not verify_password(u['password'], data.current_password):
        raise HTTPException(status_code=401, detail='Current password confirmation failed.')
    new_email = data.new_email.strip()
    new_lower = new_email.lower()
    if '@' not in new_lower:
        raise HTTPException(status_code=422, detail='Valid email address required.')
    raw_otp, _, ver_id, ttl_sec, _ = _issue_otp_verification(
        identifier=u['username'],
        email=new_email,
        purpose='email_change',
        user_id=u['_id'],
        extra={'new_email': new_email, 'new_email_lower': new_lower},
    )
    delivery = send_transactional_email(
        new_email,
        'Verify your updated CSE-PORTAL email address',
        f'Your email change confirmation code is: {raw_otp}\nExpires in {ttl_sec // 60} minutes.',
    )
    if not delivery.sent:
        db.email_verifications.delete_one({'_id': ver_id})
        raise HTTPException(
            status_code=503 if not delivery.configured else 502,
            detail=delivery.detail,
        )
    db.email_verifications.update_one({'_id': ver_id}, {'$set': {'email_sent': True}})
    record_audit_log(db, u['username'], u['role'], 'profile.email_change_request', new_lower)
    return {
        'ok': True,
        'email_delivery_configured': True,
        'email_sent': True,
        'message': f'Verification code dispatched to {_mask_email(new_email)}.',
    }


@router.post('/profile/email/confirm')
def confirm_email_change(data: EmailChangeConfirmRequest, response: Response, u=Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    cand = db.email_verifications.find_one(
        {'identifier': u['username'].lower(), 'purpose': 'email_change', 'used': False},
        sort=[('created_at', -1)],
    )
    if not cand or cand['expires_at'] <= now:
        raise HTTPException(status_code=400, detail='Verification code expired or invalid.')
    if cand.get('attempts', 0) >= cand.get('max_attempts', 5):
        raise HTTPException(status_code=429, detail='Maximum verification attempts exceeded.')
    expected_hash = digest_token(f'email_change:{u["username"].lower()}:{data.otp.strip()}')
    if not secrets.compare_digest(expected_hash, cand['otp_hash']):
        db.email_verifications.update_one({'_id': cand['_id']}, {'$inc': {'attempts': 1}})
        raise HTTPException(status_code=400, detail='Incorrect verification code.')
    db.email_verifications.update_one({'_id': cand['_id']}, {'$set': {'used': True, 'used_at': now}})

    extra = cand.get('extra', {})
    old_email = (u.get('email') or '').strip()
    new_email = extra.get('new_email', cand['email_lower'])
    new_lower = extra.get('new_email_lower', cand['email_lower'])
    db.users.update_one(
        {'_id': u['_id']},
        {
            '$set': {
                'email': new_email,
                'email_lower': new_lower,
                'email_verified': True,
                'updated_at': now,
            }
        },
    )
    td_revoked = revoke_user_trusted_devices(
        db,
        u['_id'],
        'email_changed',
        actor=u['username'],
        actor_role=u['role'],
        username=u['username'],
    )
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    if old_email and old_email.lower() != new_lower:
        send_transactional_email(
            old_email,
            'CSE-PORTAL Security Notice: Account Email Changed',
            f'The verified email address on your portal account ({u["username"]}) was changed to {new_email}. All {td_revoked} trusted device(s) have been revoked.',
        )
    record_audit_log(db, u['username'], u['role'], 'profile.email_changed', new_lower, f'devices_revoked={td_revoked}')
    return {'ok': True, 'email': new_email}


@router.get('/preferences')
def get_preferences(u=Depends(get_current_user)):
    pref = db.user_preferences.find_one({'username': u['username']}, {'_id': 0})
    return pref or {'username': u['username'], 'theme': 'Academic Blue', 'mode': 'system'}


@router.put('/preferences')
def save_preferences(data: UserPreferencesUpdate, u=Depends(get_current_user)):
    doc = {
        'username': u['username'],
        'theme': data.theme,
        'mode': data.mode,
        'updated_at': datetime.now(timezone.utc),
    }
    db.user_preferences.update_one(
        {'username': u['username']},
        {'$set': doc},
        upsert=True,
    )
    return {'username': u['username'], 'theme': data.theme, 'mode': data.mode}
