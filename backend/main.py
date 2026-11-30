"""Compatibility entrypoint for Uvicorn, setup_db.py, and seed scripts."""
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app  # noqa: E402, F401
from app.database.mongo import client, db, init_db  # noqa: E402, F401
from app.security.auth import ph  # noqa: E402, F401
