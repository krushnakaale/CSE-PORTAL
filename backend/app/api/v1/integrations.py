import os
from datetime import datetime, timezone
from typing import Optional
import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from app.database.mongo import db
from app.dependencies.auth import require_admin, require_recent_reauth
from app.security.auth import record_audit_log
from app.security.crypto import (
    EncryptionUnavailableError,
    SecretDecryptionError,
    decrypt_secret,
    encrypt_secret,
    is_encryption_configured,
    mask_secret,
)

router = APIRouter(tags=['Integrations & API Keys'])

# Strict allowlisted provider directory (SSRF & arbitrary env leakage prevention).
# Infrastructure secrets (MONGODB_URI, API_KEYS_MASTER_KEY, SESSION_SECRET) are strictly excluded.
PROVIDER_REGISTRY: dict[str, dict] = {
    'github_api': {
        'name': 'GitHub Department Repositories',
        'category': 'Developer Tools',
        'description': 'Sync capstone showcases, open-source metrics, and repository metadata from approved GitHub API endpoints.',
        'env_var': 'GITHUB_API_TOKEN',
        'db_override_allowed': True,
        'supports_expiration': True,
        'test_url': 'https://api.github.com/rate_limit',
        'auth_scheme': 'bearer',
        'extra_headers': {'Accept': 'application/vnd.github+json', 'User-Agent': 'CSE-PORTAL/2.0'},
    },
    'sendgrid_email': {
        'name': 'SendGrid Transactional Email',
        'category': 'Messaging',
        'description': 'Deliver academic notices, enquiry confirmations, and event alerts via SendGrid v3 REST API.',
        'env_var': 'SENDGRID_API_KEY',
        'db_override_allowed': True,
        'supports_expiration': True,
        'test_url': 'https://api.sendgrid.com/v3/scopes',
        'auth_scheme': 'bearer',
        'extra_headers': {},
    },
    'resend_email': {
        'name': 'Resend Academic Dispatch',
        'category': 'Messaging',
        'description': 'Secondary email dispatch gateway for departmental digests and automated onboarding notices.',
        'env_var': 'RESEND_API_KEY',
        'db_override_allowed': True,
        'supports_expiration': True,
        'test_url': 'https://api.resend.com/domains',
        'auth_scheme': 'bearer',
        'extra_headers': {},
    },
    'huggingface_ai': {
        'name': 'Hugging Face Inference Hub',
        'category': 'AI & Research',
        'description': 'Verify authorized Hugging Face model access tokens for CSE AI & ML research sandbox tooling.',
        'env_var': 'HF_API_TOKEN',
        'db_override_allowed': True,
        'supports_expiration': True,
        'test_url': 'https://huggingface.co/api/whoami-v2',
        'auth_scheme': 'bearer',
        'extra_headers': {},
    },
    'turnstile_anti_spam': {
        'name': 'Cloudflare Turnstile Anti-Spam',
        'category': 'Security',
        'description': 'Environment-managed bot protection secret for public portal forms (read-only configuration).',
        'env_var': 'TURNSTILE_SECRET_KEY',
        'db_override_allowed': False,
        'supports_expiration': False,
        'test_url': None,
        'auth_scheme': 'none',
        'extra_headers': {},
    },
    'institutional_sso': {
        'name': 'Campus SSO Identity Federation',
        'category': 'Identity',
        'description': 'Environment-managed institutional OIDC client credential (strictly managed outside the database).',
        'env_var': 'CAMPUS_SSO_CLIENT_SECRET',
        'db_override_allowed': False,
        'supports_expiration': False,
        'test_url': None,
        'auth_scheme': 'none',
        'extra_headers': {},
    },
}


class IntegrationKeyPayload(BaseModel):
    api_key: str = Field(min_length=8, max_length=512)
    expires_at: Optional[str] = Field(default=None, max_length=30)
    note: str = Field(default='', max_length=300)


class IntegrationStatusPayload(BaseModel):
    enabled: bool


def _get_provider_or_404(provider_id: str) -> dict:
    p = PROVIDER_REGISTRY.get(provider_id)
    if not p:
        raise HTTPException(status_code=404, detail='Unknown or unapproved integration provider')
    return p


