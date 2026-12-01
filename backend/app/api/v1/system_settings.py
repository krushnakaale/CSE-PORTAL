"""Centralized Admin System Configuration Manager with allowlisting, encrypted secrets, history & rollback."""

from __future__ import annotations

import os
from datetime import datetime, timezone
from typing import Literal, Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import APP_ORIGIN, COOKIE_SECURE, MONGODB_DATABASE, MONGODB_URI
from app.core.runtime_config import (
    get_runtime_settings,
    sanitize_settings_for_api,
    validate_smtp_host_ssrf,
)
from app.database.mongo import db
from app.dependencies.auth import require_admin, require_admin_security_clearance
from app.security.auth import record_audit_log
from app.security.crypto import EncryptionUnavailableError, encrypt_secret, is_encryption_configured, mask_secret
from app.security.email_service import get_email_provider_status, test_email_provider_connection
from app.security.trusted_devices import revoke_user_trusted_devices

router = APIRouter(tags=['Admin System Configuration'])


class SystemSettingsUpdatePayload(BaseModel):
    """Strictly allowlisted runtime configuration payload (infrastructure secrets forbidden)."""

    model_config = ConfigDict(extra='forbid')

    email_provider: Literal['auto', 'gmail_smtp', 'custom_smtp', 'resend_email', 'sendgrid_email', 'disabled'] = 'auto'
    from_address: str = Field(min_length=5, max_length=150)
    reply_to_address: str = Field(default='', max_length=150)
    smtp_host: str = Field(default='', max_length=160)
    smtp_port: int = Field(default=587, ge=25, le=2525)
    smtp_security: Literal['starttls', 'ssl', 'none'] = 'starttls'
    smtp_username: str = Field(default='', max_length=150)
    smtp_password: Optional[str] = Field(default=None, max_length=256)

    otp_expiry_minutes: int = Field(default=10, ge=5, le=30)
    otp_resend_cooldown_seconds: int = Field(default=60, ge=30, le=300)
    otp_max_attempts: int = Field(default=5, ge=3, le=10)
    reset_token_expiry_minutes: int = Field(default=15, ge=5, le=60)
    password_recovery_enabled: bool = True

    session_ttl_hours: int = Field(default=8, ge=1, le=72)
    session_idle_minutes: int = Field(default=60, ge=10, le=240)

    student_signup_enabled: bool = True
    require_student_approval: bool = True
    require_admin_hod_mfa_notice: bool = True
    allow_optional_user_mfa: bool = True

    portal_title: str = Field(default='CSE Department Portal', min_length=2, max_length=120)
    maintenance_banner: str = Field(default='', max_length=300)

    trusted_device_enabled: bool = True
    trusted_device_days_admin: Literal[0, 7, 15] = 15
    trusted_device_days_hod: Literal[0, 7, 15] = 15
    trusted_device_days_faculty: Literal[0, 7, 15, 30] = 30
    trusted_device_days_student: Literal[0, 7, 15, 30] = 30


def _infrastructure_readonly_info() -> dict:
    parsed = urlparse(MONGODB_URI)
    return {
        'mongodb_mode': 'atlas' if parsed.scheme == 'mongodb+srv' or (parsed.hostname or '') not in {'127.0.0.1', 'localhost', '::1'} else 'local',
        'mongodb_host': parsed.hostname or '127.0.0.1',
        'mongodb_database': MONGODB_DATABASE,
        'api_keys_master_key_configured': is_encryption_configured(),
        'cookie_secure': COOKIE_SECURE,
        'app_origin': APP_ORIGIN,
    }


@router.get('/admin/system-settings')
def get_system_settings(u=Depends(require_admin)):
    current = get_runtime_settings()
    now = datetime.now(timezone.utc)
    active_trusted = db.trusted_devices.count_documents({'revoked': False, 'expires_at': {'$gt': now}})
    return {
        'settings': sanitize_settings_for_api(current),
        'email_status': get_email_provider_status(),
        'infrastructure': _infrastructure_readonly_info(),
        'trusted_device_stats': {'active_count': active_trusted},
        'mfa_verified_session': True,
    }


