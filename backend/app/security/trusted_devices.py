"""Server-side Trusted Device token management, verification, and revocation helpers."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Request, Response

from app.core.config import COOKIE_SECURE
from app.security.auth import digest_token, record_audit_log

DEVICE_TRUST_COOKIE = 'device_trust'


def parse_user_agent_meta(ua: str) -> tuple[str, str, str]:
    """Return (device_name, browser_family, os_name) from User-Agent for display & mismatch detection."""
    low = (ua or '').lower()
    if 'edg/' in low:
        browser = 'Edge'
    elif 'firefox/' in low:
        browser = 'Firefox'
    elif 'chrome/' in low and 'edg/' not in low:
        browser = 'Chrome'
    elif 'safari/' in low and 'chrome/' not in low:
        browser = 'Safari'
    elif 'python-httpx' in low or 'testclient' in low or 'starlette' in low:
        browser = 'API-Client'
    else:
        browser = 'Other Browser'

    if 'windows' in low:
        os_name = 'Windows'
    elif 'macintosh' in low or 'mac os' in low:
        os_name = 'macOS'
    elif 'android' in low:
        os_name = 'Android'
    elif 'iphone' in low or 'ipad' in low:
        os_name = 'iOS'
    elif 'linux' in low:
        os_name = 'Linux'
    else:
        os_name = 'Unknown OS'

    return f'{browser} on {os_name}', browser, os_name


def get_role_trust_days(role: str, rt: dict[str, Any]) -> int:
    if not rt.get('trusted_device_enabled', True):
        return 0
    r = (role or '').lower()
    if r == 'admin':
        return min(15, max(0, int(rt.get('trusted_device_days_admin', 15))))
    if r == 'hod':
        return min(15, max(0, int(rt.get('trusted_device_days_hod', 15))))
    if r == 'faculty':
        return min(30, max(0, int(rt.get('trusted_device_days_faculty', 30))))
    if r == 'student':
        return min(30, max(0, int(rt.get('trusted_device_days_student', 30))))
    return 0


def is_suspicious_auth_activity(db, user: dict) -> bool:
    """Trigger fresh OTP/MFA if 3+ failed authentication attempts happened recently for this identity."""
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=15)
    idents = [user['username'].lower()]
    if user.get('email_lower'):
        idents.append(user['email_lower'])
    recent_failures = db.authentication_attempts.count_documents(
        {
            'identifier': {'$in': idents},
            'success': False,
            'created_at': {'$gte': cutoff},
        }
    )
    return recent_failures >= 3


def validate_trusted_device(db, request: Request, user: dict, rt: dict[str, Any]) -> dict | None:
    """Strictly validate HttpOnly device_trust token hash, ownership, expiration, revocation & browser."""
    trust_days = get_role_trust_days(user.get('role', ''), rt)
    if trust_days <= 0:
        return None
    raw_token = request.cookies.get(DEVICE_TRUST_COOKIE)
    if not raw_token or len(raw_token) < 16:
        return None
    if is_suspicious_auth_activity(db, user):
        return None

    now = datetime.now(timezone.utc)
    doc = db.trusted_devices.find_one({'token_hash': digest_token(raw_token)})
    if not doc:
        return None
    # Strictly bind device token to authenticated user
    if doc.get('user_id') != user['_id']:
        return None
    if doc.get('revoked'):
        return None
    if not doc.get('expires_at') or doc['expires_at'] <= now:
        return None

    # Detect switch to a different browser family
    _, current_browser, _ = parse_user_agent_meta(request.headers.get('user-agent') or '')
    stored_browser = doc.get('browser')
    if stored_browser and current_browser and stored_browser != current_browser:
        return None

    # Update last_used_at ONLY; never extend fixed expires_at on regular password logins
    db.trusted_devices.update_one(
        {'_id': doc['_id']},
        {
            '$set': {
                'last_used_at': now,
                'last_ip_address': (request.client.host if request.client else 'unknown')[:64],
            }
        },
    )
    return doc


def issue_trusted_device(
    db,
    response: Response,
    request: Request,
    user: dict,
    rt: dict[str, Any],
    *,
    method: str,
) -> dict | None:
    """Create cryptographically random trusted device token (stored hashed) & HttpOnly cookie."""
    trust_days = get_role_trust_days(user.get('role', ''), rt)
    if trust_days <= 0:
        return None

    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(days=trust_days)
    raw_token = secrets.token_urlsafe(32)
    ua = (request.headers.get('user-agent') or 'Unknown client')[:180]
    device_name, browser, os_name = parse_user_agent_meta(ua)
    ip = (request.client.host if request.client else 'unknown')[:64]

    doc = {
        'device_id': uuid.uuid4().hex[:16],
        'user_id': user['_id'],
        'username': user['username'],
        'token_hash': digest_token(raw_token),
        'device_name': device_name,
        'browser': browser,
        'os': os_name,
        'user_agent': ua,
        'ip_address': ip,
        'last_ip_address': ip,
        'verification_method': method,
        'verified_at': now,
        'last_used_at': now,
        'expires_at': expires_at,
        'revoked': False,
        'revoked_at': None,
        'revocation_reason': '',
    }
    db.trusted_devices.insert_one(doc)
    response.set_cookie(
        DEVICE_TRUST_COOKIE,
        raw_token,
        httponly=True,
        samesite='strict',
        secure=COOKIE_SECURE,
        max_age=trust_days * 86400,
    )
    record_audit_log(
        db,
        user['username'],
        user['role'],
        'device.trusted',
        doc['device_id'],
        f'method={method} days={trust_days} browser={browser}',
    )
    return doc


def revoke_user_trusted_devices(
    db,
    user_id,
    reason: str,
    *,
    actor: str = 'system',
    actor_role: str = 'system',
    username: str = '',
) -> int:
    now = datetime.now(timezone.utc)
    res = db.trusted_devices.update_many(
        {'user_id': user_id, 'revoked': False},
        {'$set': {'revoked': True, 'revoked_at': now, 'revocation_reason': reason}},
    )
    if res.modified_count and username:
        record_audit_log(
            db,
            actor,
            actor_role,
            'device.revoked_all',
            username,
            f'reason={reason} count={res.modified_count}',
        )
    return int(res.modified_count)
