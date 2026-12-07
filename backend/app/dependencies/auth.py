from datetime import datetime, timedelta, timezone
from fastapi import Depends, HTTPException, Request
from app.core.config import REQUIRE_PRIVILEGED_MFA, SEMESTER_YEAR_MAP, SESSION_IDLE_MINUTES
from app.database.mongo import db
from app.security.auth import digest_token

DEFAULT_NOTIFICATION_PREFS = {
    'email_alerts': True,
    'academic_updates': True,
    'event_reminders': True,
    'notice_digest': True,
}

MFA_ENROLLMENT_ENDPOINTS = {
    ('GET', '/me'),
    ('GET', '/profile'),
    ('GET', '/preferences'),
    ('GET', '/auth/mfa/status'),
    ('POST', '/auth/mfa/enroll'),
    ('POST', '/auth/mfa/activate'),
    ('POST', '/auth/logout-all'),
}


def needs_mfa_enrollment(user: dict) -> bool:
    return REQUIRE_PRIVILEGED_MFA and user['role'] in ('admin', 'hod') and not user.get('mfa_enabled')

BLOCKED_STATUS_MESSAGES = {
    'pending_activation': 'Account requires first-login email OTP activation and password setup.',
    'pending_verification': 'Please verify your registered email before signing in.',
    'pending_approval': 'Your student account is awaiting department approval.',
    'suspended': 'Account has been suspended by an administrator.',
    'deactivated': 'Account has been deactivated by an administrator.',
    'rejected': 'Registration request was declined by department administration.',
}


def resolve_user_status(u: dict) -> str:
    explicit = (u.get('status') or '').strip().lower()
    if explicit in {'pending_activation', 'pending_verification', 'pending_approval', 'active', 'suspended', 'deactivated', 'rejected'}:
        if u.get('active', True) is False and explicit == 'active':
            return 'deactivated'
        return explicit
    return 'active' if u.get('active', True) else 'deactivated'


def parse_semester_number(semester_val: str | int | None) -> int | None:
    if isinstance(semester_val, int):
        return semester_val if 1 <= semester_val <= 8 else None
    raw = str(semester_val or '').strip().lower()
    roman = {'i': 1, 'ii': 2, 'iii': 3, 'iv': 4, 'v': 5, 'vi': 6, 'vii': 7, 'viii': 8}
    for token in raw.replace('semester', '').replace('-', ' ').split():
        if token.isdigit() and 1 <= int(token) <= 8:
            return int(token)
        if token in roman:
            return roman[token]
    return None


def compute_year_of_study(semester_val: str | int | None) -> str:
    num = parse_semester_number(semester_val)
    return SEMESTER_YEAR_MAP.get(num, '') if num else ''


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


def validate_session_row(request: Request, row: dict | None) -> tuple[dict | None, dict | None, str]:
    """Validate opaque session expiry, idle timeout, MFA gate, and active user status."""
    if not row:
        return None, None, 'Authentication required'
    if row.get('mfa_pending'):
        return None, None, 'Multi-factor authentication verification required'

    now = datetime.now(timezone.utc)
    if row['expires'] <= now:
        db.sessions.delete_one({'_id': row['_id']})
        return None, None, 'Session expired'

    idle_expires = row.get('idle_expires')
    if idle_expires and idle_expires <= now:
        db.sessions.delete_one({'_id': row['_id']})
        return None, None, 'Session timed out due to inactivity'

    user = db.users.find_one({'_id': row['user_id']})
    if not user:
        return None, None, 'Session invalid'

    status = resolve_user_status(user)
    if status != 'active' or user.get('active', True) is False:
        db.sessions.delete_many({'user_id': user['_id']})
        return None, None, BLOCKED_STATUS_MESSAGES.get(status, 'Account is not active')

    # Refresh sliding idle window cleanly (at most every 60s to avoid write storms)
    from app.core.runtime_config import get_runtime_settings

    idle_mins = int(get_runtime_settings().get('session_idle_minutes') or SESSION_IDLE_MINUTES)
    last_act = row.get('last_activity_at')
    if not last_act or (now - last_act).total_seconds() >= 60:
        new_idle = min(row['expires'], now + timedelta(minutes=idle_mins))
        db.sessions.update_one(
            {'_id': row['_id']},
            {'$set': {'last_activity_at': now, 'idle_expires': new_idle}},
        )

    return row, user, ''


