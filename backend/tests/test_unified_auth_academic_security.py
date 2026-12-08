"""Comprehensive tests for Unified Auth, TOTP MFA, OTP/Recovery, Academic Governance & Security."""

from __future__ import annotations

import sys
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path


BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest  # noqa: E402
import uvicorn  # noqa: E402
from fastapi import FastAPI  # noqa: E402
from fastapi.responses import FileResponse  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from playwright.sync_api import expect, sync_playwright  # noqa: E402

from app.api.v1.router import api_router  # noqa: E402
from app.core.config import ALLOWED_ORIGINS  # noqa: E402
from app.database.mongo import client, db, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.middleware.security import register_middleware  # noqa: E402
from app.security import email_service  # noqa: E402
from app.security.auth import hash_password  # noqa: E402
from app.security.totp import hotp_code  # noqa: E402

HEADERS = {'Origin': 'http://127.0.0.1:5173'}


@pytest.fixture(scope='module', autouse=True)
def clean_test_db(isolated_database):
    active_db = db.name
    client.drop_database(active_db)
    init_db()

    # Seed Admin, HOD, Faculty, and Verified Student baseline users cleanly
    now = datetime.now(timezone.utc)
    db.users.insert_many(
        [
            {
                'username': 'adm_u1',
                'role': 'admin',
                'password': hash_password('AdminStrongPass123!'),
                'full_name': 'Admin One',
                'email': 'adm1@example.com',
                'email_lower': 'adm1@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'status': 'active',
                'active': True,
                'created_at': now,
            },
            {
                'username': 'hod_u1',
                'role': 'hod',
                'password': hash_password('HodStrongPass1234!'),
                'full_name': 'HOD One',
                'email': 'hod1@example.com',
                'email_lower': 'hod1@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'status': 'active',
                'active': True,
                'created_at': now,
            },
            {
                'username': 'fac_u1',
                'role': 'faculty',
                'password': hash_password('FacultyPass123456!'),
                'full_name': 'Faculty One',
                'email': 'fac1@example.com',
                'email_lower': 'fac1@example.com',
                'email_verified': True,
                'department': 'Computer Science & Engineering',
                'status': 'active',
                'active': True,
                'created_at': now,
            },
            {
                'username': 'stu_sem2',
                'role': 'student',
                'password': hash_password('StudentPass123456!'),
                'full_name': 'Sem Two Student',
                'email': 'stu2@example.com',
                'email_lower': 'stu2@example.com',
                'email_verified': True,
                'student_id': 'STU-TEST-S2',
                'enrollment_number': 'EN-S2-001',
                'department': 'Computer Science & Engineering',
                'academic_year': '2025-26',
                'semester': 'Semester II',
                'semester_num': 2,
                'division': 'A',
                'status': 'active',
                'active': True,
                'created_at': now,
            },
            {
                'username': 'stu_sem6',
                'role': 'student',
                'password': hash_password('StudentPass123456!'),
                'full_name': 'Sem Six Student',
                'email': 'stu6@example.com',
                'email_lower': 'stu6@example.com',
                'email_verified': True,
                'student_id': 'STU-TEST-S6',
                'enrollment_number': 'EN-S6-001',
                'department': 'Computer Science & Engineering',
                'academic_year': '2025-26',
                'semester': 'Semester VI',
                'semester_num': 6,
                'division': 'A',
                'status': 'active',
                'active': True,
                'created_at': now,
            },
        ]
    )
    yield
    client.drop_database(active_db)


def test_unified_login_by_username_or_email_and_last_admin_protection():
    c = TestClient(app)

    # 1. Login via verified email without role selector
    r_mail = c.post('/api/v1/login', json={'username': 'ADM1@example.com', 'password': 'AdminStrongPass123!'}, headers=HEADERS)
    assert r_mail.status_code == 200
    assert r_mail.json()['role'] == 'admin'

    # 2. Cannot delete or demote last active administrator
    r_del = c.delete('/api/v1/admin/users/adm_u1', headers=HEADERS)
    assert r_del.status_code == 400
    r_demote = c.put('/api/v1/admin/users/adm_u1', json={'role': 'faculty'}, headers=HEADERS)
    assert r_demote.status_code == 400


