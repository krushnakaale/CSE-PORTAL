"""Student Master Directory (CSV/XLSX import), Academic Config, Faculty Allocations, Semester Promotion & Admin Security Center."""

from __future__ import annotations

import csv
import io
import math
import re
import uuid
import xml.etree.ElementTree as ET
import zipfile
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from pydantic import BaseModel, Field

from app.core.config import DEPARTMENT_NAME, SEMESTER_YEAR_MAP
from app.database.mongo import db
from app.dependencies.auth import (
    compute_year_of_study,
    get_current_user,
    parse_semester_number,
    require_admin,
    require_hod_or_admin,
    require_recent_reauth_staff,
    require_staff,
    resolve_user_status,
)
from app.security.auth import record_audit_log

router = APIRouter(tags=['Academic Administration & Security'])

MAX_IMPORT_BYTES = 5 * 1024 * 1024


# ==============================================================================
# Pydantic Models
# ==============================================================================


class StudentMasterCreate(BaseModel):
    enrollment_number: str = Field(min_length=3, max_length=50)
    roll_number: str = Field(default='', max_length=40)
    full_name: str = Field(min_length=2, max_length=120)
    registered_email: str = Field(min_length=5, max_length=150)
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    admission_year: str = Field(default='', max_length=20)
    academic_year: str = Field(min_length=4, max_length=30)
    batch: str = Field(default='', max_length=30)
    current_semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    academic_status: Literal['active', 'backlog', 'detained', 'repeat', 'lateral_entry', 'graduated'] = 'active'


class StudentMasterUpdate(BaseModel):
    roll_number: Optional[str] = Field(default=None, max_length=40)
    full_name: Optional[str] = Field(default=None, max_length=120)
    registered_email: Optional[str] = Field(default=None, max_length=150)
    academic_year: Optional[str] = Field(default=None, max_length=30)
    batch: Optional[str] = Field(default=None, max_length=30)
    current_semester: Optional[str] = Field(default=None, max_length=30)
    division: Optional[str] = Field(default=None, max_length=20)
    academic_status: Optional[Literal['active', 'backlog', 'detained', 'repeat', 'lateral_entry', 'graduated']] = None


class ImportCommitPayload(BaseModel):
    rows: list[StudentMasterCreate] = Field(min_length=1, max_length=1000)
    overwrite_existing: bool = False


class AcademicYearPayload(BaseModel):
    year: str = Field(min_length=4, max_length=30)
    is_current: bool = False
    active: bool = True


class DivisionPayload(BaseModel):
    code: str = Field(min_length=1, max_length=20)
    batches: list[str] = Field(default_factory=list)
    active: bool = True


class AllocationCreatePayload(BaseModel):
    faculty_username: str = Field(min_length=2, max_length=100)
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    academic_year: str = Field(min_length=4, max_length=30)
    semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    subject_code: str = Field(min_length=2, max_length=20)
    student_group: str = Field(default='', max_length=60)
    teaching_type: Literal['Theory', 'Practical', 'Tutorial'] = 'Theory'
    batch: str = Field(default='', max_length=20)


class PromotionItem(BaseModel):
    student_id: str = Field(min_length=3, max_length=60)
    action: Literal['promote', 'backlog_promote', 'detain', 'repeat', 'lateral_entry', 'graduate']
    target_semester: Optional[str] = Field(default=None, max_length=30)
    target_academic_year: Optional[str] = Field(default=None, max_length=30)
    target_division: Optional[str] = Field(default=None, max_length=20)
    target_batch: Optional[str] = Field(default=None, max_length=30)
    remarks: str = Field(default='', max_length=300)


class PromotionExecutePayload(BaseModel):
    items: list[PromotionItem] = Field(min_length=1, max_length=300)


# ==============================================================================
# Native CSV + XLSX Spreadsheet Parser (No Extra Packages Required)
# ==============================================================================


def _col_index(cell_ref: str) -> int:
    col = ''.join(ch for ch in cell_ref if ch.isalpha()).upper()
    idx = 0
    for ch in col:
        idx = idx * 26 + (ord(ch) - ord('A') + 1)
    return max(0, idx - 1)


