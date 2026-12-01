from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument
from app.database.mongo import db, next_sequence
from app.dependencies.auth import require_admin
from app.schemas.portal import EntrySchema
from app.security.auth import record_audit_log

router = APIRouter(tags=['CMS Content'])


def serialize_entry(e: dict) -> dict:
    return {
        'id': e['id'],
        'title': e['title'],
        'body': e['body'],
        'category': e['category'],
        'published': bool(e.get('published', False)),
        'updated_at': e['updated_at'].isoformat() if isinstance(e.get('updated_at'), datetime) else e.get('updated_at'),
    }


def _save_revision(entry: dict, actor: str, action: str) -> None:
    latest = db.content_revisions.find_one(
        {'content_id': entry['id']},
        sort=[('revision', -1)],
    )
    next_rev = (latest['revision'] + 1) if latest else 1
    db.content_revisions.insert_one(
        {
            'content_id': entry['id'],
            'revision': next_rev,
            'title': entry['title'],
            'body': entry['body'],
            'category': entry['category'],
            'published': bool(entry.get('published', False)),
            'edited_by': actor,
            'action': action,
            'created_at': datetime.now(timezone.utc),
        }
    )


@router.get('/content')
def public_content(category: str | None = None, q: str | None = None):
    query: dict = {'published': True}
    if category:
        query['category'] = category
    rows = list(db.content.find(query).sort('id', -1))
    if q:
        needle = q.strip().lower()
        rows = [
            e
            for e in rows
            if needle in f"{e['title']} {e['body']} {e['category']}".lower()
        ]
    return [serialize_entry(e) for e in rows]


@router.get('/public/department-stats')
def public_department_stats():
    """Return real MongoDB-driven department snapshot metrics without hardcoded counts."""
    cms_faculty = db.content.count_documents({'category': 'Faculty', 'published': True})
    user_faculty = db.users.count_documents({'role': 'faculty', 'active': {'$ne': False}})
    cms_courses = db.content.count_documents({'category': 'Academics', 'published': True})
    subj_courses = db.subjects.count_documents({})
    return {
        'faculty_count': max(cms_faculty, user_faculty),
        'courses_count': max(subj_courses, cms_courses),
        'labs_count': db.content.count_documents({'category': 'Infrastructure', 'published': True}),
        'projects_count': db.content.count_documents({'category': 'Projects', 'published': True}),
        'published_total': db.content.count_documents({'published': True}),
    }


@router.get('/admin/content')
def all_content(u=Depends(require_admin)):
    return [serialize_entry(e) for e in db.content.find().sort('id', -1)]


@router.post('/admin/content')
def create_content(data: EntrySchema, u=Depends(require_admin)):
    now = datetime.now(timezone.utc)
    new_id = next_sequence('content')
    e = {
        'id': new_id,
        **data.model_dump(),
        'created_at': now,
        'updated_at': now,
        'updated_by': u['username'],
    }
    db.content.insert_one(e)
    _save_revision(e, u['username'], 'create')
    record_audit_log(db, u['username'], u['role'], 'cms.create', f'content:{new_id}', data.title)
    return serialize_entry(e)


@router.put('/admin/content/{id}')
def update_content(id: int, data: EntrySchema, u=Depends(require_admin)):
    now = datetime.now(timezone.utc)
    e = db.content.find_one_and_update(
        {'id': id},
        {
            '$set': {
                **data.model_dump(),
                'updated_at': now,
                'updated_by': u['username'],
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not e:
        raise HTTPException(status_code=404, detail='Content entry not found')
    _save_revision(e, u['username'], 'update')
    record_audit_log(db, u['username'], u['role'], 'cms.update', f'content:{id}', data.title)
    return serialize_entry(e)


@router.delete('/admin/content/{id}')
def delete_content(id: int, u=Depends(require_admin)):
    if not db.content.delete_one({'id': id}).deleted_count:
        raise HTTPException(status_code=404, detail='Content entry not found')
    record_audit_log(db, u['username'], u['role'], 'cms.delete', f'content:{id}')
    return {'ok': True}


@router.get('/admin/content/{id}/revisions')
def list_revisions(id: int, u=Depends(require_admin)):
    rows = list(db.content_revisions.find({'content_id': id}, {'_id': 0}).sort('revision', -1).limit(20))
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows


@router.post('/admin/content/{id}/restore/{revision}')
def restore_revision(id: int, revision: int, u=Depends(require_admin)):
    rev = db.content_revisions.find_one({'content_id': id, 'revision': revision})
    if not rev:
        raise HTTPException(status_code=404, detail='Revision not found')
    now = datetime.now(timezone.utc)
    e = db.content.find_one_and_update(
        {'id': id},
        {
            '$set': {
                'title': rev['title'],
                'body': rev['body'],
                'category': rev['category'],
                'published': rev['published'],
                'updated_at': now,
                'updated_by': u['username'],
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not e:
        raise HTTPException(status_code=404, detail='Content entry not found')
    _save_revision(e, u['username'], f'restore_v{revision}')
    record_audit_log(db, u['username'], u['role'], 'cms.restore', f'content:{id}', f'Restored revision {revision}')
    return serialize_entry(e)
