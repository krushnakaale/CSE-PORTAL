import os
import sys
from pathlib import Path


BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.database.mongo import client, db, init_db
from app.security.auth import hash_password, login_limiter
from app.security.crypto import decrypt_secret

HEADERS = {'Origin': 'http://127.0.0.1:5173'}


@pytest.fixture(scope='module', autouse=True)
def setup_test_db(isolated_database):
    client.drop_database(db.name)
    init_db()
    for role in ('admin', 'hod', 'faculty', 'student'):
        db.users.insert_one(
            {
                'username': role,
                'role': role,
                'password': hash_password('TestPass123456'),
                'active': True,
                'full_name': f'Demo {role.upper()}',
                'enrollment_number': 'EN2023CSE042' if role == 'student' else '',
                'employee_id': '' if role == 'student' else f'EMP-{role}',
                'semester': 'Semester VI' if role == 'student' else '',
            }
        )
    db.users.insert_one(
        {
            'username': 'student2',
            'role': 'student',
            'password': hash_password('TestPass123456'),
            'active': True,
            'full_name': 'Second Student',
            'semester': 'Semester VI',
        }
    )
    yield
    client.drop_database(db.name)


def login_client(username: str, password: str = 'TestPass123456') -> TestClient:
    c = TestClient(app)
    res = c.post('/api/v1/login', json={'username': username, 'password': password}, headers=HEADERS)
    assert res.status_code == 200, res.text
    return c


def test_health_and_origin_guard():
    c = TestClient(app)
    res = c.get('/api/v1/health')
    assert res.status_code == 200
    assert res.json()['engine'] == 'mongodb'

    stats = c.get('/api/v1/public/department-stats')
    assert stats.status_code == 200
    sjson = stats.json()
    assert {'faculty_count', 'courses_count', 'labs_count', 'projects_count', 'published_total'} <= set(sjson.keys())
    assert sjson['faculty_count'] == 0

    bad = c.post(
        '/api/v1/enquiries',
        json={'name': 'A B', 'email': 'a@b.com', 'topic': 'Help', 'message': 'Hello world test message'},
        headers={'Origin': 'http://evil.example'},
    )
    assert bad.status_code == 403


def test_auth_roles_and_rate_limiting():
    login_limiter.reset('testclient:baduser')
    c = TestClient(app)
    for _ in range(8):
        r = c.post('/api/v1/login', json={'username': 'baduser', 'password': 'WrongPassword123'}, headers=HEADERS)
        assert r.status_code == 401
    blocked = c.post('/api/v1/login', json={'username': 'baduser', 'password': 'WrongPassword123'}, headers=HEADERS)
    assert blocked.status_code == 429

    student_c = login_client('student')
    assert student_c.get('/api/v1/admin/content').status_code == 403
    assert student_c.get('/api/v1/admin/users').status_code == 403
    assert student_c.get('/api/v1/admin/integrations').status_code == 403


def test_cms_draft_isolation_and_revisions():
    admin_c = login_client('admin')
    pub_c = TestClient(app)

    draft = admin_c.post(
        '/api/v1/admin/content',
        json={'title': 'Secret Draft Notice', 'body': 'Internal only', 'category': 'Notices', 'published': False},
        headers=HEADERS,
    )
    assert draft.status_code == 200
    entry_id = draft.json()['id']

    public_titles = [x['title'] for x in pub_c.get('/api/v1/content').json()]
    assert 'Secret Draft Notice' not in public_titles

    upd = admin_c.put(
        f'/api/v1/admin/content/{entry_id}',
        json={'title': 'Published Notice v2', 'body': 'Public text', 'category': 'Notices', 'published': True},
        headers=HEADERS,
    )
    assert upd.status_code == 200

    public_titles = [x['title'] for x in pub_c.get('/api/v1/content').json()]
    assert 'Published Notice v2' in public_titles

    revs = admin_c.get(f'/api/v1/admin/content/{entry_id}/revisions').json()
    assert len(revs) == 2

    restored = admin_c.post(f'/api/v1/admin/content/{entry_id}/restore/1', headers=HEADERS)
    assert restored.status_code == 200
    assert restored.json()['title'] == 'Secret Draft Notice'
    assert restored.json()['published'] is False