def _iso(val) -> str | None:
    return val.isoformat() if isinstance(val, datetime) else val


def _serialize_integration(provider_id: str, meta: dict, db_doc: dict | None) -> dict:
    env_secret = os.getenv(meta['env_var'], '').strip()
    has_env = bool(env_secret)

    if db_doc:
        source = 'database'
        enabled = bool(db_doc.get('enabled', True))
        masked_key = db_doc.get('masked_key', '••••••••')
        status = 'active' if enabled else 'disabled'
        expires_at = db_doc.get('expires_at')
        if expires_at and isinstance(expires_at, str) and enabled:
            try:
                if expires_at < datetime.now(timezone.utc).strftime('%Y-%m-%d'):
                    status = 'expired'
            except Exception:
                pass
    elif has_env:
        source = 'environment'
        enabled = True
        masked_key = mask_secret(env_secret)
        status = 'env_configured'
        expires_at = None
    else:
        source = 'unconfigured'
        enabled = False
        masked_key = ''
        status = 'unconfigured'
        expires_at = None

    return {
        'provider_id': provider_id,
        'name': meta['name'],
        'category': meta['category'],
        'description': meta['description'],
        'env_var_name': meta['env_var'],
        'db_override_allowed': meta['db_override_allowed'],
        'supports_expiration': meta['supports_expiration'],
        'supports_connection_test': bool(meta.get('test_url')),
        'config_source': source,
        'masked_key': masked_key,
        'enabled': enabled,
        'status': status,
        'expires_at': expires_at,
        'note': (db_doc or {}).get('note', ''),
        'version': (db_doc or {}).get('version', 0),
        'has_previous_version': bool((db_doc or {}).get('previous_encrypted_secret')),
        'previous_masked_key': (db_doc or {}).get('previous_masked_key', ''),
        'last_tested_at': _iso((db_doc or {}).get('last_tested_at')),
        'last_test_status': (db_doc or {}).get('last_test_status'),
        'last_test_message': (db_doc or {}).get('last_test_message', ''),
        'updated_at': _iso((db_doc or {}).get('updated_at')),
        'updated_by': (db_doc or {}).get('updated_by', 'Environment' if has_env else ''),
    }


def _resolve_active_secret(provider_id: str, meta: dict) -> tuple[str | None, str]:
    """Backend-only credential resolution. Never pass raw keys to frontend or logs."""
    db_doc = db.integration_keys.find_one({'provider_id': provider_id})
    if meta['db_override_allowed'] and db_doc:
        if not db_doc.get('enabled', True):
            raise HTTPException(status_code=409, detail='Integration is currently disabled')
        try:
            plain = decrypt_secret(db_doc['encrypted_secret'], provider_id)
            return plain, 'database'
        except EncryptionUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except SecretDecryptionError as exc:
            raise HTTPException(status_code=500, detail='Stored credential could not be verified') from exc

    env_val = os.getenv(meta['env_var'], '').strip()
    if env_val:
        return env_val, 'environment'
    return None, 'unconfigured'


@router.get('/admin/integrations')
def list_integrations(u=Depends(require_admin)):
    docs = {d['provider_id']: d for d in db.integration_keys.find()}
    return {
        'encryption_configured': is_encryption_configured(),
        'integrations': [
            _serialize_integration(pid, meta, docs.get(pid))
            for pid, meta in PROVIDER_REGISTRY.items()
        ],
    }


