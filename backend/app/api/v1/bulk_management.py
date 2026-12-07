"""Centralized Bulk Registration (Student, Faculty, Teaching Allocation), Workload, Coordinators & Safe Rollback."""

from __future__ import annotations

import math
import re
import threading
import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from app.core.config import ACTIVE_REG_SEMESTERS, DEPARTMENT_NAME
from app.database.mongo import db
from app.dependencies.auth import (
    compute_year_of_study,
    parse_semester_number,
    require_admin,
    require_admin_security_clearance,
    require_hod_or_admin,
    require_recent_reauth_staff,
)
from app.security.auth import otp_limiter, record_audit_log
from app.security.email_service import get_email_provider_status, send_transactional_email
from app.services.bulk_import_engine import build_export_bytes, build_smart_template, parse_spreadsheet_upload

router = APIRouter(tags=['Bulk Registration & Academic Management'])

EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
PHONE_DIGITS_RE = re.compile(r'[^0-9]')
FACULTY_ID_RE = re.compile(r'AT[0-9]{6}')
_IMPORT_LOCK = threading.Lock()


# ==============================================================================
# Validation Helpers & Schemas
# ==============================================================================


def _allowed_department(u: dict, requested: str | None = None) -> str:
    user_dept = (u.get('department') or DEPARTMENT_NAME).strip()
    if u['role'] == 'hod':
        if requested and requested.strip() and requested.strip() != user_dept:
            raise HTTPException(status_code=403, detail=f'HOD operations are restricted to department "{user_dept}".')
        return user_dept
    return (requested or user_dept or DEPARTMENT_NAME).strip()


def _require_sem_3_to_8(raw_sem: str | int) -> tuple[int, str, str]:
    sem_num = parse_semester_number(str(raw_sem))
    if not sem_num or sem_num not in ACTIVE_REG_SEMESTERS:
        raise HTTPException(
            status_code=422,
            detail='Only Second Year (Sem 3–4), Third Year (Sem 5–6), and Final Year (Sem 7–8) are supported for active registration and allocations.',
        )
    sem_doc = db.semesters.find_one({'number': sem_num}) or {}
    sem_name = sem_doc.get('name', f'Semester {sem_num}')
    return sem_num, sem_name, compute_year_of_study(sem_num)


def _derive_academic_year(requested_ay: str | None = None) -> str:
    if requested_ay and requested_ay.strip():
        return requested_ay.strip()
    cur = db.academic_years.find_one({'is_current': True, 'active': True}) or db.academic_years.find_one({'active': True})
    return cur['year'] if cur else '2025-26'


def _normalize_phone(raw_phone: str) -> tuple[bool, str]:
    s = (raw_phone or '').strip()
    digits = PHONE_DIGITS_RE.sub('', s)
    return (7 <= len(digits) <= 15), s


def _active_division_map() -> dict[str, list[str]]:
    return {d['code'].upper(): [str(b).strip().upper() for b in (d.get('batches') or []) if str(b).strip()] for d in db.divisions.find({'active': True})}


def _active_designations() -> dict[str, str]:
    return {d['name'].strip().lower(): d['name'].strip() for d in db.designations.find({'active': True})}


def _clean_doc(doc: dict) -> dict:
    out = {**doc}
    if '_id' in out:
        out['_id'] = str(out['_id'])
    for k, v in out.items():
        if isinstance(v, datetime):
            out[k] = v.isoformat()
    return out


def _record_import_batch(
    *,
    import_type: str,
    filename: str,
    u: dict,
    department: str,
    academic_year: str,
    semester: str,
    total_records: int,
    successful: int,
    rejected: int,
    skipped: int,
) -> str:
    ref = f'IMP-{import_type[:3].upper()}-{uuid.uuid4().hex[:8].upper()}'
    db.import_batches.insert_one(
        {
            'import_ref': ref,
            'import_type': import_type,
            'filename': (filename or 'upload')[:180],
            'imported_by': u['username'],
            'user_role': u['role'],
            'department': department,
            'academic_year': academic_year,
            'semester': semester,
            'total_records': total_records,
            'successful': successful,
            'rejected': rejected,
            'skipped': skipped,
            'status': 'completed',
            'created_at': datetime.now(timezone.utc),
        }
    )
    record_audit_log(
        db,
        u['username'],
        u['role'],
        f'bulk.{import_type}_import',
        ref,
        f'ok={successful},skip={skipped},err={rejected}',
    )
    return ref


class StudentBulkRowInput(BaseModel):
    enrollment_id: str = Field(min_length=1, max_length=60)
    name: str = Field(default='', max_length=120)
    email: str = Field(default='', max_length=150)
    phone: str = Field(default='', max_length=40)
    div: str = Field(default='', max_length=20)
    division: str = Field(default='', max_length=20)
    roll_number: str = Field(default='', max_length=40)


class StudentBulkCommitPayload(BaseModel):
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    academic_year: str = Field(default='', max_length=30)
    semester: str = Field(min_length=1, max_length=30)
    division_mode: Literal['per_row', 'common'] = 'per_row'
    common_division: str = Field(default='', max_length=20)
    filename: str = Field(default='Student_Registration.xlsx', max_length=180)
    rows: list[StudentBulkRowInput] = Field(min_length=1, max_length=1000)


class FacultyBulkRowInput(BaseModel):
    faculty_id: str = Field(min_length=1, max_length=60)
    name: str = Field(default='', max_length=120)
    email: str = Field(default='', max_length=150)
    phone: str = Field(default='', max_length=40)
    designation: str = Field(default='', max_length=80)


class FacultyBulkCommitPayload(BaseModel):
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    designation_mode: Literal['per_row', 'common'] = 'per_row'
    common_designation: str = Field(default='', max_length=80)
    filename: str = Field(default='Faculty_Registration.xlsx', max_length=180)
    rows: list[FacultyBulkRowInput] = Field(min_length=1, max_length=1000)


class AllocationBulkRowInput(BaseModel):
    faculty_id: str = Field(min_length=1, max_length=60)
    semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    subject_code: str = Field(min_length=1, max_length=30)
    type: str = Field(default='Theory', max_length=30)
    batch: str = Field(default='', max_length=30)


class AllocationBulkCommitPayload(BaseModel):
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    academic_year: str = Field(default='', max_length=30)
    filename: str = Field(default='Faculty_Teaching_Allocation.xlsx', max_length=180)
    rows: list[AllocationBulkRowInput] = Field(min_length=1, max_length=1000)


class RollAllocatePayload(BaseModel):
    academic_year: str = Field(min_length=4, max_length=30)
    semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    mode: Literal['auto', 'manual'] = 'auto'
    prefix: str = Field(default='', max_length=20)
    assignments: list[dict[str, str]] = Field(default_factory=list)


class DivisionTransferPayload(BaseModel):
    student_ids: list[str] = Field(min_length=1, max_length=300)
    target_division: str = Field(min_length=1, max_length=20)


