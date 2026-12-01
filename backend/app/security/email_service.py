"""Transactional email dispatcher reading runtime DB settings, API Key Vault, or env config.

Supports Gmail SMTP, custom SMTP, Resend API, and SendGrid API cleanly.
Never fakes email delivery or logs secrets/OTPs.
"""

from __future__ import annotations

import os
import smtplib
from dataclasses import dataclass
from email.message import EmailMessage

import httpx

from app.core.runtime_config import get_runtime_settings, resolve_smtp_password, validate_smtp_host_ssrf
from app.database.mongo import db
from app.security.crypto import EncryptionUnavailableError, SecretDecryptionError, decrypt_secret


@dataclass
class EmailDeliveryResult:
    sent: bool
    configured: bool
    provider: str | None
    detail: str
    source: str | None = None
    from_address: str | None = None


def _extract_gateway_error(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        if isinstance(data, dict):
            if isinstance(data.get('message'), str):
                return data['message'][:180]
            if isinstance(data.get('errors'), list) and data['errors']:
                first = data['errors'][0]
                if isinstance(first, dict) and first.get('message'):
                    return str(first['message'])[:180]
    except Exception:
        pass
    return f'HTTP {resp.status_code}'


def _resolve_api_key_provider(pid: str, env_name: str) -> tuple[str | None, dict]:
    doc = db.integration_keys.find_one({'provider_id': pid})
    if doc and doc.get('enabled', True) and doc.get('encrypted_secret'):
        try:
            key = decrypt_secret(doc['encrypted_secret'], pid)
            if key:
                return pid, {'api_key': key, 'source': 'database'}
        except EncryptionUnavailableError:
            return pid, {'error': 'Integration encryption unavailable: API_KEYS_MASTER_KEY is missing or invalid.', 'source': 'database'}
        except SecretDecryptionError:
            return pid, {'error': f'Stored {pid} API key could not be decrypted. Re-save key in Settings.', 'source': 'database'}
    env_key = os.getenv(env_name, '').strip()
    if env_key:
        return pid, {'api_key': env_key, 'source': 'environment'}
    return None, {}


def _resolve_smtp_config(settings: dict) -> tuple[str | None, dict]:
    selected = settings.get('email_provider', 'auto')
    if selected == 'gmail_smtp':
        host = 'smtp.gmail.com'
    else:
        host = (settings.get('smtp_host') or os.getenv('SMTP_HOST', '')).strip()
    if not host:
        return None, {}

    try:
        host = validate_smtp_host_ssrf(host)
    except ValueError as exc:
        return 'smtp', {'error': str(exc), 'source': 'database' if settings.get('smtp_host') else 'environment'}

    port = int(settings.get('smtp_port') or os.getenv('SMTP_PORT', '587'))
    security = (settings.get('smtp_security') or ('ssl' if port == 465 else 'starttls')).lower()
    user = (settings.get('smtp_username') or os.getenv('SMTP_USER', '')).strip()
    pw, pw_source, pw_err = resolve_smtp_password(settings)
    if pw_err:
        return 'smtp', {'error': pw_err, 'source': pw_source}

    return 'smtp', {
        'host': host,
        'port': port,
        'security': security,
        'user': user,
        'password': pw or '',
        'source': pw_source or ('database' if settings.get('version', 0) > 0 else 'environment'),
    }


def _resolve_email_provider() -> tuple[str | None, dict]:
    settings = get_runtime_settings()
    selected = settings.get('email_provider', 'auto')

    if selected == 'disabled':
        return None, {'disabled': True}

    if selected in {'gmail_smtp', 'custom_smtp'}:
        p, cfg = _resolve_smtp_config(settings)
        return p, cfg

    if selected in {'resend_email', 'sendgrid_email'}:
        env_var = 'RESEND_API_KEY' if selected == 'resend_email' else 'SENDGRID_API_KEY'
        return _resolve_api_key_provider(selected, env_var)

    # Auto resolution: explicit DB SMTP host -> API Key Vault/env Resend -> SendGrid -> env SMTP
    if settings.get('smtp_host'):
        p, cfg = _resolve_smtp_config(settings)
        if p:
            return p, cfg

    for pid, env_name in (('resend_email', 'RESEND_API_KEY'), ('sendgrid_email', 'SENDGRID_API_KEY')):
        p, cfg = _resolve_api_key_provider(pid, env_name)
        if p:
            return p, cfg

    return _resolve_smtp_config(settings)


def get_email_provider_status() -> dict:
    settings = get_runtime_settings()
    provider, cfg = _resolve_email_provider()
    from_addr = (settings.get('from_address') or os.getenv('EMAIL_FROM') or os.getenv('SMTP_FROM') or '').strip()
    if cfg.get('disabled'):
        return {
            'configured': False,
            'provider': 'disabled',
            'source': 'database',
            'from_address': from_addr or None,
            'error': 'Email delivery is explicitly disabled in Admin System Settings.',
        }
    if provider and cfg.get('error'):
        return {
            'configured': False,
            'provider': provider,
            'source': cfg.get('source'),
            'from_address': from_addr or None,
            'error': cfg['error'],
        }
    return {
        'configured': provider is not None,
        'provider': provider,
        'source': cfg.get('source'),
        'from_address': from_addr if provider else None,
        'error': None,
    }


def _open_smtp_and_send(cfg: dict, msg: EmailMessage | None = None) -> None:
    if cfg['security'] == 'ssl' or cfg['port'] == 465:
        with smtplib.SMTP_SSL(cfg['host'], cfg['port'], timeout=12) as server:
            if cfg['user'] and cfg['password']:
                server.login(cfg['user'], cfg['password'])
            else:
                server.noop()
            if msg is not None:
                server.send_message(msg)
    else:
        with smtplib.SMTP(cfg['host'], cfg['port'], timeout=12) as server:
            server.ehlo()
            if cfg['security'] == 'starttls':
                server.starttls()
                server.ehlo()
            if cfg['user'] and cfg['password']:
                server.login(cfg['user'], cfg['password'])
            if msg is not None:
                server.send_message(msg)


def test_email_provider_connection() -> EmailDeliveryResult:
    """Verify credentials & connection against approved SMTP or Resend/SendGrid provider without sending mail."""
    settings = get_runtime_settings()
    provider, cfg = _resolve_email_provider()
    from_addr = (settings.get('from_address') or '').strip()

    if not provider or cfg.get('disabled'):
        return EmailDeliveryResult(False, False, None, 'Email delivery is unconfigured or disabled.')
    if cfg.get('error'):
        return EmailDeliveryResult(False, False, provider, cfg['error'], cfg.get('source'), from_addr)

    try:
        if provider == 'resend_email':
            resp = httpx.get('https://api.resend.com/domains', headers={'Authorization': f'Bearer {cfg["api_key"]}'}, timeout=8.0)
            if 200 <= resp.status_code < 300:
                return EmailDeliveryResult(True, True, provider, f'Resend credentials verified via {cfg["source"]}.', cfg['source'], from_addr)
            return EmailDeliveryResult(False, True, provider, f'Resend verification returned {_extract_gateway_error(resp)}.', cfg['source'], from_addr)

        if provider == 'sendgrid_email':
            resp = httpx.get('https://api.sendgrid.com/v3/scopes', headers={'Authorization': f'Bearer {cfg["api_key"]}'}, timeout=8.0)
            if 200 <= resp.status_code < 300:
                return EmailDeliveryResult(True, True, provider, f'SendGrid credentials verified via {cfg["source"]}.', cfg['source'], from_addr)
            return EmailDeliveryResult(False, True, provider, f'SendGrid verification returned {_extract_gateway_error(resp)}.', cfg['source'], from_addr)

        _open_smtp_and_send(cfg, msg=None)
        return EmailDeliveryResult(
            True,
            True,
            'smtp',
            f'SMTP handshake & authentication succeeded ({cfg["host"]}:{cfg["port"]} via {cfg["security"]}).',
            cfg.get('source'),
            from_addr,
        )
    except smtplib.SMTPAuthenticationError:
        return EmailDeliveryResult(False, True, 'smtp', 'SMTP login failed. For Gmail, use an App Password with 2-Step Verification.', cfg.get('source'), from_addr)
    except Exception as exc:
        return EmailDeliveryResult(False, True, provider, f'Connection failed ({type(exc).__name__}).', cfg.get('source'), from_addr)


def send_transactional_email(to_email: str, subject: str, text_body: str, html_body: str = '') -> EmailDeliveryResult:
    recipient = (to_email or '').strip()
    if not recipient or '@' not in recipient:
        return EmailDeliveryResult(False, False, None, 'Valid recipient email address required.')

    settings = get_runtime_settings()
    from_addr = (settings.get('from_address') or os.getenv('EMAIL_FROM') or os.getenv('SMTP_FROM') or 'noreply@cse-portal.example.com').strip()
    reply_to = (settings.get('reply_to_address') or '').strip()

    provider, cfg = _resolve_email_provider()
    if not provider or cfg.get('disabled'):
        return EmailDeliveryResult(
            sent=False,
            configured=False,
            provider=None,
            detail='Transactional email provider is not configured on this server.',
        )
    if cfg.get('error'):
        return EmailDeliveryResult(
            sent=False,
            configured=False,
            provider=provider,
            source=cfg.get('source'),
            from_address=from_addr,
            detail=cfg['error'],
        )

    try:
        if provider == 'resend_email':
            payload = {
                'from': from_addr,
                'to': [recipient],
                'subject': subject,
                'text': text_body,
            }
            if reply_to:
                payload['reply_to'] = reply_to
            if html_body:
                payload['html'] = html_body
            resp = httpx.post(
                'https://api.resend.com/emails',
                headers={'Authorization': f'Bearer {cfg["api_key"]}'},
                json=payload,
                timeout=10.0,
            )
            if 200 <= resp.status_code < 300:
                return EmailDeliveryResult(True, True, 'resend_email', 'Delivered via Resend', cfg.get('source'), from_addr)
            return EmailDeliveryResult(
                False,
                True,
                'resend_email',
                f'Resend rejected delivery ({_extract_gateway_error(resp)}). Verify sender domain & from_address.',
                cfg.get('source'),
                from_addr,
            )

        if provider == 'sendgrid_email':
            content = [{'type': 'text/plain', 'value': text_body}]
            if html_body:
                content.append({'type': 'text/html', 'value': html_body})
            payload = {
                'personalizations': [{'to': [{'email': recipient}]}],
                'from': {'email': from_addr},
                'subject': subject,
                'content': content,
            }
            if reply_to:
                payload['reply_to'] = {'email': reply_to}
            resp = httpx.post(
                'https://api.sendgrid.com/v3/mail/send',
                headers={'Authorization': f'Bearer {cfg["api_key"]}'},
                json=payload,
                timeout=10.0,
            )
            if 200 <= resp.status_code < 300:
                return EmailDeliveryResult(True, True, 'sendgrid_email', 'Delivered via SendGrid', cfg.get('source'), from_addr)
            return EmailDeliveryResult(
                False,
                True,
                'sendgrid_email',
                f'SendGrid rejected delivery ({_extract_gateway_error(resp)}). Verify Single Sender / from_address.',
                cfg.get('source'),
                from_addr,
            )

        msg = EmailMessage()
        msg['Subject'] = subject
        msg['From'] = from_addr
        msg['To'] = recipient
        if reply_to:
            msg['Reply-To'] = reply_to
        msg.set_content(text_body)
        if html_body:
            msg.add_alternative(html_body, subtype='html')

        _open_smtp_and_send(cfg, msg=msg)
        return EmailDeliveryResult(True, True, 'smtp', f'Delivered via SMTP ({cfg["host"]})', cfg.get('source'), from_addr)
    except smtplib.SMTPAuthenticationError:
        return EmailDeliveryResult(False, True, 'smtp', 'SMTP authentication failed. Check username or Gmail App Password.', cfg.get('source'), from_addr)
    except Exception as exc:
        return EmailDeliveryResult(False, True, provider, f'Email transport error: {type(exc).__name__}', cfg.get('source'), from_addr)
