import os
import sys
import threading
import time
from pathlib import Path

os.environ['MONGODB_DATABASE'] = 'cse_portal_dir_e2e'
os.environ['APP_ORIGIN'] = 'http://127.0.0.1:18002'
os.environ['API_KEYS_MASTER_KEY'] = 'e2e-directory-test-master-key-32bytes-minimum!'

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
DIST_DIR = REPO_ROOT / 'frontend' / 'dist'

if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import pytest
import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from playwright.sync_api import expect, sync_playwright

from app.api.v1.router import api_router
from app.core.config import ALLOWED_ORIGINS
from app.database.mongo import client, db, init_db
from app.middleware.security import register_middleware
from app.security.auth import hash_password

CHROME_PATH = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
BASE_URL = 'http://127.0.0.1:18002'


def _build_e2e_app() -> FastAPI:
    test_app = FastAPI()
    register_middleware(test_app)
    test_app.include_router(api_router, prefix='/api/v1')
    test_app.include_router(api_router, prefix='/api')

    @test_app.get('/{full_path:path}')
    def serve_spa(full_path: str):
        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(DIST_DIR.resolve())):
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / 'index.html')

    return test_app


@pytest.fixture(scope='module')
def e2e_server():
    assert (DIST_DIR / 'index.html').is_file(), 'Run npm run build before running E2E tests'
    ALLOWED_ORIGINS.add(BASE_URL)
    ALLOWED_ORIGINS.add('http://127.0.0.1:5173')
    active_db_name = db.name
    client.drop_database(active_db_name)
    init_db()

    db.users.insert_one(
        {
            'username': 'admin_e2e',
            'role': 'admin',
            'password': hash_password('AdminE2EPass1234!'),
            'full_name': 'E2E Administrator',
            'email': 'admin.e2e@campus.edu',
            'employee_id': 'ADM-E2E-1',
            'active': True,
        }
    )
    for i in range(1, 15):
        role = 'faculty' if i % 4 == 0 else 'student'
        db.users.insert_one(
            {
                'username': f'dir_user_{i:02d}',
                'role': role,
                'password': hash_password('StudentE2EPass1234!'),
                'full_name': f'Directory Member {i:02d}',
                'email': f'member{i:02d}@campus.edu',
                'enrollment_number': f'EN26-{i:03d}' if role == 'student' else '',
                'employee_id': f'FAC-{i:03d}' if role == 'faculty' else '',
                'semester': 'Semester VI' if role == 'student' else '',
                'active': i != 2,
            }
        )

    e2e_app = _build_e2e_app()
    config = uvicorn.Config(e2e_app, host='127.0.0.1', port=18002, log_level='error')
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(30):
        if server.started:
            break
        time.sleep(0.1)

    yield BASE_URL
    server.should_exit = True
    thread.join(timeout=5)
    client.drop_database(active_db_name)


@pytest.fixture(scope='module')
def browser_instance():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
        yield browser
        browser.close()


def _login_as_admin(page, url: str):
    page.goto(f'{url}/login', wait_until='networkidle')
    page.get_by_placeholder('e.g. admin, hod, faculty, student').fill('admin_e2e')
    page.get_by_placeholder('Enter your password').fill('AdminE2EPass1234!')
    page.get_by_role('button', name='Sign in to Portal').click()
    page.wait_for_url('**/portal')
    page.get_by_role('button', name='Users & Roles').click()
    page.locator('#user-directory').wait_for(state='visible')