class DesignationPayload(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    order: int = Field(default=10, ge=1, le=100)
    active: bool = True


class FacultyIndividualPayload(BaseModel):
    faculty_id: str = Field(min_length=3, max_length=60)
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=150)
    phone: str = Field(min_length=7, max_length=40)
    designation: str = Field(min_length=2, max_length=80)
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)


class CoordinatorAssignPayload(BaseModel):
    faculty_username: str = Field(min_length=2, max_length=100)
    department: str = Field(default=DEPARTMENT_NAME, max_length=100)
    academic_year: str = Field(default='', max_length=30)
    semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    coordinator_type: Literal['class', 'batch'] = 'class'
    batch: str = Field(default='', max_length=20)


class RollbackConfirmPayload(BaseModel):
    confirm: bool = False


class ErrorReportRow(BaseModel):
    row_number: int
    identifier: str = ''
    errors: list[str] = Field(default_factory=list)


class ErrorReportPayload(BaseModel):
    import_type: str = 'bulk'
    rows: list[ErrorReportRow] = Field(default_factory=list)


# ==============================================================================
# Core Server Validation Evaluators (Shared by Preview AND Commit)
# ==============================================================================


def _evaluate_student_rows(
    raw_rows: list[dict[str, str]],
    *,
    dept: str,
    ay: str,
    sem_num: int,
    sem_name: str,
    div_mode: str,
    common_div: str,
) -> dict:
    div_map = _active_division_map()
    if div_mode == 'common' and common_div.upper() not in div_map:
        raise HTTPException(status_code=422, detail=f'Common division "{common_div}" is not active in academic configuration.')

    existing_students = {
        r['enrollment_number']: r for r in db.student_master.find({}, {'enrollment_number': 1, 'registered_email_lower': 1})
    }
    existing_users_by_uname = {
        r['username'].upper(): r for r in db.users.find({}, {'username': 1, 'role': 1, 'email_lower': 1})
    }
    existing_users_by_email = {
        r['email_lower']: r for r in db.users.find({'email_lower': {'$gt': ''}}, {'username': 1, 'role': 1, 'email_lower': 1})
    }
    existing_rolls: dict[str, set[str]] = {}
    for sm in db.student_master.find(
        {'department': dept, 'academic_year': ay, 'semester_num': sem_num, 'roll_number': {'$gt': ''}},
        {'division': 1, 'roll_number': 1},
    ):
        existing_rolls.setdefault((sm.get('division') or '').upper(), set()).add(sm['roll_number'].strip())

    seen_ids: set[str] = set()
    seen_emails: set[str] = set()
    seen_rolls: dict[str, set[str]] = {}

    preview_rows = []
    valid_count = dup_count = invalid_count = conflict_count = 0

    for idx, rr in enumerate(raw_rows[:1000], start=2):
        eid = (rr.get('enrollment_id') or rr.get('enrollment_number') or '').strip().upper()
        name = (rr.get('name') or rr.get('full_name') or '').strip()
        email = (rr.get('email') or rr.get('registered_email') or '').strip()
        email_lower = email.lower()
        phone = (rr.get('phone') or '').strip()
        div_val = (common_div if div_mode == 'common' else (rr.get('div') or rr.get('division') or '')).strip().upper()
        roll_no = (rr.get('roll_number') or '').strip()

        errs: list[str] = []
        status = 'valid'

        if not eid or len(eid) < 3:
            errs.append('Missing or invalid enrollment_id')
        elif eid in seen_ids:
            errs.append('Duplicate enrollment_id in spreadsheet')
            status = 'duplicate'
        seen_ids.add(eid)

        if len(name) < 2:
            errs.append('Missing name')
        if not EMAIL_RE.match(email):
            errs.append('Invalid email format')
        elif email_lower in seen_emails:
            errs.append('Duplicate email in spreadsheet')
            if status == 'valid':
                status = 'duplicate'
        seen_emails.add(email_lower)

        phone_ok, clean_phone = _normalize_phone(phone)
        if not phone_ok:
            errs.append('Invalid or missing phone number')

        if not div_val or div_val not in div_map:
            errs.append(f'Invalid or inactive division "{div_val}"')

        if roll_no:
            if roll_no in seen_rolls.get(div_val, set()):
                errs.append(f'Duplicate roll_number {roll_no} in file (Div {div_val})')
            elif roll_no in existing_rolls.get(div_val, set()):
                errs.append(f'Roll number {roll_no} already assigned in Div {div_val}')
            seen_rolls.setdefault(div_val, set()).add(roll_no)

        # Cross-role and existing DB checks
        db_user = existing_users_by_uname.get(eid)
        db_email_owner = existing_users_by_email.get(email_lower)
        if db_user and db_user.get('role') != 'student':
            errs.append(f'Cross-role conflict: "{eid}" belongs to a {db_user.get("role")} account')
            status = 'conflict'
        elif db_email_owner and db_email_owner.get('role') != 'student':
            errs.append(f'Cross-role conflict: email belongs to a {db_email_owner.get("role")} account')
            status = 'conflict'
        elif eid in existing_students or db_user or (db_email_owner and db_email_owner.get('username', '').upper() != eid):
            errs.append('Enrollment ID or email already exists in database')
            status = 'conflict' if db_email_owner and db_email_owner.get('username', '').upper() != eid else 'duplicate'

        if errs and status == 'valid':
            status = 'invalid'

        if status == 'valid':
            valid_count += 1
        elif status == 'duplicate':
            dup_count += 1
        elif status == 'conflict':
            conflict_count += 1
        else:
            invalid_count += 1

        preview_rows.append(
            {
                'row_number': idx,
                'status': status,
                'valid': status == 'valid',
                'errors': errs,
                'data': {
                    'enrollment_id': eid,
                    'name': name,
                    'email': email,
                    'phone': clean_phone,
                    'division': div_val,
                    'roll_number': roll_no,
                    'semester': sem_name,
                    'semester_num': sem_num,
                    'academic_year': ay,
                },
            }
        )

    return {
        'total_rows': len(preview_rows),
        'valid_rows': valid_count,
        'duplicate_rows': dup_count,
        'conflict_rows': conflict_count,
        'invalid_rows': invalid_count,
        'rows': preview_rows,
    }


