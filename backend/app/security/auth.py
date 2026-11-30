import hashlib
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Deque, Dict
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import HTTPException
from app.core.config import ALLOWED_UPLOAD_EXTENSIONS, ALLOWED_UPLOAD_MIMES

ph = PasswordHasher()


def digest_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def hash_password(plain: str) -> str:
    return ph.hash(plain)


def verify_password(hashed: str, plain: str) -> bool:
    try:
        return bool(ph.verify(hashed, plain))
    except VerificationError:
        return False


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


class LoginRateLimiter:
    """Sliding-window rate limiter to mitigate brute-force login attempts."""

    def __init__(self, max_attempts: int = 8, window_seconds: int = 60):
        self.max_attempts = max_attempts
        self.window_seconds = window_seconds
        self._failures: Dict[str, Deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> Deque[float]:
        q = self._failures[key]
        cutoff = now - self.window_seconds
        while q and q[0] < cutoff:
            q.popleft()
        return q

    def check(self, key: str) -> None:
        now = time.monotonic()
        q = self._prune(key, now)
        if len(q) >= self.max_attempts:
            raise HTTPException(
                status_code=429,
                detail='Too many failed login attempts. Please wait a minute and try again.',
                headers={'Retry-After': str(self.window_seconds)},
            )

    def record_failure(self, key: str) -> None:
        now = time.monotonic()
        q = self._prune(key, now)
        q.append(now)

    def reset(self, key: str) -> None:
        self._failures.pop(key, None)


login_limiter = LoginRateLimiter()


def validate_upload_metadata(filename: str, content_type: str | None) -> str:
    ext = Path(filename or '').suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(
            status_code=422,
            detail=f'Unsupported file extension "{ext or "none"}". Allowed: {", ".join(sorted(ALLOWED_UPLOAD_EXTENSIONS))}',
        )
    mime = (content_type or '').split(';')[0].strip().lower()
    if mime and mime not in ALLOWED_UPLOAD_MIMES and mime != 'application/octet-stream':
        raise HTTPException(status_code=422, detail=f'Unsupported file MIME type: {mime}')
    return ext


def validate_file_magic(ext: str, content: bytes) -> None:
    """Basic signature verification to prevent extension spoofing."""
    if ext == '.pdf' and not content.startswith(b'%PDF-'):
        raise HTTPException(status_code=422, detail='Invalid PDF file signature')
    if ext == '.png' and not content.startswith(b'\x89PNG\r\n\x1a\n'):
        raise HTTPException(status_code=422, detail='Invalid PNG file signature')
    if ext in ('.jpg', '.jpeg') and not content.startswith(b'\xff\xd8\xff'):
        raise HTTPException(status_code=422, detail='Invalid JPEG file signature')
    if ext == '.webp' and (len(content) < 12 or content[:4] != b'RIFF' or content[8:12] != b'WEBP'):
        raise HTTPException(status_code=422, detail='Invalid WebP file signature')
    if ext == '.svg':
        head = content[:2048].decode('utf-8', errors='ignore').lower()
        if '<svg' not in head:
            raise HTTPException(status_code=422, detail='Invalid SVG markup')
        if '<script' in head or 'onload=' in head or 'onerror=' in head:
            raise HTTPException(status_code=422, detail='Unsafe script content in SVG is rejected')


def safe_resolve_in_dir(base_dir: Path, filename: str) -> Path:
    if not filename or '/' in filename or '\\' in filename or '..' in filename:
        raise HTTPException(status_code=400, detail='Invalid filename')
    base = base_dir.resolve()
    target = (base / filename).resolve()
    try:
        target.relative_to(base)
    except ValueError as exc:
        raise HTTPException(status_code=403, detail='Access denied') from exc
    return target


def record_audit_log(
    db,
    actor: str,
    role: str,
    action: str,
    target: str,
    details: str = '',
) -> None:
    try:
        db.audit_logs.insert_one(
            {
                'actor': actor,
                'role': role,
                'action': action,
                'target': target,
                'details': details[:500],
                'created_at': datetime.now(timezone.utc),
            }
        )
    except Exception:
        # Audit persistence should never crash the primary business operation
        pass