@router.put('/admin/system-settings')
def update_system_settings(data: SystemSettingsUpdatePayload, u=Depends(require_admin_security_clearance)):
    now = datetime.now(timezone.utc)
    existing = get_runtime_settings()
    smtp_host_clean = data.smtp_host.strip()
    if data.email_provider == 'gmail_smtp':
        smtp_host_clean = 'smtp.gmail.com'
    elif smtp_host_clean:
        try:
            smtp_host_clean = validate_smtp_host_ssrf(smtp_host_clean)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    if data.email_provider in {'gmail_smtp', 'custom_smtp'} and not smtp_host_clean:
        raise HTTPException(status_code=422, detail='SMTP host is required for SMTP email delivery.')

    smtp_enc = existing.get('smtp_password_enc', '')
    smtp_masked = existing.get('smtp_password_masked', '')
    if data.smtp_password is not None and data.smtp_password.strip():
        raw_pw = data.smtp_password.strip()
        try:
            smtp_enc = encrypt_secret(raw_pw, 'system:smtp_password')
        except EncryptionUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        smtp_masked = mask_secret(raw_pw)

    new_version = int(existing.get('version', 0)) + 1
    stored_doc = {
        'version': new_version,
        'email_provider': data.email_provider,
        'from_address': data.from_address.strip(),
        'reply_to_address': data.reply_to_address.strip(),
        'smtp_host': smtp_host_clean,
        'smtp_port': data.smtp_port,
        'smtp_security': data.smtp_security,
        'smtp_username': data.smtp_username.strip(),
        'smtp_password_enc': smtp_enc,
        'smtp_password_masked': smtp_masked,
        'otp_expiry_minutes': data.otp_expiry_minutes,
        'otp_resend_cooldown_seconds': data.otp_resend_cooldown_seconds,
        'otp_max_attempts': data.otp_max_attempts,
        'reset_token_expiry_minutes': data.reset_token_expiry_minutes,
        'password_recovery_enabled': data.password_recovery_enabled,
        'session_ttl_hours': data.session_ttl_hours,
        'session_idle_minutes': data.session_idle_minutes,
        'student_signup_enabled': data.student_signup_enabled,
        'require_student_approval': data.require_student_approval,
        'require_admin_hod_mfa_notice': data.require_admin_hod_mfa_notice,
        'allow_optional_user_mfa': data.allow_optional_user_mfa,
        'portal_title': data.portal_title.strip(),
        'maintenance_banner': data.maintenance_banner.strip(),
        'trusted_device_enabled': data.trusted_device_enabled,
        'trusted_device_days_admin': data.trusted_device_days_admin,
        'trusted_device_days_hod': data.trusted_device_days_hod,
        'trusted_device_days_faculty': data.trusted_device_days_faculty,
        'trusted_device_days_student': data.trusted_device_days_student,
        'updated_by': u['username'],
        'updated_at': now,
    }
    db.system_settings.update_one({'_id': 'runtime'}, {'$set': stored_doc}, upsert=True)
    db.system_settings_history.insert_one({**stored_doc, 'action': 'update'})
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'system_settings.update',
        f'v{new_version}',
        f'provider={data.email_provider} otp={data.otp_expiry_minutes}m idle={data.session_idle_minutes}m trusted={data.trusted_device_enabled}',
    )
    return {
        'settings': sanitize_settings_for_api(stored_doc),
        'email_status': get_email_provider_status(),
    }


@router.get('/admin/system-settings/history')
def get_system_settings_history(u=Depends(require_admin)):
    rows = db.system_settings_history.find({}, {'_id': 0, 'smtp_password_enc': 0}).sort('version', -1).limit(20)
    out = []
    for r in rows:
        if isinstance(r.get('updated_at'), datetime):
            r['updated_at'] = r['updated_at'].isoformat()
        out.append(r)
    return out


@router.post('/admin/system-settings/rollback/{version}')
def rollback_system_settings(version: int, u=Depends(require_admin_security_clearance)):
    target = db.system_settings_history.find_one({'version': version}, {'_id': 0})
    if not target:
        raise HTTPException(status_code=404, detail=f'Configuration version v{version} not found.')
    current = get_runtime_settings()
    next_version = int(current.get('version', 0)) + 1
    now = datetime.now(timezone.utc)
    restored = {
        **target,
        'version': next_version,
        'updated_by': u['username'],
        'updated_at': now,
    }
    restored.pop('action', None)
    db.system_settings.update_one({'_id': 'runtime'}, {'$set': restored}, upsert=True)
    db.system_settings_history.insert_one({**restored, 'action': f'rollback_to_v{version}'})
    record_audit_log(db, u['username'], u['role'], 'system_settings.rollback', f'v{version}', f'new=v{next_version}')
    return {
        'settings': sanitize_settings_for_api(restored),
        'email_status': get_email_provider_status(),
    }


