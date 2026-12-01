"""Sanitized preflight validation for dependencies, .env keys, and MongoDB readiness."""

from __future__ import annotations

import importlib
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

REQUIRED_MODULES = [
    'fastapi',
    'uvicorn',
    'pymongo',
    'argon2',
    'cryptography',
    'pydantic',
    'dotenv',
    'httpx',
]


def main() -> int:
    missing = []
    for mod in REQUIRED_MODULES:
        try:
            importlib.import_module(mod)
        except Exception:
            missing.append(mod)
    if missing:
        print(f'[ERROR] Missing required Python packages in .venv: {", ".join(missing)}')
        print('Run: backend\\.venv\\Scripts\\python.exe -m pip install -r backend\\requirements.txt')
        return 1

    from app.database.diagnostics import diagnose_database  # noqa: E402
    from app.database.mongo import db, init_db  # noqa: E402

    diag = diagnose_database()
    for w in diag.get('env_warnings', []):
        print(f'[WARN]  {w}')

    if not diag['ok']:
        print(f'[ERROR] MongoDB preflight failed ({diag["category"]}): {diag["detail"]}')
        return 2

    init_db()
    user_count = db.users.count_documents({})
    print(f'[OK]    MongoDB ready (target={diag["target"]}, host={diag["host"]}, users={user_count}, schema={diag["schema_version"]})')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