def _parse_xlsx_rows(raw: bytes) -> list[dict[str, str]]:
    with zipfile.ZipFile(io.BytesIO(raw)) as zf:
        shared: list[str] = []
        if 'xl/sharedStrings.xml' in zf.namelist():
            root_ss = ET.fromstring(zf.read('xl/sharedStrings.xml'))
            for si in root_ss:
                texts = [t.text or '' for t in si.iter() if t.tag.endswith('}t')]
                shared.append(''.join(texts))

        sheet_name = next((n for n in sorted(zf.namelist()) if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')), None)
        if not sheet_name:
            raise ValueError('Workbook contains no worksheet')
        root_sh = ET.fromstring(zf.read(sheet_name))

        grid: list[list[str]] = []
        for row_el in root_sh.iter():
            if not row_el.tag.endswith('}row'):
                continue
            row_vals: dict[int, str] = {}
            max_col = -1
            for c_el in row_el:
                if not c_el.tag.endswith('}c'):
                    continue
                col_i = _col_index(c_el.attrib.get('r', f'A{len(grid)+1}'))
                max_col = max(max_col, col_i)
                ctype = c_el.attrib.get('t', '')
                val = ''
                if ctype == 'inlineStr':
                    val = ''.join(t.text or '' for t in c_el.iter() if t.tag.endswith('}t'))
                else:
                    v_el = next((ch for ch in c_el if ch.tag.endswith('}v')), None)
                    if v_el is not None and v_el.text is not None:
                        if ctype == 's':
                            s_idx = int(v_el.text)
                            val = shared[s_idx] if 0 <= s_idx < len(shared) else ''
                        else:
                            val = v_el.text
                row_vals[col_i] = val.strip()
            if max_col >= 0:
                grid.append([row_vals.get(i, '') for i in range(max_col + 1)])

    if len(grid) < 2:
        return []
    headers = [h.strip().lower().replace(' ', '_') for h in grid[0]]
    return [{headers[i]: (r[i] if i < len(r) else '') for i in range(len(headers)) if headers[i]} for r in grid[1:] if any(r)]


def _parse_spreadsheet_rows(filename: str, raw: bytes) -> list[dict[str, str]]:
    ext = (filename or '').lower().rsplit('.', 1)[-1]
    if ext == 'csv':
        text = raw.decode('utf-8-sig', errors='replace')
        reader = csv.DictReader(io.StringIO(text))
        return [{(k or '').strip().lower().replace(' ', '_'): (v or '').strip() for k, v in row.items() if k} for row in reader]
    if ext == 'xlsx':
        return _parse_xlsx_rows(raw)
    raise HTTPException(status_code=422, detail='Only .csv or .xlsx spreadsheets are supported.')


def _normalize_master_row(raw: dict[str, str]) -> dict:
    return {
        'enrollment_number': (raw.get('enrollment_number') or raw.get('enrollment_no') or raw.get('enrollment') or '').strip().upper(),
        'roll_number': (raw.get('roll_number') or raw.get('roll_no') or '').strip(),
        'full_name': (raw.get('full_name') or raw.get('name') or raw.get('student_name') or '').strip(),
        'registered_email': (raw.get('registered_email') or raw.get('email') or '').strip(),
        'department': (raw.get('department') or DEPARTMENT_NAME).strip(),
        'admission_year': (raw.get('admission_year') or '').strip(),
        'academic_year': (raw.get('academic_year') or '2025-26').strip(),
        'batch': (raw.get('batch') or '').strip(),
        'current_semester': (raw.get('current_semester') or raw.get('semester') or '').strip(),
        'division': (raw.get('division') or 'A').strip().upper(),
        'academic_status': (raw.get('academic_status') or 'active').strip().lower(),
    }


def _clean_doc(d: dict) -> dict:
    out = {**d}
    if '_id' in out:
        out['_id'] = str(out['_id'])
    for k, v in out.items():
        if isinstance(v, datetime):
            out[k] = v.isoformat()
    return out


# ==============================================================================
# Student Master Directory + Validated CSV/XLSX Import
# ==============================================================================


@router.get('/admin/student-master')
def list_student_master(
    q: str = Query(default='', max_length=120),
    semester: str = Query(default='all', max_length=30),
    division: str = Query(default='all', max_length=20),
    academic_year: str = Query(default='all', max_length=30),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=100),
    u=Depends(require_hod_or_admin),
):
    query: dict = {}
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    if semester != 'all':
        query['current_semester'] = semester
    if division != 'all':
        query['division'] = division.upper()
    if academic_year != 'all':
        query['academic_year'] = academic_year
    if q.strip():
        rx = {'$regex': re.escape(q.strip()), '$options': 'i'}
        query['$or'] = [
            {'enrollment_number': rx},
            {'full_name': rx},
            {'registered_email': rx},
            {'roll_number': rx},
            {'student_id': rx},
        ]

    total = db.student_master.count_documents(query)
    pages = max(1, math.ceil(total / limit))
    safe_page = min(page, pages)
    rows = (
        db.student_master.find(query)
        .sort([('current_semester', 1), ('division', 1), ('enrollment_number', 1)])
        .skip((safe_page - 1) * limit)
        .limit(limit)
    )
    return {
        'items': [_clean_doc(r) for r in rows],
        'total': total,
        'page': safe_page,
        'limit': limit,
        'pages': pages,
    }


@router.post('/admin/student-master')
def create_student_master(data: StudentMasterCreate, u=Depends(require_hod_or_admin)):
    if u['role'] == 'hod' and data.department.strip() != u.get('department', DEPARTMENT_NAME):
        raise HTTPException(status_code=403, detail='HOD can only manage students within own department.')
    enroll = data.enrollment_number.strip().upper()
    if db.student_master.find_one({'enrollment_number': enroll}):
        raise HTTPException(status_code=409, detail=f'Enrollment {enroll} already exists in student master.')
    sem_num = parse_semester_number(data.current_semester)
    if not sem_num:
        raise HTTPException(status_code=422, detail='Valid semester (1-8) required.')

    sem_doc = db.semesters.find_one({'number': sem_num}) or {}
    sem_name = sem_doc.get('name', data.current_semester.strip())
    now = datetime.now(timezone.utc)
    doc = {
        'student_id': f'STU-{uuid.uuid4().hex[:10].upper()}',
        'enrollment_number': enroll,
        'roll_number': data.roll_number.strip(),
        'full_name': data.full_name.strip(),
        'registered_email': data.registered_email.strip(),
        'registered_email_lower': data.registered_email.strip().lower(),
        'department': data.department.strip(),
        'admission_year': data.admission_year.strip(),
        'academic_year': data.academic_year.strip(),
        'batch': data.batch.strip(),
        'current_semester': sem_name,
        'semester_num': sem_num,
        'year_of_study': compute_year_of_study(sem_num),
        'division': data.division.strip().upper(),
        'academic_status': data.academic_status,
        'account_status': 'unregistered',
        'claimed_username': '',
        'created_by': u['username'],
        'created_at': now,
        'updated_at': now,
    }
    db.student_master.insert_one(doc)
    record_audit_log(db, u['username'], u['role'], 'student_master.create', enroll, sem_name)
    return _clean_doc(doc)


@router.put('/admin/student-master/{student_id}')
def update_student_master(student_id: str, data: StudentMasterUpdate, u=Depends(require_hod_or_admin)):
    existing = db.student_master.find_one({'student_id': student_id})
    if not existing:
        raise HTTPException(status_code=404, detail='Student master record not found.')
    if u['role'] == 'hod' and existing.get('department') != u.get('department', DEPARTMENT_NAME):
        raise HTTPException(status_code=403, detail='Department access restricted.')

    updates: dict = {}
    for k, v in data.model_dump(exclude_none=True).items():
        if k == 'registered_email':
            updates['registered_email'] = v.strip()
            updates['registered_email_lower'] = v.strip().lower()
        elif k == 'current_semester':
            sem_num = parse_semester_number(v)
            if not sem_num:
                raise HTTPException(status_code=422, detail='Valid semester required.')
            sem_doc = db.semesters.find_one({'number': sem_num}) or {}
            updates['current_semester'] = sem_doc.get('name', v.strip())
            updates['semester_num'] = sem_num
            updates['year_of_study'] = compute_year_of_study(sem_num)
        elif k == 'division':
            updates['division'] = v.strip().upper()
        else:
            updates[k] = v.strip() if isinstance(v, str) else v

    updates['updated_at'] = datetime.now(timezone.utc)
    updated = db.student_master.find_one_and_update({'student_id': student_id}, {'$set': updates}, return_document=True)
    # Propagate safe academic synchronization to linked user account
    if existing.get('claimed_username'):
        user_sync = {}
        for fld in ('full_name', 'roll_number', 'academic_year', 'batch', 'division', 'year_of_study'):
            if fld in updates:
                user_sync[fld] = updates[fld]
        if 'current_semester' in updates:
            user_sync['semester'] = updates['current_semester']
            user_sync['semester_num'] = updates['semester_num']
        if user_sync:
            db.users.update_one({'username': existing['claimed_username']}, {'$set': user_sync})

    record_audit_log(db, u['username'], u['role'], 'student_master.update', student_id, ','.join(updates.keys()))
    return _clean_doc(updated)


@router.post('/admin/student-master/import-preview')
async def preview_student_master_import(file: UploadFile = File(...), u=Depends(require_hod_or_admin)):
    raw = await file.read()
    if not raw or len(raw) > MAX_IMPORT_BYTES:
        raise HTTPException(status_code=422, detail='Spreadsheet file must be non-empty and under 5 MB.')
    try:
        raw_rows = _parse_spreadsheet_rows(file.filename or '', raw)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f'Could not parse spreadsheet: {exc}') from exc

    seen_in_file: set[str] = set()
    existing_enrolls = {r['enrollment_number'] for r in db.student_master.find({}, {'enrollment_number': 1})}
    preview_rows = []
    error_count = 0
    for idx, rr in enumerate(raw_rows[:1000], start=2):
        norm = _normalize_master_row(rr)
        errs = []
        enroll = norm['enrollment_number']
        if not enroll:
            errs.append('Missing enrollment_number')
        elif enroll in seen_in_file:
            errs.append('Duplicate enrollment_number in file')
        seen_in_file.add(enroll)
        if not norm['full_name'] or len(norm['full_name']) < 2:
            errs.append('Missing full_name')
        if '@' not in norm['registered_email']:
            errs.append('Invalid registered_email')
        if not parse_semester_number(norm['current_semester']):
            errs.append('Invalid current_semester')
        if norm['academic_status'] not in {'active', 'backlog', 'detained', 'repeat', 'lateral_entry', 'graduated'}:
            errs.append('Unsupported academic_status')
        if u['role'] == 'hod' and norm['department'] != u.get('department', DEPARTMENT_NAME):
            errs.append('Outside HOD department scope')
        if errs:
            error_count += 1
        preview_rows.append(
            {
                'row_number': idx,
                'data': norm,
                'exists_in_db': enroll in existing_enrolls,
                'errors': errs,
                'valid': len(errs) == 0,
            }
        )
    return {
        'total_rows': len(preview_rows),
        'valid_rows': len(preview_rows) - error_count,
        'error_rows': error_count,
        'rows': preview_rows,
    }


