from datetime import datetime, timezone
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from app.database.mongo import db
from app.dependencies.auth import get_current_user, require_hod_or_admin, require_staff
from app.schemas.portal import (
    AcademicRecordSchema,
    AssignmentCreate,
    AttendanceBatchRequest,
    ExamResultCreate,
    SubjectCreate,
    SubmissionCreate,
    SubmissionGrade,
    TimetableSlotCreate,
)
from app.security.auth import record_audit_log

router = APIRouter(tags=['Academics'])


def _str_id(doc: dict) -> dict:
    out = {**doc, '_id': str(doc['_id'])}
    for k, v in out.items():
        if isinstance(v, datetime):
            out[k] = v.isoformat()
    return out


def _student_allowed_subject_codes(u: dict) -> set[str] | None:
    """Return allowed subject codes for student's verified semester & enrollments."""
    sem = (u.get('semester') or '').strip()
    if not sem:
        return None
    codes = {s['code'] for s in db.subjects.find({'semester': sem}, {'code': 1})}
    if u.get('student_id'):
        for enr in db.student_enrollments.find({'student_id': u['student_id']}, {'subject_code': 1}):
            codes.add(enr['subject_code'])
    return codes


def _get_faculty_allocations(u: dict) -> list[dict]:
    if u['role'] != 'faculty':
        return []
    return list(db.faculty_allocations.find({'faculty_username': u['username'], 'status': {'$ne': 'revoked'}}))


def _student_cohort_query(user: dict) -> dict:
    scope = {}
    for field in ('semester', 'division', 'batch', 'academic_year'):
        if user.get(field):
            scope[field] = {'$in': [user[field], '', None]}
    return scope


def _student_assignment_query(user: dict) -> dict:
    query = {**_student_cohort_query(user), 'published': {'$ne': False}, 'status': {'$ne': 'draft'}}
    allowed = _student_allowed_subject_codes(user)
    if allowed is not None:
        query['subject_code'] = {'$in': list(allowed)}
    return query


def _faculty_assignment_query(user: dict, allocations: list[dict]) -> dict:
    query = {'subject_code': {'$in': sorted({row['subject_code'] for row in allocations})}}
    if user.get('allocation_scoped'):
        query['faculty_username'] = user['username']
    return query


def _assert_faculty_subject_scope(u: dict, subject_code: str, students: list[str] | None = None) -> None:
    if u['role'] != 'faculty':
        return
    allocs = _get_faculty_allocations(u)
    if not allocs:
        if u.get('allocation_scoped'):
            raise HTTPException(
                status_code=403,
                detail='No active teaching allocation assigned. Contact your HOD or Administrator.',
            )
        return
    code_up = subject_code.strip().upper()
    matching = [a for a in allocs if a['subject_code'] == code_up]
    if not matching:
        raise HTTPException(status_code=403, detail=f'Not allocated to teach subject {code_up}.')
    if students:
        allowed_scopes = {
            (a.get('semester', ''), (a.get('division') or '').upper(), (a.get('batch') or '').upper())
            for a in matching
        }
        stu_docs = list(db.users.find({'username': {'$in': students}, 'role': 'student'}, {'username': 1, 'semester': 1, 'division': 1, 'batch': 1}))
        for sd in stu_docs:
            s_sem = sd.get('semester', '')
            s_div = (sd.get('division') or '').upper()
            s_batch = (sd.get('batch') or '').upper()
            if s_sem and s_div:
                permitted = (
                    (s_sem, s_div, '') in allowed_scopes
                    or (s_sem, '', '') in allowed_scopes
                    or (s_batch and (s_sem, s_div, s_batch) in allowed_scopes)
                    or (not s_batch and any(sc[0] == s_sem and sc[1] == s_div for sc in allowed_scopes))
                )
                if not permitted:
                    raise HTTPException(
                        status_code=403,
                        detail=f'Student "{sd["username"]}" ({s_sem} Div {s_div}) is outside your allocated division/semester.',
                    )


