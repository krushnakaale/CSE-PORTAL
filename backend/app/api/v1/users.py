import math
import re
import uuid
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile
from pymongo import ReturnDocument
from app.core.config import PUBLIC_STORAGE_DIR
from app.database.mongo import db
from app.dependencies.auth import (
    get_current_user,
    require_admin,
    require_admin_security_clearance,
    require_staff,
    serialize_user,
)
from app.schemas.auth import (
    AdminPasswordReset,
    AdminUserCreate,
    AdminUserUpdate,
    NameCorrectionRequest,
    UserSelfProfileUpdate,
    UserStatusUpdate,
)
from app.security.auth import (
    digest_token,
    hash_password,
    record_audit_log,
    safe_resolve_in_dir,
    validate_file_magic,
    validate_password_policy,
    validate_upload_metadata,
)
from app.security.email_service import send_transactional_email
from app.security.trusted_devices import DEVICE_TRUST_COOKIE, revoke_user_trusted_devices

router = APIRouter(tags=['Users & Profile'])

MAX_AVATAR_BYTES = 5 * 1024 * 1024
ALLOWED_AVATAR_EXTS = {'.png', '.jpg', '.jpeg', '.webp'}


@router.get('/admin/users')
def admin_list_users(u=Depends(require_admin)):
    return [serialize_user(row) for row in db.users.find().sort('username', 1)]


@router.get('/admin/users/directory')
def admin_users_directory(
    q: str = Query(default='', max_length=120),
    role: str = Query(default='all', max_length=20),
    status: str = Query(default='all', max_length=20),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=100),
    u=Depends(require_admin),
):
    """Server-side search, filtering, role counts, and pagination for Admin User Directory."""
    base_query: dict = {}
    search = q.strip()
    if search:
        safe_pattern = re.escape(search)
        regex = {'$regex': safe_pattern, '$options': 'i'}
        base_query['$or'] = [
            {'username': regex},
            {'full_name': regex},
            {'email': regex},
            {'enrollment_number': regex},
            {'employee_id': regex},
        ]

    if status == 'active':
        base_query['active'] = {'$ne': False}
    elif status == 'inactive':
        base_query['active'] = False
    elif status in {'pending_approval', 'pending_verification', 'suspended', 'deactivated', 'rejected'}:
        base_query['status'] = status

    # Aggregate role counts matching current search/status filters
    role_counts = {'all': 0, 'student': 0, 'faculty': 0, 'hod': 0, 'admin': 0}
    count_rows = db.users.aggregate(
        [
            {'$match': base_query},
            {'$group': {'_id': '$role', 'count': {'$sum': 1}}},
        ]
    )
    for row in count_rows:
        r_name = row['_id']
        c_val = int(row['count'])
        role_counts['all'] += c_val
        if r_name in role_counts:
            role_counts[r_name] = c_val

    filtered_query = dict(base_query)
    if role != 'all':
        filtered_query['role'] = role

    total = db.users.count_documents(filtered_query)
    pages = max(1, math.ceil(total / limit))
    safe_page = min(page, pages)
    skip = (safe_page - 1) * limit

    cursor = (
        db.users.find(filtered_query)
        .sort('username', 1)
        .skip(skip)
        .limit(limit)
    )
    items = [serialize_user(row) for row in cursor]
    return {
        'items': items,
        'total': total,
        'page': safe_page,
        'limit': limit,
        'pages': pages,
        'role_counts': role_counts,
    }


@router.get('/admin/users/{username}/sessions')
def admin_list_user_sessions(username: str, request: Request, u=Depends(require_admin)):
    target = db.users.find_one({'username': username})
    if not target:
        raise HTTPException(status_code=404, detail='User not found')
    current_sess = getattr(request.state, 'session_doc', None)
    now = datetime.now(timezone.utc)
    rows = db.sessions.find({'user_id': target['_id'], 'expires': {'$gt': now}}).sort('created_at', -1)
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


@router.delete('/admin/users/{username}/sessions/{session_id}')
def admin_revoke_user_session(
    username: str,
    session_id: str,
    request: Request,
    u=Depends(require_admin),
):
    target_user = db.users.find_one({'username': username})
    if not target_user:
        raise HTTPException(status_code=404, detail='User not found')
    sess = db.sessions.find_one({'session_id': session_id, 'user_id': target_user['_id']})
    if not sess:
        raise HTTPException(status_code=404, detail='Session not found')
    current_sess = getattr(request.state, 'session_doc', None)
    if current_sess and sess['_id'] == current_sess['_id']:
        raise HTTPException(status_code=400, detail='Cannot revoke your own active administrator session')
    db.sessions.delete_one({'_id': sess['_id']})
    record_audit_log(db, u['username'], u['role'], 'user.session_revoke', username, f'session={session_id}')
    return {'ok': True}