@router.post('/admin/student-master/import-commit')
def commit_student_master_import(payload: ImportCommitPayload, u=Depends(require_hod_or_admin)):
    inserted = 0
    updated = 0
    skipped = 0
    now = datetime.now(timezone.utc)
    for row in payload.rows:
        if u['role'] == 'hod' and row.department.strip() != u.get('department', DEPARTMENT_NAME):
            skipped += 1
            continue
        enroll = row.enrollment_number.strip().upper()
        sem_num = parse_semester_number(row.current_semester)
        if not sem_num:
            skipped += 1
            continue
        sem_doc = db.semesters.find_one({'number': sem_num}) or {}
        sem_name = sem_doc.get('name', row.current_semester.strip())
        existing = db.student_master.find_one({'enrollment_number': enroll})
        if existing and not payload.overwrite_existing:
            skipped += 1
            continue

        fields = {
            'roll_number': row.roll_number.strip(),
            'full_name': row.full_name.strip(),
            'registered_email': row.registered_email.strip(),
            'registered_email_lower': row.registered_email.strip().lower(),
            'department': row.department.strip(),
            'admission_year': row.admission_year.strip(),
            'academic_year': row.academic_year.strip(),
            'batch': row.batch.strip(),
            'current_semester': sem_name,
            'semester_num': sem_num,
            'year_of_study': compute_year_of_study(sem_num),
            'division': row.division.strip().upper(),
            'academic_status': row.academic_status,
            'updated_at': now,
        }
        if existing:
            db.student_master.update_one({'_id': existing['_id']}, {'$set': fields})
            updated += 1
        else:
            db.student_master.insert_one(
                {
                    'student_id': f'STU-{uuid.uuid4().hex[:10].upper()}',
                    'enrollment_number': enroll,
                    **fields,
                    'account_status': 'unregistered',
                    'claimed_username': '',
                    'created_by': u['username'],
                    'created_at': now,
                }
            )
            inserted += 1

    record_audit_log(db, u['username'], u['role'], 'student_master.import', f'ins={inserted}', f'upd={updated},skip={skipped}')
    return {'ok': True, 'inserted': inserted, 'updated': updated, 'skipped': skipped}