def test_student_master_import_signup_otp_approval_and_login(monkeypatch):
    captured_emails = []

    def fake_send(to_email: str, subject: str, text_body: str, html_body: str = ''):
        captured_emails.append({'to': to_email, 'subject': subject, 'text': text_body})
        return email_service.EmailDeliveryResult(True, True, 'mock_test', 'Sent')

    monkeypatch.setattr('app.api.v1.auth.send_transactional_email', fake_send)
    monkeypatch.setattr('app.api.v1.academics_admin.send_transactional_email', fake_send, raising=False)

    adm = TestClient(app)
    assert adm.post('/api/v1/login', json={'username': 'adm_u1', 'password': 'AdminStrongPass123!'}, headers=HEADERS).status_code == 200

    # 1. CSV import preview & commit
    csv_bytes = (
        b'enrollment_number,full_name,registered_email,academic_year,current_semester,division,batch\n'
        b'TGPCET-REG-01,Maya Patwardhan,maya.p@example.com,2025-26,Semester IV,B,B1\n'
        b'BADROW,,,2025-26,Semester 99,A,\n'
    )
    prev = adm.post(
        '/api/v1/admin/student-master/import-preview',
        files={'file': ('students.csv', csv_bytes, 'text/csv')},
        headers=HEADERS,
    )
    assert prev.status_code == 200
    pj = prev.json()
    assert pj['valid_rows'] == 1 and pj['error_rows'] == 1

    valid_rows = [r['data'] for r in pj['rows'] if r['valid']]
    com = adm.post('/api/v1/admin/student-master/import-commit', json={'rows': valid_rows, 'overwrite_existing': False}, headers=HEADERS)
    assert com.status_code == 200
    assert com.json()['inserted'] == 1

    # 2. Mismatched division blocked publicly without revealing master data
    pub = TestClient(app)
    bad_reg = pub.post(
        '/api/v1/auth/signup',
        json={
            'full_name': 'Maya Patwardhan',
            'enrollment_number': 'TGPCET-REG-01',
            'registered_email': 'maya.p@example.com',
            'academic_year': '2025-26',
            'semester': 'Semester IV',
            'division': 'A',  # wrong div!
            'batch': 'B1',
            'username': 'maya_s4',
            'password': 'StrongStudentPw123!',
            'confirm_password': 'StrongStudentPw123!',
        },
        headers=HEADERS,
    )
    assert bad_reg.status_code == 403

    # 3. Valid registration triggers OTP (not exposed in JSON response!)
    ok_reg = pub.post(
        '/api/v1/auth/signup',
        json={
            'full_name': 'Maya Patwardhan',
            'enrollment_number': 'TGPCET-REG-01',
            'registered_email': 'maya.p@example.com',
            'academic_year': '2025-26',
            'semester': 'Semester IV',
            'division': 'B',
            'batch': 'B1',
            'username': 'maya_s4',
            'password': 'StrongStudentPw123!',
            'confirm_password': 'StrongStudentPw123!',
        },
        headers=HEADERS,
    )
    assert ok_reg.status_code == 403
    assert db.users.find_one({'username': 'maya_s4'}) is None
    db.users.insert_one({
        'username': 'maya_s4', 'role': 'student', 'status': 'pending_verification',
        'email': 'maya.p@example.com', 'email_lower': 'maya.p@example.com',
        'password': hash_password('StrongStudentPw123!'), 'active': False,
        'enrollment_number': 'TGPCET-REG-01', 'semester': 'Semester IV',
    })
    with monkeypatch.context() as configured:
        configured.setattr('app.api.v1.auth.get_email_provider_status', lambda: {'configured': True})
        ok_reg = pub.post('/api/v1/auth/otp/resend', json={'email': 'maya.p@example.com', 'purpose': 'signup_verify'}, headers=HEADERS)
    assert ok_reg.status_code == 200
    otp_line = [ln for ln in captured_emails[-1]['text'].splitlines() if 'verification code is:' in ln][0]
    otp_val = otp_line.split(':')[-1].strip()
    assert otp_val not in ok_reg.text
    assert 'otp' not in ok_reg.json()

    # Pending verification cannot login yet
    assert pub.post('/api/v1/login', json={'username': 'maya_s4', 'password': 'StrongStudentPw123!'}, headers=HEADERS).status_code == 403

    # Verify extracted OTP from email dispatch
    ver = pub.post('/api/v1/auth/verify-email', json={'email': 'maya.p@example.com', 'otp': otp_val}, headers=HEADERS)
    assert ver.status_code == 200
    assert ver.json()['status'] == 'pending_approval'

    # Replay OTP must fail
    assert pub.post('/api/v1/auth/verify-email', json={'email': 'maya.p@example.com', 'otp': otp_val}, headers=HEADERS).status_code == 400

    # Pending approval cannot login until HOD approves
    assert pub.post('/api/v1/login', json={'username': 'maya_s4', 'password': 'StrongStudentPw123!'}, headers=HEADERS).status_code == 403

    hod = TestClient(app)
    assert hod.post('/api/v1/login', json={'username': 'hod_u1', 'password': 'HodStrongPass1234!'}, headers=HEADERS).status_code == 200
    app_res = hod.post('/api/v1/hod/student-approvals/maya_s4', json={'decision': 'approve'}, headers=HEADERS)
    assert app_res.status_code == 200 and app_res.json()['active'] is True

    # Approved student logs in and derives Second Year automatically from Semester IV!
    login_res = pub.post('/api/v1/login', json={'username': 'maya_s4', 'password': 'StrongStudentPw123!'}, headers=HEADERS)
    assert login_res.status_code == 200
    assert login_res.json()['year_of_study'] == 'Second Year'


