from datetime import datetime, timezone
from fastapi import Depends, HTTPException, Request
from app.database.mongo import db
from app.security.auth import digest_token

DEFAULT_NOTIFICATION_PREFS = {
    'email_alerts': True,
    'academic_updates': True,
    'event_reminders': True,
    'notice_digest': True,
}


def compute_profile_completion(u: dict) -> dict:
    checks = [
        ('Full Name', bool(u.get('full_name', '').strip())),
        ('Email', bool(u.get('email', '').strip() or u.get('alternate_email', '').strip())),
        ('Phone', bool(u.get('phone', '').strip())),
        ('Profile Photo', bool(u.get('profile_photo_url', '').strip())),
        ('Short Bio', bool(u.get('bio', '').strip())),
        (
            'Social / Academic Link',
            any(bool(v.strip()) for v in (u.get('social_links') or {}).values() if isinstance(v, str)),
        ),
    ]
    completed = sum(1 for _, ok in checks if ok)
    percent = round((completed / len(checks)) * 100)
    missing = [label for label, ok in checks if not ok]
    return {'percent': percent, 'completed': completed, 'total': len(checks), 'missing': missing}


def get_current_user(request: Request):
    token = request.cookies.get('session')
    row = db.sessions.find_one({'_id': digest_token(token)}) if token else None
    if not row or row['expires'] <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail='Authentication required')
    user = db.users.find_one({'_id': row['user_id']})
    if not user:
        raise HTTPException(status_code=401, detail='Session invalid')
    if user.get('active', True) is False:
        raise HTTPException(status_code=403, detail='Account has been deactivated')

    request.state.session_doc = row
    return user


def require_admin(u=Depends(get_current_user)):
    if u['role'] != 'admin':
        raise HTTPException(status_code=403, detail='Administrator access required')
    return u


def require_recent_reauth(request: Request, u=Depends(require_admin)):
    """Require an active admin session re-authenticated within the last 10 minutes."""
    session_doc = getattr(request.state, 'session_doc', None) or {}
    reauth_until = session_doc.get('reauth_until')
    if not reauth_until or reauth_until <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=428,
            detail='Recent administrator password confirmation required for this sensitive operation.',
        )
    return u


def require_staff(u=Depends(get_current_user)):
    if u['role'] not in ('admin', 'hod', 'faculty'):
        raise HTTPException(status_code=403, detail='Staff access required')
    return u


def require_hod_or_admin(u=Depends(get_current_user)):
    if u['role'] not in ('admin', 'hod'):
        raise HTTPException(status_code=403, detail='HOD or Administrator access required')
    return u


def serialize_user(u: dict) -> dict:
    updated = u.get('updated_at')
    notif = {**DEFAULT_NOTIFICATION_PREFS, **(u.get('notification_prefs') or {})}
    social = {
        'github': '',
        'linkedin': '',
        'portfolio': '',
        'orcid': '',
        **(u.get('social_links') or {}),
    }
    return {
        'username': u['username'],
        'role': u['role'],
        'full_name': u.get('full_name', ''),
        'email': u.get('email', ''),
        'alternate_email': u.get('alternate_email', ''),
        'phone': u.get('phone', ''),
        'bio': u.get('bio', ''),
        'profile_photo_url': u.get('profile_photo_url', ''),
        'office_location': u.get('office_location', ''),
        'department': u.get('department', 'Computer Science & Engineering'),
        'designation': u.get('designation', ''),
        'employee_id': u.get('employee_id', ''),
        'enrollment_number': u.get('enrollment_number', ''),
        'roll_number': u.get('roll_number', ''),
        'academic_year': u.get('academic_year', ''),
        'semester': u.get('semester', ''),
        'division': u.get('division', ''),
        'social_links': social,
        'notification_prefs': notif,
        'active': u.get('active', True),
        'updated_at': updated.isoformat() if isinstance(updated, datetime) else updated,
        'profile_completion': compute_profile_completion(u),
    }