@router.post('/admin/users/{username}/sessions/revoke-all')
def admin_revoke_all_user_sessions(username: str, request: Request, u=Depends(require_admin)):
    target_user = db.users.find_one({'username': username})
    if not target_user:
        raise HTTPException(status_code=404, detail='User not found')
    query: dict = {'user_id': target_user['_id']}
    current_sess = getattr(request.state, 'session_doc', None)
    if current_sess and target_user['_id'] == u['_id']:
        query['_id'] = {'$ne': current_sess['_id']}
    res = db.sessions.delete_many(query)
    record_audit_log(db, u['username'], u['role'], 'user.sessions_revoke_all', username, f'revoked={res.deleted_count}')
    return {'ok': True, 'revoked': res.deleted_count}


@router.get('/admin/users/{username}/activity')
def admin_user_activity(username: str, u=Depends(require_admin)):
    if not db.users.find_one({'username': username}):
        raise HTTPException(status_code=404, detail='User not found')
    rows = list(
        db.audit_logs.find({'$or': [{'actor': username}, {'target': username}]}, {'_id': 0})
        .sort('created_at', -1)
        .limit(40)
    )
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows


@router.post('/admin/users')
def admin_create_user(data: AdminUserCreate, u=Depends(require_admin)):
    validate_password_policy(data.password)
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


def _ensure_not_last_active_admin(target_user: dict) -> None:
    if target_user.get('role') == 'admin' and target_user.get('active', True) is not False:
        active_admins = db.users.count_documents({'role': 'admin', 'active': {'$ne': False}})
        if active_admins <= 1:
            raise HTTPException(
                status_code=400,
                detail='Cannot delete, deactivate, or demote the last active administrator account.',
            )


@router.put('/admin/users/{username}')
def admin_update_user(username: str, data: AdminUserUpdate, u=Depends(require_admin)):
    """Allow authorized administrators to edit institutional fields & role assignments."""
    target = db.users.find_one({'username': username})
    if not target:
        raise HTTPException(status_code=404, detail='User not found')
    if username == u['username'] and data.role and data.role != 'admin':
        raise HTTPException(status_code=400, detail='Cannot demote your own active admin account')
    if data.role and data.role != 'admin' and target.get('role') == 'admin':
        _ensure_not_last_active_admin(target)

    updates = {
        k: (v.strip() if isinstance(v, str) else v)
        for k, v in data.model_dump(exclude_none=True).items()
    }
    if 'email' in updates:
        updates['email_lower'] = updates['email'].lower()
    updates['updated_at'] = datetime.now(timezone.utc)
    res = db.users.find_one_and_update({'username': username}, {'$set': updates}, return_document=True)
    if data.role and data.role != target.get('role'):
        db.sessions.delete_many({'user_id': target['_id']})
        revoke_user_trusted_devices(db, target['_id'], 'role_changed', actor=u['username'], actor_role=u['role'], username=username)
        record_audit_log(db, u['username'], u['role'], 'user.role_change', username, f'{target.get("role")} -> {data.role}')
    record_audit_log(db, u['username'], u['role'], 'user.admin_update', username, ','.join(updates.keys()))
    return serialize_user(res)


@router.put('/admin/users/{username}/password')
def admin_reset_password(username: str, data: AdminPasswordReset, u=Depends(require_admin)):
    validate_password_policy(data.password)
    res = db.users.find_one_and_update(
        {'username': username},
        {'$set': {'password': hash_password(data.password), 'updated_at': datetime.now(timezone.utc)}},
    )
    if not res:
        raise HTTPException(status_code=404, detail='User not found')
    db.sessions.delete_many({'user_id': res['_id']})
    revoke_user_trusted_devices(db, res['_id'], 'admin_password_reset', actor=u['username'], actor_role=u['role'], username=username)
    record_audit_log(db, u['username'], u['role'], 'user.password_reset', username)
    return {'ok': True}