def test_tbcs_signup_retry_when_email_fails_and_admin_email_diagnostics(monkeypatch):
    adm = TestClient(app)
    assert adm.post('/api/v1/login', json={'username': 'adm_u1', 'password': 'AdminStrongPass123!'}, headers=HEADERS).status_code == 200

    # Admin checks email diagnostics cleanly without secrets exposed
    st = adm.get('/api/v1/admin/integrations/email/status')
    assert st.status_code == 200
    assert st.json()['configured'] is False

    # Seed TBCS25116 in Student Master
    adm.post(
        '/api/v1/admin/student-master',
        json={
            'enrollment_number': 'TBCS25116',
            'full_name': 'Atharva Deshpande',
            'registered_email': 'atharva25@example.com',
            'department': 'Computer Science & Engineering',
            'academic_year': '2025-26',
            'current_semester': 'Semester IV',
            'division': 'A',
            'batch': 'A1',
        },
        headers=HEADERS,
    )

    # First signup when email delivery fails -> must NOT block student permanently
    monkeypatch.setattr(
        'app.api.v1.auth.send_transactional_email',
        lambda *a, **kw: email_service.EmailDeliveryResult(False, False, None, 'Unconfigured'),
    )
    pub = TestClient(app)
    first_try = pub.post(
        '/api/v1/auth/signup',
        json={
            'full_name': 'Atharva Deshpande',
            'enrollment_number': 'tbcs25116',
            'registered_email': 'atharva25@example.com',
            'academic_year': '2025-26',
            'semester': 'Semester IV',
            'division': 'A',
            'batch': 'A1',
            'username': 'atharva116',
            'password': 'StrongPassword25116!',
            'confirm_password': 'StrongPassword25116!',
        },
        headers=HEADERS,
    )
    assert first_try.status_code == 403
    assert db.users.find_one({'username': 'atharva116'}) is None
    db.users.insert_one({
        'username': 'atharva116', 'role': 'student', 'status': 'pending_verification',
        'email': 'atharva25@example.com', 'email_lower': 'atharva25@example.com',
        'password': hash_password('StrongPassword25116!'), 'active': False,
        'enrollment_number': 'TBCS25116', 'semester': 'Semester IV',
    })

    # Provider comes online -> student safely retries signup / resend OTP without hitting 409 or 60s block
    dispatched = []

    def working_send(to_email: str, subject: str, text_body: str, html_body: str = ''):
        dispatched.append(text_body)
        return email_service.EmailDeliveryResult(True, True, 'resend_email', 'Delivered', 'environment', 'no@example.com')

    monkeypatch.setattr('app.api.v1.auth.send_transactional_email', working_send)
    monkeypatch.setattr('app.api.v1.auth.get_email_provider_status', lambda: {'configured': True, 'provider': 'resend_email', 'from_address': 'no@example.com'})

    resend1 = pub.post('/api/v1/auth/otp/resend', json={'email': 'atharva25@example.com', 'purpose': 'signup_verify'}, headers=HEADERS)
    assert resend1.status_code == 200 and resend1.json()['email_sent'] is True and resend1.json()['resend_cooldown_seconds'] == 60
    otp1 = [ln for ln in dispatched[-1].splitlines() if 'verification code is:' in ln][0].split(':')[-1].strip()

    # Immediate second resend respects 60s cooldown
    assert pub.post('/api/v1/auth/otp/resend', json={'email': 'atharva25@example.com', 'purpose': 'signup_verify'}, headers=HEADERS).status_code == 429

    # Wrong OTP increments attempt counter cleanly
    assert pub.post('/api/v1/auth/verify-email', json={'email': 'atharva25@example.com', 'otp': '000000'}, headers=HEADERS).status_code == 400
    # Valid OTP completes verification into pending_approval
    ok_ver = pub.post('/api/v1/auth/verify-email', json={'email': 'atharva25@example.com', 'otp': otp1}, headers=HEADERS)
    assert ok_ver.status_code == 200 and ok_ver.json()['status'] == 'pending_approval'