def _evaluate_faculty_rows(
    raw_rows: list[dict[str, str]],
    *,
    desig_mode: str,
    common_desig: str,
) -> dict:
    allowed_desigs = _active_designations()
    if desig_mode == 'common':
        if common_desig.strip().lower() not in allowed_desigs:
            raise HTTPException(status_code=422, detail=f'Selected designation "{common_desig}" is not configured.')
        common_canonical = allowed_desigs[common_desig.strip().lower()]
    else:
        common_canonical = ''

    existing_by_uname = {r['username'].upper(): r for r in db.users.find({}, {'username': 1, 'role': 1, 'email_lower': 1})}
    existing_by_emp = {
        str(r.get('employee_id', '')).upper(): r for r in db.users.find({'employee_id': {'$gt': ''}}, {'employee_id': 1, 'role': 1})
    }
    existing_by_email = {
        r['email_lower']: r for r in db.users.find({'email_lower': {'$gt': ''}}, {'username': 1, 'role': 1, 'email_lower': 1})
    }

    seen_ids: set[str] = set()
    seen_emails: set[str] = set()
    preview_rows = []
    valid_count = dup_count = conflict_count = invalid_count = 0

    for idx, rr in enumerate(raw_rows[:1000], start=2):
        fid = (rr.get('faculty_id') or '').strip().upper()
        name = (rr.get('name') or rr.get('full_name') or '').strip()
        email = (rr.get('email') or '').strip()
        email_lower = email.lower()
        phone = (rr.get('phone') or '').strip()
        raw_desig = common_canonical if desig_mode == 'common' else (rr.get('designation') or '').strip()
        raw_role = (rr.get('role') or '').strip().lower()

        errs: list[str] = []
        status = 'valid'

        if raw_role in {'admin', 'hod'}:
            errs.append('Faculty import cannot create Admin or HOD accounts')
            status = 'conflict'
        if not FACULTY_ID_RE.fullmatch(fid):
            errs.append('Faculty ID must be AT followed by exactly six digits.')
        elif fid in seen_ids:
            errs.append('Duplicate faculty_id in spreadsheet')
            status = 'duplicate'
        seen_ids.add(fid)

        if len(name) < 2:
            errs.append('Missing faculty name')
        if not EMAIL_RE.match(email):
            errs.append('Invalid email format')
        elif email_lower in seen_emails:
            errs.append('Duplicate email in spreadsheet')
            if status == 'valid':
                status = 'duplicate'
        seen_emails.add(email_lower)

        phone_ok, clean_phone = _normalize_phone(phone)
        if not phone_ok:
            errs.append('Invalid or missing phone number')

        canonical_desig = allowed_desigs.get(raw_desig.lower(), '')
        if not canonical_desig:
            errs.append(f'Invalid or unconfigured designation "{raw_desig}"')

        db_u = existing_by_uname.get(fid) or existing_by_emp.get(fid)
        db_em = existing_by_email.get(email_lower)
        if db_u and db_u.get('role') != 'faculty':
            errs.append(f'Cross-role conflict: "{fid}" belongs to {db_u.get("role")} account')
            status = 'conflict'
        elif db_em and db_em.get('role') != 'faculty':
            errs.append(f'Cross-role conflict: email belongs to {db_em.get("role")} account')
            status = 'conflict'
        elif db_u or (db_em and db_em.get('username', '').upper() != fid):
            errs.append('Faculty ID or email already exists in database')
            status = 'conflict' if db_em and db_em.get('username', '').upper() != fid else 'duplicate'

        if errs and status == 'valid':
            status = 'invalid'

        if status == 'valid':
            valid_count += 1
        elif status == 'duplicate':
            dup_count += 1
        elif status == 'conflict':
            conflict_count += 1
        else:
            invalid_count += 1

        preview_rows.append(
            {
                'row_number': idx,
                'status': status,
                'valid': status == 'valid',
                'errors': errs,
                'data': {
                    'faculty_id': fid,
                    'name': name,
                    'email': email,
                    'phone': clean_phone,
                    'designation': canonical_desig or raw_desig,
                },
            }
        )

    return {
        'total_rows': len(preview_rows),
        'valid_rows': valid_count,
        'duplicate_rows': dup_count,
        'conflict_rows': conflict_count,
        'invalid_rows': invalid_count,
        'rows': preview_rows,
    }


def _evaluate_allocation_rows(
    raw_rows: list[dict[str, str]],
    *,
    dept: str,
    ay: str,
) -> dict:
    div_map = _active_division_map()
    faculty_users = {
        r['username'].upper(): r
        for r in db.users.find({'role': 'faculty'}, {'username': 1, 'full_name': 1, 'department': 1})
    }
    subject_map = {s['code'].upper(): s for s in db.subjects.find({}, {'code': 1, 'name': 1, 'semester': 1})}
    existing_allocs = {
        (
            a['faculty_username'].upper(),
            int(a.get('semester_num') or parse_semester_number(a.get('semester')) or 0),
            (a.get('division') or '').upper(),
            a['subject_code'].upper(),
            (a.get('teaching_type') or 'Theory').title(),
            (a.get('batch') or '').upper(),
        )
        for a in db.faculty_allocations.find({'department': dept, 'academic_year': ay, 'status': {'$ne': 'revoked'}})
    }

    seen_keys: set[tuple] = set()
    preview_rows = []
    valid_count = dup_count = conflict_count = invalid_count = 0

    for idx, rr in enumerate(raw_rows[:1000], start=2):
        fid = (rr.get('faculty_id') or rr.get('faculty_username') or '').strip().upper()
        sem_raw = (rr.get('semester') or '').strip()
        div_val = (rr.get('division') or rr.get('div') or '').strip().upper()
        subj_code = (rr.get('subject_code') or '').strip().upper()
        ttype_raw = (rr.get('type') or rr.get('teaching_type') or 'Theory').strip().title()
        batch_val = (rr.get('batch') or '').strip().upper()

        errs: list[str] = []
        status = 'valid'

        fac = faculty_users.get(fid)
        if not fac:
            errs.append(f'Faculty ID "{fid}" not found as a Faculty account')
        elif (fac.get('department') or DEPARTMENT_NAME).strip() != dept:
            errs.append(f'Faculty "{fid}" belongs to a different department')
            status = 'conflict'

        sem_num = parse_semester_number(sem_raw)
        if not sem_num or sem_num not in ACTIVE_REG_SEMESTERS:
            errs.append('Semester must be between 3 and 8')

        if div_val not in div_map:
            errs.append(f'Invalid or inactive division "{div_val}"')

        subj = subject_map.get(subj_code)
        if not subj:
            errs.append(f'Unknown subject_code "{subj_code}"')
        elif sem_num:
            subj_sem_num = parse_semester_number(subj.get('semester', ''))
            if subj_sem_num and subj_sem_num != sem_num:
                errs.append(f'Subject {subj_code} belongs to {subj.get("semester")}, not Semester {sem_num}')

        if ttype_raw not in {'Theory', 'Practical', 'Tutorial'}:
            errs.append(f'Invalid type "{ttype_raw}" (must be Theory, Practical, or Tutorial)')

        if ttype_raw == 'Practical' and div_val in div_map and div_map[div_val] and not batch_val:
            errs.append(f'Practical allocation in Division {div_val} requires a batch ({", ".join(div_map[div_val])})')
        elif batch_val and div_val in div_map and div_map[div_val] and batch_val not in div_map[div_val]:
            errs.append(f'Invalid batch "{batch_val}" for Division {div_val}')

        key = (fid, sem_num or 0, div_val, subj_code, ttype_raw, batch_val)
        if not errs:
            if key in seen_keys:
                errs.append('Duplicate allocation row in spreadsheet')
                status = 'duplicate'
            elif key in existing_allocs:
                errs.append('Allocation already exists in database (overwrite blocked)')
                status = 'conflict'
        seen_keys.add(key)

        if errs and status == 'valid':
            status = 'invalid'

        if status == 'valid':
            valid_count += 1
        elif status == 'duplicate':
            dup_count += 1
        elif status == 'conflict':
            conflict_count += 1
        else:
            invalid_count += 1

        sem_doc = db.semesters.find_one({'number': sem_num}) if sem_num else None
        sem_label = sem_doc['name'] if sem_doc else f'Semester {sem_num or sem_raw}'
        preview_rows.append(
            {
                'row_number': idx,
                'status': status,
                'valid': status == 'valid',
                'errors': errs,
                'data': {
                    'faculty_id': fac['username'] if fac else fid,
                    'faculty_name': fac.get('full_name', '') if fac else '',
                    'semester': sem_label,
                    'semester_num': sem_num,
                    'division': div_val,
                    'subject_code': subj_code,
                    'type': ttype_raw,
                    'batch': batch_val,
                },
            }
        )

    return {
        'total_rows': len(preview_rows),
        'valid_rows': valid_count,
        'duplicate_rows': dup_count,
        'conflict_rows': conflict_count,
        'invalid_rows': invalid_count,
        'rows': preview_rows,
    }


