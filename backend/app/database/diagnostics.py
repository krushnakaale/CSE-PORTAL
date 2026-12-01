"""Sanitized environment and MongoDB connectivity diagnostics."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from dotenv import dotenv_values
from pymongo.errors import ConfigurationError, OperationFailure, PyMongoError, ServerSelectionTimeoutError

from app.core.config import BACKEND_DIR, COOKIE_SECURE, MONGODB_DATABASE, MONGODB_URI
from app.database.mongo import client, db


def get_env_warnings() -> list[str]:
    """Inspect backend/.env keys and runtime flags without exposing secrets."""
    warnings: list[str] = []
    env_file = BACKEND_DIR / '.env'
    file_vals = dotenv_values(env_file) if env_file.is_file() else {}

    has_mongo_uri = bool((os.getenv('MONGODB_URI') or file_vals.get('MONGODB_URI') or '').strip())
    legacy_db_url = (os.getenv('DATABASE_URL') or file_vals.get('DATABASE_URL') or '').strip()
    if not has_mongo_uri:
        warnings.append(
            'MONGODB_URI is unset; using default local fallback mongodb://127.0.0.1:27017.'
        )
    if legacy_db_url and not legacy_db_url.startswith(('mongodb://', 'mongodb+srv://')):
        warnings.append(
            'Legacy non-MongoDB DATABASE_URL key detected in backend/.env; MongoDB uses MONGODB_URI.'
        )

    master_key = (os.getenv('API_KEYS_MASTER_KEY') or '').strip()
    if len(master_key) < 32:
        warnings.append(
            'API_KEYS_MASTER_KEY missing or shorter than 32 chars; encrypted vault/MFA secrets will refuse writes.'
        )

    parsed = urlparse(MONGODB_URI)
    if COOKIE_SECURE and parsed.hostname in {'127.0.0.1', 'localhost', None}:
        warnings.append('COOKIE_SECURE=true with local MongoDB; ensure HTTPS origin or set false for local HTTP.')

    return warnings


def diagnose_database() -> dict[str, Any]:
    """Check MongoDB health and classify failure causes without exposing credentials."""
    parsed = urlparse(MONGODB_URI)
    scheme = parsed.scheme or 'mongodb'
    host = parsed.hostname or '127.0.0.1'
    is_atlas = scheme == 'mongodb+srv' or host not in {'127.0.0.1', 'localhost', '::1'}
    env_warnings = get_env_warnings()

    try:
        client.admin.command('ping')
        schema = db.schema_versions.find_one({'_id': 'current'}, {'_id': 0}) or {}
        return {
            'ok': True,
            'database': 'connected',
            'engine': 'mongodb',
            'target': 'atlas' if is_atlas else 'local',
            'host': host,
            'database_name': MONGODB_DATABASE,
            'schema_version': schema.get('version', '2.0.0'),
            'env_warnings': env_warnings,
        }
    except OperationFailure as exc:
        code = getattr(exc, 'code', None)
        msg = str(exc).lower()
        if code in {18, 8000} or 'auth' in msg:
            category = 'invalid_credentials'
            detail = 'MongoDB authentication failed. Verify MONGODB_URI database username/password.'
        elif code == 13 or 'not authorized' in msg or 'unauthorized' in msg:
            category = 'insufficient_permissions'
            detail = f'MongoDB user lacks required read/write permissions on database "{MONGODB_DATABASE}".'
        else:
            category = 'database_operation_error'
            detail = f'MongoDB command rejected (code={code}).'
        return {
            'ok': False,
            'database': 'unavailable',
            'category': category,
            'target': 'atlas' if is_atlas else 'local',
            'host': host,
            'detail': detail,
            'env_warnings': env_warnings,
        }
    except ConfigurationError as exc:
        msg = str(exc).lower()
        category = 'dns_error' if ('dns' in msg or 'srv' in msg or 'resolv' in msg) else 'configuration_error'
        detail = 'MongoDB DNS SRV lookup or connection URI configuration error. Check MONGODB_URI syntax and DNS.'
        return {
            'ok': False,
            'database': 'unavailable',
            'category': category,
            'target': 'atlas' if is_atlas else 'local',
            'host': host,
            'detail': detail,
            'env_warnings': env_warnings,
        }
    except ServerSelectionTimeoutError:
        detail = (
            'Unable to reach MongoDB server (connection refused/timed out). '
            + ('Verify Atlas Network Access IP allowlist and outbound TLS/network.' if is_atlas else 'Ensure the local MongoDB Windows service is running.')
        )
        return {
            'ok': False,
            'database': 'unavailable',
            'category': 'network_unreachable',
            'target': 'atlas' if is_atlas else 'local',
            'host': host,
            'detail': detail,
            'env_warnings': env_warnings,
        }
    except PyMongoError:
        return {
            'ok': False,
            'database': 'unavailable',
            'category': 'database_error',
            'target': 'atlas' if is_atlas else 'local',
            'host': host,
            'detail': 'MongoDB client encountered a connection error.',
            'env_warnings': env_warnings,
        }