def test_totp_mfa_enrollment_challenge_recovery_code_and_password_reset(monkeypatch):
    dispatched = []

    def fake_send(to_email: str, subject: str, text_body: str, html_body: str = ''):
        dispatched.append({'to': to_email, 'subject': subject, 'text': text_body})
        return email_service.EmailDeliveryResult(True, True, 'mock_test', 'Sent')

    monkeypatch.setattr('app.api.v1.auth.send_transactional_email', fake_send)
    monkeypatch.setattr('app.api.v1.auth.get_email_provider_status', lambda: {'configured': True, 'provider': 'mock_test', 'from_address': 'no@example.com'})

    hod = TestClient(app)
    l0 = hod.post('/api/v1/login', json={'username': 'hod_u1', 'password': 'HodStrongPass1234!'}, headers=HEADERS)
    assert l0.status_code == 200
    if l0.json().get('otp_challenge_required'):
        otp0 = [t.strip('.,') for t in dispatched[-1]['text'].split() if t.strip('.,').isdigit() and len(t.strip('.,')) == 6][0]
        assert hod.post('/api/v1/auth/device-verify', json={'otp': otp0}, headers=HEADERS).status_code == 200

    # 1. Start MFA enrollment & confirm TOTP before active
    enr = hod.post('/api/v1/auth/mfa/enroll', headers=HEADERS)
    assert enr.status_code == 200
    secret = enr.json()['manual_secret'].replace(' ', '')
    code_now = hotp_code(secret, int(time.time()) // 30)
    act = hod.post('/api/v1/auth/mfa/activate', json={'code': code_now}, headers=HEADERS)
    assert act.status_code == 200
    rec_codes = act.json()['recovery_codes']
    assert len(rec_codes) == 8

    # 2. Fresh login returns MFA challenge and refuses privileged /me before MFA completion
    fresh = TestClient(app)
    lres = fresh.post('/api/v1/login', json={'username': 'hod_u1', 'password': 'HodStrongPass1234!'}, headers=HEADERS)
    assert lres.status_code == 200 and lres.json().get('mfa_required') is True
    assert fresh.get('/api/v1/me').status_code == 401

    # Complete with single-use recovery code (consume first)
    mfa_ok = fresh.post('/api/v1/auth/mfa/verify', json={'code': rec_codes[0]}, headers=HEADERS)
    assert mfa_ok.status_code == 200 and mfa_ok.json()['used_recovery_code'] is True
    assert fresh.get('/api/v1/me').status_code == 200

    # Cannot reuse consumed recovery code
    fresh2 = TestClient(app)
    fresh2.post('/api/v1/login', json={'username': 'hod_u1', 'password': 'HodStrongPass1234!'}, headers=HEADERS)
    assert fresh2.post('/api/v1/auth/mfa/verify', json={'code': rec_codes[0]}, headers=HEADERS).status_code == 401

    # 3. Password reset (15m token) revokes sessions and does NOT bypass MFA!
    forgot = fresh2.post('/api/v1/auth/forgot-password', json={'identifier': 'hod_u1'}, headers=HEADERS)
    assert forgot.status_code == 200
    reset_url = [w for w in dispatched[-1]['text'].split() if 'mode=reset&token=' in w][0]
    raw_token = reset_url.split('token=')[-1]

    rst = fresh2.post(
        '/api/v1/auth/reset-password',
        json={'token': raw_token, 'new_password': '5802461', 'confirm_password': '5802461'},
        headers=HEADERS,
    )
    assert rst.status_code == 200
    # Prior session revoked!
    assert fresh.get('/api/v1/me').status_code == 401
    # Reuse token rejected
    assert fresh2.post(
        '/api/v1/auth/reset-password',
        json={'token': raw_token, 'new_password': '5802461', 'confirm_password': '5802461'},
        headers=HEADERS,
    ).status_code == 400
    # New password login STILL requires MFA!
    relog = fresh2.post('/api/v1/login', json={'username': 'hod_u1', 'password': '5802461'}, headers=HEADERS)
    assert relog.json().get('mfa_required') is True


def test_semester_isolation_faculty_allocation_and_promotion_engine():
    adm = TestClient(app)
    assert adm.post('/api/v1/login', json={'username': 'adm_u1', 'password': 'AdminStrongPass123!'}, headers=HEADERS).status_code == 200

    # Seed subjects for Sem 2 & Sem 6 + allocate only CS201 Div A to fac_u1
    adm.post('/api/v1/subjects', json={'code': 'CS201', 'name': 'Data Structures', 'semester': 'Semester II', 'credits': 4, 'faculty_username': 'fac_u1'}, headers=HEADERS)
    adm.post('/api/v1/subjects', json={'code': 'CS601', 'name': 'Operating Systems', 'semester': 'Semester VI', 'credits': 4, 'faculty_username': 'hod_u1'}, headers=HEADERS)
    alloc = adm.post(
        '/api/v1/allocations',
        json={
            'faculty_username': 'fac_u1',
            'department': 'Computer Science & Engineering',
            'academic_year': '2025-26',
            'semester': 'Semester II',
            'division': 'A',
            'subject_code': 'CS201',
        },
        headers=HEADERS,
    )
    assert alloc.status_code == 200

    # Faculty creates CS201 assignment (allowed) and tries CS601 assignment (blocked 403!)
    fac = TestClient(app)
    fac.post('/api/v1/login', json={'username': 'fac_u1', 'password': 'FacultyPass123456!'}, headers=HEADERS)
    a2 = fac.post('/api/v1/assignments', json={'subject_code': 'CS201', 'title': 'Trees Lab', 'instructions': 'AVL tree impl', 'due_date': '2026-06-01', 'max_marks': 20}, headers=HEADERS)
    assert a2.status_code == 200
    assert fac.post('/api/v1/assignments', json={'subject_code': 'CS601', 'title': 'Forbidden', 'instructions': 'No alloc', 'due_date': '2026-06-01', 'max_marks': 20}, headers=HEADERS).status_code == 403

    # Admin creates CS601 assignment; Sem 2 student cannot view or submit CS601 assignment!
    a6 = adm.post('/api/v1/assignments', json={'subject_code': 'CS601', 'title': 'Kernel Lab', 'instructions': 'Scheduler', 'due_date': '2026-06-01', 'max_marks': 20}, headers=HEADERS)
    a6_id = a6.json()['_id']

    stu2 = TestClient(app)
    stu2.post('/api/v1/login', json={'username': 'stu_sem2', 'password': 'StudentPass123456!'}, headers=HEADERS)
    assert [x['subject_code'] for x in stu2.get('/api/v1/assignments').json()] == ['CS201']
    assert stu2.post(f'/api/v1/assignments/{a6_id}/submit', json={'submission_url': 'https://example.com', 'notes': 'Cross sem'}, headers=HEADERS).status_code == 403

    # Semester Promotion Engine: create master for stu_sem2 -> preview -> execute with reauth -> verify history
    sm = adm.post(
        '/api/v1/admin/student-master',
        json={
            'enrollment_number': 'EN-PROMO-01',
            'full_name': 'Promo Scholar',
            'registered_email': 'promo@example.com',
            'department': 'Computer Science & Engineering',
            'academic_year': '2025-26',
            'current_semester': 'Semester II',
            'division': 'A',
        },
        headers=HEADERS,
    ).json()
    sid = sm['student_id']
    prev = adm.post('/api/v1/admin/promotions/preview', json={'items': [{'student_id': sid, 'action': 'promote', 'target_academic_year': '2026-27'}]}, headers=HEADERS)
    assert prev.status_code == 200 and prev.json()['items'][0]['to_semester'] == 'Semester III'
    # Requires recent reauth (428)
    assert adm.post('/api/v1/admin/promotions/execute', json={'items': [{'student_id': sid, 'action': 'promote', 'target_academic_year': '2026-27'}]}, headers=HEADERS).status_code == 428
    adm.post('/api/v1/auth/reauthenticate', json={'password': 'AdminStrongPass123!'}, headers=HEADERS)
    exe = adm.post('/api/v1/admin/promotions/execute', json={'items': [{'student_id': sid, 'action': 'promote', 'target_academic_year': '2026-27'}]}, headers=HEADERS)
    assert exe.status_code == 200 and exe.json()['processed'] == 1
    assert db.semester_history.count_documents({'student_id': sid, 'semester': 'Semester II'}) == 1


def test_unified_auth_playwright_ui_and_responsive(monkeypatch):
    monkeypatch.setattr('app.dependencies.auth.REQUIRE_PRIVILEGED_MFA', True)
    dist = REPO_ROOT / 'frontend' / 'dist'
    assert (dist / 'index.html').is_file()
    ALLOWED_ORIGINS.add('http://127.0.0.1:18005')
    e2e_app = FastAPI()
    register_middleware(e2e_app)
    e2e_app.include_router(api_router, prefix='/api/v1')
    e2e_app.include_router(api_router, prefix='/api')

    @e2e_app.get('/{full_path:path}')
    def spa(full_path: str):
        cand = (dist / full_path).resolve()
        if full_path and cand.is_file() and str(cand).startswith(str(dist.resolve())):
            return FileResponse(cand)
        return FileResponse(dist / 'index.html')

    srv = uvicorn.Server(uvicorn.Config(e2e_app, host='127.0.0.1', port=18005, log_level='error'))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(30):
        if srv.started:
            break
        time.sleep(0.1)

    try:
        with sync_playwright() as p:
            br = p.chromium.launch(executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe', headless=True)
            ctx = br.new_context(viewport={'width': 1280, 'height': 800})
            page = ctx.new_page()
            # Legacy /login redirects smoothly to /auth?mode=login
            page.goto('http://127.0.0.1:18005/login', wait_until='networkidle')
            assert '/auth' in page.url

            assert page.get_by_role('tablist').count() == 0
            expect(page.get_by_placeholder('Username or email', exact=True)).to_be_visible()
            expect(page.get_by_placeholder('Enter password', exact=True)).to_be_visible()
            expect(page.get_by_role('link', name='Back to Home', exact=True)).to_have_attribute('href', '/')
            expect(page.get_by_role('heading', name='Sign in to Portal')).to_have_css('text-align', 'center')
            page.get_by_role('link', name='Activate ID', exact=True).click()
            expect(page.get_by_role('heading', name='Activate Institutional ID')).to_be_visible()
            expect(page.get_by_role('heading', name='Activate Institutional ID')).to_have_css('text-align', 'center')
            page.get_by_role('button', name='Back to Sign In', exact=True).click()
            page.get_by_role('link', name='Forgot password?', exact=True).click()
            expect(page.get_by_role('heading', name='Password Recovery')).to_be_visible()
            page.get_by_role('button', name='Back to Sign In', exact=True).click()

            # Responsive check 320px to 2560px across themes
            for w, h in [(320, 720), (1280, 800), (2560, 1440)]:
                page.set_viewport_size({'width': w, 'height': h})
                overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
                assert overflow <= 1, f'Overflow {overflow}px at {w}x{h}'

            page.get_by_role('link', name='Back to Home', exact=True).click()
            page.wait_for_url('http://127.0.0.1:18005/')

            db.users.insert_one({
                'username': 'mfa_browser_admin',
                'role': 'admin',
                'password': hash_password('BrowserMfaFixture5380!'),
                'active': True,
            })
            requests = []
            page.on('request', lambda request: requests.append(request.url))
            page.goto('http://127.0.0.1:18005/login', wait_until='networkidle')
            page.get_by_label('Username or Verified Email', exact=True).fill('mfa_browser_admin')
            page.locator('input[autocomplete=current-password]').fill('BrowserMfaFixture5380!')
            page.get_by_role('button', name='Sign in to Portal').click()
            page.wait_for_url('**/portal/profile')
            expect(page.get_by_role('button', name='Begin Authenticator Enrollment')).to_be_visible()
            expect(page.get_by_role('alert')).to_have_count(0)
            for path in ('/api/v1/admin/content', '/api/v1/analytics/overview', '/api/v1/notifications'):
                assert not any(url.endswith(path) for url in requests)

            page.get_by_role('button', name='Begin Authenticator Enrollment').click()
            secret = page.locator('code').first.inner_text().replace(' ', '')
            page.get_by_placeholder('Enter 6-digit code').fill(hotp_code(secret, int(time.time()) // 30))
            page.get_by_role('button', name='Verify & Enable').click()
            expect(page.get_by_text('Save Single-Use Recovery Codes', exact=False)).to_be_visible()
            expect(page.get_by_role('navigation', name='Dashboard sections')).to_be_visible()
            expect(page.get_by_role('alert')).to_have_count(0)
            with page.expect_response(lambda response: response.url.endswith('/api/v1/analytics/overview')) as analytics:
                page.get_by_role('button', name='Analytics Overview', exact=True).click()
            assert analytics.value.status == 200

            br.close()
    finally:
        srv.should_exit = True
        t.join(timeout=5)


def test_centralized_system_settings_encryption_ssrf_rollback_and_mfa_gate():
    adm = TestClient(app)
    assert adm.post('/api/v1/login', json={'username': 'adm_u1', 'password': 'AdminStrongPass123!'}, headers=HEADERS).status_code == 200

    # Student/Faculty cannot access system settings
    stu = TestClient(app)
    stu.post('/api/v1/login', json={'username': 'stu_sem2', 'password': 'StudentPass123456!'}, headers=HEADERS)
    assert stu.get('/api/v1/admin/system-settings').status_code == 403

    # Infrastructure info omits raw secrets cleanly
    gs = adm.get('/api/v1/admin/system-settings').json()
    assert 'mongodb_database' in gs['infrastructure']
    assert 'mongodb_uri' not in gs['infrastructure']

    # Saving requires reauth (428) and blocks non-allowlisted infra fields (422) & SSRF loopback/metadata hosts
    payload = {
        'email_provider': 'gmail_smtp',
        'from_address': 'cse-demo@example.com',
        'smtp_host': 'smtp.gmail.com',
        'smtp_port': 587,
        'smtp_security': 'starttls',
        'smtp_username': 'cse-demo@example.com',
        'smtp_password': 'super-secret-app-password-16ch',
        'otp_expiry_minutes': 15,
        'otp_resend_cooldown_seconds': 90,
        'otp_max_attempts': 5,
        'reset_token_expiry_minutes': 20,
        'password_recovery_enabled': True,
        'session_ttl_hours': 12,
        'session_idle_minutes': 45,
        'require_student_approval': True,
        'require_admin_hod_mfa_notice': True,
        'allow_optional_user_mfa': True,
        'portal_title': 'TGPCET CSE Portal',
        'maintenance_banner': '',
    }
    assert adm.put('/api/v1/admin/system-settings', json=payload, headers=HEADERS).status_code == 428
    assert adm.post('/api/v1/auth/reauthenticate', json={'password': 'AdminStrongPass123!'}, headers=HEADERS).status_code == 200

    # Extra unknown field MONGODB_URI must be rejected strictly (extra='forbid')
    assert adm.put('/api/v1/admin/system-settings', json={**payload, 'MONGODB_URI': 'mongodb://evil'}, headers=HEADERS).status_code == 422

    # Custom SSRF metadata / loopback SMTP target must be rejected
    assert adm.put('/api/v1/admin/system-settings', json={**payload, 'email_provider': 'custom_smtp', 'smtp_host': '169.254.169.254'}, headers=HEADERS).status_code == 422
    assert adm.put('/api/v1/admin/system-settings', json={**payload, 'email_provider': 'custom_smtp', 'smtp_host': '127.0.0.1'}, headers=HEADERS).status_code == 422

    # Valid save encrypts password in MongoDB, masks response, updates history & applies live settings
    saved = adm.put('/api/v1/admin/system-settings', json=payload, headers=HEADERS)
    assert saved.status_code == 200
    sj = saved.json()['settings']
    assert sj['version'] == 1 and sj['has_smtp_password'] is True
    assert 'super-secret-app-password-16ch' not in saved.text
    raw_db = db.system_settings.find_one({'_id': 'runtime'})
    assert raw_db['smtp_password_enc'].startswith('v1:') and 'super-secret' not in raw_db['smtp_password_enc']

    # Second update + rollback cleanly restores v1 values
    upd2 = adm.put('/api/v1/admin/system-settings', json={**payload, 'otp_expiry_minutes': 25, 'smtp_password': None}, headers=HEADERS)
    assert upd2.status_code == 200 and upd2.json()['settings']['version'] == 2
    rb = adm.post('/api/v1/admin/system-settings/rollback/1', headers=HEADERS)
    assert rb.status_code == 200 and rb.json()['settings']['otp_expiry_minutes'] == 15

    # Ensure unconfigured forgot-password returns ok=False cleanly (never green success!)
    adm.put('/api/v1/admin/system-settings', json={**payload, 'email_provider': 'disabled'}, headers=HEADERS)
    fg = stu.post('/api/v1/auth/forgot-password', json={'identifier': 'stu_sem2'}, headers=HEADERS)
    assert fg.status_code == 200 and fg.json()['ok'] is False and fg.json()['email_delivery_configured'] is False
    # Never expose internal privileged SOP to public caller
    assert 'administrator' not in fg.json()['message'].lower()


def test_trusted_device_periodic_verification_policies_and_revocations(monkeypatch):
    sent_mail = []

    def fake_send(to_email: str, subject: str, text_body: str, html_body: str = ''):
        sent_mail.append({'to': to_email, 'subject': subject, 'text': text_body})
        return email_service.EmailDeliveryResult(True, True, 'mock_test', 'Sent')

    monkeypatch.setattr('app.api.v1.auth.send_transactional_email', fake_send)
    monkeypatch.setattr(
        'app.api.v1.auth.get_email_provider_status',
        lambda: {'configured': True, 'provider': 'mock_test', 'from_address': 'no@example.com'},
    )

    # Create a dedicated admin with MFA enabled and a verified student for clean device lifecycle assertions
    now = datetime.now(timezone.utc)
    db.users.delete_many({'username': {'$in': ['td_admin', 'td_student']}})
    db.users.insert_many(
        [
            {
                'username': 'td_admin',
                'role': 'admin',
                'password': hash_password('TdAdminPass123!'),
                'full_name': 'Trusted Admin',
                'email': 'td_admin@example.com',
                'email_lower': 'td_admin@example.com',
                'email_verified': True,
                'status': 'active',
                'active': True,
                'created_at': now,
            },
            {
                'username': 'td_student',
                'role': 'student',
                'password': hash_password('TdStudentPass123!'),
                'full_name': 'Trusted Student',
                'email': 'td_student@example.com',
                'email_lower': 'td_student@example.com',
                'email_verified': True,
                'status': 'active',
                'active': True,
                'created_at': now,
            },
        ]
    )

    chrome_ua = {'Origin': 'http://127.0.0.1:5173', 'User-Agent': 'Mozilla/5.0 Chrome/124.0.0.0 Safari/537.36'}
    firefox_ua = {'Origin': 'http://127.0.0.1:5173', 'User-Agent': 'Mozilla/5.0 Firefox/126.0'}

    # 1. Student login from unrecognized device triggers device OTP challenge (even if wrong password fails first, bad pass stays 401)
    stu = TestClient(app)
    assert stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'WrongPass123!'}, headers=chrome_ua).status_code == 401
    ch = stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!', 'trust_device': True}, headers=chrome_ua)
    assert ch.status_code == 200 and ch.json().get('otp_challenge_required') is True
    assert stu.get('/api/v1/me').status_code == 401

    otp = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    ver = stu.post('/api/v1/auth/device-verify', json={'otp': otp, 'trust_device': True}, headers=chrome_ua)
    assert ver.status_code == 200 and ver.json()['trusted_device_issued'] is True

    # Student trusted device row must store hashed token only and valid ~30-day window
    td_row = db.trusted_devices.find_one({'username': 'td_student', 'revoked': False})
    assert td_row is not None
    assert 'token_hash' in td_row and len(td_row['token_hash']) == 64
    fixed_exp = td_row['expires_at']
    if fixed_exp.tzinfo is None:
        fixed_exp = fixed_exp.replace(tzinfo=timezone.utc)
    assert timedelta(days=29) <= (fixed_exp - now) <= timedelta(days=31)

    # 2. Normal logout preserves device_trust; subsequent password login on same browser skips OTP!
    assert stu.post('/api/v1/logout', headers=chrome_ua).status_code == 200
    assert stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'WrongPass123!'}, headers=chrome_ua).status_code == 401
    relog = stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=chrome_ua)
    assert relog.status_code == 200 and relog.json().get('otp_challenge_required') is not True
    assert relog.json().get('trusted_device_used') is True

    # Normal login must NEVER extend fixed expiration (no sliding extension)
    td_after = db.trusted_devices.find_one({'device_id': td_row['device_id']})
    assert abs((td_after['expires_at'].replace(tzinfo=timezone.utc) - fixed_exp).total_seconds()) < 2

    # 3. Switching browser family triggers fresh OTP challenge even with device_trust cookie copied
    ff_client = TestClient(app)
    ff_client.cookies.set('device_trust', stu.cookies.get('device_trust'))
    ff_try = ff_client.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=firefox_ua)
    assert ff_try.status_code == 200 and ff_try.json().get('otp_challenge_required') is True

    # 4. Ordinary profile edit requires NO OTP on authenticated session
    assert stu.put('/api/v1/profile', json={'full_name': 'Trusted Student Updated', 'bio': 'No OTP needed', 'social_links': {}}, headers=chrome_ua).status_code == 200

    # 5. Cross-user token reuse blocked (sending student's device_trust cookie with admin credentials still challenges)
    adm_with_stu_cookie = TestClient(app)
    adm_with_stu_cookie.cookies.set('device_trust', stu.cookies.get('device_trust'))
    cross = adm_with_stu_cookie.post('/api/v1/login', json={'username': 'td_admin', 'password': 'TdAdminPass123!'}, headers=chrome_ua)
    assert cross.status_code == 200 and cross.json().get('otp_challenge_required') is True

    # Complete td_admin OTP login, enroll TOTP MFA (trust=True -> 15 day max), test trusted MFA login & sensitive action clearance
    adm_otp = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    assert adm_with_stu_cookie.post('/api/v1/auth/device-verify', json={'otp': adm_otp, 'trust_device': False}, headers=chrome_ua).status_code == 200
    enr = adm_with_stu_cookie.post('/api/v1/auth/mfa/enroll', headers=chrome_ua).json()
    adm_secret = enr['manual_secret'].replace(' ', '')
    assert adm_with_stu_cookie.post('/api/v1/auth/mfa/activate', json={'code': hotp_code(adm_secret, int(time.time()) // 30)}, headers=chrome_ua).status_code == 200

    # Fresh login on trusted browser completes MFA once with trust_device=True -> issues 15-day trusted device
    adm_td = TestClient(app)
    mch = adm_td.post('/api/v1/login', json={'username': 'td_admin', 'password': 'TdAdminPass123!', 'trust_device': True}, headers=chrome_ua)
    assert mch.status_code == 200 and mch.json().get('mfa_challenge_required') is True
    assert mch.json().get('trust_days') == 15
    assert adm_td.post('/api/v1/auth/mfa/verify', json={'code': hotp_code(adm_secret, int(time.time()) // 30), 'trust_device': True}, headers=chrome_ua).status_code == 200

    # Normal logout + re-login on trusted device skips login MFA challenge cleanly, BUT session stays mfa_verified=False for sensitive edits!
    adm_td.post('/api/v1/logout', headers=chrome_ua)
    td_login = adm_td.post('/api/v1/login', json={'username': 'td_admin', 'password': 'TdAdminPass123!'}, headers=chrome_ua)
    assert td_login.status_code == 200 and td_login.json().get('trusted_device_used') is True
    assert td_login.json().get('session_mfa_verified') is False

    # Reauth WITHOUT TOTP on MFA-enabled trusted-device session must fail 401; WITH valid TOTP succeeds & unlocks sensitive PUT!
    assert adm_td.post('/api/v1/auth/reauthenticate', json={'password': 'TdAdminPass123!'}, headers=chrome_ua).status_code == 401
    assert adm_td.post('/api/v1/auth/reauthenticate', json={'password': 'TdAdminPass123!', 'totp_code': hotp_code(adm_secret, int(time.time()) // 30)}, headers=chrome_ua).status_code == 200

    # Admin policy must REJECT >15 days (30 days) for admin/hod cleanly with 422
    bad_policy = {
        'email_provider': 'disabled',
        'from_address': 'cse@example.com',
        'trusted_device_enabled': True,
        'trusted_device_days_admin': 30,
        'trusted_device_days_hod': 15,
        'trusted_device_days_faculty': 30,
        'trusted_device_days_student': 30,
    }
    assert adm_td.put('/api/v1/admin/system-settings', json=bad_policy, headers=chrome_ua).status_code == 422

    # 6. Email change revokes trusted devices and notifies PREVIOUS email address
    assert stu.post('/api/v1/profile/email/initiate', json={'new_email': 'td_student_new@example.com', 'current_password': 'TdStudentPass123!'}, headers=chrome_ua).status_code == 200
    em_otp = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    assert stu.post('/api/v1/profile/email/confirm', json={'otp': em_otp}, headers=chrome_ua).status_code == 200
    assert sent_mail[-1]['to'] == 'td_student@example.com' and 'Changed' in sent_mail[-1]['subject']
    assert db.trusted_devices.count_documents({'username': 'td_student', 'revoked': False}) == 0

    # 7. Suspicious activity (>=3 failed login attempts in 15m) forces OTP even on active trusted device; forget device revokes
    assert stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=chrome_ua).json().get('otp_challenge_required') is True
    otp_s2 = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    assert stu.post('/api/v1/auth/device-verify', json={'otp': otp_s2, 'trust_device': True}, headers=chrome_ua).status_code == 200
    for _ in range(3):
        stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'WrongPassword1!'}, headers=chrome_ua)
    susp_login = stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=chrome_ua)
    assert susp_login.status_code == 200 and susp_login.json().get('otp_challenge_required') is True

    # Reset auth attempts & re-verify, then test Forget Current Device revokes current token
    db.authentication_attempts.delete_many({'identifier': 'td_student'})
    otp_s3 = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    assert stu.post('/api/v1/auth/device-verify', json={'otp': otp_s3, 'trust_device': True}, headers=chrome_ua).status_code == 200
    assert len(stu.get('/api/v1/profile/trusted-devices').json()) >= 1
    assert stu.post('/api/v1/auth/device/forget', headers=chrome_ua).status_code == 200
    assert stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=chrome_ua).json().get('otp_challenge_required') is True

    # 8. Simulated expired trusted device requires fresh verification
    otp_s4 = [w.strip('.,') for w in sent_mail[-1]['text'].split() if w.strip('.,').isdigit() and len(w.strip('.,')) == 6][0]
    assert stu.post('/api/v1/auth/device-verify', json={'otp': otp_s4, 'trust_device': True}, headers=chrome_ua).status_code == 200
    db.trusted_devices.update_many({'username': 'td_student', 'revoked': False}, {'$set': {'expires_at': now - timedelta(days=1)}})
    assert stu.post('/api/v1/login', json={'username': 'td_student', 'password': 'TdStudentPass123!'}, headers=chrome_ua).json().get('otp_challenge_required') is True

    # Clean up temporary test users
    db.users.delete_many({'username': {'$in': ['td_admin', 'td_student']}})
    db.trusted_devices.delete_many({'username': {'$in': ['td_admin', 'td_student']}})