def test_timetable_conflict_detection():
    hod_c = login_client('hod')
    slot1 = hod_c.post(
        '/api/v1/timetable',
        json={
            'semester': 'Semester VI',
            'day': 'Monday',
            'start_time': '09:00',
            'end_time': '10:00',
            'subject_code': 'CS301',
            'faculty_username': 'faculty',
            'room': 'B-301',
            'slot_type': 'Lecture',
        },
        headers=HEADERS,
    )
    assert slot1.status_code == 200

    conflict = hod_c.post(
        '/api/v1/timetable',
        json={
            'semester': 'Semester VIII',
            'day': 'Monday',
            'start_time': '09:30',
            'end_time': '10:30',
            'subject_code': 'CS401',
            'faculty_username': 'hod',
            'room': 'B-301',
            'slot_type': 'Lecture',
        },
        headers=HEADERS,
    )
    assert conflict.status_code == 409
    assert 'Room conflict' in conflict.json()['detail']


def test_attendance_calculation_and_student_isolation():
    fac_c = login_client('faculty')
    res = fac_c.post(
        '/api/v1/attendance/mark',
        json={
            'subject_code': 'CS301',
            'date': '2026-04-10',
            'records': [
                {'student': 'student', 'status': 'present'},
                {'student': 'student2', 'status': 'absent'},
            ],
        },
        headers=HEADERS,
    )
    assert res.status_code == 200
    assert res.json()['processed'] == 2

    stu_c = login_client('student')
    summary = stu_c.get('/api/v1/attendance/summary').json()
    assert len(summary) == 1
    assert summary[0]['student'] == 'student'
    assert summary[0]['percentage'] == 100.0


def test_results_draft_isolation():
    fac_c = login_client('faculty')
    draft_res = fac_c.post(
        '/api/v1/results',
        json={
            'student': 'student',
            'semester': 'Semester VI',
            'subject_code': 'CS302',
            'exam_type': 'Mid-Sem',
            'marks_obtained': 26,
            'max_marks': 30,
            'published': False,
        },
        headers=HEADERS,
    )
    assert draft_res.status_code == 200
    rid = draft_res.json()['_id']

    stu_c = login_client('student')
    assert len(stu_c.get('/api/v1/results').json()) == 0

    hod_c = login_client('hod')
    pub = hod_c.patch(f'/api/v1/results/{rid}/publish?published=true', headers=HEADERS)
    assert pub.status_code == 200

    visible = stu_c.get('/api/v1/results').json()
    assert len(visible) == 1
    assert visible[0]['grade'] == 'A+'
    changes = {
        'student': 'student',
        'semester': 'Semester VI',
        'subject_code': 'CS302',
        'exam_type': 'Mid-Sem',
        'marks_obtained': 27,
        'max_marks': 30,
    }
    assert fac_c.post('/api/v1/results', json={**changes, 'published': True}, headers=HEADERS).status_code == 403
    assert fac_c.post('/api/v1/results', json={**changes, 'published': False}, headers=HEADERS).status_code == 409
    assert fac_c.delete(f'/api/v1/results/{rid}', headers=HEADERS).status_code == 404


def test_svg_upload_and_legacy_svg_serving_rejected():
    from app.core.config import PUBLIC_STORAGE_DIR

    c = login_client('admin')
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'
    res = c.post('/api/v1/media/upload', headers=HEADERS,
                 files={'file': ('diagram.SVG', svg, 'image/svg+xml')})
    assert res.status_code == 422
    legacy = PUBLIC_STORAGE_DIR / 'legacy.svg'
    legacy.write_bytes(svg)
    try:
        assert c.get('/api/v1/media/file/legacy.svg').status_code == 404
    finally:
        legacy.unlink()