# ==============================================================================
# Configuration, Options & Smart Templates
# ==============================================================================


@router.get('/bulk/options')
def get_bulk_options(u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u)
    years = list(db.academic_years.find({'active': True}, {'_id': 0}).sort('year', -1))
    semesters = list(
        db.semesters.find({'number': {'$in': list(ACTIVE_REG_SEMESTERS)}, 'active': True}, {'_id': 0}).sort('number', 1)
    )
    divisions = list(db.divisions.find({'active': True}, {'_id': 0}).sort('code', 1))
    designations = list(db.designations.find({'active': True}, {'_id': 0}).sort('order', 1))
    subjects = list(db.subjects.find({}, {'_id': 0}).sort([('semester', 1), ('code', 1)]))
    return {
        'department': dept,
        'academic_years': years,
        'default_academic_year': _derive_academic_year(),
        'semesters': semesters,
        'divisions': divisions,
        'designations': designations,
        'subjects': subjects,
        'teaching_types': ['Theory', 'Practical', 'Tutorial'],
    }


@router.post('/bulk/designations')
def upsert_designation(data: DesignationPayload, u=Depends(require_admin)):
    clean = data.name.strip()
    db.designations.update_one(
        {'name': clean},
        {'$set': {'order': data.order, 'active': data.active}},
        upsert=True,
    )
    record_audit_log(db, u['username'], u['role'], 'designation.upsert', clean, f'active={data.active}')
    return {'ok': True, 'name': clean}


@router.get('/bulk/templates/{import_type}')
def download_bulk_template(
    import_type: Literal['student', 'faculty', 'allocation'],
    fmt: Literal['xlsx', 'csv'] = Query(default='xlsx'),
    filled: bool = Query(default=False),
    u=Depends(require_hod_or_admin),
):
    content, filename, media_type = build_smart_template(import_type, db, fmt=fmt, filled=filled)
    record_audit_log(db, u['username'], u['role'], 'bulk.template_download', import_type, f'fmt={fmt},filled={filled}')
    return Response(
        content=content,
        media_type=media_type,
        headers={'Content-Disposition': f'attachment; filename="{filename}"'},
    )


@router.post('/bulk/errors/export')
def export_validation_errors(data: ErrorReportPayload, u=Depends(require_hod_or_admin)):
    rows = [[r.row_number, r.identifier, '; '.join(r.errors)] for r in data.rows]
    csv_bytes = build_export_bytes(['Row', 'Identifier', 'Errors'], rows, fmt='csv', sheet_title='Errors')
    return Response(
        content=csv_bytes,
        media_type='text/csv; charset=utf-8',
        headers={'Content-Disposition': f'attachment; filename="{data.import_type}_validation_errors.csv"'},
    )


# ==============================================================================
# 4-Step Bulk Import Preview & Commit Endpoints (Student, Faculty, Allocation)
# ==============================================================================


@router.post('/bulk/student/preview')
async def preview_student_bulk_import(
    semester: str = Form(...),
    academic_year: str = Form(default=''),
    division_mode: Literal['per_row', 'common'] = Form(default='per_row'),
    common_division: str = Form(default=''),
    department: str = Form(default=DEPARTMENT_NAME),
    file: UploadFile = File(...),
    u=Depends(require_hod_or_admin),
):
    dept = _allowed_department(u, department)
    sem_num, sem_name, year_of_study = _require_sem_3_to_8(semester)
    ay = _derive_academic_year(academic_year)
    raw = await file.read()
    parsed = parse_spreadsheet_upload(file.filename or '', raw, expected_data_sheet='Students')
    evaluated = _evaluate_student_rows(
        parsed,
        dept=dept,
        ay=ay,
        sem_num=sem_num,
        sem_name=sem_name,
        div_mode=division_mode,
        common_div=common_division.strip().upper(),
    )
    return {
        **evaluated,
        'department': dept,
        'academic_year': ay,
        'semester': sem_name,
        'semester_num': sem_num,
        'year_of_study': year_of_study,
        'filename': file.filename,
        'file_size': len(raw),
    }