@router.patch('/admin/users/{username}/status')
def admin_set_user_status(username: str, data: UserStatusUpdate, u=Depends(require_admin)):
    target_existing = db.users.find_one({'username': username})
    if not target_existing:
        raise HTTPException(status_code=404, detail='User not found')
    if username == u['username'] and not data.active:
        raise HTTPException(status_code=400, detail='Cannot deactivate your own active admin account')
    if not data.active:
        _ensure_not_last_active_admin(target_existing)

    new_status = data.status or ('active' if data.active else 'deactivated')
    is_active = bool(data.active and new_status == 'active')
    now = datetime.now(timezone.utc)
    target = db.users.find_one_and_update(
        {'username': username},
        {'$set': {'active': is_active, 'status': new_status, 'updated_at': now}},
    )
    if target_existing.get('student_id'):
        db.student_master.update_one(
            {'student_id': target_existing['student_id']},
            {'$set': {'account_status': new_status, 'updated_at': now}},
        )
    if not is_active:
        db.sessions.delete_many({'user_id': target_existing['_id']})
        revoke_user_trusted_devices(
            db,
            target_existing['_id'],
            f'account_{new_status}',
            actor=u['username'],
            actor_role=u['role'],
            username=username,
        )
    if target_existing.get('email') and new_status in {'active', 'suspended', 'rejected'}:
        send_transactional_email(
            target_existing['email'],
            f'CSE-PORTAL Account Status Updated: {new_status.replace("_", " ").title()}',
            f'Your portal account ({username}) status is now "{new_status}". {data.reason.strip()}',
        )
    record_audit_log(db, u['username'], u['role'], 'user.status', username, f'status={new_status} active={is_active}')
    return {'ok': True, 'active': is_active, 'status': new_status}


@router.delete('/admin/users/{username}')
def admin_delete_user(username: str, u=Depends(require_admin)):
    if username == u['username']:
        raise HTTPException(status_code=400, detail='Cannot delete your own active admin account')
    target_existing = db.users.find_one({'username': username})
    if not target_existing:
        raise HTTPException(status_code=404, detail='User not found')
    _ensure_not_last_active_admin(target_existing)
    res = db.users.find_one_and_delete({'username': username})
    db.sessions.delete_many({'user_id': res['_id']})
    db.trusted_devices.delete_many({'user_id': res['_id']})
    record_audit_log(db, u['username'], u['role'], 'user.delete', username)
    return {'ok': True}


@router.get('/users/students')
def list_students_for_staff(u=Depends(require_staff)):
    query: dict = {'role': 'student', 'active': {'$ne': False}}
    if u['role'] == 'faculty':
        allocs = list(db.faculty_allocations.find({'faculty_username': u['username'], 'status': {'$ne': 'revoked'}}))
        if allocs:
            scope_filters = []
            for a in allocs:
                clause: dict = {'semester': a.get('semester', '')}
                div = (a.get('division') or '').strip().upper()
                if div:
                    clause['division'] = div
                batch = (a.get('batch') or '').strip().upper()
                if batch:
                    clause['$or'] = [{'batch': batch}, {'batch': {'$in': ['', None]}}]
                scope_filters.append(clause)
            query['$or'] = scope_filters
        elif u.get('allocation_scoped'):
            return []
    elif u['role'] == 'hod':
        query['department'] = u.get('department', 'Computer Science & Engineering')

    rows = db.users.find(query).sort([('semester', 1), ('division', 1), ('roll_number', 1), ('username', 1)])
    return [
        {
            'username': r['username'],
            'full_name': r.get('full_name', '') or r['username'],
            'semester': r.get('semester', ''),
            'division': r.get('division', ''),
            'batch': r.get('batch', ''),
            'enrollment_number': r.get('enrollment_number', ''),
            'roll_number': r.get('roll_number', ''),
            'academic_year': r.get('academic_year', ''),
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


def _serialize_faculty_read_only_assignments(username: str) -> tuple[list[dict], list[dict]]:
    alloc_rows = []
    for a in db.faculty_allocations.find(
        {'faculty_username': username, 'status': {'$ne': 'revoked'}},
        {'_id': 0},
    ).sort([('academic_year', -1), ('semester', 1), ('division', 1), ('subject_code', 1)]):
        clean = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in a.items()}
        alloc_rows.append(clean)
    coord_rows = []
    for c in db.class_coordinators.find({'faculty_username': username}, {'_id': 0}):
        clean = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in c.items()}
        coord_rows.append(clean)
    return alloc_rows, coord_rows


@router.get('/profile')
def get_profile(u=Depends(get_current_user)):
    out = serialize_user(u)
    if u.get('role') in ('faculty', 'hod'):
        allocs, coords = _serialize_faculty_read_only_assignments(u['username'])
        out['allocations'] = allocs
        out['coordinators'] = coords
    return out