def test_official_content_import_stays_draft_and_rejects_duplicates():
    path = '/api/v1/admin/content/official-sources'
    source_key = 'department-history'
    assert login_client('student').get(path).status_code == 403
    admin = login_client('admin')
    preview = admin.get(path)
    assert preview.status_code == 200
    assert any(item['key'] == source_key and item['existing_id'] is None for item in preview.json())
    imported = admin.post(f'{path}/{source_key}', headers=HEADERS)
    assert imported.status_code == 201
    entry = imported.json()
    assert entry['published'] is False
    assert entry['official_source']['key'] == source_key
    assert all(row['id'] != entry['id'] for row in admin.get('/api/v1/content').json())
    assert admin.post(f'{path}/{source_key}', headers=HEADERS).status_code == 409
    assert admin.get(f"/api/v1/admin/content/{entry['id']}/revisions").json()[0]['action'] == 'official_import'


def test_privileged_mfa_blocks_workspace_before_enrollment(monkeypatch):
    monkeypatch.setattr('app.dependencies.auth.REQUIRE_PRIVILEGED_MFA', True)
    for role in ('admin', 'hod'):
        session = login_client(role)
        assert session.get('/api/v1/me').json()['mfa_enrollment_required'] is True
        assert session.get('/api/analytics/overview').status_code == 403
        assert session.get('/api/v1/auth/mfa/status').status_code == 200
        assert session.post('/api/v1/auth/mfa/enroll', headers=HEADERS).status_code == 200


def test_name_correction_only_applies_after_admin_reauthentication():
    student = login_client('student')
    target = '/api/v1/admin/users/student/name-corrections'
    assert student.get(target).status_code == 403
    proposed = student.post('/api/v1/profile/name-correction-request',
                            json={'requested_name': 'Verified Student Name'}, headers=HEADERS)
    assert proposed.status_code == 200
    request_id = proposed.json()['request_id']
    admin = login_client('admin')
    assert any(row['request_id'] == request_id for row in admin.get(target).json())
    review = f'{target}/{request_id}?decision=approve'
    assert admin.patch(review, headers=HEADERS).status_code == 428
    assert admin.post('/api/v1/auth/reauthenticate', json={'password': 'TestPass123456'}, headers=HEADERS).status_code == 200
    assert admin.patch(review, headers=HEADERS).json()['status'] == 'approved'
    assert student.get('/api/v1/profile').json()['full_name'] == 'Verified Student Name'
    assert admin.patch(review, headers=HEADERS).status_code == 409


def test_new_password_rule_accepts_leading_zeros_and_preserves_legacy_login():
    admin = login_client('admin')
    account = {'username': 'password_policy_student', 'role': 'student'}
    for invalid in ('30694', '306947125', 'abc12345', '123456', '111111'):
        response = admin.post('/api/v1/admin/users', json={**account, 'password': invalid}, headers=HEADERS)
        assert response.status_code == 422

    first_password = '039581'
    assert admin.post('/api/v1/admin/users', json={**account, 'password': first_password}, headers=HEADERS).status_code == 200
    session = login_client(account['username'], first_password)
    change = {'current_password': first_password, 'new_password': '70291364'}
    assert session.post('/api/v1/auth/change-password', json=change, headers=HEADERS).status_code == 200
    assert login_client(account['username'], change['new_password'])
    assert admin.put(
        f"/api/v1/admin/users/{account['username']}/password", json={'password': '8420693'}, headers=HEADERS,
    ).status_code == 200
    assert login_client(account['username'], '8420693')
    db.users.delete_one({'username': account['username']})


def test_upload_validation_and_traversal_block():
    fac_c = login_client('faculty')
    bad_ext = fac_c.post(
        '/api/v1/media/upload',
        files={'file': ('payload.exe', b'MZ...', 'application/octet-stream')},
        headers=HEADERS,
    )
    assert bad_ext.status_code == 422

    bad_magic = fac_c.post(
        '/api/v1/media/upload',
        files={'file': ('fake.pdf', b'NOT_A_PDF', 'application/pdf')},
        headers=HEADERS,
    )
    assert bad_magic.status_code == 422

    trav = fac_c.get('/api/v1/media/file/..%2Fmain.py')
    assert trav.status_code in (400, 403, 404)


