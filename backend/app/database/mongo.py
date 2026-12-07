from datetime import datetime, timezone
from pymongo import MongoClient, ReturnDocument
from app.core.config import (
    MONGODB_URI,
    MONGODB_DATABASE,
    DEMO_DATABASE_NAME,
    PUBLIC_STORAGE_DIR,
    PRIVATE_STORAGE_DIR,
    TEMP_STORAGE_DIR,
)

client = MongoClient(
    MONGODB_URI,
    serverSelectionTimeoutMS=5000,
    tz_aware=True,
)
db = client[MONGODB_DATABASE]


def ensure_storage_dirs() -> None:
    for directory in (PUBLIC_STORAGE_DIR, PRIVATE_STORAGE_DIR, TEMP_STORAGE_DIR):
        directory.mkdir(parents=True, exist_ok=True)


def init_db(database=None, *, seed_defaults: bool = True) -> None:
    """Verify MongoDB connectivity and create required collections and indexes."""
    db = database if database is not None else client[MONGODB_DATABASE]
    db.client.admin.command('ping')
    if seed_defaults:
        ensure_storage_dirs()

    # Auth, Sessions & Security Collections
    db.users.create_index('username', unique=True)
    db.users.create_index('role')
    db.users.create_index([('role', 1), ('active', 1), ('username', 1)])
    db.users.create_index('full_name')
    db.users.create_index('email_lower')
    db.users.create_index('enrollment_number')
    db.users.create_index('employee_id')
    db.users.create_index('student_id')
    db.users.create_index('status')
    db.sessions.create_index('expires', expireAfterSeconds=0)
    db.sessions.create_index('user_id')
    db.sessions.create_index('session_id', unique=True, sparse=True)
    db.user_preferences.create_index('username', unique=True)
    db.name_correction_requests.create_index('request_id', unique=True)
    db.name_correction_requests.create_index([('user_id', 1), ('status', 1), ('created_at', -1)])
    db.email_verifications.create_index('expires_at', expireAfterSeconds=0)
    db.email_verifications.create_index('token_hash', unique=True, sparse=True)
    db.email_verifications.create_index([('identifier', 1), ('purpose', 1)])
    db.password_reset_tokens.create_index('expires_at', expireAfterSeconds=0)
    db.password_reset_tokens.create_index('token_hash', unique=True)
    db.account_invitations.create_index('expires_at', expireAfterSeconds=0)
    db.account_invitations.create_index('token_hash', unique=True)
    db.account_invitations.create_index('email_lower')
    db.authentication_attempts.create_index('created_at', expireAfterSeconds=2592000)
    db.authentication_attempts.create_index([('identifier', 1), ('created_at', -1)])
    db.mfa_recovery_codes.create_index([('user_id', 1), ('code_hash', 1)], unique=True)
    db.trusted_devices.create_index('token_hash', unique=True)
    db.trusted_devices.create_index([('user_id', 1), ('revoked', 1), ('expires_at', 1)])
    db.trusted_devices.create_index('expires_at', expireAfterSeconds=604800)

    # Academic Configuration, Student Master, Allocations & Promotion History
    db.academic_years.create_index('year', unique=True)
    db.semesters.create_index('number', unique=True)
    db.divisions.create_index('code', unique=True)
    db.student_master.create_index('student_id', unique=True)
    db.student_master.create_index('enrollment_number', unique=True)
    db.student_master.create_index('registered_email_lower')
    db.student_master.create_index([('department', 1), ('academic_year', 1), ('current_semester', 1), ('division', 1)])
    db.student_master.create_index([('department', 1), ('academic_year', 1), ('semester_num', 1), ('division', 1), ('roll_number', 1)])
    db.student_enrollments.create_index([('student_id', 1), ('semester_num', 1), ('subject_code', 1)], unique=True)

    # Migration-safe unique index on faculty_allocations supporting teaching_type & batch
    alloc_idx_info = db.faculty_allocations.index_information()
    legacy_alloc_idx = 'faculty_username_1_department_1_academic_year_1_semester_1_division_1_subject_code_1'
    if legacy_alloc_idx in alloc_idx_info:
        db.faculty_allocations.drop_index(legacy_alloc_idx)
    db.faculty_allocations.create_index(
        [
            ('faculty_username', 1),
            ('department', 1),
            ('academic_year', 1),
            ('semester', 1),
            ('division', 1),
            ('subject_code', 1),
            ('teaching_type', 1),
            ('batch', 1),
        ],
        unique=True,
    )
    db.faculty_allocations.create_index([('faculty_username', 1), ('status', 1)])
    db.faculty_allocations.create_index('import_ref')

    db.designations.create_index('name', unique=True)
    db.import_batches.create_index('import_ref', unique=True)
    db.import_batches.create_index([('department', 1), ('created_at', -1)])
    db.import_batches.create_index('import_type')
    db.class_coordinators.create_index(
        [('department', 1), ('academic_year', 1), ('semester_num', 1), ('division', 1), ('coordinator_type', 1), ('batch', 1)],
        unique=True,
    )
    db.semester_history.create_index([('student_id', 1), ('semester_num', 1), ('academic_year', 1)])
    db.promotion_logs.create_index([('created_at', -1)])

    if seed_defaults and db.name != DEMO_DATABASE_NAME:
        # Seed default faculty designations if empty
        for order_idx, d_name in enumerate(
            ('Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer', 'Visiting Faculty'),
            start=1,
        ):
            db.designations.update_one(
                {'name': d_name},
                {'$setOnInsert': {'name': d_name, 'order': order_idx, 'active': True}},
                upsert=True,
            )

        # Seed baseline academic metadata if empty (never overwrites existing records)
        default_years = [
            {'year': '2025-26', 'is_current': True, 'active': True},
            {'year': '2026-27', 'is_current': False, 'active': True},
        ]
        for ay in default_years:
            db.academic_years.update_one({'year': ay['year']}, {'$setOnInsert': ay}, upsert=True)

        roman_map = {1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII'}
        year_names = {1: 'First Year', 2: 'First Year', 3: 'Second Year', 4: 'Second Year', 5: 'Third Year', 6: 'Third Year', 7: 'Final Year', 8: 'Final Year'}
        for num in range(1, 9):
            db.semesters.update_one(
                {'number': num},
                {
                    '$setOnInsert': {
                        'number': num,
                        'name': f'Semester {roman_map[num]}',
                        'label': f'Semester {num} ({roman_map[num]})',
                        'year_of_study': year_names[num],
                        'active': True,
                    }
                },
                upsert=True,
            )

        for code in ('A', 'B'):
            db.divisions.update_one(
                {'code': code},
                {'$setOnInsert': {'code': code, 'batches': [f'{code}1', f'{code}2', f'{code}3'], 'active': True}},
                upsert=True,
            )

    # Integrations (Encrypted API Keys)
    db.integration_keys.create_index('provider_id', unique=True)

    # CMS content & revisions
    db.content.create_index('id', unique=True)
    db.content.create_index('official_source.key', unique=True, sparse=True)
    db.content.create_index([('published', 1), ('category', 1), ('id', -1)])
    db.content_revisions.create_index([('content_id', 1), ('revision', -1)])

    # Legacy academic records
    db.academic.create_index([('kind', 1), ('student', 1)])
    db.academic.create_index('owner')

    # Structured academic collections (dev.txt Sections 14-18, 23)
    db.subjects.create_index('code', unique=True)
    db.subjects.create_index('semester')
    db.attendance.create_index(
        [('subject_code', 1), ('date', 1), ('student', 1)],
        unique=True,
    )
    db.attendance.create_index([('student', 1), ('subject_code', 1)])
    db.timetable.create_index([('semester', 1), ('day', 1), ('start_time', 1)])
    db.assignments.create_index([('subject_code', 1), ('due_date', 1)])
    db.assignment_submissions.create_index(
        [('assignment_id', 1), ('student', 1)],
        unique=True,
    )
    db.results.create_index(
        [('student', 1), ('semester', 1), ('subject_code', 1), ('exam_type', 1)],
        unique=True,
    )
    db.results.create_index([('published', 1), ('student', 1)])

    # Events & Media
    db.event_registrations.create_index('event_id')
    db.event_registrations.create_index('username')
    db.media.create_index('media_id', unique=True)
    db.media.create_index([('created_at', -1)])

    # Communication & Notifications
    db.enquiries.create_index([('status', 1), ('created_at', -1)])
    db.feedback.create_index([('created_at', -1)])
    db.notifications.create_index([('created_at', -1)])
    db.notifications.create_index('target_role')

    # System, Themes & Audit
    db.themes.create_index('slug', unique=True)
    db.system_settings_history.create_index([('version', -1)], unique=True)
    db.audit_logs.create_index([('created_at', -1)])
    db.audit_logs.create_index('actor')

    if seed_defaults:
        # Schema metadata
        db.schema_versions.update_one(
            {'_id': 'current'},
            {
                '$set': {
                    'version': '2.0.0',
                    'updated_at': datetime.now(timezone.utc),
                }
            },
            upsert=True,
        )



def next_sequence(name: str) -> int:
    counter = db.counters.find_one_and_update(
        {'_id': name},
        {'$inc': {'value': 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return int(counter['value'])
