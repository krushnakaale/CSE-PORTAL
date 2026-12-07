import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from app.core.config import ALLOWED_UPLOAD_EXTENSIONS, MAX_UPLOAD_BYTES, PUBLIC_STORAGE_DIR
from app.database.mongo import db
from app.dependencies.auth import require_admin, require_staff
from app.security.auth import (
    record_audit_log,
    safe_resolve_in_dir,
    validate_file_magic,
    validate_upload_metadata,
)

router = APIRouter(tags=['Media & Uploads'])


@router.get('/media')
def list_media(kind: str | None = None):
    query = {'kind': kind} if kind else {}
    rows = list(db.media.find(query, {'_id': 0}).sort('created_at', -1).limit(200))
    for r in rows:
        if isinstance(r.get('created_at'), datetime):
            r['created_at'] = r['created_at'].isoformat()
    return rows


@router.post('/media/upload')
async def upload_media(
    file: UploadFile = File(...),
    title: str = Form(default=''),
    kind: str = Form(default='document'),
    u=Depends(require_staff),
):
    ext = validate_upload_metadata(file.filename or '', file.content_type)
    content = await file.read()
    if not content:
        raise HTTPException(status_code=422, detail='Uploaded file is empty')
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail='File exceeds 10 MB upload limit')
    validate_file_magic(ext, content)

    media_id = uuid.uuid4().hex[:16]
    stored_filename = f'{media_id}{ext}'
    dest = safe_resolve_in_dir(PUBLIC_STORAGE_DIR, stored_filename)
    PUBLIC_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)

    doc = {
        'media_id': media_id,
        'original_name': (file.filename or stored_filename)[:140],
        'stored_name': stored_filename,
        'title': title.strip() or (file.filename or stored_filename)[:140],
        'kind': kind.strip() or ('image' if ext != '.pdf' else 'pdf'),
        'size_bytes': len(content),
        'mime': file.content_type or 'application/octet-stream',
        'url': f'/api/v1/media/file/{stored_filename}',
        'uploaded_by': u['username'],
        'created_at': datetime.now(timezone.utc),
    }
    db.media.insert_one(doc)
    record_audit_log(db, u['username'], u['role'], 'media.upload', stored_filename, doc['title'])
    return {**{k: v for k, v in doc.items() if k != '_id'}, 'created_at': doc['created_at'].isoformat()}


@router.get('/media/file/{filename}')
def serve_media_file(filename: str):
    target = safe_resolve_in_dir(PUBLIC_STORAGE_DIR, filename)
    if target.suffix.lower() not in ALLOWED_UPLOAD_EXTENSIONS or not target.is_file():
        raise HTTPException(status_code=404, detail='File not found')
    return FileResponse(path=target)


@router.delete('/media/{media_id}')
def delete_media(media_id: str, u=Depends(require_admin)):
    doc = db.media.find_one_and_delete({'media_id': media_id})
    if not doc:
        raise HTTPException(status_code=404, detail='Media record not found')
    try:
        target = safe_resolve_in_dir(PUBLIC_STORAGE_DIR, doc['stored_name'])
        if target.is_file():
            target.unlink()
    except HTTPException:
        pass
    record_audit_log(db, u['username'], u['role'], 'media.delete', media_id)
    return {'ok': True}
