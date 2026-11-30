from datetime import datetime, timezone
from pymongo import MongoClient, ReturnDocument
from app.core.config import (
    MONGODB_URI,
    MONGODB_DATABASE,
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


def init_db() -> None:
    """Verify MongoDB connectivity and create required collections and indexes."""
    client.admin.command('ping')
    ensure_storage_dirs()

    # Auth & preferences
    db.users.create_index('username', unique=True)
    db.users.create_index('role')
    db.users.create_index([('role', 1), ('active', 1), ('username', 1)])
    db.users.create_index('full_name')
    db.users.create_index('enrollment_number')
    db.users.create_index('employee_id')
    db.sessions.create_index('expires', expireAfterSeconds=0)
    db.sessions.create_index('user_id')
    db.sessions.create_index('session_id', unique=True, sparse=True)
    db.user_preferences.create_index('username', unique=True)

    # Integrations (Encrypted API Keys)
    db.integration_keys.create_index('provider_id', unique=True)

    # CMS content & revisions
    db.content.create_index('id', unique=True)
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
    db.audit_logs.create_index([('created_at', -1)])
    db.audit_logs.create_index('actor')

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
