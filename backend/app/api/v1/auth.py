import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from app.core.config import COOKIE_SECURE, SESSION_TTL_HOURS
from app.database.mongo import db
from app.dependencies.auth import get_current_user, serialize_user
from app.schemas.auth import (
    Credentials,
    PasswordChangeRequest,
    ReauthRequest,
    UserPreferencesUpdate,
)
from app.security.auth import (
    digest_token,
    hash_password,
    login_limiter,
    new_session_token,
    record_audit_log,
    verify_password,
)

router = APIRouter(tags=['Authentication'])


def _client_key(request: Request, username: str) -> str:
    ip = request.client.host if request.client else 'unknown'
    return f'{ip}:{username.strip().lower()}'


@router.post('/login')
def login(data: Credentials, request: Request, response: Response):
    uname = data.username.strip()
    rate_key = _client_key(request, uname)
    login_limiter.check(rate_key)

    u = db.users.find_one({'username': uname})
    valid = bool(u and verify_password(u['password'], data.password))
    if not valid:
        login_limiter.record_failure(rate_key)
        raise HTTPException(status_code=401, detail='Invalid credentials')

    if u.get('active', True) is False:
        raise HTTPException(status_code=403, detail='Account has been deactivated by administrator')

    login_limiter.reset(rate_key)
    token = new_session_token()
    now = datetime.now(timezone.utc)
    ua = (request.headers.get('user-agent') or 'Unknown client')[:160]
    ip = request.client.host if request.client else 'unknown'
    db.sessions.insert_one(
        {
            '_id': digest_token(token),
            'session_id': uuid.uuid4().hex[:16],
            'user_id': u['_id'],
            'user_agent': ua,
            'ip_address': ip,
            'created_at': now,
            'expires': now + timedelta(hours=SESSION_TTL_HOURS),
        }
    )
    response.set_cookie(
        'session',
        token,
        httponly=True,
        samesite='strict',
        secure=COOKIE_SECURE,
        max_age=SESSION_TTL_HOURS * 3600,
    )
    record_audit_log(db, uname, u['role'], 'auth.login', uname, f'IP={ip}')
    return serialize_user(u)


@router.post('/auth/reauthenticate')
def reauthenticate(data: ReauthRequest, request: Request, u=Depends(get_current_user)):
    """Verify current user's password to unlock sensitive operations for 10 minutes."""
    if not verify_password(u['password'], data.password):
        raise HTTPException(status_code=401, detail='Password confirmation failed')
    session_doc = getattr(request.state, 'session_doc', None)
    if not session_doc:
        raise HTTPException(status_code=401, detail='Session invalid')
    reauth_until = datetime.now(timezone.utc) + timedelta(minutes=10)
    db.sessions.update_one(
        {'_id': session_doc['_id']},
        {'$set': {'reauth_until': reauth_until}},
    )
    record_audit_log(db, u['username'], u['role'], 'auth.reauthenticate', u['username'])
    return {'ok': True, 'reauth_until': reauth_until.isoformat()}


@router.get('/me')
def me(request: Request, u=Depends(get_current_user)):
    out = serialize_user(u)
    session_doc = getattr(request.state, 'session_doc', None) or {}
    reauth_until = session_doc.get('reauth_until')
    out['recently_reauthenticated'] = bool(
        reauth_until and reauth_until > datetime.now(timezone.utc)
    )
    return out


@router.get('/auth/session')
def check_session(request: Request):
    """Non-throwing session status check for public SPA bootstrap."""
    token = request.cookies.get('session')
    row = db.sessions.find_one({'_id': digest_token(token)}) if token else None
    if not row or row['expires'] <= datetime.now(timezone.utc):
        return {'authenticated': False, 'user': None}
    user = db.users.find_one({'_id': row['user_id']})
    if not user or user.get('active', True) is False:
        return {'authenticated': False, 'user': None}
    out = serialize_user(user)
    reauth_until = row.get('reauth_until')
    out['recently_reauthenticated'] = bool(
        reauth_until and reauth_until > datetime.now(timezone.utc)
    )
    return {'authenticated': True, 'user': out}


@router.post('/logout')
def logout(request: Request, response: Response):
    token = request.cookies.get('session')
    if token:
        db.sessions.delete_one({'_id': digest_token(token)})
    response.delete_cookie('session')
    return {'ok': True}


@router.post('/auth/change-password')
def change_password(data: PasswordChangeRequest, request: Request, u=Depends(get_current_user)):
    if not verify_password(u['password'], data.current_password):
        raise HTTPException(status_code=400, detail='Current password is incorrect')
    db.users.update_one(
        {'_id': u['_id']},
        {'$set': {'password': hash_password(data.new_password), 'updated_at': datetime.now(timezone.utc)}},
    )
    if data.revoke_other_sessions:
        current_sess = getattr(request.state, 'session_doc', None)
        query: dict = {'user_id': u['_id']}
        if current_sess:
            query['_id'] = {'$ne': current_sess['_id']}
        db.sessions.delete_many(query)
    record_audit_log(db, u['username'], u['role'], 'auth.password_change', u['username'])
    return {'ok': True}


@router.get('/preferences')
def get_preferences(u=Depends(get_current_user)):
    pref = db.user_preferences.find_one({'username': u['username']}, {'_id': 0})
    return pref or {'username': u['username'], 'theme': 'Academic Blue', 'mode': 'system'}


@router.put('/preferences')
def save_preferences(data: UserPreferencesUpdate, u=Depends(get_current_user)):
    doc = {
        'username': u['username'],
        'theme': data.theme,
        'mode': data.mode,
        'updated_at': datetime.now(timezone.utc),
    }
    db.user_preferences.update_one(
        {'username': u['username']},
        {'$set': doc},
        upsert=True,
    )
    return {'username': u['username'], 'theme': data.theme, 'mode': data.mode}
