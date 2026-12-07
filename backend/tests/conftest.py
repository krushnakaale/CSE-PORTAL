import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

import pytest


TEST_DATABASE = f'cse_portal_pytest_{uuid4().hex}'
TEST_URI = 'mongodb://127.0.0.1:27017'


def pytest_configure(config):
    if 'app.database.mongo' in sys.modules:
        raise pytest.UsageError('Start pytest in a fresh process before importing the portal.')
    storage = TemporaryDirectory(prefix='cse-portal-pytest-')
    config.add_cleanup(storage.cleanup)
    os.environ.update(
        MONGODB_URI=TEST_URI,
        MONGODB_DATABASE=TEST_DATABASE,
        PORTAL_STORAGE_DIR=str(Path(storage.name).resolve()),
        APP_ORIGIN='http://127.0.0.1:5173',
        COOKIE_SECURE='false',
        REQUIRE_PRIVILEGED_MFA='false',
        PYTHON_DOTENV_DISABLED='1',
        API_KEYS_MASTER_KEY='test-only-master-encryption-key-for-isolated-fixtures',
    )


@pytest.fixture(scope='module', autouse=True)
def isolated_database():
    from app.core.config import MONGODB_URI
    from app.database.mongo import client, db

    if db.name != TEST_DATABASE or MONGODB_URI != TEST_URI:
        pytest.fail('Refusing to run tests outside the isolated local MongoDB database.')
    try:
        yield
    finally:
        client.drop_database(TEST_DATABASE)