@router.put('/admin/integrations/{provider_id}')
def upsert_integration_key(
    provider_id: str,
    data: IntegrationKeyPayload,
    u=Depends(require_recent_reauth),
):
    meta = _get_provider_or_404(provider_id)
    if not meta['db_override_allowed']:
        raise HTTPException(
            status_code=403,
            detail=f'{meta["name"]} is environment-managed and read-only from the admin panel',
        )

    raw_secret = data.api_key.strip()
    if len(raw_secret) < 8:
        raise HTTPException(status_code=422, detail='API key must contain at least 8 characters')

    try:
        encrypted = encrypt_secret(raw_secret, provider_id)
    except EncryptionUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    masked = mask_secret(raw_secret)
    now = datetime.now(timezone.utc)
    existing = db.integration_keys.find_one({'provider_id': provider_id})

    update_fields: dict = {
        'provider_id': provider_id,
        'encrypted_secret': encrypted,
        'masked_key': masked,
        'enabled': True,
        'expires_at': data.expires_at or None,
        'note': data.note.strip(),
        'version': (existing.get('version', 0) + 1) if existing else 1,
        'updated_at': now,
        'updated_by': u['username'],
    }
    if existing and existing.get('encrypted_secret'):
        update_fields['previous_encrypted_secret'] = existing['encrypted_secret']
        update_fields['previous_masked_key'] = existing.get('masked_key', '')
        update_fields['previous_version'] = existing.get('version', 1)
        update_fields['previous_expires_at'] = existing.get('expires_at')

    db.integration_keys.update_one(
        {'provider_id': provider_id},
        {'$set': update_fields, '$setOnInsert': {'created_at': now}},
        upsert=True,
    )
    action = 'integration.rotate' if existing else 'integration.create'
    record_audit_log(db, u['username'], u['role'], action, provider_id, f'key={masked} v{update_fields["version"]}')
    saved = db.integration_keys.find_one({'provider_id': provider_id})
    return _serialize_integration(provider_id, meta, saved)


@router.post('/admin/integrations/{provider_id}/rotate')
def rotate_integration_key(
    provider_id: str,
    data: IntegrationKeyPayload,
    u=Depends(require_recent_reauth),
):
    return upsert_integration_key(provider_id, data, u)


@router.post('/admin/integrations/{provider_id}/rollback')
def rollback_integration_key(provider_id: str, u=Depends(require_recent_reauth)):
    meta = _get_provider_or_404(provider_id)
    if not meta['db_override_allowed']:
        raise HTTPException(status_code=403, detail='Environment-managed integration cannot be rolled back')
    if not is_encryption_configured():
        raise HTTPException(status_code=503, detail='Encryption unavailable: API_KEYS_MASTER_KEY not configured')

    doc = db.integration_keys.find_one({'provider_id': provider_id})
    if not doc or not doc.get('previous_encrypted_secret'):
        raise HTTPException(status_code=404, detail='No previous credential version available for rollback')

    # Verify previous encrypted secret decrypts cleanly before promoting it
    try:
        decrypt_secret(doc['previous_encrypted_secret'], provider_id)
    except Exception as exc:
        raise HTTPException(status_code=500, detail='Previous encrypted version failed integrity check') from exc

    now = datetime.now(timezone.utc)
    new_version = doc.get('version', 1) + 1
    db.integration_keys.update_one(
        {'provider_id': provider_id},
        {
            '$set': {
                'encrypted_secret': doc['previous_encrypted_secret'],
                'masked_key': doc.get('previous_masked_key', '••••••••'),
                'expires_at': doc.get('previous_expires_at'),
                'previous_encrypted_secret': doc['encrypted_secret'],
                'previous_masked_key': doc.get('masked_key', ''),
                'previous_expires_at': doc.get('expires_at'),
                'version': new_version,
                'updated_at': now,
                'updated_by': u['username'],
            }
        },
    )
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'integration.rollback',
        provider_id,
        f'Restored={doc.get("previous_masked_key", "")} (v{new_version})',
    )
    updated = db.integration_keys.find_one({'provider_id': provider_id})
    return _serialize_integration(provider_id, meta, updated)


@router.patch('/admin/integrations/{provider_id}/status')
def toggle_integration_status(
    provider_id: str,
    data: IntegrationStatusPayload,
    u=Depends(require_recent_reauth),
):
    meta = _get_provider_or_404(provider_id)
    if not meta['db_override_allowed']:
        raise HTTPException(status_code=403, detail='Environment-managed integration cannot be toggled here')

    doc = db.integration_keys.find_one_and_update(
        {'provider_id': provider_id},
        {'$set': {'enabled': data.enabled, 'updated_at': datetime.now(timezone.utc), 'updated_by': u['username']}},
        return_document=True,
    )
    if not doc:
        raise HTTPException(status_code=404, detail='No database-managed credential exists for this integration')
    record_audit_log(db, u['username'], u['role'], 'integration.status', provider_id, f'enabled={data.enabled}')
    return _serialize_integration(provider_id, meta, doc)


