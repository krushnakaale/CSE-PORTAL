from fastapi import APIRouter
from app.database.mongo import client, db

router = APIRouter(tags=['Health'])


@router.get('/health')
def health():
    client.admin.command('ping')
    schema = db.schema_versions.find_one({'_id': 'current'}, {'_id': 0}) or {}
    return {
        'database': 'connected',
        'engine': 'mongodb',
        'schema_version': schema.get('version', '2.0.0'),
    }