def test_user_directory_strips_menu_keyboard_and_workflows(e2e_server, browser_instance):
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()
    _login_as_admin(page, e2e_server)

    # 1. Verify Create Account form & Role Filter Tabs remain intact
    assert page.get_by_role('heading', name='Create new account').is_visible()
    assert page.get_by_role('tablist', name='Filter users by role').is_visible()

    # 2. Verify Compact User Strip metrics (min-height >= 56px, px=16px, avatar=36px)
    first_strip = page.locator('#user-directory [role="listitem"]').first
    box = first_strip.bounding_box()
    assert box is not None and box['height'] >= 56
    metrics = first_strip.evaluate('''(el) => {
        const st = getComputedStyle(el);
        const listSt = getComputedStyle(el.parentElement);
        const av = el.querySelector('.h-9.w-9');
        return {
            pl: parseFloat(st.paddingLeft),
            pr: parseFloat(st.paddingRight),
            rowGap: parseFloat(listSt.rowGap),
            avW: av ? av.getBoundingClientRect().width : 0,
            avH: av ? av.getBoundingClientRect().height : 0,
        };
    }''')
    assert metrics['pl'] == 16.0 and metrics['pr'] == 16.0
    assert metrics['rowGap'] == 6.0
    assert round(metrics['avW']) == 36 and round(metrics['avH']) == 36

    # 3. Verify Pagination (15 users seeded -> 10 on page 1, Next goes to page 2)
    rows = page.locator('#user-directory [role="listitem"]')
    expect(rows).to_have_count(10)
    page.get_by_role('button', name='Next').click()
    expect(rows).to_have_count(5)
    page.get_by_role('button', name='Prev').click()
    expect(rows).to_have_count(10)

    # 4. Verify Server Search (Enrollment ID)
    search_box = page.get_by_label('Search users directory')
    search_box.fill('EN26-005')
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text('dir_user_05')
    page.get_by_label('Clear search').click()
    expect(rows).to_have_count(10)

    status_filter = page.get_by_label('Filter by account status')
    status_filter.select_option('inactive')
    expect(rows).to_have_count(1)
    expect(rows.first).to_contain_text('dir_user_02')
    status_filter.select_option('all')
    expect(rows).to_have_count(10)

    # 5. Verify Portal Contextual Action Menu (256px width, grouped actions, keyboard nav & Escape focus restoration)
    trigger = page.get_by_label('Actions for dir_user_01')
    trigger.click()
    menu = page.get_by_role('menu', name='Actions for dir_user_01')
    assert menu.is_visible()
    menu_box = menu.bounding_box()
    assert menu_box is not None and round(menu_box['width']) == 256

    for grp in ('Profile', 'Security', 'Account Control'):
        assert menu.get_by_role('group', name=grp).is_visible()

    # Keyboard navigation & Escape focus return
    page.keyboard.press('ArrowDown')
    page.keyboard.press('End')
    assert 'Delete Account' in page.evaluate('document.activeElement.textContent')
    page.keyboard.press('Escape')
    assert not menu.is_visible()
    assert page.evaluate('document.activeElement.getAttribute("aria-label")') == 'Actions for dir_user_01'

    # 6. Verify Self-account protection disables Deactivate/Delete in menu
    page.get_by_label('Actions for admin_e2e').click()
    self_menu = page.get_by_role('menu', name='Actions for admin_e2e')
    assert self_menu.get_by_role('menuitem', name='Deactivate Account').is_disabled()
    assert self_menu.get_by_role('menuitem', name='Delete Account').is_disabled()
    # Outside-click dismissal
    page.mouse.click(10, 10)
    assert not self_menu.is_visible()

    # 7. Verify Profile Edit, Active Sessions, and Activity History Modals backed by MongoDB
    page.get_by_label('Actions for dir_user_01').click()
    page.get_by_role('menuitem', name='Edit Profile').click()
    dlg = page.get_by_role('dialog')
    assert 'Edit Profile' in dlg.inner_text()
    dlg.locator('input').first.fill('Updated Scholar One')
    dlg.get_by_role('button', name='Save Profile').click()
    expect(page.locator('#user-directory')).to_contain_text('Updated Scholar One')

    page.get_by_label('Actions for dir_user_01').click()
    page.get_by_role('menuitem', name='Activity History').click()
    expect(page.get_by_role('dialog')).to_contain_text('user.admin_update')
    page.get_by_label('Close dialog').click()

    page.get_by_label('Actions for dir_user_01').click()
    page.get_by_role('menuitem', name='Active Sessions').click()
    expect(page.get_by_role('dialog')).to_contain_text('active session(s)')
    page.get_by_label('Close dialog').click()

    context.close()


def test_user_directory_responsive_320_to_2560_and_all_six_themes(e2e_server, browser_instance):
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()
    _login_as_admin(page, e2e_server)

    # All 6 themes × light & dark mode without errors
    theme_select = page.get_by_label('Color theme')
    mode_select = page.get_by_label('Appearance mode')
    for idx, name in enumerate([
        'Academic Blue',
        'Noir Minimal',
        'Emerald Tech',
        'Royal Indigo',
        'Modern Slate',
        'Academic Maroon',
    ]):
        theme_select.select_option(name)
        mode_select.select_option('light')
        assert page.evaluate('document.documentElement.dataset.theme') == str(idx)
        mode_select.select_option('dark')
        assert page.evaluate('document.documentElement.dataset.mode') == 'dark'

    # Responsive checks from 320px to 2560px + Mobile Bottom Sheet verification at 320px
    for width, height in [(320, 720), (768, 1024), (1280, 800), (2560, 1440)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.wait_for_timeout(150)
        overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        assert overflow <= 1, f'Horizontal overflow ({overflow}px) in User Directory at {width}x{height}'

    # At 320px mobile, action menu renders as accessible bottom sheet spanning viewport width with >= 44px items
    page.set_viewport_size({'width': 320, 'height': 720})
    page.wait_for_timeout(150)
    page.get_by_label('Actions for dir_user_01').click()
    sheet = page.get_by_role('menu', name='Actions for dir_user_01')
    assert sheet.is_visible()
    sbox = sheet.bounding_box()
    assert sbox is not None and sbox['width'] >= 318
    first_item_box = sheet.get_by_role('menuitem').first.bounding_box()
    assert first_item_box is not None and first_item_box['height'] >= 44

    context.close()