@router.delete('/admin/integrations/{provider_id}')
def delete_integration_key(provider_id: str, u=Depends(require_recent_reauth)):
    meta = _get_provider_or_404(provider_id)
    if not meta['db_override_allowed']:
        raise HTTPException(status_code=403, detail='Environment-managed integration cannot be deleted')
    res = db.integration_keys.delete_one({'provider_id': provider_id})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail='No database-managed key found to delete')
    record_audit_log(db, u['username'], u['role'], 'integration.delete', provider_id)
    return _serialize_integration(provider_id, meta, None)


@router.post('/admin/integrations/{provider_id}/test')
def test_integration_connection(provider_id: str, u=Depends(require_admin)):
    """Test connectivity strictly against allowlisted provider endpoint with SSRF protection."""
    meta = _get_provider_or_404(provider_id)
    test_url = meta.get('test_url')
    if not test_url:
        raise HTTPException(status_code=400, detail='This provider is configured offline and has no remote test endpoint')

    secret, source = _resolve_active_secret(provider_id, meta)
    if not secret:
        raise HTTPException(status_code=422, detail='No active API key configured for this integration')

    headers = dict(meta.get('extra_headers') or {})
    if meta.get('auth_scheme') == 'bearer':
        headers['Authorization'] = f'Bearer {secret}'

    now = datetime.now(timezone.utc)
    test_status = 'failed'
    message = ''
    http_code = None

    try:
        with httpx.Client(timeout=5.0, follow_redirects=False) as http:
            resp = http.get(test_url, headers=headers)
            http_code = resp.status_code
            if 200 <= resp.status_code < 300:
                test_status = 'success'
                message = f'Connected cleanly via {source} credential (HTTP {resp.status_code}).'
            else:
                message = f'Provider rejected credential or endpoint returned HTTP {resp.status_code}.'
    except httpx.TimeoutException:
        message = 'Provider endpoint timed out after 5 seconds.'
    except Exception:
        message = 'Network request failed while contacting allowlisted provider endpoint.'

    db.integration_keys.update_one(
        {'provider_id': provider_id},
        {
            '$set': {
                'last_tested_at': now,
                'last_test_status': test_status,
                'last_test_message': message,
            }
        },
        upsert=False,
    )
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'integration.test',
        provider_id,
        f'status={test_status} source={source} code={http_code}',
    )
    updated = db.integration_keys.find_one({'provider_id': provider_id})
    return {
        'ok': test_status == 'success',
        'status': test_status,
        'message': message,
        'integration': _serialize_integration(provider_id, meta, updated),
    }


@router.get('/admin/integrations/audit')
def integration_audit_logs(u=Depends(require_admin)):
    rows = list(
        db.audit_logs.find(
            {'action': {'$regex': '^integration\\.|^auth\\.reauthenticate'}},
            {'_id': 0},
        )
        .sort('created_at', -1)
        .limit(40)
    )
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows


class AdminTestEmailPayload(BaseModel):
    recipient: str = Field(min_length=5, max_length=150)


@router.get('/admin/integrations/email/status')
def admin_email_status(u=Depends(require_admin)):
    from app.security.email_service import get_email_provider_status

    return get_email_provider_status()


@router.post('/admin/integrations/email/test')
def admin_send_test_email(data: AdminTestEmailPayload, u=Depends(require_admin)):
    from app.security.email_service import send_transactional_email

    res = send_transactional_email(
        data.recipient.strip(),
        'CSE-PORTAL Admin Test Delivery',
        'This confirms your configured transactional email provider is active and able to dispatch verification codes.',
    )
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'integration.email_test',
        data.recipient.strip().lower(),
        f'sent={res.sent} provider={res.provider}',
    )
    if not res.configured:
        raise HTTPException(status_code=503, detail=res.detail)
    if not res.sent:
        raise HTTPException(status_code=502, detail=res.detail)
    return {
        'ok': True,
        'provider': res.provider,
        'source': res.source,
        'from_address': res.from_address,
        'message': res.detail,
    }
