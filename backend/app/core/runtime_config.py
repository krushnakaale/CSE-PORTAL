"""Centralized allowlisted runtime configuration resolved from MongoDB with safe env defaults."""

from __future__ import annotations

import ipaddress
import os
import socket
from datetime import datetime, timezone
from typing import Any

from app.core.config import EMAIL_FROM, SESSION_IDLE_MINUTES, SESSION_TTL_HOURS
from app.database.mongo import db
from app.security.crypto import EncryptionUnavailableError, SecretDecryptionError, decrypt_secret

ALLOWED_EMAIL_PROVIDERS = {'auto', 'gmail_smtp', 'custom_smtp', 'resend_email', 'sendgrid_email', 'disabled'}


def validate_smtp_host_ssrf(host: str) -> str:
    """Validate SMTP hostname and reject local/loopback/link-local SSRF targets."""
    cleaned = (host or '').strip().lower()
    if not cleaned:
        raise ValueError('SMTP host is required.')
    if '://' in cleaned or '/' in cleaned or ' ' in cleaned:
        raise ValueError('SMTP host must be a valid hostname without protocol or path.')
    if cleaned in {'localhost', 'localhost.localdomain', 'metadata.google.internal'}:
        raise ValueError('Restricted local or metadata host rejected.')

    # Reject raw private/loopback/link-local IPs
    try:
        ip_obj = ipaddress.ip_address(cleaned.strip('[]'))
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local or ip_obj.is_unspecified or ip_obj.is_reserved:
            raise ValueError('Private, loopback, or metadata IP addresses are not permitted for SMTP host.')
        return cleaned
    except ValueError as exc:
        if 'not permitted' in str(exc) or 'rejected' in str(exc):
            raise

    # Resolve DNS defensively if reachable without breaking offline validation
    try:
        infos = socket.getaddrinfo(cleaned, None, proto=socket.IPPROTO_TCP)
        for info in infos:
            ip_str = info[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if ip_obj.is_link_local or ip_obj.is_loopback or ip_obj.is_unspecified:
                raise ValueError('Resolved SMTP destination points to restricted local/link-local address.')
    except socket.gaierror:
        # Allow save if host temporarily unresolvable or offline unit test; live test checks connectivity
        pass
    return cleaned


def default_runtime_settings() -> dict[str, Any]:
    return {
        'version': 0,
        # Email delivery settings
        'email_provider': 'auto',
        'from_address': (os.getenv('EMAIL_FROM') or os.getenv('SMTP_FROM') or EMAIL_FROM).strip(),
        'reply_to_address': '',
        'smtp_host': os.getenv('SMTP_HOST', '').strip(),
        'smtp_port': int(os.getenv('SMTP_PORT', '587')),
        'smtp_security': 'ssl' if str(os.getenv('SMTP_PORT', '587')) == '465' else ('starttls' if os.getenv('SMTP_USE_TLS', 'true').lower() == 'true' else 'none'),
        'smtp_username': os.getenv('SMTP_USER', '').strip(),
        'smtp_password_enc': '',
        'smtp_password_masked': '••••••••' if os.getenv('SMTP_PASSWORD', '').strip() else '',
        # OTP & Recovery policy
        'otp_expiry_minutes': 10,
        'otp_resend_cooldown_seconds': 60,
        'otp_max_attempts': 5,
        'reset_token_expiry_minutes': 15,
        'password_recovery_enabled': True,
        # Session policy
        'session_ttl_hours': SESSION_TTL_HOURS,
        'session_idle_minutes': SESSION_IDLE_MINUTES,
        # Registration & MFA policy
        'student_signup_enabled': True,
        'require_student_approval': True,
        'require_admin_hod_mfa_notice': True,
        'allow_optional_user_mfa': True,
        # Trusted Device & Periodic Verification policy
        'trusted_device_enabled': True,
        'trusted_device_days_admin': 15,
        'trusted_device_days_hod': 15,
        'trusted_device_days_faculty': 30,
        'trusted_device_days_student': 30,
        # App preferences
        'portal_title': 'CSE Department Portal',
        'maintenance_banner': '',
    }


def get_runtime_settings() -> dict[str, Any]:
    base = default_runtime_settings()
    try:
        doc = db.system_settings.find_one({'_id': 'runtime'})
    except Exception:
        return base
    if not doc:
        return base

    merged = {**base}
    for key in base:
        if key in doc and doc[key] is not None:
            merged[key] = doc[key]
    merged['updated_at'] = doc.get('updated_at').isoformat() if isinstance(doc.get('updated_at'), datetime) else doc.get('updated_at')
    merged['updated_by'] = doc.get('updated_by', '')
    return merged


def resolve_smtp_password(settings: dict[str, Any]) -> tuple[str | None, str | None, str | None]:
    """Return (plaintext_password, source, error_message) without exposing secrets."""
    enc = (settings.get('smtp_password_enc') or '').strip()
    if enc:
        try:
            return decrypt_secret(enc, 'system:smtp_password'), 'database', None
        except EncryptionUnavailableError:
            return None, 'database', 'Encryption unavailable: API_KEYS_MASTER_KEY missing or < 32 chars.'
        except SecretDecryptionError:
            return None, 'database', 'Stored SMTP credential could not be decrypted. Re-enter SMTP password.'
    env_pw = os.getenv('SMTP_PASSWORD', '').strip()
    if env_pw:
        return env_pw, 'environment', None
    return None, None, None


def sanitize_settings_for_api(settings: dict[str, Any]) -> dict[str, Any]:
    """Strip ciphertext before returning configuration to Admin API clients."""
    out = {k: v for k, v in settings.items() if k != 'smtp_password_enc' and k != '_id'}
    out['has_smtp_password'] = bool(settings.get('smtp_password_enc') or os.getenv('SMTP_PASSWORD', '').strip())
    return out