# ==============================================================================
# Academic Configuration (Years, Semesters, Divisions & Batches)
# ==============================================================================


@router.get('/admin/academic-config')
def get_academic_config(u=Depends(require_staff)):
    years = list(db.academic_years.find({}, {'_id': 0}).sort('year', -1))
    semesters = list(db.semesters.find({}, {'_id': 0}).sort('number', 1))
    divisions = list(db.divisions.find({}, {'_id': 0}).sort('code', 1))
    return {'academic_years': years, 'semesters': semesters, 'divisions': divisions}


@router.post('/admin/academic-config/years')
def upsert_academic_year(data: AcademicYearPayload, u=Depends(require_hod_or_admin)):
    if data.is_current:
        db.academic_years.update_many({}, {'$set': {'is_current': False}})
    db.academic_years.update_one(
        {'year': data.year.strip()},
        {'$set': {'is_current': data.is_current, 'active': data.active}},
        upsert=True,
    )
    record_audit_log(db, u['username'], u['role'], 'academic_year.upsert', data.year.strip())
    return {'ok': True}


@router.post('/admin/academic-config/divisions')
def upsert_division(data: DivisionPayload, u=Depends(require_hod_or_admin)):
    code = data.code.strip().upper()
    db.divisions.update_one(
        {'code': code},
        {'$set': {'batches': [b.strip() for b in data.batches if b.strip()], 'active': data.active}},
        upsert=True,
    )
    record_audit_log(db, u['username'], u['role'], 'division.upsert', code)
    return {'ok': True}