@router.put('/profile')
def update_self_profile(data: UserSelfProfileUpdate, u=Depends(get_current_user)):
    updates: dict = {
        'full_name': data.full_name.strip(),
        'phone': data.phone.strip(),
        'alternate_email': data.alternate_email.strip(),
        'bio': data.bio.strip(),
        'office_location': data.office_location.strip(),
        'social_links': data.social_links.model_dump(),
        'skills': data.skills,
        'qualifications': data.qualifications.strip(),
        'teaching_experience': data.teaching_experience.strip(),
        'specializations': data.specializations.strip(),
        'research_interests': data.research_interests.strip(),
        'publications_summary': data.publications_summary.strip(),
        'certifications': data.certifications.strip(),
        'professional_achievements': data.professional_achievements.strip(),
        'updated_at': datetime.now(timezone.utc),
    }
    if data.notification_prefs is not None:
        updates['notification_prefs'] = data.notification_prefs.model_dump()

    db.users.update_one({'_id': u['_id']}, {'$set': updates})
    updated = db.users.find_one({'_id': u['_id']})
    record_audit_log(db, u['username'], u['role'], 'profile.update', u['username'], 'Updated personal details')
    out = serialize_user(updated)
    if updated.get('role') in ('faculty', 'hod'):
        allocs, coords = _serialize_faculty_read_only_assignments(updated['username'])
        out['allocations'] = allocs
        out['coordinators'] = coords
    return out


@router.post('/profile/name-correction-request')
def submit_name_correction_request(data: NameCorrectionRequest, u=Depends(get_current_user)):
    if u['role'] not in ('student', 'faculty', 'hod'):
        raise HTTPException(status_code=403, detail='Only institutional members submit name correction requests.')
    requested_name = data.requested_name.strip()
    if len(requested_name) < 2 or requested_name == u.get('full_name', ''):
        raise HTTPException(status_code=422, detail='Enter a different full name with at least two characters.')
    now = datetime.now(timezone.utc)
    req_id = f'NCR-{uuid.uuid4().hex[:8].upper()}'
    doc = {
        'request_id': req_id,
        'username': u['username'],
        'user_id': u['_id'],
        'role': u['role'],
        'department': u.get('department', 'Computer Science & Engineering'),
        'current_name': u.get('full_name', ''),
        'requested_name': requested_name,
        'reason': data.reason.strip(),
        'status': 'pending',
        'created_at': now,
    }
    db.name_correction_requests.insert_one(doc)
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'profile.name_correction_request',
        u['username'],
        req_id,
    )
    return {
        'ok': True,
        'request_id': req_id,
        'message': 'Official name correction request submitted to Department Administration.',
    }


@router.get('/admin/users/{username}/name-corrections')
def list_name_corrections(username: str, u=Depends(require_admin)):
    target = db.users.find_one({'username': username}, {'_id': 1})
    if not target:
        raise HTTPException(status_code=404, detail='User not found.')
    return list(db.name_correction_requests.find(
        {'user_id': target['_id'], 'status': {'$in': ['pending', 'applying']}},
        {'_id': 0, 'user_id': 0},
    ).sort('created_at', -1).limit(30))