def get_current_user(request: Request):
    token = request.cookies.get('session')
    row = db.sessions.find_one({'_id': digest_token(token)}) if token else None
    valid_row, user, err = validate_session_row(request, row)
    if not valid_row or not user:
        code = 403 if err in BLOCKED_STATUS_MESSAGES.values() or 'not active' in err else 401
        raise HTTPException(status_code=code, detail=err)

    if needs_mfa_enrollment(user):
        path = request.url.path.removeprefix('/api').removeprefix('/v1')
        if (request.method, path) not in MFA_ENROLLMENT_ENDPOINTS:
            raise HTTPException(status_code=403, detail='Set up multi-factor authentication to access this workspace.')

    request.state.session_doc = valid_row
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


def require_admin_security_clearance(request: Request, u=Depends(require_recent_reauth)):
    """Require recent admin password reauth AND active MFA verification when MFA is enabled."""
    session_doc = getattr(request.state, 'session_doc', None) or {}
    if u.get('mfa_enabled') and not session_doc.get('mfa_verified'):
        raise HTTPException(
            status_code=403,
            detail='Session requires verified MFA authentication before modifying system configuration.',
        )
    return u


def require_recent_reauth_staff(request: Request, u=Depends(get_current_user)):
    """Require HOD or Admin with recent password re-authentication for bulk academic operations."""
    if u['role'] not in ('admin', 'hod'):
        raise HTTPException(status_code=403, detail='HOD or Administrator access required')
    session_doc = getattr(request.state, 'session_doc', None) or {}
    reauth_until = session_doc.get('reauth_until')
    if not reauth_until or reauth_until <= datetime.now(timezone.utc):
        raise HTTPException(
            status_code=428,
            detail='Recent password confirmation required for this sensitive operation.',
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
        'google_scholar': '',
        **(u.get('social_links') or {}),
    }
    sem_str = u.get('semester', '')
    return {
        'username': u['username'],
        'role': u['role'],
        'status': resolve_user_status(u),
        'full_name': u.get('full_name', ''),
        'email': u.get('email', ''),
        'email_verified': bool(u.get('email_verified', False)),
        'alternate_email': u.get('alternate_email', ''),
        'phone': u.get('phone', ''),
        'bio': u.get('bio', ''),
        'profile_photo_url': u.get('profile_photo_url', ''),
        'office_location': u.get('office_location', ''),
        'department': u.get('department', 'Computer Science & Engineering'),
        'designation': u.get('designation', ''),
        'faculty_id': u.get('faculty_id') or u.get('employee_id', ''),
        'employee_id': u.get('employee_id') or u.get('faculty_id', ''),
        'student_id': u.get('student_id', ''),
        'enrollment_number': u.get('enrollment_number', ''),
        'roll_number': u.get('roll_number', ''),
        'admission_year': u.get('admission_year', ''),
        'academic_year': u.get('academic_year', ''),
        'batch': u.get('batch', ''),
        'semester': sem_str,
        'year_of_study': u.get('year_of_study') or compute_year_of_study(sem_str),
        'division': u.get('division', ''),
        'skills': list(u.get('skills') or []),
        'qualifications': u.get('qualifications', ''),
        'teaching_experience': u.get('teaching_experience', ''),
        'specializations': u.get('specializations', ''),
        'research_interests': u.get('research_interests', ''),
        'publications_summary': u.get('publications_summary', ''),
        'certifications': u.get('certifications', ''),
        'professional_achievements': u.get('professional_achievements', ''),
        'allocation_scoped': bool(u.get('allocation_scoped', False)),
        'mfa_enabled': bool(u.get('mfa_enabled', False)),
        'mfa_enrollment_required': needs_mfa_enrollment(u),
        'mfa_required': u['role'] in ('admin', 'hod'),
        'social_links': social,
        'notification_prefs': notif,
        'active': u.get('active', True),
        'updated_at': updated.isoformat() if isinstance(updated, datetime) else updated,
        'profile_completion': compute_profile_completion(u),
    }