def test_profile_authorization_photo_and_sessions():
    stu_a = login_client('student')
    stu_b = login_client('student')  # second session

    # Authorized personal edit succeeds
    ok = stu_a.put(
        '/api/v1/profile',
        json={
            'full_name': 'Aarav K.',
            'phone': '+91 9876543210',
            'alternate_email': 'aarav@example.org',
            'bio': 'Distributed systems enthusiast',
            'office_location': '',
            'social_links': {'github': 'https://github.com/aarav', 'linkedin': '', 'portfolio': '', 'orcid': ''},
        },
        headers=HEADERS,
    )
    assert ok.status_code == 200
    assert ok.json()['full_name'] == 'Aarav K.'
    assert ok.json()['enrollment_number'] == 'EN2023CSE042'

    # Student CANNOT inject institutional fields or XSS links into self-profile
    escalate = stu_a.put(
        '/api/v1/profile',
        json={'full_name': 'Hack', 'role': 'admin', 'enrollment_number': 'FAKE-999'},
        headers=HEADERS,
    )
    assert escalate.status_code == 422

    xss_link = stu_a.put(
        '/api/v1/profile',
        json={'full_name': 'Test', 'social_links': {'github': 'javascript:alert(1)'}},
        headers=HEADERS,
    )
    assert xss_link.status_code == 422

    # Valid PNG magic upload succeeds; fake PNG rejected
    bad_photo = stu_a.post(
        '/api/v1/profile/photo',
        files={'file': ('avatar.png', b'NOT_A_PNG', 'image/png')},
        headers=HEADERS,
    )
    assert bad_photo.status_code == 422

    # Active sessions list & revoke
    sessions = stu_a.get('/api/v1/profile/sessions').json()
    assert len(sessions) >= 2
    other = [s for s in sessions if not s['is_current']][0]
    rev = stu_a.delete(f"/api/v1/profile/sessions/{other['session_id']}", headers=HEADERS)
    assert rev.status_code == 200
    assert stu_b.get('/api/v1/me').status_code == 401

    # Admin CAN update institutional record
    admin_c = login_client('admin')
    inst = admin_c.put(
        '/api/v1/admin/users/student',
        json={'enrollment_number': 'EN2023CSE999', 'division': 'B'},
        headers=HEADERS,
    )
    assert inst.status_code == 200
    assert inst.json()['enrollment_number'] == 'EN2023CSE999'


def test_integration_api_keys_encryption_reauth_and_fail_secure():
    admin_c = login_client('admin')
    fac_c = login_client('faculty')

    # Non-admin blocked
    assert fac_c.put('/api/v1/admin/integrations/github_api', json={'api_key': 'ghp_1234567890abcdef'}, headers=HEADERS).status_code == 403

    # Mutation without recent re-auth blocked (428)
    need_reauth = admin_c.put(
        '/api/v1/admin/integrations/github_api',
        json={'api_key': 'ghp_1234567890abcdef'},
        headers=HEADERS,
    )
    assert need_reauth.status_code == 428

    # Re-authenticate
    reauth = admin_c.post('/api/v1/auth/reauthenticate', json={'password': 'TestPass123456'}, headers=HEADERS)
    assert reauth.status_code == 200

    # Save first key -> masked in response, AES-256-GCM encrypted in MongoDB
    secret_v1 = 'ghp_first_secret_token_987654321'
    saved = admin_c.put(
        '/api/v1/admin/integrations/github_api',
        json={'api_key': secret_v1, 'expires_at': '2027-01-01', 'note': 'Primary GitHub key'},
        headers=HEADERS,
    )
    assert saved.status_code == 200
    body = saved.json()
    assert body['config_source'] == 'database'
    assert body['masked_key'] == 'ghp_••••••••4321'
    assert secret_v1 not in saved.text

    raw_doc = db.integration_keys.find_one({'provider_id': 'github_api'})
    assert raw_doc is not None
    assert secret_v1 not in str(raw_doc)
    assert raw_doc['encrypted_secret'].startswith('v1:')
    assert decrypt_secret(raw_doc['encrypted_secret'], 'github_api') == secret_v1

    # Rotate key & Rollback
    secret_v2 = 'ghp_rotated_token_000011112222'
    rot = admin_c.post(
        '/api/v1/admin/integrations/github_api/rotate',
        json={'api_key': secret_v2, 'note': 'Rotated Q2'},
        headers=HEADERS,
    )
    assert rot.status_code == 200
    assert rot.json()['version'] == 2
    assert rot.json()['has_previous_version'] is True
    assert rot.json()['masked_key'] == 'ghp_••••••••2222'

    rb = admin_c.post('/api/v1/admin/integrations/github_api/rollback', headers=HEADERS)
    assert rb.status_code == 200
    assert rb.json()['masked_key'] == 'ghp_••••••••4321'

    # Read-only environment integration blocks DB modifications
    ro = admin_c.put(
        '/api/v1/admin/integrations/turnstile_anti_spam',
        json={'api_key': 'cf_secret_override_attempt'},
        headers=HEADERS,
    )
    assert ro.status_code == 403

    # Unknown / SSRF / restricted secret lookup returns 404
    assert admin_c.post('/api/v1/admin/integrations/MONGODB_URI/test', headers=HEADERS).status_code == 404

    # Fail securely when master key is removed
    prev_master = os.environ.pop('API_KEYS_MASTER_KEY', None)
    try:
        fail_save = admin_c.put(
            '/api/v1/admin/integrations/sendgrid_email',
            json={'api_key': 'SG.abcdef1234567890'},
            headers=HEADERS,
        )
        assert fail_save.status_code == 503
    finally:
        if prev_master is not None:
            os.environ['API_KEYS_MASTER_KEY'] = prev_master


