import io
import os
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

os.environ['MONGODB_DATABASE'] = 'cse_portal_test'
os.environ['APP_ORIGIN'] = 'http://127.0.0.1:5173'
os.environ['API_KEYS_MASTER_KEY'] = 'unit-test-master-encryption-key-32bytes-minimum!!'

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app.api.v1 import auth as auth_api
from app.api.v1 import bulk_management as bulk_api
from app.core.config import ALLOWED_ORIGINS
from app.database.mongo import client, db, init_db
from app.main import app
from app.security.auth import hash_password, login_limiter, otp_limiter
from app.security.email_service import EmailDeliveryResult

HEADERS = {'Origin': 'http://127.0.0.1:5173'}
CHROME_HEADERS = {
    'Origin': 'http://127.0.0.1:5173',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
}


@pytest.fixture(autouse=True)
def reset_bulk_test_db():
    ALLOWED_ORIGINS.add('http://127.0.0.1:5173')
    active_db = db.name
    client.drop_database(active_db)
    init_db()
    now = datetime.now(timezone.utc)
    db.users.insert_many(
        [
            {
                'username': 'bulk_admin',
                'role': 'admin',
                'password': hash_password('BulkAdminPass123!'),
                'full_name': 'Bulk Test Admin',
                'email': 'bulk_admin@example.com',
                'email_lower': 'bulk_admin@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'status': 'active',
                'active': True,
                'created_at': now,
                'updated_at': now,
            },
            {
                'username': 'bulk_hod',
                'role': 'hod',
                'password': hash_password('BulkHodPass123!'),
                'full_name': 'Bulk Test HOD',
                'email': 'bulk_hod@example.com',
                'email_lower': 'bulk_hod@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'status': 'active',
                'active': True,
                'created_at': now,
                'updated_at': now,
            },
            {
                'username': 'bulk_fac_existing',
                'role': 'faculty',
                'password': hash_password('BulkFacPass123!'),
                'full_name': 'Existing Faculty Member',
                'email': 'bulk_fac_existing@example.com',
                'email_lower': 'bulk_fac_existing@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'designation': 'Assistant Professor',
                'employee_id': 'FACEXIST',
                'status': 'active',
                'active': True,
                'allocation_scoped': True,
                'created_at': now,
                'updated_at': now,
            },
            {
                'username': 'bulk_stu_existing',
                'role': 'student',
                'password': hash_password('BulkStuPass123!'),
                'full_name': 'Existing Student Member',
                'email': 'bulk_stu_existing@example.com',
                'email_lower': 'bulk_stu_existing@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'semester': 'Semester 3',
                'division': 'A',
                'status': 'active',
                'active': True,
                'created_at': now,
                'updated_at': now,
            },
        ]
    )
    # Seed subjects for Semesters 3..7 so sample allocations & manual checks pass strictly
    db.subjects.insert_many(
        [
            {'code': 'CS301', 'name': 'Data Structures', 'semester': 'Semester 3', 'credits': 4},
            {'code': 'CS401', 'name': 'Operating Systems Lab', 'semester': 'Semester 4', 'credits': 2},
            {'code': 'CS501', 'name': 'Database Management Systems', 'semester': 'Semester 5', 'credits': 4},
            {'code': 'CS601', 'name': 'Computer Networks', 'semester': 'Semester 6', 'credits': 4},
            {'code': 'CS701', 'name': 'Distributed Systems Lab', 'semester': 'Semester 7', 'credits': 2},
        ]
    )
    login_limiter._failures.clear()
    otp_limiter._failures.clear()
    yield


def _login(username: str, password: str, hdrs: dict | None = None, sent_mail: list[dict] | None = None) -> TestClient:
    c = TestClient(app)
    use_headers = hdrs or HEADERS
    res = c.post('/api/v1/login', json={'username': username, 'password': password, 'trust_device': True}, headers=use_headers)
    assert res.status_code == 200, res.text
    body = res.json()
    if body.get('otp_challenge_required'):
        assert sent_mail, f'Unexpected OTP challenge for {username} without captured email queue'
        otp = _extract_otp(sent_mail[-1]['text'])
        v = c.post('/api/v1/auth/device-verify', json={'otp': otp, 'trust_device': True}, headers=use_headers)
        assert v.status_code == 200, v.text
    return c


