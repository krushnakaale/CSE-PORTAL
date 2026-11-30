import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from app.core.config import PUBLIC_STORAGE_DIR
from app.database.mongo import db
from app.dependencies.auth import (
    get_current_user,
    require_admin,
    require_staff,
    serialize_user,
)
from app.schemas.auth import (
    AdminPasswordReset,
    AdminUserCreate,
    AdminUserUpdate,
    UserSelfProfileUpdate,
    UserStatusUpdate,
)
from app.security.auth import (
    hash_password,
    record_audit_log,
    safe_resolve_in_dir,
    validate_file_magic,
    validate_upload_metadata,
)

router = APIRouter(tags=['Users & Profile'])

MAX_AVATAR_BYTES = 5 * 1024 * 1024
ALLOWED_AVATAR_EXTS = {'.png', '.jpg', '.jpeg', '.webp'}


@router.get('/admin/users')
def admin_list_users(u=Depends(require_admin)):
    return [serialize_user(row) for row in db.users.find().sort('username', 1)]


@router.post('/admin/users')
def admin_create_user(data: AdminUserCreate, u=Depends(require_admin)):
    uname = data.username.strip()
    if not uname:
        raise HTTPException(status_code=422, detail='Username cannot be blank')
    if db.users.find_one({'username': uname}):
        raise HTTPException(status_code=409, detail='Username already exists')
    now = datetime.now(timezone.utc)
    doc = {
        'username': uname,
        'role': data.role,
        'password': hash_password(data.password),
        'full_name': data.full_name.strip(),
        'email': data.email.strip(),
        'semester': data.semester.strip(),
        'designation': data.designation.strip(),
        'enrollment_number': data.enrollment_number.strip(),
        'roll_number': data.roll_number.strip(),
        'employee_id': data.employee_id.strip(),
        'division': data.division.strip(),
        'academic_year': data.academic_year.strip(),
        'department': data.department.strip(),
        'active': True,
        'created_at': now,
        'updated_at': now,
    }
    db.users.insert_one(doc)
    record_audit_log(db, u['username'], u['role'], 'user.create', uname, f'Role={data.role}')
    return serialize_user(doc)


@router.put('/admin/users/{username}')
def admin_update_user(username: str, data: AdminUserUpdate, u=Depends(require_admin)):
    """Allow authorized administrators to edit institutional fields & role assignments."""
    if username == u['username'] and data.role and data.role != 'admin':
        raise HTTPException(status_code=400, detail='Cannot demote your own active admin account')
    updates = {
        k: (v.strip() if isinstance(v, str) else v)
        for k, v in data.model_dump(exclude_none=True).items()
    }
    updates['updated_at'] = datetime.now(timezone.utc)
    res = db.users.find_one_and_update({'username': username}, {'$set': updates}, return_document=True)
    if not res:
        raise HTTPException(status_code=404, detail='User not found')
    record_audit_log(db, u['username'], u['role'], 'user.admin_update', username, ','.join(updates.keys()))
    return serialize_user(res)


@router.put('/admin/users/{username}/password')
def admin_reset_password(username: str, data: AdminPasswordReset, u=Depends(require_admin)):
    res = db.users.update_one(
        {'username': username},
        {'$set': {'password': hash_password(data.password), 'updated_at': datetime.now(timezone.utc)}},
    )
    if not res.matched_count:
        raise HTTPException(status_code=404, detail='User not found')
    record_audit_log(db, u['username'], u['role'], 'user.password_reset', username)
    return {'ok': True}


@router.patch('/admin/users/{username}/status')
def admin_set_user_status(username: str, data: UserStatusUpdate, u=Depends(require_admin)):
    if username == u['username'] and not data.active:
        raise HTTPException(status_code=400, detail='Cannot deactivate your own active admin account')
    target = db.users.find_one_and_update(
        {'username': username},
        {'$set': {'active': data.active, 'updated_at': datetime.now(timezone.utc)}},
    )
    if not target:
        raise HTTPException(status_code=404, detail='User not found')
    if not data.active:
        db.sessions.delete_many({'user_id': target['_id']})
    record_audit_log(db, u['username'], u['role'], 'user.status', username, f'active={data.active}')
    return {'ok': True, 'active': data.active}


@router.delete('/admin/users/{username}')
def admin_delete_user(username: str, u=Depends(require_admin)):
    if username == u['username']:
        raise HTTPException(status_code=400, detail='Cannot delete your own active admin account')
    res = db.users.find_one_and_delete({'username': username})
    if not res:
        raise HTTPException(status_code=404, detail='User not found')
    db.sessions.delete_many({'user_id': res['_id']})
    record_audit_log(db, u['username'], u['role'], 'user.delete', username)
    return {'ok': True}


@router.get('/users/students')
def list_students_for_staff(u=Depends(require_staff)):
    rows = db.users.find({'role': 'student', 'active': {'$ne': False}}).sort('username', 1)
    return [
        {
            'username': r['username'],
            'full_name': r.get('full_name', '') or r['username'],
            'semester': r.get('semester', ''),
        }
        for r in rows
    ]


@router.get('/users/faculty-accounts')
def list_faculty_for_staff(u=Depends(require_staff)):
    rows = db.users.find({'role': {'$in': ['faculty', 'hod']}, 'active': {'$ne': False}}).sort('username', 1)
    return [
        {
            'username': r['username'],
            'full_name': r.get('full_name', '') or r['username'],
            'role': r['role'],
        }
        for r in rows
    ]