# ==============================================================================
# Faculty Allocations (Subject / Semester / Division Ownership)
# ==============================================================================


@router.get('/allocations')
def list_allocations(u=Depends(require_staff), faculty_username: str | None = None):
    query: dict = {'status': {'$ne': 'revoked'}}
    if u['role'] == 'faculty':
        query['faculty_username'] = u['username']
    elif faculty_username:
        query['faculty_username'] = faculty_username.strip()
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    rows = db.faculty_allocations.find(query).sort([('semester', 1), ('division', 1), ('subject_code', 1)])
    return [_clean_doc(r) for r in rows]


@router.post('/allocations')
def create_allocation(data: AllocationCreatePayload, u=Depends(require_hod_or_admin)):
    if u['role'] == 'hod' and data.department.strip() != u.get('department', DEPARTMENT_NAME):
        raise HTTPException(status_code=403, detail='HOD allocations restricted to own department.')
    fac = db.users.find_one({'username': data.faculty_username.strip(), 'role': {'$in': ['faculty', 'hod']}})
    if not fac:
        raise HTTPException(status_code=422, detail='Faculty account not found.')
    code = data.subject_code.strip().upper()
    if not db.subjects.find_one({'code': code}):
        raise HTTPException(status_code=422, detail=f'Subject code {code} does not exist.')

    batch_clean = data.batch.strip().upper()
    doc = {
        'faculty_username': fac['username'],
        'faculty_name': fac.get('full_name') or fac['username'],
        'faculty_id': fac.get('faculty_id') or fac.get('employee_id') or fac['username'],
        'department': data.department.strip(),
        'academic_year': data.academic_year.strip(),
        'semester': data.semester.strip(),
        'semester_num': parse_semester_number(data.semester),
        'division': data.division.strip().upper(),
        'subject_code': code,
        'teaching_type': data.teaching_type,
        'batch': batch_clean,
        'student_group': data.student_group.strip() or batch_clean,
        'status': 'active',
        'assigned_by': u['username'],
        'created_at': datetime.now(timezone.utc),
    }
    try:
        res = db.faculty_allocations.insert_one(doc)
        doc['_id'] = res.inserted_id
    except Exception:
        raise HTTPException(status_code=409, detail='This faculty allocation already exists.')
    if not fac.get('allocation_scoped'):
        db.users.update_one({'_id': fac['_id']}, {'$set': {'allocation_scoped': True}})
    record_audit_log(db, u['username'], u['role'], 'allocation.create', fac['username'], f'{code} ({doc["semester"]} Div {doc["division"]})')
    return _clean_doc(doc)


@router.delete('/allocations/{id}')
def delete_allocation(id: str, u=Depends(require_hod_or_admin)):
    from bson import ObjectId

    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Allocation not found.')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    existing = db.faculty_allocations.find_one(query)
    if not existing:
        raise HTTPException(status_code=404, detail='Allocation not found.')
    db.users.update_one({'username': existing['faculty_username']}, {'$set': {'allocation_scoped': True}})
    db.faculty_allocations.delete_one(query)
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'allocation.delete',
        existing.get('faculty_username', ''),
        f'{existing.get("subject_code")} ({existing.get("semester")} Div {existing.get("division")})',
    )
    return {'ok': True}


# ==============================================================================
# Controlled Semester Promotion Engine (Preview + Reauth Execute + History)
# ==============================================================================


@router.post('/admin/promotions/preview')
def preview_promotions(payload: PromotionExecutePayload, u=Depends(require_hod_or_admin)):
    roman = {1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII'}
    results = []
    for item in payload.items:
        master = db.student_master.find_one({'student_id': item.student_id})
        if not master:
            results.append({'student_id': item.student_id, 'eligible': False, 'reason': 'Student not found'})
            continue
        if u['role'] == 'hod' and master.get('department') != u.get('department', DEPARTMENT_NAME):
            results.append({'student_id': item.student_id, 'eligible': False, 'reason': 'Outside HOD department'})
            continue

        cur_num = master.get('semester_num') or parse_semester_number(master.get('current_semester')) or 1
        cur_sem = master.get('current_semester', f'Semester {roman[cur_num]}')
        cur_ay = master.get('academic_year', '')

        dup_log = db.promotion_logs.find_one(
            {'student_id': item.student_id, 'from_semester': cur_sem, 'from_academic_year': cur_ay, 'action': {'$in': ['promote', 'graduate']}}
        )
        if dup_log and item.action in {'promote', 'graduate'}:
            results.append({'student_id': item.student_id, 'enrollment_number': master['enrollment_number'], 'eligible': False, 'reason': f'Already promoted from {cur_sem} ({cur_ay})'})
            continue

        if item.action in {'promote', 'backlog_promote'}:
            if cur_num >= 8:
                results.append({'student_id': item.student_id, 'enrollment_number': master['enrollment_number'], 'eligible': False, 'reason': 'Semester 8 must use graduate action'})
                continue
            next_num = cur_num + 1
            next_sem = f'Semester {roman[next_num]}'
            next_status = 'backlog' if item.action == 'backlog_promote' else 'active'
        elif item.action == 'graduate':
            if cur_num < 8:
                results.append({'student_id': item.student_id, 'enrollment_number': master['enrollment_number'], 'eligible': False, 'reason': 'Only Semester 8 students can graduate'})
                continue
            next_num = 8
            next_sem = 'Graduated'
            next_status = 'graduated'
        elif item.action == 'lateral_entry':
            next_num = parse_semester_number(item.target_semester) or 3
            next_sem = f'Semester {roman[next_num]}'
            next_status = 'lateral_entry'
        elif item.action in {'detain', 'repeat'}:
            next_num = cur_num
            next_sem = item.target_semester or cur_sem
            next_status = 'detained' if item.action == 'detain' else 'repeat'
        else:
            next_num = cur_num
            next_sem = cur_sem
            next_status = 'active'

        results.append({
            'student_id': item.student_id,
            'enrollment_number': master['enrollment_number'],
            'full_name': master['full_name'],
            'eligible': True,
            'from_semester': cur_sem,
            'to_semester': item.target_semester or next_sem,
            'to_semester_num': next_num,
            'to_academic_year': item.target_academic_year or cur_ay,
            'to_division': (item.target_division or master.get('division', 'A')).upper(),
            'to_academic_status': next_status,
            'action': item.action,
        })
    return {'items': results}


@router.post('/admin/promotions/execute')
def execute_promotions(payload: PromotionExecutePayload, u=Depends(require_recent_reauth_staff)):
    preview = preview_promotions(payload, u)['items']
    batch_id = uuid.uuid4().hex[:12]
    now = datetime.now(timezone.utc)
    processed = 0
    skipped = []

    for prev_item, raw_item in zip(preview, payload.items):
        if not prev_item.get('eligible'):
            skipped.append({'student_id': raw_item.student_id, 'reason': prev_item.get('reason', 'Ineligible')})
            continue
        master = db.student_master.find_one({'student_id': raw_item.student_id})
        if not master:
            continue

        # 1. Preserve immutable semester snapshot cleanly in semester_history before moving forward
        db.semester_history.insert_one(
            {
                'student_id': master['student_id'],
                'enrollment_number': master['enrollment_number'],
                'semester': master.get('current_semester', ''),
                'semester_num': master.get('semester_num') or parse_semester_number(master.get('current_semester')) or 1,
                'academic_year': master.get('academic_year', ''),
                'division': master.get('division', ''),
                'batch': master.get('batch', ''),
                'academic_status': master.get('academic_status', 'active'),
                'action_taken': raw_item.action,
                'recorded_by': u['username'],
                'recorded_at': now,
            }
        )

        # 2. Update master record & synced linked login user without touching login password/username
        new_num = prev_item['to_semester_num']
        new_sem = prev_item['to_semester']
        new_ay = prev_item['to_academic_year']
        new_div = prev_item['to_division']
        new_batch = raw_item.target_batch.strip() if raw_item.target_batch else master.get('batch', '')
        new_status = prev_item['to_academic_status']

        db.student_master.update_one(
            {'student_id': master['student_id']},
            {
                '$set': {
                    'current_semester': new_sem,
                    'semester_num': new_num,
                    'year_of_study': 'Graduated' if new_status == 'graduated' else compute_year_of_study(new_num),
                    'academic_year': new_ay,
                    'division': new_div,
                    'batch': new_batch,
                    'academic_status': new_status,
                    'updated_at': now,
                }
            },
        )
        if master.get('claimed_username'):
            db.users.update_one(
                {'username': master['claimed_username']},
                {
                    '$set': {
                        'semester': new_sem,
                        'semester_num': new_num,
                        'year_of_study': 'Graduated' if new_status == 'graduated' else compute_year_of_study(new_num),
                        'academic_year': new_ay,
                        'division': new_div,
                        'batch': new_batch,
                        'updated_at': now,
                    }
                },
            )

        # 3. Record promotion audit log
        db.promotion_logs.insert_one(
            {
                'batch_id': batch_id,
                'student_id': master['student_id'],
                'enrollment_number': master['enrollment_number'],
                'action': raw_item.action,
                'from_semester': prev_item['from_semester'],
                'to_semester': new_sem,
                'from_academic_year': master.get('academic_year', ''),
                'to_academic_year': new_ay,
                'remarks': raw_item.remarks.strip(),
                'executed_by': u['username'],
                'created_at': now,
            }
        )
        processed += 1

    record_audit_log(db, u['username'], u['role'], 'promotion.execute', batch_id, f'processed={processed},skipped={len(skipped)}')
    return {'ok': True, 'batch_id': batch_id, 'processed': processed, 'skipped': skipped}


@router.get('/admin/promotions/logs')
def get_promotion_logs(u=Depends(require_hod_or_admin), limit: int = 50):
    rows = db.promotion_logs.find({}, {'_id': 0}).sort('created_at', -1).limit(min(limit, 200))
    return [_clean_doc(r) for r in rows]


@router.get('/student/academic-history')
def get_my_semester_history(u=Depends(get_current_user)):
    sid = u.get('student_id')
    if not sid:
        return []
    rows = db.semester_history.find({'student_id': sid}, {'_id': 0}).sort('semester_num', 1)
    return [_clean_doc(r) for r in rows]


# ==============================================================================
# Admin Security Center (Sessions, Pending Approvals, Auth Attempts, MFA, Audits)
# ==============================================================================


@router.get('/admin/security-center')
def get_security_center_overview(
    q: str = Query(default='', max_length=100),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=50),
    u=Depends(require_admin),
):
    now = datetime.now(timezone.utc)
    cutoff_24h = now - timedelta(hours=24)

    active_sessions_count = db.sessions.count_documents({'expires': {'$gt': now}, 'mfa_pending': {'$ne': True}})
    failed_24h = db.authentication_attempts.count_documents({'success': False, 'created_at': {'$gte': cutoff_24h}})
    pending_approvals = list(
        db.users.find({'status': 'pending_approval'}, {'password': 0, 'mfa_secret_enc': 0, 'mfa_pending_secret_enc': 0})
        .sort('created_at', 1)
        .limit(50)
    )
    suspended_accounts = list(
        db.users.find({'status': {'$in': ['suspended', 'pending_verification', 'deactivated']}}, {'password': 0, 'mfa_secret_enc': 0})
        .sort('updated_at', -1)
        .limit(50)
    )
    mfa_stats = {
        'admin_total': db.users.count_documents({'role': 'admin', 'active': {'$ne': False}}),
        'admin_enrolled': db.users.count_documents({'role': 'admin', 'mfa_enabled': True}),
        'hod_total': db.users.count_documents({'role': 'hod', 'active': {'$ne': False}}),
        'hod_enrolled': db.users.count_documents({'role': 'hod', 'mfa_enabled': True}),
        'faculty_enrolled': db.users.count_documents({'role': 'faculty', 'mfa_enabled': True}),
        'student_enrolled': db.users.count_documents({'role': 'student', 'mfa_enabled': True}),
    }

    attempt_query: dict = {}
    if q.strip():
        attempt_query['identifier'] = {'$regex': re.escape(q.strip()), '$options': 'i'}
    att_total = db.authentication_attempts.count_documents(attempt_query)
    att_pages = max(1, math.ceil(att_total / limit))
    safe_page = min(page, att_pages)
    attempts = list(
        db.authentication_attempts.find(attempt_query, {'_id': 0})
        .sort('created_at', -1)
        .skip((safe_page - 1) * limit)
        .limit(limit)
    )

    security_events = list(
        db.audit_logs.find(
            {'action': {'$regex': r'^(auth\.|user\.role_change|user\.status|user\.password_reset|profile\.email|promotion\.)'}},
            {'_id': 0},
        )
        .sort('created_at', -1)
        .limit(40)
    )

    return {
        'summary': {
            'active_sessions': active_sessions_count,
            'failed_logins_24h': failed_24h,
            'pending_approvals': len(pending_approvals),
            'suspended_or_inactive': len(suspended_accounts),
        },
        'mfa_stats': mfa_stats,
        'pending_approvals': [_clean_doc(p) for p in pending_approvals],
        'restricted_accounts': [_clean_doc(s) for s in suspended_accounts],
        'auth_attempts': {
            'items': [_clean_doc(a) for a in attempts],
            'total': att_total,
            'page': safe_page,
            'pages': att_pages,
        },
        'security_events': [_clean_doc(ev) for ev in security_events],
    }