def _extract_otp(text: str) -> str:
    for tok in text.split():
        cleaned = tok.strip('.,:;()[]')
        if len(cleaned) == 6 and cleaned.isdigit():
            return cleaned
    raise AssertionError(f'No 6-digit OTP in message: {text}')


def _patch_mail(monkeypatch):
    sent: list[dict] = []

    def fake_send(to_email: str, subject: str, body: str, html_body: str | None = None):
        sent.append({'to': to_email, 'subject': subject, 'text': body})
        return EmailDeliveryResult(True, True, 'smtp', 'Sent via mock SMTP')

    def fake_status():
        return {'configured': True, 'provider': 'smtp', 'label': 'Mock SMTP'}

    monkeypatch.setattr(auth_api, 'send_transactional_email', fake_send)
    monkeypatch.setattr(auth_api, 'get_email_provider_status', fake_status)
    monkeypatch.setattr(bulk_api, 'send_transactional_email', fake_send)
    monkeypatch.setattr(bulk_api, 'get_email_provider_status', fake_status)
    return sent


def test_authorization_boundaries_and_semesters_1_2_excluded():
    fac = _login('bulk_fac_existing', 'BulkFacPass123!')
    stu = _login('bulk_stu_existing', 'BulkStuPass123!')
    hod = _login('bulk_hod', 'BulkHodPass123!')
    adm = _login('bulk_admin', 'BulkAdminPass123!')

    # Faculty and Student blocked across bulk routes
    for tc in (fac, stu):
        assert tc.get('/api/v1/bulk/options').status_code == 403
        assert tc.get('/api/v1/bulk/templates/student').status_code == 403
        assert tc.get('/api/v1/bulk/faculty').status_code == 403
        assert tc.get('/api/v1/bulk/history').status_code == 403
        assert (
            tc.post(
                '/api/v1/bulk/student/preview',
                data={'semester': 'Semester 3'},
                files={'file': ('s.csv', b'enrollment_id,name,email,phone,div\n', 'text/csv')},
                headers=HEADERS,
            ).status_code
            == 403
        )

    # Options contain ONLY Semesters 3..8 (no Sem 1 or 2)
    opts = hod.get('/api/v1/bulk/options').json()
    sem_nums = [s['number'] for s in opts['semesters']]
    assert sem_nums == [3, 4, 5, 6, 7, 8]
    assert 1 not in sem_nums and 2 not in sem_nums

    # HOD restricted to own department
    csv_bytes = b'enrollment_id,name,email,phone,div\nTBCS25999,Demo Student,s999@example.com,9000000999,A\n'
    cross_dept = hod.post(
        '/api/v1/bulk/student/preview',
        data={'semester': 'Semester 3', 'department': 'Mechanical Engineering'},
        files={'file': ('students.csv', csv_bytes, 'text/csv')},
        headers=HEADERS,
    )
    assert cross_dept.status_code == 403

    # Semesters 1 and 2 strictly rejected on student registration
    for blocked_sem in ('Semester 1', 'Semester 2', '1', 'II'):
        r = adm.post(
            '/api/v1/bulk/student/preview',
            data={'semester': blocked_sem},
            files={'file': ('students.csv', csv_bytes, 'text/csv')},
            headers=HEADERS,
        )
        assert r.status_code == 422

    # Semester -> academic year auto-derivation checks
    for sem_label, expected_year in (
        ('Semester 3', 'Second Year'),
        ('Semester 4', 'Second Year'),
        ('Semester 5', 'Third Year'),
        ('Semester 6', 'Third Year'),
        ('Semester 7', 'Final Year'),
        ('Semester 8', 'Final Year'),
    ):
        prev = adm.post(
            '/api/v1/bulk/student/preview',
            data={'semester': sem_label},
            files={'file': ('students.csv', csv_bytes, 'text/csv')},
            headers=HEADERS,
        )
        assert prev.status_code == 200
        assert expected_year in prev.json()['year_of_study']


