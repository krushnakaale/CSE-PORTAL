from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from app.database.mongo import db
from app.dependencies.auth import require_admin, require_hod_or_admin
from app.security.auth import record_audit_log

router = APIRouter(tags=['Administration & Analytics'])


@router.get('/analytics/overview')
def analytics_overview(u=Depends(require_hod_or_admin)):
    content_by_category = list(
        db.content.aggregate(
            [
                {
                    '$group': {
                        '_id': '$category',
                        'total': {'$sum': 1},
                        'published': {'$sum': {'$cond': ['$published', 1, 0]}},
                    }
                },
                {'$sort': {'total': -1}},
            ]
        )
    )
    users_by_role = list(
        db.users.aggregate(
            [
                {'$group': {'_id': '$role', 'count': {'$sum': 1}}},
                {'$sort': {'_id': 1}},
            ]
        )
    )
    return {
        'counts': {
            'users': db.users.count_documents({}),
            'content_total': db.content.count_documents({}),
            'content_published': db.content.count_documents({'published': True}),
            'subjects': db.subjects.count_documents({}),
            'attendance_entries': db.attendance.count_documents({}),
            'assignments': db.assignments.count_documents({}),
            'submissions': db.assignment_submissions.count_documents({}),
            'results': db.results.count_documents({}),
            'event_registrations': db.event_registrations.count_documents({}),
            'open_enquiries': db.enquiries.count_documents({'status': 'open'}),
            'media_files': db.media.count_documents({}),
        },
        'content_by_category': [
            {
                'category': r['_id'],
                'total': r['total'],
                'published': r['published'],
            }
            for r in content_by_category
        ],
        'users_by_role': [{'role': r['_id'], 'count': r['count']} for r in users_by_role],
    }


@router.get('/admin/audit-logs')
def get_audit_logs(u=Depends(require_admin), limit: int = 50):
    rows = list(db.audit_logs.find({}, {'_id': 0}).sort('created_at', -1).limit(min(limit, 200)))
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows


@router.get('/admin/backup/export')
def export_safe_backup(u=Depends(require_admin)):
    """Export sanitized non-credential collections for local backup."""
    def _norm(items):
        out = []
        for item in items:
            d = {k: v for k, v in item.items() if k != '_id'}
            for k, v in d.items():
                if isinstance(v, datetime):
                    d[k] = v.isoformat()
            out.append(d)
        return out

    record_audit_log(db, u['username'], u['role'], 'backup.export', 'snapshot')
    return {
        'exported_at': datetime.now(timezone.utc).isoformat(),
        'schema_version': '2.0.0',
        'content': _norm(db.content.find().sort('id', 1)),
        'subjects': _norm(db.subjects.find()),
        'timetable': _norm(db.timetable.find()),
        'themes': _norm(db.themes.find()),
    }