# ==============================================================================
# Legacy compatibility CRUD (/api/academic)
# ==============================================================================


@router.get('/academic')
def academic_list(u=Depends(get_current_user)):
    if u['role'] in ('admin', 'hod'):
        query = {}
    elif u['role'] == 'faculty':
        query = {'owner': u['username']}
    else:
        query = {
            '$or': [
                {'student': u['username']},
                {'student': '', 'kind': {'$in': ['timetable', 'assignments']}},
            ]
        }
    return [_str_id(e) for e in db.academic.find(query).sort('_id', -1).limit(500)]


@router.post('/academic')
def academic_create(data: AcademicRecordSchema, u=Depends(require_staff)):
    if data.kind in ('attendance', 'results') and not data.student:
        raise HTTPException(status_code=422, detail='Student username required')
    if data.student and not db.users.find_one({'username': data.student, 'role': 'student'}):
        raise HTTPException(status_code=422, detail='Unknown student')
    e = {**data.model_dump(), 'owner': u['username'], 'created_at': datetime.now(timezone.utc)}
    result = db.academic.insert_one(e)
    return {**e, '_id': str(result.inserted_id), 'created_at': e['created_at'].isoformat()}


@router.put('/academic/{id}')
def academic_update(id: str, data: AcademicRecordSchema, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Record not found')
    if data.kind in ('attendance', 'results') and not data.student:
        raise HTTPException(status_code=422, detail='Student username required')
    if data.student and not db.users.find_one({'username': data.student, 'role': 'student'}):
        raise HTTPException(status_code=422, detail='Unknown student')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'faculty':
        query['owner'] = u['username']
    e = db.academic.find_one_and_update(
        query,
        {'$set': {**data.model_dump(), 'updated_at': datetime.now(timezone.utc)}},
        return_document=ReturnDocument.AFTER,
    )
    if not e:
        raise HTTPException(status_code=404, detail='Record not found')
    return _str_id(e)


@router.delete('/academic/{id}')
def academic_delete(id: str, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Record not found')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'faculty':
        query['owner'] = u['username']
    if not db.academic.delete_one(query).deleted_count:
        raise HTTPException(status_code=404, detail='Record not found')
    return {'ok': True}


# ==============================================================================
# Structured Subjects & Public Curriculum Catalog
# ==============================================================================


@router.get('/public/curriculum')
def public_curriculum_catalog():
    """Return non-sensitive public course catalog entries for the Academics page."""
    rows = db.subjects.find(
        {},
        {'_id': 0, 'code': 1, 'name': 1, 'semester': 1, 'credits': 1},
    ).sort([('semester', 1), ('code', 1)])
    return list(rows)


@router.get('/subjects')
def list_subjects(u=Depends(get_current_user)):
    query: dict = {}
    if u['role'] == 'student' and u.get('semester'):
        allowed = _student_allowed_subject_codes(u)
        if allowed is not None:
            query['code'] = {'$in': sorted(allowed)}
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if allocs:
            query['code'] = {'$in': sorted({a['subject_code'] for a in allocs})}
        elif u.get('allocation_scoped'):
            return []
    return [_str_id(s) for s in db.subjects.find(query).sort([('semester', 1), ('code', 1)])]


@router.post('/subjects')
def create_subject(data: SubjectCreate, u=Depends(require_staff)):
    code = data.code.strip().upper()
    if db.subjects.find_one({'code': code}):
        raise HTTPException(status_code=409, detail=f'Subject code {code} already exists')
    doc = {
        'code': code,
        'name': data.name.strip(),
        'semester': data.semester.strip(),
        'credits': data.credits,
        'faculty_username': data.faculty_username.strip(),
        'created_by': u['username'],
        'created_at': datetime.now(timezone.utc),
    }
    res = db.subjects.insert_one(doc)
    doc['_id'] = res.inserted_id
    record_audit_log(db, u['username'], u['role'], 'subject.create', code, doc['name'])
    return _str_id(doc)


@router.delete('/subjects/{code}')
def delete_subject(code: str, u=Depends(require_hod_or_admin)):
    res = db.subjects.delete_one({'code': code.strip().upper()})
    if not res.deleted_count:
        raise HTTPException(status_code=404, detail='Subject not found')
    return {'ok': True}


# ==============================================================================
# Structured Attendance + Server Percentage Calculation & Defaulter Check
# ==============================================================================


@router.post('/attendance/mark')
def mark_attendance_batch(data: AttendanceBatchRequest, u=Depends(require_staff)):
    subject_code = data.subject_code.strip().upper()
    _assert_faculty_subject_scope(u, subject_code, [item.student.strip() for item in data.records])
    now = datetime.now(timezone.utc)
    valid_students = {
        row['username'] for row in db.users.find({'role': 'student'}, {'username': 1})
    }
    processed = 0
    for item in data.records:
        sname = item.student.strip()
        if sname not in valid_students:
            raise HTTPException(status_code=422, detail=f'Unknown student "{sname}"')
        db.attendance.update_one(
            {'subject_code': subject_code, 'date': data.date, 'student': sname},
            {
                '$set': {
                    'status': item.status,
                    'remarks': data.remarks.strip(),
                    'marked_by': u['username'],
                    'updated_at': now,
                },
                '$setOnInsert': {'created_at': now},
            },
            upsert=True,
        )
        processed += 1
    record_audit_log(
        db,
        u['username'],
        u['role'],
        'attendance.mark',
        f'{subject_code}:{data.date}',
        f'{processed} records saved',
    )
    return {'ok': True, 'processed': processed}


@router.get('/attendance/summary')
def attendance_summary(u=Depends(get_current_user), student: str | None = None):
    if u['role'] == 'student':
        match_stage: dict = {'student': u['username']}
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if not allocs and u.get('allocation_scoped'):
            return []
        match_stage = {'student': student.strip()} if student else {'marked_by': u['username']}
        if u.get('allocation_scoped'):
            match_stage['marked_by'] = u['username']
        if allocs:
            match_stage['subject_code'] = {'$in': sorted({a['subject_code'] for a in allocs})}
    elif student:
        match_stage = {'student': student.strip()}
    else:
        match_stage = {}

    pipeline = [
        {'$match': match_stage},
        {
            '$group': {
                '_id': {'student': '$student', 'subject_code': '$subject_code'},
                'total': {'$sum': 1},
                'present': {
                    '$sum': {'$cond': [{'$in': ['$status', ['present', 'leave']]}, 1, 0]}
                },
                'absent': {'$sum': {'$cond': [{'$eq': ['$status', 'absent']}, 1, 0]}},
            }
        },
        {'$sort': {'_id.student': 1, '_id.subject_code': 1}},
    ]
    rows = list(db.attendance.aggregate(pipeline))
    subject_names = {
        s['code']: s['name'] for s in db.subjects.find({}, {'code': 1, 'name': 1})
    }
    summaries = []
    for r in rows:
        total = r['total']
        present = r['present']
        pct = round((present / total) * 100, 1) if total > 0 else 0.0
        code = r['_id']['subject_code']
        summaries.append(
            {
                'student': r['_id']['student'],
                'subject_code': code,
                'subject_name': subject_names.get(code, code),
                'total': total,
                'present': present,
                'absent': r['absent'],
                'percentage': pct,
                'below_threshold': pct < 75.0,
            }
        )
    return summaries


@router.get('/attendance/records')
def list_attendance_records(
    u=Depends(get_current_user),
    subject_code: str | None = None,
    limit: int = 100,
):
    query: dict = {}
    if u['role'] == 'student':
        query['student'] = u['username']
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if not allocs and u.get('allocation_scoped'):
            return []
        query['marked_by'] = u['username']
        if allocs:
            query['subject_code'] = {'$in': sorted({a['subject_code'] for a in allocs})}
    if subject_code:
        code = subject_code.strip().upper()
        if 'subject_code' in query and code not in query['subject_code']['$in']:
            return []
        query['subject_code'] = code
    rows = db.attendance.find(query).sort([('date', -1), ('_id', -1)]).limit(min(limit, 300))
    return [_str_id(r) for r in rows]


# ==============================================================================
# Timetable Management with Real Conflict Detection
# ==============================================================================


@router.get('/timetable')
def list_timetable(u=Depends(get_current_user), semester: str | None = None):
    query: dict = {}
    if u['role'] == 'student':
        if semester and u.get('semester') and semester != u['semester']:
            return []
        query.update(_student_cohort_query(u))
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if allocs:
            if u.get('allocation_scoped'):
                query['faculty_username'] = u['username']
                query['subject_code'] = {'$in': sorted({a['subject_code'] for a in allocs})}
            else:
                query['$or'] = [
                    {'faculty_username': u['username']},
                    {'subject_code': {'$in': sorted({a['subject_code'] for a in allocs})}},
                ]
        elif u.get('allocation_scoped'):
            return []
    if semester:
        query['semester'] = semester
    return [_str_id(slot) for slot in db.timetable.find(query).sort([('day', 1), ('start_time', 1)])]


@router.post('/timetable')
def create_timetable_slot(data: TimetableSlotCreate, u=Depends(require_staff)):
    if u['role'] == 'faculty':
        _assert_faculty_subject_scope(u, data.subject_code)
    if data.start_time >= data.end_time:
        raise HTTPException(status_code=422, detail='End time must be after start time')

    existing_same_day = list(db.timetable.find({'day': data.day}))
    for slot in existing_same_day:
        overlaps = data.start_time < slot['end_time'] and data.end_time > slot['start_time']
        if not overlaps:
            continue
        if slot['room'].lower() == data.room.strip().lower():
            raise HTTPException(
                status_code=409,
                detail=f'Room conflict: {data.room} is already occupied on {data.day} ({slot["start_time"]}–{slot["end_time"]})',
            )
        if slot['faculty_username'].lower() == data.faculty_username.strip().lower():
            raise HTTPException(
                status_code=409,
                detail=f'Faculty conflict: {data.faculty_username} is already scheduled on {data.day} ({slot["start_time"]}–{slot["end_time"]})',
            )
        if slot['semester'].lower() == data.semester.strip().lower():
            raise HTTPException(
                status_code=409,
                detail=f'Class conflict: {data.semester} already has {slot["subject_code"]} on {data.day} ({slot["start_time"]}–{slot["end_time"]})',
            )

    doc = {
        'semester': data.semester.strip(),
        'day': data.day,
        'start_time': data.start_time,
        'end_time': data.end_time,
        'subject_code': data.subject_code.strip().upper(),
        'faculty_username': data.faculty_username.strip(),
        'room': data.room.strip(),
        'slot_type': data.slot_type,
        'created_by': u['username'],
        'created_at': datetime.now(timezone.utc),
    }
    res = db.timetable.insert_one(doc)
    doc['_id'] = res.inserted_id
    return _str_id(doc)


@router.delete('/timetable/{id}')
def delete_timetable_slot(id: str, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Timetable slot not found')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'faculty':
        query['created_by'] = u['username']
    if not db.timetable.delete_one(query).deleted_count:
        raise HTTPException(status_code=404, detail='Timetable slot not found')
    return {'ok': True}


# ==============================================================================
# Assignments & Student Submissions
# ==============================================================================


@router.get('/assignments')
def list_assignments(u=Depends(get_current_user)):
    query: dict = {}
    if u['role'] == 'student':
        query.update(_student_assignment_query(u))
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if allocs:
            query.update(_faculty_assignment_query(u, allocs))
        elif u.get('allocation_scoped'):
            return []
    rows = list(db.assignments.find(query).sort([('due_date', 1), ('_id', -1)]).limit(200))
    return [_str_id(a) for a in rows]


@router.post('/assignments')
def create_assignment(data: AssignmentCreate, u=Depends(require_staff)):
    code = data.subject_code.strip().upper()
    _assert_faculty_subject_scope(u, code)
    doc = {
        'subject_code': code,
        'title': data.title.strip(),
        'instructions': data.instructions.strip(),
        'due_date': data.due_date,
        'max_marks': data.max_marks,
        'faculty_username': u['username'],
        'created_at': datetime.now(timezone.utc),
    }
    res = db.assignments.insert_one(doc)
    doc['_id'] = res.inserted_id
    return _str_id(doc)


@router.delete('/assignments/{id}')
def delete_assignment(id: str, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Assignment not found')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'faculty':
        query['faculty_username'] = u['username']
    if not db.assignments.delete_one(query).deleted_count:
        raise HTTPException(status_code=404, detail='Assignment not found')
    return {'ok': True}


@router.post('/assignments/{id}/submit')
def submit_assignment(id: str, data: SubmissionCreate, u=Depends(get_current_user)):
    if u['role'] != 'student':
        raise HTTPException(status_code=403, detail='Only students can submit assignments')
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Assignment not found')
    assignment = db.assignments.find_one({'_id': ObjectId(id)})
    if not assignment:
        raise HTTPException(status_code=404, detail='Assignment not found')
    if not db.assignments.find_one({'_id': assignment['_id'], **_student_assignment_query(u)}, {'_id': 1}):
        raise HTTPException(status_code=403, detail='Assignment is unavailable for your cohort.')

    now = datetime.now(timezone.utc)
    today_str = now.strftime('%Y-%m-%d')
    is_late = today_str > assignment.get('due_date', '9999-12-31')
    db.assignment_submissions.update_one(
        {'assignment_id': id, 'student': u['username']},
        {
            '$set': {
                'submission_url': data.submission_url.strip(),
                'notes': data.notes.strip(),
                'is_late': is_late,
                'status': 'submitted',
                'submitted_at': now,
            },
            '$setOnInsert': {'marks': None, 'feedback': ''},
        },
        upsert=True,
    )
    return {'ok': True, 'is_late': is_late}


@router.get('/submissions')
def list_submissions(u=Depends(get_current_user), assignment_id: str | None = None):
    query: dict = {}
    if u['role'] == 'student':
        query['student'] = u['username']
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if allocs:
            a_ids = [str(a['_id']) for a in db.assignments.find(_faculty_assignment_query(u, allocs), {'_id': 1})]
            query['assignment_id'] = {'$in': a_ids}
        elif u.get('allocation_scoped'):
            return []
    if assignment_id:
        if 'assignment_id' in query:
            query['assignment_id']['$eq'] = assignment_id
        else:
            query['assignment_id'] = assignment_id
    rows = list(db.assignment_submissions.find(query).sort('submitted_at', -1).limit(300))
    return [_str_id(s) for s in rows]


@router.patch('/submissions/{id}/grade')
def grade_submission(id: str, data: SubmissionGrade, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Submission not found')
    sub = db.assignment_submissions.find_one({'_id': ObjectId(id)})
    if not sub:
        raise HTTPException(status_code=404, detail='Submission not found')
    assignment = db.assignments.find_one({'_id': ObjectId(sub['assignment_id'])}) if ObjectId.is_valid(sub['assignment_id']) else None
    if not assignment:
        raise HTTPException(status_code=404, detail='Assignment not found')
    _assert_faculty_subject_scope(u, assignment['subject_code'], [sub['student']])
    if u['role'] == 'faculty' and u.get('allocation_scoped') and assignment['faculty_username'] != u['username']:
        raise HTTPException(status_code=403, detail='Only the assigned faculty member can grade this submission.')
    if data.marks > assignment.get('max_marks', 200):
        raise HTTPException(status_code=422, detail=f'Marks cannot exceed maximum marks ({assignment["max_marks"]})')

    updated = db.assignment_submissions.find_one_and_update(
        {'_id': ObjectId(id)},
        {
            '$set': {
                'marks': data.marks,
                'feedback': data.feedback.strip(),
                'status': 'graded',
                'graded_by': u['username'],
                'graded_at': datetime.now(timezone.utc),
            }
        },
        return_document=ReturnDocument.AFTER,
    )
    return _str_id(updated)


# ==============================================================================
# Examination Results (Draft vs Published separation)
# ==============================================================================


@router.get('/results')
def list_results(u=Depends(get_current_user)):
    if u['role'] == 'student':
        query: dict = {'student': u['username'], 'published': True}
    elif u['role'] == 'faculty':
        allocs = _get_faculty_allocations(u)
        if not allocs and u.get('allocation_scoped'):
            return []
        query = {'owner': u['username']}
        if allocs:
            query['subject_code'] = {'$in': sorted({a['subject_code'] for a in allocs})}
    else:
        query = {}
    return [_str_id(r) for r in db.results.find(query).sort([('semester', -1), ('_id', -1)]).limit(300)]


@router.post('/results')
def create_or_update_result(data: ExamResultCreate, u=Depends(require_staff)):
    faculty_draft = u['role'] == 'faculty'
    if faculty_draft and data.published:
        raise HTTPException(status_code=403, detail='A department administrator or HOD must publish results.')
    if data.marks_obtained > data.max_marks:
        raise HTTPException(status_code=422, detail='Marks obtained cannot exceed maximum marks')
    sname = data.student.strip()
    if not db.users.find_one({'username': sname, 'role': 'student'}):
        raise HTTPException(status_code=422, detail=f'Unknown student "{sname}"')
    code = data.subject_code.strip().upper()
    _assert_faculty_subject_scope(u, code, [sname])
    pct = round((data.marks_obtained / data.max_marks) * 100, 1)
    grade = 'O' if pct >= 90 else 'A+' if pct >= 80 else 'A' if pct >= 70 else 'B+' if pct >= 60 else 'B' if pct >= 50 else 'P' if pct >= 40 else 'F'
    now = datetime.now(timezone.utc)
    query = {'student': sname, 'semester': data.semester.strip(), 'subject_code': code, 'exam_type': data.exam_type}
    if faculty_draft:
        query.update({'owner': u['username'], 'published': {'$ne': True}})
    try:
        doc = db.results.find_one_and_update(
            query,
            {
                '$set': {
                    'marks_obtained': data.marks_obtained,
                    'max_marks': data.max_marks,
                    'percentage': pct,
                    'grade': grade,
                    'published': bool(data.published),
                    'owner': u['username'],
                    'updated_at': now,
                },
                '$setOnInsert': {'created_at': now},
            },
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError as exc:
        raise HTTPException(status_code=409, detail='An existing result prevents this update. Contact your department.') from exc
    record_audit_log(db, u['username'], u['role'], 'result.upsert', f'{sname}:{code}', f'published={data.published}')
    return _str_id(doc)


@router.patch('/results/{id}/publish')
def toggle_result_publish(id: str, published: bool, u=Depends(require_hod_or_admin)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Result not found')
    doc = db.results.find_one_and_update(
        {'_id': ObjectId(id)},
        {'$set': {'published': published, 'updated_at': datetime.now(timezone.utc)}},
        return_document=ReturnDocument.AFTER,
    )
    if not doc:
        raise HTTPException(status_code=404, detail='Result not found')
    record_audit_log(db, u['username'], u['role'], 'result.publish', id, f'published={published}')
    return _str_id(doc)


@router.delete('/results/{id}')
def delete_result(id: str, u=Depends(require_staff)):
    if not ObjectId.is_valid(id):
        raise HTTPException(status_code=404, detail='Result not found')
    query: dict = {'_id': ObjectId(id)}
    if u['role'] == 'faculty':
        query.update({'owner': u['username'], 'published': {'$ne': True}})
    if not db.results.delete_one(query).deleted_count:
        raise HTTPException(status_code=404, detail='Result not found')
    return {'ok': True}