def test_smart_xlsx_templates_leading_zeros_and_upload_security():
    adm = _login('bulk_admin', 'BulkAdminPass123!')

    # Blank templates enforce exact institutional filenames
    assert 'Student_Registration.xlsx' in adm.get('/api/v1/bulk/templates/student?fmt=xlsx&filled=false').headers.get('content-disposition', '')
    assert 'Faculty_Registration.xlsx' in adm.get('/api/v1/bulk/templates/faculty?fmt=xlsx&filled=false').headers.get('content-disposition', '')
    assert 'Faculty_Teaching_Allocation.xlsx' in adm.get('/api/v1/bulk/templates/allocation?fmt=xlsx&filled=false').headers.get('content-disposition', '')

    # Download & inspect Student_Registration sample filled=true
    r_stu = adm.get('/api/v1/bulk/templates/student?fmt=xlsx&filled=true')
    assert r_stu.status_code == 200
    assert 'Student_Registration' in r_stu.headers.get('content-disposition', '')
    wb = load_workbook(io.BytesIO(r_stu.content))
    assert set(wb.sheetnames) == {'Students', 'Instructions', 'Sample Data', '_Lists'}
    assert wb.sheetnames[0] == 'Students'
    ws = wb['Students']
    assert ws.freeze_panes == 'A2'
    assert [ws.cell(1, c).value for c in range(1, 7)] == ['enrollment_id', 'name', 'email', 'phone', 'div', 'roll_number']
    # Leading-zero preservation check
    assert ws.cell(2, 6).value == '01'
    assert ws.cell(2, 6).number_format == '@'
    assert len(ws.data_validations.dataValidation) >= 1
    wb.close()

    # Download & inspect Faculty_Registration sample
    r_fac = adm.get('/api/v1/bulk/templates/faculty?fmt=xlsx&filled=true')
    assert r_fac.status_code == 200
    assert 'Faculty_Registration' in r_fac.headers.get('content-disposition', '')
    wb_f = load_workbook(io.BytesIO(r_fac.content))
    assert 'Faculty' in wb_f.sheetnames
    assert [wb_f['Faculty'].cell(1, c).value for c in range(1, 6)] == ['faculty_id', 'name', 'email', 'phone', 'designation']
    wb_f.close()

    # Download & inspect Faculty_Teaching_Allocation sample
    r_alc = adm.get('/api/v1/bulk/templates/allocation?fmt=xlsx&filled=true')
    assert r_alc.status_code == 200
    assert 'Faculty_Teaching_Allocation' in r_alc.headers.get('content-disposition', '')
    wb_a = load_workbook(io.BytesIO(r_alc.content))
    assert 'Teaching Allocations' in wb_a.sheetnames
    wb_a.close()

    # Reject Formula Injection cell values on upload
    evil_csv = b'enrollment_id,name,email,phone,div\nTBCS25888,=CMD("calc"),evil@example.com,9000000888,A\n'
    evil_res = adm.post(
        '/api/v1/bulk/student/preview',
        data={'semester': 'Semester 3'},
        files={'file': ('evil.csv', evil_csv, 'text/csv')},
        headers=HEADERS,
    )
    assert evil_res.status_code == 422

    # Reject Zip Bomb exceeding 25 MB decompressed size
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr('giant.xml', b'A' * (26 * 1024 * 1024))
    bomb_res = adm.post(
        '/api/v1/bulk/student/preview',
        data={'semester': 'Semester 3'},
        files={'file': ('bomb.xlsx', buf.getvalue(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
        headers=HEADERS,
    )
    assert bomb_res.status_code == 422


def test_student_bulk_registration_mixed_common_rolls_transfer_and_rollback(monkeypatch):
    sent = _patch_mail(monkeypatch)
    hod = _login('bulk_hod', 'BulkHodPass123!', sent_mail=sent)
    adm = _login('bulk_admin', 'BulkAdminPass123!', sent_mail=sent)

    # 1. Mixed division mode using downloaded Student_Registration.xlsx sample
    xlsx_bytes = hod.get('/api/v1/bulk/templates/student?fmt=xlsx&filled=true').content
    prev = hod.post(
        '/api/v1/bulk/student/preview',
        data={'semester': 'Semester 3', 'division_mode': 'per_row'},
        files={'file': ('Student_Registration.xlsx', xlsx_bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
        headers=HEADERS,
    )
    assert prev.status_code == 200, prev.text
    pjson = prev.json()
    assert pjson['total_rows'] == 5 and pjson['valid_rows'] == 5

    commit = hod.post(
        '/api/v1/bulk/student/commit',
        json={
            'academic_year': pjson['academic_year'],
            'semester': pjson['semester'],
            'division_mode': 'per_row',
            'filename': 'Student_Registration.xlsx',
            'rows': [r['data'] for r in pjson['rows']],
        },
        headers=HEADERS,
    )
    assert commit.status_code == 200, commit.text
    cjson = commit.json()
    assert cjson['successful'] == 5
    import_ref = cjson['import_ref']

    # Verify NO default password set & status == pending_activation
    tb116 = db.users.find_one({'username': 'TBCS25116'})
    assert tb116 is not None
    assert tb116['status'] == 'pending_activation' and tb116['active'] is False and tb116['password'] == ''
    assert tb116['roll_number'] == '01'

    # 2. Validation conflict & cross-role checks + Error CSV report
    dirty_csv = (
        'enrollment_id,name,email,phone,div,roll_number\n'
        'bulk_fac_existing,Cross Role,newmail@example.com,9000000100,A,05\n'
        'TBCS25201,Dup Roll,s201@example.com,9000000201,A,01\n'
        'TBCS25202,Common Valid,s202@example.com,9000000202,,\n'
    ).encode()
    dirty_prev = hod.post(
        '/api/v1/bulk/student/preview',
        data={'semester': 'Semester 3', 'division_mode': 'common', 'common_division': 'B'},
        files={'file': ('mixed.csv', dirty_csv, 'text/csv')},
        headers=HEADERS,
    ).json()
    assert dirty_prev['conflict_rows'] >= 1
    assert dirty_prev['valid_rows'] == 1  # TBCS25202 assigned Common Div B cleanly

    err_csv = hod.post(
        '/api/v1/bulk/errors/export',
        json={
            'import_type': 'student',
            'rows': [
                {'row_number': r['row_number'], 'identifier': r['data']['enrollment_id'], 'errors': r['errors']}
                for r in dirty_prev['rows']
                if not r['valid']
            ],
        },
        headers=HEADERS,
    )
    assert err_csv.status_code == 200 and 'Cross-role conflict' in err_csv.text

    # 3. Auto Roll Allocation + Division Transfer (requires reauth)
    roll_res = hod.post(
        '/api/v1/bulk/students/roll-numbers',
        json={
            'academic_year': pjson['academic_year'],
            'semester': 'Semester 3',
            'division': 'A',
            'mode': 'auto',
            'prefix': '25CS-',
            'assignments': [],
        },
        headers=HEADERS,
    )
    assert roll_res.status_code == 200 and roll_res.json()['updated'] == 2
    assert db.student_master.find_one({'enrollment_number': 'TBCS25116'})['roll_number'] == '25CS-01'

    stu120 = db.student_master.find_one({'enrollment_number': 'TBCS25120'})
    assert hod.post(
        '/api/v1/bulk/students/transfer-division',
        json={'student_ids': [stu120['student_id']], 'target_division': 'A'},
        headers=HEADERS,
    ).status_code == 428
    assert hod.post('/api/v1/auth/reauthenticate', json={'password': 'BulkHodPass123!'}, headers=HEADERS).status_code == 200
    tr_ok = hod.post(
        '/api/v1/bulk/students/transfer-division',
        json={'student_ids': [stu120['student_id']], 'target_division': 'A'},
        headers=HEADERS,
    )
    assert tr_ok.status_code == 200 and db.users.find_one({'username': 'TBCS25120'})['division'] == 'A'

    # 4. Activate TBCS25116 via first-login Email OTP + Password Creation + Profile security + Trusted Device
    anon = TestClient(app)
    assert anon.post('/api/v1/login', json={'username': 'TBCS25116', 'password': 'anything'}, headers=CHROME_HEADERS).status_code == 403
    assert anon.post('/api/v1/auth/activate/send-otp', json={'identifier': 'TBCS25116'}, headers=CHROME_HEADERS).status_code == 200
    act_otp = _extract_otp(sent[-1]['text'])

    # Password too short rejected cleanly
    assert (
        anon.post(
            '/api/v1/auth/activate/complete',
            json={
                'identifier': 'tbcs25116',
                'otp': act_otp,
                'new_password': 'short',
                'confirm_password': 'short',
                'trust_device': True,
            },
            headers=CHROME_HEADERS,
        ).status_code
        == 422
    )
    act_ok = anon.post(
        '/api/v1/auth/activate/complete',
        json={
            'identifier': 'tbcs25116',
            'otp': act_otp,
            'new_password': 'StudentStrong#2026',
            'confirm_password': 'StudentStrong#2026',
            'trust_device': True,
        },
        headers=CHROME_HEADERS,
    )
    assert act_ok.status_code == 200, act_ok.text
    # Verify actual active user, session cookie, trusted device, and restricted profile updates
    me = anon.get('/api/v1/me', headers=CHROME_HEADERS)
    assert me.status_code == 200 and me.json()['status'] == 'active'
    assert anon.cookies.get('device_trust') is not None

    # Profile edits: personal skills OK, institutional field tampering 422
    assert anon.put('/api/v1/profile', json={'full_name': 'Demo Student 01', 'skills': ['Python', 'FastAPI']}, headers=CHROME_HEADERS).status_code == 200
    assert anon.put('/api/v1/profile', json={'full_name': 'Hack', 'enrollment_number': 'TBCS99999'}, headers=CHROME_HEADERS).status_code == 422
    assert anon.post('/api/v1/profile/name-correction-request', json={'requested_name': 'Demo Student Corrected', 'reason': 'Certificate spelling'}, headers=CHROME_HEADERS).status_code == 200

    # 5. Rollback safety: HOD forbidden, Admin requires reauth, Activated TBCS25116 preserved while unactivated deleted
    assert hod.post(f'/api/v1/bulk/history/{import_ref}/rollback', json={'confirm': True}, headers=HEADERS).status_code == 403
    assert adm.post(f'/api/v1/bulk/history/{import_ref}/rollback', json={'confirm': True}, headers=HEADERS).status_code == 428
    assert adm.post('/api/v1/auth/reauthenticate', json={'password': 'BulkAdminPass123!'}, headers=HEADERS).status_code == 200
    rb = adm.post(f'/api/v1/bulk/history/{import_ref}/rollback', json={'confirm': True}, headers=HEADERS)
    assert rb.status_code == 200
    rb_json = rb.json()
    assert rb_json['removed'] == 4 and rb_json['preserved'] == 1
    assert db.users.find_one({'username': 'TBCS25116'}) is not None
    assert db.users.find_one({'username': 'TBCS25117'}) is None


def test_faculty_bulk_allocation_workload_and_strict_rbac(monkeypatch):
    sent = _patch_mail(monkeypatch)
    hod = _login('bulk_hod', 'BulkHodPass123!', sent_mail=sent)
    adm = _login('bulk_admin', 'BulkAdminPass123!', sent_mail=sent)

    # 1. Faculty bulk import using Faculty_Registration.xlsx sample
    fac_xlsx = hod.get('/api/v1/bulk/templates/faculty?fmt=xlsx&filled=true').content
    fprev = hod.post(
        '/api/v1/bulk/faculty/preview',
        data={'designation_mode': 'per_row'},
        files={'file': ('Faculty_Registration.xlsx', fac_xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
        headers=HEADERS,
    )
    assert fprev.status_code == 200 and fprev.json()['valid_rows'] == 5

    fcommit = hod.post(
        '/api/v1/bulk/faculty/commit',
        json={
            'designation_mode': 'per_row',
            'filename': 'Faculty_Registration.xlsx',
            'rows': [r['data'] for r in fprev.json()['rows']],
        },
        headers=HEADERS,
    )
    assert fcommit.status_code == 200 and fcommit.json()['successful'] == 5
    for fuser in db.users.find({'import_ref': fcommit.json()['import_ref']}):
        assert fuser['role'] == 'faculty' and fuser['status'] == 'pending_activation' and fuser['allocation_scoped'] is True

    # 2. Bulk Teaching Allocation using Faculty_Teaching_Allocation.xlsx sample
    alc_xlsx = hod.get('/api/v1/bulk/templates/allocation?fmt=xlsx&filled=true').content
    aprev = hod.post(
        '/api/v1/bulk/allocation/preview',
        data={},
        files={'file': ('Faculty_Teaching_Allocation.xlsx', alc_xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
        headers=HEADERS,
    )
    assert aprev.status_code == 200, aprev.text
    assert aprev.json()['total_rows'] == 7 and aprev.json()['valid_rows'] == 7

    acommit = hod.post(
        '/api/v1/bulk/allocation/commit',
        json={
            'academic_year': '2025-26',
            'filename': 'Faculty_Teaching_Allocation.xlsx',
            'rows': [r['data'] for r in aprev.json()['rows']],
        },
        headers=HEADERS,
    )
    assert acommit.status_code == 200 and acommit.json()['successful'] == 7

    # Duplicate teaching allocation blocked cleanly on re-preview
    reprev = hod.post(
        '/api/v1/bulk/allocation/preview',
        data={'academic_year': '2025-26'},
        files={'file': ('Faculty_Teaching_Allocation.xlsx', alc_xlsx, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')},
        headers=HEADERS,
    ).json()
    assert reprev['conflict_rows'] == 7 and reprev['valid_rows'] == 0

    # 3. Assign Timetable & Class/Batch Coordinator & verify real calculated Workload
    assert hod.post(
        '/api/v1/timetable',
        json={'semester': 'Semester 3', 'day': 'Monday', 'start_time': '09:00', 'end_time': '11:00', 'subject_code': 'CS301', 'faculty_username': 'CSEF001', 'room': 'CR-301'},
        headers=HEADERS,
    ).status_code == 200
    assert hod.post(
        '/api/v1/bulk/coordinators',
        json={'faculty_username': 'CSEF001', 'academic_year': '2025-26', 'semester': 'Semester 3', 'division': 'A', 'coordinator_type': 'class'},
        headers=HEADERS,
    ).status_code == 200
    fdir = hod.get('/api/v1/bulk/faculty?q=CSEF001').json()
    c1_row = fdir['items'][0]
    assert c1_row['workload']['weekly_hours'] == 2.0
    assert len(c1_row['coordinators']) == 1

    # HOD cannot create designations; Admin can
    assert hod.post('/api/v1/bulk/designations', json={'name': 'Dean Academic', 'order': 1}, headers=HEADERS).status_code == 403
    assert adm.post('/api/v1/bulk/designations', json={'name': 'Professor of Practice', 'order': 9}, headers=HEADERS).status_code == 200

    # Exports return formula-safe CSV & XLSX cleanly
    exp_csv = adm.get('/api/v1/bulk/export/allocation?fmt=csv')
    assert exp_csv.status_code == 200 and 'CS301' in exp_csv.text
    assert adm.get('/api/v1/bulk/export/faculty?fmt=xlsx').status_code == 200

    # 4. Activate CSEF002 & verify strict Allocation-Based RBAC + Revocation lockdown
    fac2 = TestClient(app)
    assert fac2.post('/api/v1/auth/activate/send-otp', json={'identifier': 'CSEF002'}, headers=CHROME_HEADERS).status_code == 200
    otp2 = _extract_otp(sent[-1]['text'])
    assert (
        fac2.post(
            '/api/v1/auth/activate/complete',
            json={
                'identifier': 'CSEF002',
                'otp': otp2,
                'new_password': 'FacultyStrongPass#2026',
                'confirm_password': 'FacultyStrongPass#2026',
                'trust_device': True,
            },
            headers=CHROME_HEADERS,
        ).status_code
        == 200
    )

    # CSEF002 can update optional research portfolio, cannot tamper institutional designation/employee_id
    assert (
        fac2.put(
            '/api/v1/profile',
            json={
                'full_name': 'Demo Faculty 02',
                'qualifications': 'Ph.D. CSE',
                'research_interests': 'Operating Systems, Distributed Consensus',
                'social_links': {'google_scholar': 'https://scholar.google.com/citations?user=demo'},
            },
            headers=CHROME_HEADERS,
        ).status_code
        == 200
    )
    assert fac2.put('/api/v1/profile', json={'full_name': 'Hack', 'designation': 'HOD'}, headers=CHROME_HEADERS).status_code == 422

    # CSEF002 is only allocated CS401 (Sem 4), NOT CS301 or bulk_stu_existing (Sem 3 Div A)
    assert fac2.get('/api/v1/users/students').json() == []
    assert [s['code'] for s in fac2.get('/api/v1/subjects').json()] == ['CS401']
    assert (
        fac2.post(
            '/api/v1/assignments',
            json={'subject_code': 'CS301', 'title': 'Unauthorized', 'instructions': 'Submit PDF report', 'due_date': '2026-12-30', 'max_marks': 50},
            headers=CHROME_HEADERS,
        ).status_code
        == 403
    )

    # Revoke all allocations of CSEF002 -> full immediate lock down!
    for al in hod.get('/api/v1/allocations?faculty_username=CSEF002').json():
        assert hod.delete(f'/api/v1/allocations/{al["_id"]}', headers=HEADERS).status_code == 200
    assert fac2.get('/api/v1/subjects').json() == []
    assert (
        fac2.post(
            '/api/v1/assignments',
            json={'subject_code': 'CS401', 'title': 'Revoked', 'instructions': 'Submit PDF report', 'due_date': '2026-12-30', 'max_marks': 50},
            headers=CHROME_HEADERS,
        ).status_code
        == 403
    )