@router.post('/bulk/student/commit')
def commit_student_bulk_import(data: StudentBulkCommitPayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u, data.department)
    sem_num, sem_name, year_of_study = _require_sem_3_to_8(data.semester)
    ay = _derive_academic_year(data.academic_year)

    with _IMPORT_LOCK:
        evaluated = _evaluate_student_rows(
            [r.model_dump() for r in data.rows],
            dept=dept,
            ay=ay,
            sem_num=sem_num,
            sem_name=sem_name,
            div_mode=data.division_mode,
            common_div=data.common_division.strip().upper(),
        )
        now = datetime.now(timezone.utc)
        ref = f'IMP-STU-{uuid.uuid4().hex[:8].upper()}'
        inserted = skipped = rejected = 0

        for item in evaluated['rows']:
            if not item['valid']:
                if item['status'] in {'duplicate', 'conflict'}:
                    skipped += 1
                else:
                    rejected += 1
                continue
            d = item['data']
            eid = d['enrollment_id']
            sid = f'STU-{uuid.uuid4().hex[:10].upper()}'
            try:
                db.student_master.insert_one(
                    {
                        'student_id': sid,
                        'enrollment_number': eid,
                        'roll_number': d['roll_number'],
                        'full_name': d['name'],
                        'registered_email': d['email'],
                        'registered_email_lower': d['email'].lower(),
                        'phone': d['phone'],
                        'department': dept,
                        'academic_year': ay,
                        'current_semester': sem_name,
                        'semester_num': sem_num,
                        'year_of_study': year_of_study,
                        'division': d['division'],
                        'batch': '',
                        'academic_status': 'active',
                        'account_status': 'pending_activation',
                        'claimed_username': eid,
                        'import_ref': ref,
                        'created_by': u['username'],
                        'created_at': now,
                        'updated_at': now,
                    }
                )
                db.users.insert_one(
                    {
                        'username': eid,
                        'role': 'student',
                        'password': '',  # Never assign predictable passwords; requires OTP activation
                        'full_name': d['name'],
                        'email': d['email'],
                        'email_lower': d['email'].lower(),
                        'phone': d['phone'],
                        'email_verified': False,
                        'status': 'pending_activation',
                        'active': False,
                        'student_id': sid,
                        'enrollment_number': eid,
                        'roll_number': d['roll_number'],
                        'department': dept,
                        'academic_year': ay,
                        'semester': sem_name,
                        'semester_num': sem_num,
                        'year_of_study': year_of_study,
                        'division': d['division'],
                        'mfa_enabled': False,
                        'import_ref': ref,
                        'created_at': now,
                        'updated_at': now,
                    }
                )
                inserted += 1
            except DuplicateKeyError:
                skipped += 1

        db.import_batches.insert_one(
            {
                'import_ref': ref,
                'import_type': 'student',
                'filename': data.filename[:180],
                'imported_by': u['username'],
                'user_role': u['role'],
                'department': dept,
                'academic_year': ay,
                'semester': sem_name,
                'total_records': evaluated['total_rows'],
                'successful': inserted,
                'rejected': rejected,
                'skipped': skipped,
                'status': 'completed',
                'created_at': now,
            }
        )
        record_audit_log(db, u['username'], u['role'], 'bulk.student_commit', ref, f'ok={inserted},skip={skipped},err={rejected}')

    return {
        'ok': True,
        'import_ref': ref,
        'successful': inserted,
        'skipped': skipped,
        'rejected': rejected,
        'pending_activation_accounts': inserted,
    }


@router.post('/bulk/faculty/preview')
async def preview_faculty_bulk_import(
    designation_mode: Literal['per_row', 'common'] = Form(default='per_row'),
    common_designation: str = Form(default=''),
    department: str = Form(default=DEPARTMENT_NAME),
    file: UploadFile = File(...),
    u=Depends(require_hod_or_admin),
):
    dept = _allowed_department(u, department)
    raw = await file.read()
    parsed = parse_spreadsheet_upload(file.filename or '', raw, expected_data_sheet='Faculty')
    evaluated = _evaluate_faculty_rows(
        parsed,
        desig_mode=designation_mode,
        common_desig=common_designation,
    )
    return {
        **evaluated,
        'department': dept,
        'filename': file.filename,
        'file_size': len(raw),
    }


@router.post('/bulk/faculty/commit')
def commit_faculty_bulk_import(data: FacultyBulkCommitPayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u, data.department)
    with _IMPORT_LOCK:
        evaluated = _evaluate_faculty_rows(
            [r.model_dump() for r in data.rows],
            desig_mode=data.designation_mode,
            common_desig=data.common_designation,
        )
        now = datetime.now(timezone.utc)
        ref = f'IMP-FAC-{uuid.uuid4().hex[:8].upper()}'
        inserted = skipped = rejected = 0

        for item in evaluated['rows']:
            if not item['valid']:
                if item['status'] in {'duplicate', 'conflict'}:
                    skipped += 1
                else:
                    rejected += 1
                continue
            d = item['data']
            fid = d['faculty_id']
            try:
                db.users.insert_one(
                    {
                        'username': fid,
                        'role': 'faculty',
                        'password': '',
                        'full_name': d['name'],
                        'email': d['email'],
                        'email_lower': d['email'].lower(),
                        'phone': d['phone'],
                        'employee_id': fid,
                        'faculty_id': fid,
                        'designation': d['designation'],
                        'department': dept,
                        'email_verified': False,
                        'status': 'pending_activation',
                        'active': False,
                        'mfa_enabled': False,
                        'allocation_scoped': True,
                        'import_ref': ref,
                        'created_at': now,
                        'updated_at': now,
                    }
                )
                inserted += 1
            except DuplicateKeyError:
                skipped += 1

        db.import_batches.insert_one(
            {
                'import_ref': ref,
                'import_type': 'faculty',
                'filename': data.filename[:180],
                'imported_by': u['username'],
                'user_role': u['role'],
                'department': dept,
                'academic_year': '',
                'semester': '',
                'total_records': evaluated['total_rows'],
                'successful': inserted,
                'rejected': rejected,
                'skipped': skipped,
                'status': 'completed',
                'created_at': now,
            }
        )
        record_audit_log(db, u['username'], u['role'], 'bulk.faculty_commit', ref, f'ok={inserted},skip={skipped},err={rejected}')

    return {
        'ok': True,
        'import_ref': ref,
        'successful': inserted,
        'skipped': skipped,
        'rejected': rejected,
        'pending_activation_accounts': inserted,
    }


@router.post('/bulk/allocation/preview')
async def preview_allocation_bulk_import(
    academic_year: str = Form(default=''),
    department: str = Form(default=DEPARTMENT_NAME),
    file: UploadFile = File(...),
    u=Depends(require_hod_or_admin),
):
    dept = _allowed_department(u, department)
    ay = _derive_academic_year(academic_year)
    raw = await file.read()
    parsed = parse_spreadsheet_upload(file.filename or '', raw, expected_data_sheet='Teaching Allocations')
    evaluated = _evaluate_allocation_rows(parsed, dept=dept, ay=ay)
    return {
        **evaluated,
        'department': dept,
        'academic_year': ay,
        'filename': file.filename,
        'file_size': len(raw),
    }


@router.post('/bulk/allocation/commit')
def commit_allocation_bulk_import(data: AllocationBulkCommitPayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u, data.department)
    ay = _derive_academic_year(data.academic_year)
    with _IMPORT_LOCK:
        evaluated = _evaluate_allocation_rows(
            [r.model_dump() for r in data.rows],
            dept=dept,
            ay=ay,
        )
        now = datetime.now(timezone.utc)
        ref = f'IMP-ALC-{uuid.uuid4().hex[:8].upper()}'
        inserted = skipped = rejected = 0

        for item in evaluated['rows']:
            if not item['valid']:
                if item['status'] in {'duplicate', 'conflict'}:
                    skipped += 1
                else:
                    rejected += 1
                continue
            d = item['data']
            try:
                db.faculty_allocations.insert_one(
                    {
                        'faculty_username': d['faculty_id'],
                        'faculty_name': d['faculty_name'],
                        'department': dept,
                        'academic_year': ay,
                        'semester': d['semester'],
                        'semester_num': d['semester_num'],
                        'division': d['division'],
                        'subject_code': d['subject_code'],
                        'teaching_type': d['type'],
                        'batch': d['batch'],
                        'student_group': d['batch'],
                        'status': 'active',
                        'effective_from': now.strftime('%Y-%m-%d'),
                        'effective_to': '',
                        'import_ref': ref,
                        'assigned_by': u['username'],
                        'created_at': now,
                    }
                )
                db.users.update_one({'username': d['faculty_id']}, {'$set': {'allocation_scoped': True}})
                inserted += 1
            except DuplicateKeyError:
                skipped += 1

        db.import_batches.insert_one(
            {
                'import_ref': ref,
                'import_type': 'allocation',
                'filename': data.filename[:180],
                'imported_by': u['username'],
                'user_role': u['role'],
                'department': dept,
                'academic_year': ay,
                'semester': '',
                'total_records': evaluated['total_rows'],
                'successful': inserted,
                'rejected': rejected,
                'skipped': skipped,
                'status': 'completed',
                'created_at': now,
            }
        )
        record_audit_log(db, u['username'], u['role'], 'bulk.allocation_commit', ref, f'ok={inserted},skip={skipped},err={rejected}')

    return {
        'ok': True,
        'import_ref': ref,
        'successful': inserted,
        'skipped': skipped,
        'rejected': rejected,
    }