@router.post('/admin/system-settings/email/test-connection')
def admin_test_email_connection(u=Depends(require_admin)):
    res = test_email_provider_connection()
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'system_settings.email_connection_test',
        res.provider or 'none',
        f'ok={res.sent}',
    )
    if not res.configured:
        raise HTTPException(status_code=503, detail=res.detail)
    if not res.sent:
        raise HTTPException(status_code=502, detail=res.detail)
    return {
        'ok': True,
        'provider': res.provider,
        'source': res.source,
        'message': res.detail,
    }


def _serialize_admin_trusted_device(doc: dict, now: datetime) -> dict:
    revoked = bool(doc.get('revoked'))
    expires_at = doc.get('expires_at')
    expired = bool(expires_at and expires_at <= now)
    status = 'revoked' if revoked else ('expired' if expired else 'active')
    out: dict = {
        'device_id': doc.get('device_id', ''),
        'username': doc.get('username', ''),
        'device_name': doc.get('device_name', 'Unknown device'),
        'browser': doc.get('browser', ''),
        'os': doc.get('os', ''),
        'ip_address': doc.get('ip_address', ''),
        'last_ip_address': doc.get('last_ip_address', ''),
        'verification_method': doc.get('verification_method', ''),
        'revoked': revoked,
        'revocation_reason': doc.get('revocation_reason', ''),
        'status': status,
    }
    for dt_field in ('verified_at', 'last_used_at', 'expires_at', 'revoked_at'):
        val = doc.get(dt_field)
        out[dt_field] = val.isoformat() if isinstance(val, datetime) else None
    return out


@router.get('/admin/trusted-devices')
def admin_list_trusted_devices(
    username: Optional[str] = Query(default=None),
    active_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    u=Depends(require_admin),
):
    now = datetime.now(timezone.utc)
    query: dict = {}
    if username and username.strip():
        query['username'] = username.strip()
    if active_only:
        query['revoked'] = False
        query['expires_at'] = {'$gt': now}
    rows = db.trusted_devices.find(query, {'_id': 0, 'token_hash': 0, 'user_id': 0}).sort('last_used_at', -1).limit(limit)
    return [_serialize_admin_trusted_device(r, now) for r in rows]


@router.post('/admin/trusted-devices/{device_id}/revoke')
def admin_revoke_single_trusted_device(device_id: str, u=Depends(require_admin_security_clearance)):
    now = datetime.now(timezone.utc)
    res = db.trusted_devices.find_one_and_update(
        {'device_id': device_id, 'revoked': False},
        {'$set': {'revoked': True, 'revoked_at': now, 'revocation_reason': 'admin_revoked'}},
        projection={'_id': 0, 'username': 1, 'device_id': 1},
    )
    if not res:
        existing = db.trusted_devices.find_one({'device_id': device_id}, {'_id': 0, 'device_id': 1})
        if not existing:
            raise HTTPException(status_code=404, detail='Trusted device record not found.')
        return {'ok': True, 'device_id': device_id, 'already_revoked': True}
    record_audit_log(db, u['username'], u['role'], 'device.admin_revoked', res.get('username', device_id), f'device_id={device_id}')
    return {'ok': True, 'device_id': device_id}


@router.post('/admin/users/{username}/trusted-devices/revoke-all')
def admin_revoke_user_trusted_devices(username: str, u=Depends(require_admin_security_clearance)):
    target = db.users.find_one({'username': username})
    if not target:
        raise HTTPException(status_code=404, detail='User not found.')
    count = revoke_user_trusted_devices(
        db,
        target['_id'],
        'admin_revoked',
        actor=u['username'],
        actor_role=u['role'],
        username=target['username'],
    )
    return {'ok': True, 'username': target['username'], 'revoked': count}