def test_admin_user_directory_pagination_search_sessions_and_activity():
    admin_c = login_client('admin')
    fac_c = login_client('faculty')

    # Non-admin blocked from directory, user sessions, and activity
    assert fac_c.get('/api/v1/admin/users/directory').status_code == 403
    assert fac_c.get('/api/v1/admin/users/student/sessions').status_code == 403
    assert fac_c.get('/api/v1/admin/users/student/activity').status_code == 403

    # Seed extra synthetic users for pagination & search testing
    for i in range(1, 14):
        res = admin_c.post(
            '/api/v1/admin/users',
            json={
                'username': f'batch26_{i:02d}',
                'role': 'student',
                'password': '01680475',
                'full_name': f'Scholar {i:02d}',
                'email': f'scholar{i:02d}@campus.edu',
                'enrollment_number': f'EN26-{i:03d}',
            },
            headers=HEADERS,
        )
        assert res.status_code == 200

    # Deactivate one user to verify status filter
    deact = admin_c.patch('/api/v1/admin/users/batch26_02/status', json={'active': False}, headers=HEADERS)
    assert deact.status_code == 200

    # Page 1 / limit 5
    p1 = admin_c.get('/api/v1/admin/users/directory?limit=5&page=1').json()
    assert len(p1['items']) == 5
    assert p1['total'] >= 18
    assert p1['pages'] >= 4
    assert p1['role_counts']['student'] >= 15

    # Server search with special regex chars safely escaped
    regex_safe = admin_c.get('/api/v1/admin/users/directory?q=EN26-005').json()
    assert regex_safe['total'] == 1
    assert regex_safe['items'][0]['username'] == 'batch26_05'

    # Status filter inactive
    inact = admin_c.get('/api/v1/admin/users/directory?status=inactive').json()
    assert any(u['username'] == 'batch26_02' for u in inact['items'])

    # Admin session listing & revocation for target user
    stu_s = login_client('batch26_01', '01680475')
    sessions = admin_c.get('/api/v1/admin/users/batch26_01/sessions').json()
    assert len(sessions) == 1
    sid = sessions[0]['session_id']
    assert admin_c.delete(f'/api/v1/admin/users/batch26_01/sessions/{sid}', headers=HEADERS).status_code == 200
    assert stu_s.get('/api/v1/me').status_code == 401

    # Admin self-session revocation prevented cleanly
    own_sessions = admin_c.get('/api/v1/admin/users/admin/sessions').json()
    current_sid = [s['session_id'] for s in own_sessions if s['is_current']][0]
    assert admin_c.delete(f'/api/v1/admin/users/admin/sessions/{current_sid}', headers=HEADERS).status_code == 400

    # Activity history returns audit events for user
    act = admin_c.get('/api/v1/admin/users/batch26_01/activity').json()
    assert len(act) >= 1
    assert any('session_revoke' in a['action'] for a in act)

