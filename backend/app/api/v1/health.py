from fastapi import APIRouter, Response
from app.database.diagnostics import diagnose_database

router = APIRouter(tags=['Health'])


@router.get('/health')
def health(response: Response):
    diag = diagnose_database()
    if not diag['ok']:
        response.status_code = 503
        return {
            'database': 'unavailable',
            'engine': 'mongodb',
            'category': diag['category'],
            'target': diag['target'],
            'detail': diag['detail'],
            'env_warnings': diag['env_warnings'],
        }
    return {
        'database': 'connected',
        'engine': 'mongodb',
        'target': diag['target'],
        'schema_version': diag['schema_version'],
        'env_warnings': diag['env_warnings'],
    }