@router.patch('/admin/users/{username}/name-corrections/{request_id}')
def review_name_correction(
    username: str,
    request_id: str,
    decision: Literal['approve', 'reject'],
    u=Depends(require_admin_security_clearance),
):
    target = db.users.find_one({'username': username})
    if not target:
        raise HTTPException(status_code=404, detail='User not found.')
    key = {'request_id': request_id, 'user_id': target['_id']}
    now = datetime.now(timezone.utc)

    if decision == 'approve':
        request_doc = db.name_correction_requests.find_one_and_update(
            {**key, 'status': 'pending'},
            {'$set': {'status': 'applying', 'reviewed_by': u['username']}},
            return_document=ReturnDocument.AFTER,
        ) or db.name_correction_requests.find_one({**key, 'status': 'applying'})
        if request_doc is None:
            raise HTTPException(status_code=409, detail='This request is no longer pending.')
        original_name = request_doc['current_name']
        updated = db.users.update_one(
            {
                '_id': target['_id'],
                'role': request_doc['role'],
                '$or': [{'full_name': original_name}, *([{'full_name': {'$exists': False}}] if not original_name else [])],
            },
            {'$set': {
                'full_name': request_doc['requested_name'],
                'last_name_correction_id': request_id,
                'updated_at': now,
            }},
        )
        already_applied = updated.modified_count or db.users.find_one(
            {'_id': target['_id'], 'last_name_correction_id': request_id}, {'_id': 1},
        )
        state = 'approved' if already_applied else 'conflict'
        expected = 'applying'
    else:
        state = 'rejected'
        expected = 'pending'

    reviewed = db.name_correction_requests.update_one(
        {**key, 'status': expected},
        {'$set': {'status': state, 'reviewed_by': u['username'], 'reviewed_at': now}},
    )
    if not reviewed.modified_count:
        raise HTTPException(status_code=409, detail='This request is no longer pending.')
    record_audit_log(db, u['username'], u['role'], f'profile.name_correction_{state}', username, request_id)
    return {'id': request_id, 'status': state}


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
    rows = db.sessions.find({'user_id': u['_id'], 'expires': {'$gt': now}, 'mfa_pending': {'$ne': True}}).sort('created_at', -1)
    result = []
    for idx, s in enumerate(rows):
        sid = s.get('session_id') or f'legacy-{idx}'
        result.append(
            {
                'session_id': sid,
                'user_agent': s.get('user_agent', 'Browser Session'),
                'device_label': s.get('device_label', 'Browser Session'),
                'ip_address': s.get('ip_address', '127.0.0.1'),
                'mfa_verified': bool(s.get('mfa_verified', False)),
                'created_at': s['created_at'].isoformat() if isinstance(s.get('created_at'), datetime) else None,
                'last_activity_at': s['last_activity_at'].isoformat() if isinstance(s.get('last_activity_at'), datetime) else None,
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


def _serialize_user_trusted_device(doc: dict, now: datetime, current_hash: str) -> dict:
    revoked = bool(doc.get('revoked'))
    expires_at = doc.get('expires_at')
    expired = bool(expires_at and expires_at <= now)
    status = 'revoked' if revoked else ('expired' if expired else 'active')
    is_current = bool(not revoked and not expired and current_hash and doc.get('token_hash') == current_hash)
    out: dict = {
        'device_id': doc.get('device_id', ''),
        'device_name': doc.get('device_name', 'Unknown device'),
        'browser': doc.get('browser', ''),
        'os': doc.get('os', ''),
        'ip_address': doc.get('ip_address', ''),
        'last_ip_address': doc.get('last_ip_address', ''),
        'verification_method': doc.get('verification_method', ''),
        'revoked': revoked,
        'revocation_reason': doc.get('revocation_reason', ''),
        'status': status,
        'is_current': is_current,
    }
    for dt_field in ('verified_at', 'last_used_at', 'expires_at', 'revoked_at'):
        val = doc.get(dt_field)
        out[dt_field] = val.isoformat() if isinstance(val, datetime) else None
    return out


@router.get('/profile/trusted-devices')
def list_my_trusted_devices(request: Request, u=Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    raw_dt = request.cookies.get(DEVICE_TRUST_COOKIE)
    current_hash = digest_token(raw_dt) if raw_dt else ''
    rows = db.trusted_devices.find(
        {'user_id': u['_id']},
        {'_id': 0, 'user_id': 0},
    ).sort('last_used_at', -1).limit(25)
    return [_serialize_user_trusted_device(r, now, current_hash) for r in rows]


@router.delete('/profile/trusted-devices/{device_id}')
def revoke_my_trusted_device(device_id: str, request: Request, response: Response, u=Depends(get_current_user)):
    target = db.trusted_devices.find_one({'device_id': device_id, 'user_id': u['_id']})
    if not target:
        raise HTTPException(status_code=404, detail='Trusted device not found')
    now = datetime.now(timezone.utc)
    if not target.get('revoked'):
        db.trusted_devices.update_one(
            {'_id': target['_id']},
            {'$set': {'revoked': True, 'revoked_at': now, 'revocation_reason': 'user_revoked'}},
        )
    raw_dt = request.cookies.get(DEVICE_TRUST_COOKIE)
    if raw_dt and target.get('token_hash') == digest_token(raw_dt):
        response.delete_cookie(DEVICE_TRUST_COOKIE)
    record_audit_log(db, u['username'], u['role'], 'device.revoked', device_id)
    return {'ok': True, 'device_id': device_id}


@router.post('/profile/trusted-devices/revoke-all')
def revoke_all_my_trusted_devices(response: Response, u=Depends(get_current_user)):
    count = revoke_user_trusted_devices(
        db,
        u['_id'],
        'user_revoked_all',
        actor=u['username'],
        actor_role=u['role'],
        username=u['username'],
    )
    response.delete_cookie(DEVICE_TRUST_COOKIE)
    return {'ok': True, 'revoked': count}
