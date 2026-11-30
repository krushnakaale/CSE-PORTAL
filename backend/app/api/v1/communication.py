import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Request
from pymongo import ReturnDocument
from app.database.mongo import db
from app.dependencies.auth import get_current_user, require_hod_or_admin
from app.schemas.portal import (
    EnquiryCreate,
    EnquiryUpdate,
    FeedbackCreate,
    FeedbackReply,
    NotificationCreate,
)
from app.security.auth import record_audit_log

router = APIRouter(tags=['Communication'])

_enquiry_windows: dict[str, deque[float]] = defaultdict(deque)


def _str_doc(doc: dict) -> dict:
    out = {**doc, '_id': str(doc['_id'])}
    for k, v in out.items():
        if isinstance(v, datetime):
            out[k] = v.isoformat()
    return out


# ==============================================================================
# Public Enquiries
# ==============================================================================


@router.post('/enquiries')
def submit_enquiry(data: EnquiryCreate, request: Request):
    ip = request.client.host if request.client else 'unknown'
    now_mono = time.monotonic()
    q = _enquiry_windows[ip]
    while q and q[0] < now_mono - 300:
        q.popleft()
    if len(q) >= 5:
        raise HTTPException(status_code=429, detail='Too many enquiries submitted recently. Please try again shortly.')
    q.append(now_mono)

    now = datetime.now(timezone.utc)
    doc = {
        'name': data.name.strip(),
        'email': data.email.strip(),
        'topic': data.topic.strip(),
        'message': data.message.strip(),
        'status': 'open',
        'response_note': '',
        'created_at': now,
        'updated_at': now,
    }
    res = db.enquiries.insert_one(doc)
    return {'ok': True, 'id': str(res.inserted_id)}


@router.get('/enquiries')
def list_enquiries(u=Depends(require_hod_or_admin)):
    return [_str_doc(e) for e in db.enquiries.find().sort('created_at', -1).limit(200)]


@router.patch('/enquiries/{id}')
def update_enquiry(id: str, data: EnquiryUpdate, u=Depends(require_hod_or_admin)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Enquiry not found')
    updated = db.enquiries.find_one_and_update(
        {'_id': ObjectId(id)},
        {
            '$set': {
                'status': data.status,
                'response_note': data.response_note.strip(),
                'handled_by': u['username'],
                'updated_at': datetime.now(timezone.utc),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=404, detail='Enquiry not found')
    return _str_doc(updated)


# ==============================================================================
# Authenticated Feedback
# ==============================================================================


@router.post('/feedback')
def submit_feedback(data: FeedbackCreate, u=Depends(get_current_user)):
    now = datetime.now(timezone.utc)
    doc = {
        'username': u['username'],
        'role': u['role'],
        'category': data.category,
        'subject': data.subject.strip(),
        'message': data.message.strip(),
        'rating': data.rating,
        'status': 'open',
        'reply': '',
        'created_at': now,
        'updated_at': now,
    }
    res = db.feedback.insert_one(doc)
    doc['_id'] = res.inserted_id
    return _str_doc(doc)


@router.get('/feedback')
def list_feedback(u=Depends(get_current_user)):
    query = {} if u['role'] in ('admin', 'hod') else {'username': u['username']}
    return [_str_doc(f) for f in db.feedback.find(query).sort('created_at', -1).limit(200)]


@router.patch('/feedback/{id}')
def reply_feedback(id: str, data: FeedbackReply, u=Depends(require_hod_or_admin)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Feedback item not found')
    updated = db.feedback.find_one_and_update(
        {'_id': ObjectId(id)},
        {
            '$set': {
                'status': data.status,
                'reply': data.reply.strip(),
                'responded_by': u['username'],
                'updated_at': datetime.now(timezone.utc),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(status_code=404, detail='Feedback item not found')
    return _str_doc(updated)


# ==============================================================================
# Role-Aware Notifications
# ==============================================================================


@router.get('/notifications')
def list_notifications(u=Depends(get_current_user)):
    query = {'target_role': {'$in': ['all', u['role']]}}
    rows = list(db.notifications.find(query).sort('created_at', -1).limit(50))
    uname = u['username']
    result = []
    for n in rows:
        item = _str_doc(n)
        read_by = item.pop('read_by', [])
        item['read'] = uname in read_by
        result.append(item)
    return result


@router.post('/notifications')
def create_notification(data: NotificationCreate, u=Depends(require_hod_or_admin)):
    now = datetime.now(timezone.utc)
    doc = {
        'title': data.title.strip(),
        'message': data.message.strip(),
        'target_role': data.target_role,
        'priority': data.priority,
        'created_by': u['username'],
        'read_by': [],
        'created_at': now,
    }
    res = db.notifications.insert_one(doc)
    doc['_id'] = res.inserted_id
    record_audit_log(db, u['username'], u['role'], 'notification.create', data.target_role, data.title)
    out = _str_doc(doc)
    out['read'] = False
    out.pop('read_by', None)
    return out


@router.post('/notifications/{id}/read')
def mark_notification_read(id: str, u=Depends(get_current_user)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Notification not found')
    res = db.notifications.update_one(
        {'_id': ObjectId(id)},
        {'$addToSet': {'read_by': u['username']}},
    )
    if not res.matched_count:
        raise HTTPException(status_code=404, detail='Notification not found')
    return {'ok': True}