# ==============================================================================
# Self Profile, Photo Upload, Notification Prefs, Active Sessions & Audit History
# ==============================================================================


@router.get('/profile')
def get_profile(u=Depends(get_current_user)):
    return serialize_user(u)


@router.put('/profile')
def update_self_profile(data: UserSelfProfileUpdate, u=Depends(get_current_user)):
    updates: dict = {
        'full_name': data.full_name.strip(),
        'phone': data.phone.strip(),
        'alternate_email': data.alternate_email.strip(),
        'bio': data.bio.strip(),
        'office_location': data.office_location.strip(),
        'social_links': data.social_links.model_dump(),
        'updated_at': datetime.now(timezone.utc),
    }
    if data.notification_prefs is not None:
        updates['notification_prefs'] = data.notification_prefs.model_dump()

    db.users.update_one({'_id': u['_id']}, {'$set': updates})
    updated = db.users.find_one({'_id': u['_id']})
    record_audit_log(db, u['username'], u['role'], 'profile.update', u['username'], 'Updated personal details')
    return serialize_user(updated)


@router.post('/profile/photo')
async def upload_profile_photo(file: UploadFile = File(...), u=Depends(get_current_user)):
    ext = validate_upload_metadata(file.filename or '', file.content_type)
    if ext not in ALLOWED_AVATAR_EXTS:
        raise HTTPException(
            status_code=422,
            detail='Profile photo must be PNG, JPG, JPEG, or WebP.',
        )
    content = await file.read()
    if not content:
        raise HTTPException(status_code=422, detail='Uploaded photo is empty')
    if len(content) > MAX_AVATAR_BYTES:
        raise HTTPException(status_code=413, detail='Profile photo exceeds 5 MB limit')
    validate_file_magic(ext, content)

    stored_name = f'avatar_{uuid.uuid4().hex[:16]}{ext}'
    dest = safe_resolve_in_dir(PUBLIC_STORAGE_DIR, stored_name)
    PUBLIC_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)

    # Remove old local avatar if present
    old_url = u.get('profile_photo_url', '')
    if old_url.startswith('/api/v1/media/file/avatar_'):
        old_name = old_url.rsplit('/', 1)[-1]
        try:
            old_path = safe_resolve_in_dir(PUBLIC_STORAGE_DIR, old_name)
            if old_path.is_file():
                old_path.unlink()
        except Exception:
            pass

    photo_url = f'/api/v1/media/file/{stored_name}'
    db.users.update_one(
        {'_id': u['_id']},
        {'$set': {'profile_photo_url': photo_url, 'updated_at': datetime.now(timezone.utc)}},
    )
    record_audit_log(db, u['username'], u['role'], 'profile.photo_update', u['username'])
    updated = db.users.find_one({'_id': u['_id']})
    return serialize_user(updated)


@router.get('/profile/sessions')
def list_active_sessions(request: Request, u=Depends(get_current_user)):
    current_sess = getattr(request.state, 'session_doc', None)
    now = datetime.now(timezone.utc)
    rows = db.sessions.find({'user_id': u['_id'], 'expires': {'$gt': now}}).sort('created_at', -1)
    result = []
    for idx, s in enumerate(rows):
        sid = s.get('session_id') or f'legacy-{idx}'
        result.append(
            {
                'session_id': sid,
                'user_agent': s.get('user_agent', 'Browser Session'),
                'ip_address': s.get('ip_address', '127.0.0.1'),
                'created_at': s['created_at'].isoformat() if isinstance(s.get('created_at'), datetime) else None,
                'expires': s['expires'].isoformat() if isinstance(s.get('expires'), datetime) else None,
                'is_current': bool(current_sess and s['_id'] == current_sess['_id']),
            }
        )
    return result


@router.delete('/profile/sessions/{session_id}')
def revoke_session(session_id: str, request: Request, u=Depends(get_current_user)):
    current_sess = getattr(request.state, 'session_doc', None)
    target = db.sessions.find_one({'session_id': session_id, 'user_id': u['_id']})
    if not target:
        raise HTTPException(status_code=404, detail='Session not found')
    if current_sess and target['_id'] == current_sess['_id']:
        raise HTTPException(status_code=400, detail='Use Sign Out to terminate your current session')
    db.sessions.delete_one({'_id': target['_id']})
    record_audit_log(db, u['username'], u['role'], 'auth.session_revoke', session_id)
    return {'ok': True}


@router.post('/profile/sessions/revoke-others')
def revoke_other_sessions(request: Request, u=Depends(get_current_user)):
    current_sess = getattr(request.state, 'session_doc', None)
    query: dict = {'user_id': u['_id']}
    if current_sess:
        query['_id'] = {'$ne': current_sess['_id']}
    res = db.sessions.delete_many(query)
    record_audit_log(db, u['username'], u['role'], 'auth.revoke_other_sessions', u['username'], f'count={res.deleted_count}')
    return {'ok': True, 'revoked': res.deleted_count}


@router.get('/profile/activity')
def my_activity_logs(u=Depends(get_current_user)):
    rows = list(
        db.audit_logs.find({'actor': u['username']}, {'_id': 0})
        .sort('created_at', -1)
        .limit(20)
    )
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows
