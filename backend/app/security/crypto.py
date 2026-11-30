import base64
import os
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


class EncryptionUnavailableError(RuntimeError):
    """Raised when the master encryption key is missing or invalid."""


class SecretDecryptionError(RuntimeError):
    """Raised when ciphertext fails authenticated decryption."""


def _derive_key() -> bytes:
    raw_master = os.getenv('API_KEYS_MASTER_KEY', '').strip()
    if len(raw_master) < 32:
        raise EncryptionUnavailableError(
            'Integration encryption unavailable: API_KEYS_MASTER_KEY must be set (32+ chars).'
        )
    hkdf = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b'cse-portal-integration-secrets-v1',
        info=b'aes-256-gcm-credential-wrapping',
    )
    return hkdf.derive(raw_master.encode('utf-8'))


def is_encryption_configured() -> bool:
    return len(os.getenv('API_KEYS_MASTER_KEY', '').strip()) >= 32


def encrypt_secret(plaintext: str, aad: str) -> str:
    if not plaintext:
        raise ValueError('Secret value cannot be empty')
    key = _derive_key()
    nonce = os.urandom(12)
    ct = AESGCM(key).encrypt(nonce, plaintext.encode('utf-8'), aad.encode('utf-8'))
    return 'v1:' + base64.urlsafe_b64encode(nonce + ct).decode('ascii')


def decrypt_secret(token: str, aad: str) -> str:
    if not token or not token.startswith('v1:'):
        raise SecretDecryptionError('Unsupported encrypted secret envelope')
    key = _derive_key()
    try:
        raw = base64.urlsafe_b64decode(token[3:].encode('ascii'))
        if len(raw) < 28:
            raise ValueError('Envelope too short')
        nonce, ct = raw[:12], raw[12:]
        plain = AESGCM(key).decrypt(nonce, ct, aad.encode('utf-8'))
        return plain.decode('utf-8')
    except EncryptionUnavailableError:
        raise
    except Exception as exc:
        raise SecretDecryptionError('Failed to verify and decrypt credential') from exc


def mask_secret(value: str | None) -> str:
    if not value:
        return ''
    s = value.strip()
    if len(s) <= 4:
        return '•' * len(s)
    if len(s) <= 10:
        return f"{'•' * (len(s) - 2)}{s[-2:]}"
    return f'{s[:4]}••••••••{s[-4:]}'
