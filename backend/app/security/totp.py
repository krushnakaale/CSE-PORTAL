"""RFC 6238 TOTP MFA and hashed single-use recovery code helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import datetime, timezone
from urllib.parse import quote

from app.security.crypto import decrypt_secret, encrypt_secret

TOTP_PERIOD_SECONDS = 30
TOTP_DIGITS = 6


def generate_totp_secret() -> str:
    """Generate a random 160-bit Base32 TOTP secret (unpadded)."""
    return base64.b32encode(secrets.token_bytes(20)).decode('ascii').rstrip('=')


def _decode_base32(secret: str) -> bytes:
    cleaned = ''.join(ch for ch in secret.strip().upper() if ch.isalnum())
    pad = (-len(cleaned)) % 8
    return base64.b32decode(cleaned + ('=' * pad), casefold=True)


def hotp_code(secret: str, counter: int, digits: int = TOTP_DIGITS) -> str:
    key = _decode_base32(secret)
    msg = struct.pack('>Q', counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code_int = struct.unpack('>I', digest[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10**digits)).zfill(digits)


def verify_totp_code(secret: str, code: str, window: int = 1, now_ts: int | None = None) -> bool:
    normalized = ''.join(ch for ch in (code or '').strip() if ch.isdigit())
    if len(normalized) != TOTP_DIGITS:
        return False
    ts = int(time.time() if now_ts is None else now_ts)
    step = ts // TOTP_PERIOD_SECONDS
    for delta in range(-window, window + 1):
        expected = hotp_code(secret, step + delta)
        if hmac.compare_digest(expected, normalized):
            return True
    return False


def build_otpauth_uri(secret: str, account_label: str, issuer: str = 'TGPCET-CSE-Portal') -> str:
    label = quote(f'{issuer}:{account_label}')
    iss = quote(issuer)
    return f'otpauth://totp/{label}?secret={secret}&issuer={iss}&algorithm=SHA1&digits={TOTP_DIGITS}&period={TOTP_PERIOD_SECONDS}'


def format_secret_for_manual_entry(secret: str) -> str:
    return ' '.join(secret[i : i + 4] for i in range(0, len(secret), 4))


def encrypt_mfa_secret(secret: str, username: str) -> str:
    return encrypt_secret(secret, f'mfa:{username}')


def decrypt_mfa_secret(token: str, username: str) -> str:
    return decrypt_secret(token, f'mfa:{username}')


def generate_recovery_codes(count: int = 8) -> list[str]:
    codes: list[str] = []
    alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    for _ in range(count):
        part1 = ''.join(secrets.choice(alphabet) for _ in range(4))
        part2 = ''.join(secrets.choice(alphabet) for _ in range(4))
        codes.append(f'{part1}-{part2}')
    return codes


def hash_recovery_code(code: str, username: str) -> str:
    norm = ''.join(ch for ch in code.strip().upper() if ch.isalnum())
    return hashlib.sha256(f'{username}:{norm}'.encode('utf-8')).hexdigest()


def verify_and_consume_recovery_code(db, user_id, username: str, code: str) -> bool:
    code_hash = hash_recovery_code(code, username)
    res = db.mfa_recovery_codes.find_one_and_update(
        {'user_id': user_id, 'code_hash': code_hash, 'used': False},
        {'$set': {'used': True, 'used_at': datetime.now(timezone.utc)}},
    )
    return bool(res)
