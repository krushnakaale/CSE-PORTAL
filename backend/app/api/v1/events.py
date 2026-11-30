from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from app.database.mongo import db
from app.dependencies.auth import get_current_user

router = APIRouter(tags=['Events'])


@router.post('/events/{id}/register')
def event_register(id: int, u=Depends(get_current_user)):
    if u['role'] != 'student':
        raise HTTPException(status_code=403, detail='Only students can register for events')
    ev = db.content.find_one({'id': id, 'category': 'Events', 'published': True})
    if not ev:
        raise HTTPException(status_code=404, detail='Event not found')

    existing = db.event_registrations.find_one({'_id': f"{id}:{u['_id']}"})
    if existing:
        return {'ok': True, 'already_registered': True}

    max_cap = ev.get('max_participants')
    if isinstance(max_cap, int) and max_cap > 0:
        current_count = db.event_registrations.count_documents({'event_id': id})
        if current_count >= max_cap:
            raise HTTPException(status_code=409, detail='Event registration limit reached')

    db.event_registrations.insert_one(
        {
            '_id': f"{id}:{u['_id']}",
            'event_id': id,
            'username': u['username'],
            'created': datetime.now(timezone.utc),
        }
    )
    return {'ok': True}


@router.delete('/events/{id}/register')
def event_unregister(id: int, u=Depends(get_current_user)):
    if u['role'] != 'student':
        raise HTTPException(status_code=403, detail='Only students can cancel event registrations')
    res = db.event_registrations.delete_one({'_id': f"{id}:{u['_id']}"})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail='Registration not found')
    return {'ok': True}


@router.get('/events/registrations')
def registrations(u=Depends(get_current_user)):
    query = {} if u['role'] in ('admin', 'hod') else {'username': u['username']}
    rows = list(db.event_registrations.find(query, {'_id': 0}).limit(500))
    for r in rows:
        if isinstance(r.get('created'), datetime):
            r['created'] = r['created'].isoformat()
    return rows