class ApprovalDecisionPayload(BaseModel):
    decision: Literal['approve', 'reject']
    reason: str = Field(default='', max_length=300)


@router.get('/hod/student-approvals')
def list_pending_student_approvals(u=Depends(require_hod_or_admin)):
    query: dict = {'role': 'student', 'status': {'$in': ['pending_approval', 'pending_verification']}}
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    rows = db.users.find(query, {'password': 0, 'mfa_secret_enc': 0, 'mfa_pending_secret_enc': 0}).sort('created_at', 1)
    return [_clean_doc(r) for r in rows]


@router.post('/hod/student-approvals/{username}')
def decide_student_approval(username: str, payload: ApprovalDecisionPayload, u=Depends(require_hod_or_admin)):
    from app.security.email_service import send_transactional_email

    target = db.users.find_one({'username': username, 'role': 'student'})
    if not target:
        raise HTTPException(status_code=404, detail='Student registration not found.')
    if u['role'] == 'hod' and target.get('department', DEPARTMENT_NAME) != u.get('department', DEPARTMENT_NAME):
        raise HTTPException(status_code=403, detail='Department access restricted.')
    if resolve_user_status(target) != 'pending_approval' and payload.decision == 'approve':
        raise HTTPException(status_code=409, detail=f'Account status "{resolve_user_status(target)}" cannot be approved directly before email verification.')

    new_status = 'active' if payload.decision == 'approve' else 'rejected'
    is_active = payload.decision == 'approve'
    now = datetime.now(timezone.utc)
    db.users.update_one(
        {'_id': target['_id']},
        {'$set': {'status': new_status, 'active': is_active, 'approved_by': u['username'], 'updated_at': now}},
    )
    if target.get('student_id'):
        db.student_master.update_one(
            {'student_id': target['student_id']},
            {'$set': {'account_status': new_status, 'updated_at': now}},
        )
    if not is_active:
        db.sessions.delete_many({'user_id': target['_id']})
    if target.get('email'):
        send_transactional_email(
            target['email'],
            f'CSE-PORTAL Registration {new_status.title()}',
            f'Hello {target.get("full_name", username)},\nYour student account registration has been {new_status}. {payload.reason.strip()}',
        )
    record_audit_log(db, u['username'], u['role'], f'student.approval_{payload.decision}', username, payload.reason.strip())
    return {'ok': True, 'username': username, 'status': new_status, 'active': is_active}