# ==============================================================================
# Faculty Directory, Workload Calculation & Coordinators
# ==============================================================================


@router.get('/bulk/faculty')
def list_bulk_faculty_directory(
    q: str = Query(default='', max_length=100),
    status: str = Query(default='all', max_length=40),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    u=Depends(require_hod_or_admin),
):
    dept = _allowed_department(u)
    query: dict = {'role': 'faculty'}
    if u['role'] == 'hod':
        query['department'] = dept
    if status != 'all':
        query['status'] = status
    if q.strip():
        rx = {'$regex': re.escape(q.strip()), '$options': 'i'}
        query['$or'] = [{'username': rx}, {'full_name': rx}, {'email': rx}, {'employee_id': rx}, {'designation': rx}]

    total = db.users.count_documents(query)
    pages = max(1, math.ceil(total / limit))
    safe_page = min(page, pages)
    users = list(
        db.users.find(query, {'password': 0, 'mfa_secret_enc': 0, 'mfa_pending_secret_enc': 0})
        .sort('username', 1)
        .skip((safe_page - 1) * limit)
        .limit(limit)
    )
    unames = [x['username'] for x in users]
    allocs = list(db.faculty_allocations.find({'faculty_username': {'$in': unames}, 'status': {'$ne': 'revoked'}}))
    slots = list(db.timetable.find({'faculty_username': {'$in': unames}}))
    coords = list(db.class_coordinators.find({'faculty_username': {'$in': unames}, 'active': True}))

    items = []
    for usr in users:
        uname = usr['username']
        u_allocs = [a for a in allocs if a['faculty_username'] == uname]
        u_slots = [s for s in slots if s['faculty_username'] == uname]
        # Compute genuine teaching hours from configured timetable slots
        total_mins = 0
        theory_hrs = practical_hrs = tutorial_hrs = 0.0
        for sl in u_slots:
            try:
                sh, sm = map(int, sl['start_time'].split(':'))
                eh, em = map(int, sl['end_time'].split(':'))
                dur = max(0, (eh * 60 + em) - (sh * 60 + sm)) / 60.0
            except Exception:
                dur = 1.0
            total_mins += dur * 60
            stype = (sl.get('slot_type') or 'Lecture').lower()
            if 'practical' in stype or 'lab' in stype:
                practical_hrs += dur
            elif 'tutorial' in stype:
                tutorial_hrs += dur
            else:
                theory_hrs += dur

        items.append(
            {
                'username': uname,
                'faculty_id': usr.get('employee_id') or uname,
                'full_name': usr.get('full_name', ''),
                'email': usr.get('email', ''),
                'phone': usr.get('phone', ''),
                'designation': usr.get('designation', ''),
                'department': usr.get('department', dept),
                'status': usr.get('status') or ('active' if usr.get('active', True) else 'deactivated'),
                'active': bool(usr.get('active', True)),
                'allocation_count': len(u_allocs),
                'allocations': [_clean_doc(a) for a in u_allocs[:8]],
                'workload': {
                    'weekly_hours': round(total_mins / 60.0, 1),
                    'theory_hours': round(theory_hrs, 1),
                    'practical_hours': round(practical_hrs, 1),
                    'tutorial_hours': round(tutorial_hrs, 1),
                    'timetable_slots': len(u_slots),
                },
                'coordinators': [_clean_doc(c) for c in coords if c['faculty_username'] == uname],
            }
        )
    return {'items': items, 'total': total, 'page': safe_page, 'limit': limit, 'pages': pages}


@router.post('/bulk/faculty/individual')
def create_individual_faculty(data: FacultyIndividualPayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u, data.department)
    desigs = _active_designations()
    canonical = desigs.get(data.designation.strip().lower())
    if not canonical:
        raise HTTPException(status_code=422, detail='Select a valid configured designation.')
    fid = data.faculty_id.strip().upper()
    if not FACULTY_ID_RE.fullmatch(fid):
        raise HTTPException(status_code=422, detail='Faculty ID must be AT followed by exactly six digits.')
    if db.users.find_one({'$or': [{'username': fid}, {'employee_id': fid}, {'email_lower': data.email.strip().lower()}]}):
        raise HTTPException(status_code=409, detail='Faculty ID or email already exists.')
    ok_ph, clean_ph = _normalize_phone(data.phone)
    if not ok_ph:
        raise HTTPException(status_code=422, detail='Valid phone number required.')

    now = datetime.now(timezone.utc)
    doc = {
        'username': fid,
        'role': 'faculty',
        'password': '',
        'full_name': data.name.strip(),
        'email': data.email.strip(),
        'email_lower': data.email.strip().lower(),
        'phone': clean_ph,
        'employee_id': fid,
        'faculty_id': fid,
        'designation': canonical,
        'department': dept,
        'email_verified': False,
        'status': 'pending_activation',
        'active': False,
        'mfa_enabled': False,
        'allocation_scoped': True,
        'created_at': now,
        'updated_at': now,
    }
    try:
        db.users.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail='Faculty ID already exists.') from exc
    record_audit_log(db, u['username'], u['role'], 'faculty.create_individual', fid, canonical)
    return {'ok': True, 'username': fid, 'status': 'pending_activation'}


@router.get('/bulk/faculty/id-migration-preview')
def preview_faculty_id_migration(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    u=Depends(require_admin),
):
    query = {
        'role': 'faculty',
        '$expr': {
            '$not': [{'$regexMatch': {
                'input': {'$ifNull': ['$faculty_id', '$employee_id', '$username']},
                'regex': '^AT[0-9]{6}$',
            }}],
        },
    }
    items = []
    for user in db.users.find(query, {'_id': 0, 'username': 1, 'faculty_id': 1, 'employee_id': 1}).sort('username').skip(offset).limit(limit):
        items.append({
            'username': user['username'],
            'current_id': user.get('faculty_id') or user.get('employee_id') or user['username'],
        })
    return {'items': items, 'total': db.users.count_documents(query)}


@router.patch('/bulk/faculty/{username}/designation')
def update_faculty_designation(username: str, designation: str, u=Depends(require_hod_or_admin)):
    desigs = _active_designations()
    canonical = desigs.get(designation.strip().lower())
    if not canonical:
        raise HTTPException(status_code=422, detail='Invalid designation.')
    target = db.users.find_one({'username': username, 'role': 'faculty'})
    if not target:
        raise HTTPException(status_code=404, detail='Faculty member not found.')
    _allowed_department(u, target.get('department'))
    db.users.update_one({'_id': target['_id']}, {'$set': {'designation': canonical, 'updated_at': datetime.now(timezone.utc)}})
    record_audit_log(db, u['username'], u['role'], 'faculty.designation_update', username, canonical)
    return {'ok': True, 'username': username, 'designation': canonical}


@router.get('/bulk/coordinators')
def list_coordinators(u=Depends(require_hod_or_admin)):
    query = {'active': True}
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    return [_clean_doc(c) for c in db.class_coordinators.find(query).sort([('semester_num', 1), ('division', 1)])]


@router.post('/bulk/coordinators')
def assign_coordinator(data: CoordinatorAssignPayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u, data.department)
    sem_num, sem_name, _ = _require_sem_3_to_8(data.semester)
    ay = _derive_academic_year(data.academic_year)
    div_val = data.division.strip().upper()
    batch_val = data.batch.strip().upper() if data.coordinator_type == 'batch' else ''
    fac = db.users.find_one({'username': data.faculty_username.strip(), 'role': 'faculty'})
    if not fac:
        raise HTTPException(status_code=404, detail='Faculty member not found.')
    if data.coordinator_type == 'batch' and not batch_val:
        raise HTTPException(status_code=422, detail='Batch code required for batch coordinator assignment.')

    now = datetime.now(timezone.utc)
    db.class_coordinators.update_one(
        {'department': dept, 'academic_year': ay, 'semester_num': sem_num, 'division': div_val, 'coordinator_type': data.coordinator_type, 'batch': batch_val},
        {
            '$set': {
                'semester': sem_name,
                'faculty_username': fac['username'],
                'faculty_name': fac.get('full_name', ''),
                'active': True,
                'assigned_by': u['username'],
                'updated_at': now,
            }
        },
        upsert=True,
    )
    record_audit_log(db, u['username'], u['role'], 'coordinator.assign', fac['username'], f'{sem_name} Div {div_val} {data.coordinator_type} {batch_val}')
    return {'ok': True}


@router.delete('/bulk/coordinators/{id}')
def remove_coordinator(id: str, u=Depends(require_hod_or_admin)):
    from bson import ObjectId

    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Coordinator assignment not found.')
    q: dict = {'_id': ObjectId(id)}
    if u['role'] == 'hod':
        q['department'] = u.get('department', DEPARTMENT_NAME)
    if not db.class_coordinators.delete_one(q).deleted_count:
        raise HTTPException(status_code=404, detail='Coordinator assignment not found.')
    return {'ok': True}


# ==============================================================================
# Roll Number Allocation, Division Transfers, Reminders, Exports & History
# ==============================================================================


@router.post('/bulk/students/roll-numbers')
def allocate_student_roll_numbers(data: RollAllocatePayload, u=Depends(require_hod_or_admin)):
    dept = _allowed_department(u)
    sem_num, _, _ = _require_sem_3_to_8(data.semester)
    div_val = data.division.strip().upper()
    now = datetime.now(timezone.utc)

    if data.mode == 'auto':
        students = list(
            db.student_master.find(
                {'department': dept, 'academic_year': data.academic_year.strip(), 'semester_num': sem_num, 'division': div_val}
            ).sort('enrollment_number', 1)
        )
        updated = 0
        for idx, sm in enumerate(students, start=1):
            roll = f'{data.prefix.strip()}{idx:02d}'
            db.student_master.update_one({'_id': sm['_id']}, {'$set': {'roll_number': roll, 'updated_at': now}})
            if sm.get('claimed_username'):
                db.users.update_one({'username': sm['claimed_username']}, {'$set': {'roll_number': roll, 'updated_at': now}})
            updated += 1
        record_audit_log(db, u['username'], u['role'], 'student.roll_allocate_auto', f'{sem_num}-{div_val}', f'count={updated}')
        return {'ok': True, 'updated': updated}

    used_rolls = set()
    for a in data.assignments:
        r = (a.get('roll_number') or '').strip()
        if not r:
            continue
        if r in used_rolls:
            raise HTTPException(status_code=409, detail=f'Duplicate roll_number "{r}" in assignment batch.')
        used_rolls.add(r)

    updated = 0
    for a in data.assignments:
        sid = (a.get('student_id') or '').strip()
        roll = (a.get('roll_number') or '').strip()
        sm = db.student_master.find_one({'student_id': sid, 'department': dept})
        if not sm:
            continue
        if roll and db.student_master.find_one(
            {'department': dept, 'academic_year': sm['academic_year'], 'semester_num': sm['semester_num'], 'division': sm['division'], 'roll_number': roll, 'student_id': {'$ne': sid}}
        ):
            raise HTTPException(status_code=409, detail=f'Roll number "{roll}" already assigned in this class.')
        db.student_master.update_one({'_id': sm['_id']}, {'$set': {'roll_number': roll, 'updated_at': now}})
        if sm.get('claimed_username'):
            db.users.update_one({'username': sm['claimed_username']}, {'$set': {'roll_number': roll, 'updated_at': now}})
        updated += 1
    return {'ok': True, 'updated': updated}


@router.post('/bulk/students/transfer-division')
def bulk_transfer_division(data: DivisionTransferPayload, u=Depends(require_recent_reauth_staff)):
    dept = _allowed_department(u)
    target_div = data.target_division.strip().upper()
    if target_div not in _active_division_map():
        raise HTTPException(status_code=422, detail=f'Division "{target_div}" is not active.')

    now = datetime.now(timezone.utc)
    transferred = 0
    for sid in data.student_ids:
        sm = db.student_master.find_one({'student_id': sid, 'department': dept})
        if not sm:
            continue
        db.student_master.update_one({'_id': sm['_id']}, {'$set': {'division': target_div, 'updated_at': now}})
        if sm.get('claimed_username'):
            db.users.update_one({'username': sm['claimed_username']}, {'$set': {'division': target_div, 'updated_at': now}})
        transferred += 1
    record_audit_log(db, u['username'], u['role'], 'student.division_transfer', target_div, f'count={transferred}')
    return {'ok': True, 'transferred': transferred, 'target_division': target_div}


@router.get('/bulk/export/{export_type}')
def export_bulk_records(
    export_type: Literal['student', 'faculty', 'allocation'],
    fmt: Literal['csv', 'xlsx'] = Query(default='csv'),
    u=Depends(require_hod_or_admin),
):
    dept = _allowed_department(u)
    q: dict = {'department': dept} if u['role'] == 'hod' else {}

    if export_type == 'student':
        headers = ['enrollment_id', 'name', 'email', 'phone', 'academic_year', 'semester', 'division', 'roll_number', 'account_status']
        rows = [
            [
                r.get('enrollment_number', ''),
                r.get('full_name', ''),
                r.get('registered_email', ''),
                r.get('phone', ''),
                r.get('academic_year', ''),
                r.get('current_semester', ''),
                r.get('division', ''),
                r.get('roll_number', ''),
                r.get('account_status', ''),
            ]
            for r in db.student_master.find(q).sort([('semester_num', 1), ('division', 1), ('enrollment_number', 1)])
        ]
    elif export_type == 'faculty':
        headers = ['faculty_id', 'name', 'email', 'phone', 'designation', 'department', 'status']
        rows = [
            [
                r.get('employee_id') or r.get('username', ''),
                r.get('full_name', ''),
                r.get('email', ''),
                r.get('phone', ''),
                r.get('designation', ''),
                r.get('department', ''),
                r.get('status', ''),
            ]
            for r in db.users.find({**q, 'role': 'faculty'}).sort('username', 1)
        ]
    else:
        headers = ['faculty_id', 'faculty_name', 'academic_year', 'semester', 'division', 'subject_code', 'type', 'batch', 'status']
        rows = [
            [
                r.get('faculty_username', ''),
                r.get('faculty_name', ''),
                r.get('academic_year', ''),
                r.get('semester', ''),
                r.get('division', ''),
                r.get('subject_code', ''),
                r.get('teaching_type', 'Theory'),
                r.get('batch', ''),
                r.get('status', 'active'),
            ]
            for r in db.faculty_allocations.find(q).sort([('semester', 1), ('division', 1), ('subject_code', 1)])
        ]

    payload = build_export_bytes(headers, rows, fmt=fmt, sheet_title=export_type.title())
    record_audit_log(db, u['username'], u['role'], f'bulk.export_{export_type}', fmt, f'rows={len(rows)}')
    ctype = 'text/csv; charset=utf-8' if fmt == 'csv' else 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    return Response(content=payload, media_type=ctype, headers={'Content-Disposition': f'attachment; filename="cse_{export_type}_export.{fmt}"'})


@router.post('/bulk/reminders/pending-activation')
def send_pending_activation_reminders(
    role: Literal['student', 'faculty'] = Query(default='student'),
    u=Depends(require_hod_or_admin),
):
    otp_limiter.check(f'reminder:{u["username"]}:{role}')
    otp_limiter.record_failure(f'reminder:{u["username"]}:{role}')
    if not get_email_provider_status()['configured']:
        raise HTTPException(status_code=503, detail='Transactional email provider is not configured on this server.')
    dept = _allowed_department(u)
    q: dict = {'role': role, 'status': 'pending_activation', 'email': {'$gt': ''}}
    if u['role'] == 'hod':
        q['department'] = dept
    targets = list(db.users.find(q, {'username': 1, 'email': 1, 'full_name': 1}).limit(50))
    sent = 0
    for t in targets:
        res = send_transactional_email(
            t['email'],
            f'CSE-PORTAL Reminder: Activate Your {role.title()} Account ({t["username"]})',
            f'Hello {t.get("full_name", t["username"])},\nPlease activate your portal account at /auth?mode=activate using your ID ({t["username"]}) and verify your email OTP.',
        )
        if res.sent:
            sent += 1
    record_audit_log(db, u['username'], u['role'], 'bulk.activation_reminder', role, f'sent={sent}')
    return {'ok': True, 'sent': sent, 'eligible': len(targets)}


@router.get('/bulk/history')
def list_import_history(
    q: str = Query(default='', max_length=100),
    import_type: str = Query(default='all', max_length=30),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    u=Depends(require_hod_or_admin),
):
    query: dict = {}
    if u['role'] == 'hod':
        query['department'] = u.get('department', DEPARTMENT_NAME)
    if import_type != 'all':
        query['import_type'] = import_type
    if q.strip():
        rx = {'$regex': re.escape(q.strip()), '$options': 'i'}
        query['$or'] = [{'import_ref': rx}, {'filename': rx}, {'imported_by': rx}]

    total = db.import_batches.count_documents(query)
    pages = max(1, math.ceil(total / limit))
    safe_page = min(page, pages)
    rows = db.import_batches.find(query, {'_id': 0}).sort('created_at', -1).skip((safe_page - 1) * limit).limit(limit)
    return {'items': [_clean_doc(r) for r in rows], 'total': total, 'page': safe_page, 'limit': limit, 'pages': pages}


@router.post('/bulk/history/{import_ref}/rollback')
def rollback_import_batch(import_ref: str, data: RollbackConfirmPayload, u=Depends(require_admin_security_clearance)):
    if not data.confirm:
        raise HTTPException(status_code=422, detail='Explicit confirmation is required to roll back an import batch.')
    batch = db.import_batches.find_one({'import_ref': import_ref})
    if not batch:
        raise HTTPException(status_code=404, detail='Import reference not found.')
    if batch.get('status') == 'rolled_back':
        raise HTTPException(status_code=409, detail='Import batch was already rolled back.')

    itype = batch['import_type']
    removed_pending = preserved_active = 0

    if itype in {'student', 'faculty'}:
        users = list(db.users.find({'import_ref': import_ref}, {'_id': 1, 'username': 1, 'status': 1, 'student_id': 1}))
        for usr in users:
            # SAFE ROLLBACK: never delete activated accounts or users with dependent records
            if usr.get('status') != 'pending_activation':
                preserved_active += 1
                continue
            has_deps = bool(
                db.attendance.find_one({'$or': [{'student': usr['username']}, {'marked_by': usr['username']}]})
                or db.results.find_one({'$or': [{'student': usr['username']}, {'owner': usr['username']}]})
                or db.assignment_submissions.find_one({'student': usr['username']})
            )
            if has_deps:
                preserved_active += 1
                continue
            db.users.delete_one({'_id': usr['_id']})
            if usr.get('student_id'):
                db.student_master.delete_one({'student_id': usr['student_id'], 'account_status': 'pending_activation'})
            removed_pending += 1
    elif itype == 'allocation':
        res = db.faculty_allocations.delete_many({'import_ref': import_ref})
        removed_pending = int(res.deleted_count)

    new_status = 'rolled_back' if preserved_active == 0 else 'rolled_back_partial'
    db.import_batches.update_one(
        {'import_ref': import_ref},
        {
            '$set': {
                'status': new_status,
                'rolled_back_by': u['username'],
                'rolled_back_at': datetime.now(timezone.utc),
                'rollback_removed': removed_pending,
                'rollback_preserved': preserved_active,
            }
        },
    )
    record_audit_log(db, u['username'], u['role'], 'bulk.rollback', import_ref, f'removed={removed_pending},preserved={preserved_active}')
    return {'ok': True, 'import_ref': import_ref, 'status': new_status, 'removed': removed_pending, 'preserved': preserved_active}
