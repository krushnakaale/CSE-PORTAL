import json
import os
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

import pytest
import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from playwright.sync_api import sync_playwright

BACKEND_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_ROOT.parent
DIST_DIR = REPO_ROOT / 'frontend' / 'dist'
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.api.v1.router import api_router
from app.core.config import ALLOWED_ORIGINS
from app.database.mongo import db, init_db
from app.middleware.security import register_middleware
from app.security.auth import hash_password
from seed_demo_data import build_faculty_profiles, build_public_cms_entries

BASE_URL = 'http://127.0.0.1:5173'
SELF_HOSTED_PORT = 18003
CHROME_PATH = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

PUBLIC_ROUTES = [
    '/',
    '/about',
    '/hod-desk',
    '/faculty',
    '/academics',
    '/infrastructure',
    '/achievements',
    '/events',
    '/gallery',
    '/placements',
    '/research',
    '/projects',
    '/notices',
    '/downloads',
    '/contact',
    '/login',
]

@pytest.fixture(scope='module', autouse=True)
def ensure_browser_target(isolated_database):
    global BASE_URL
    assert (DIST_DIR / 'index.html').is_file(), 'Run npm run build before running E2E browser tests'
    init_db()
    if (
        db.content.count_documents({'category': 'Gallery', 'published': True}) == 0
        or db.content.count_documents({'category': 'Projects', 'published': True}) == 0
    ):
        now = datetime.now(timezone.utc)
        fac = build_faculty_profiles()
        cms = build_public_cms_entries(fac)
        for idx, row in enumerate(cms):
            db.content.insert_one(
                {
                    **row,
                    'author': 'seed',
                    'status': 'published',
                    'version': 1,
                    'created_at': now,
                    'updated_at': now,
                    'id': idx + 1,
                }
            )

    local_origin = f'http://127.0.0.1:{SELF_HOSTED_PORT}'
    ALLOWED_ORIGINS.add(local_origin)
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

    cfg = uvicorn.Config(test_app, host='127.0.0.1', port=SELF_HOSTED_PORT, log_level='warning')
    srv = uvicorn.Server(cfg)
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(80):
        if srv.started:
            break
        time.sleep(0.1)

    BASE_URL = local_origin
    try:
        yield
    finally:
        srv.should_exit = True
        t.join(timeout=5)


@pytest.fixture(scope='module')
def browser_instance():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME_PATH, headless=True)
        yield browser
        browser.close()


def test_all_public_routes_render_at_requested_viewports(browser_instance):
    viewports = [
        (320, 568), (360, 640), (360, 800), (375, 667), (390, 844), (393, 852),
        (412, 915), (430, 932), (667, 375), (844, 390), (768, 1024), (820, 1180),
        (1024, 768), (1280, 720), (1366, 768), (1440, 900), (1920, 1080),
        (2560, 1440), (3840, 2160),
    ]
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()

    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on('console', lambda msg: console_errors.append(msg.text) if msg.type == 'error' else None)
    page.on('pageerror', lambda err: page_errors.append(str(err)))

    for width, height in viewports:
        page.set_viewport_size({'width': width, 'height': height})
        for route in PUBLIC_ROUTES:
            page.goto(f'{BASE_URL}{route}', wait_until='networkidle')
            assert page.locator('h1').first.inner_text().strip(), f'Missing H1 on {route}'
            overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            assert overflow <= 1, f'Horizontal overflow ({overflow}px) on {route} at {width}x{height}'

    assert not page_errors, f'Uncaught page errors: {page_errors}'
    assert not console_errors, f'Console errors: {console_errors}'
    context.close()


def test_capture_public_audit(browser_instance):
    destination = os.getenv('CSE_AUDIT_DIR')
    if not destination:
        pytest.skip('Set CSE_AUDIT_DIR to capture public screenshots and browser measurements.')

    out = Path(destination)
    out.mkdir(parents=True, exist_ok=True)
    measurements = {}
    for name, width, height, route in [
        ('mobile-home', 390, 844, '/'),
        ('mobile-sign-in', 390, 844, '/login'),
        ('desktop-home', 1440, 900, '/'),
    ]:
        context = browser_instance.new_context(viewport={'width': width, 'height': height}, color_scheme='light')
        page = context.new_page()
        page.add_init_script("""window.cseAuditLcp = null;
            new PerformanceObserver(list => {
              const entry = list.getEntries().at(-1);
              if (entry) window.cseAuditLcp = {ms: entry.startTime, element: entry.element?.tagName};
            }).observe({type: 'largest-contentful-paint', buffered: true});""")
        page.goto(f'{BASE_URL}{route}', wait_until='networkidle')
        page.screenshot(path=out / f'{name}.png', full_page=True, animations='disabled')
        measurements[name] = {
            'viewport': [width, height],
            **page.evaluate("""() => ({
                pageHeight: document.documentElement.scrollHeight,
                footerHeight: document.querySelector('footer')?.getBoundingClientRect().height ?? 0,
                overflow: document.documentElement.scrollWidth - innerWidth,
                lcp: window.cseAuditLcp
            })"""),
        }
        context.close()
    (out / 'measurements.json').write_text(json.dumps(measurements, indent=2), encoding='utf-8')


@pytest.mark.parametrize('role', ['admin', 'hod', 'faculty', 'student'])
def test_authenticated_workspace_on_mobile(browser_instance, role):
    username = f'public_browser_{role}'
    password = 'IsolatedBrowserTest123!'
    db.users.insert_one({
        'username': username,
        'role': role,
        'password': hash_password(password),
        'active': True,
        **({'semester': 'Semester III'} if role == 'student' else {}),
    })
    context = browser_instance.new_context(viewport={'width': 390, 'height': 844})
    try:
        page = context.new_page()
        page.goto(f'{BASE_URL}/login', wait_until='networkidle')
        page.get_by_label('Username or Verified Email', exact=True).fill(username)
        page.locator('input[autocomplete=current-password]').fill(password)
        page.get_by_role('button', name='Sign in to Portal').click()
        page.get_by_role('heading', name=f'{role} dashboard', exact=True).wait_for()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
        page.set_viewport_size({'width': 320, 'height': 700})
        page.get_by_role('button', name='Open notifications', exact=True).click()
        page.get_by_role('heading', name='Notifications & Circulars').wait_for()
        if role in ('admin', 'hod'):
            audience = page.get_by_label('Notification audience', exact=True)
            priority = page.get_by_label('Notification priority', exact=True)
            audience.select_option('student')
            priority.select_option('urgent')
            left, right = audience.bounding_box(), priority.bounding_box()
            assert abs(left['y'] - right['y']) < 1
            assert left['x'] + left['width'] < right['x']
            assert 44 <= left['height'] <= 48 and 44 <= right['height'] <= 48
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    finally:
        context.close()


def test_appearance_and_institutional_header(browser_instance):
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800}, color_scheme='dark')
    page = context.new_page()
    page.goto(f'{BASE_URL}/', wait_until='networkidle')
    mode = page.get_by_label('Appearance mode')
    header = page.get_by_text('Tulsiramji Gaikwad-Patil College of Engineering and Technology, Nagpur', exact=True)
    assert header.is_visible()
    assert mode.input_value() == 'system'
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'dark'

    mode.select_option('light')
    page.reload(wait_until='networkidle')
    assert mode.input_value() == 'light'
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'light'

    mode.select_option('dark')
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'dark'
    mode.select_option('system')
    page.emulate_media(color_scheme='light')
    assert page.evaluate("getComputedStyle(document.documentElement).colorScheme") == 'light'

    for width, height in [(320, 568), (820, 1180), (1023, 768), (1024, 768)]:
        page.set_viewport_size({'width': width, 'height': height})
        assert header.is_visible() == (width >= 1024)
        assert mode.is_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')

    context.close()


def test_gallery_lightbox_project_detail_no_scroll_autonext_and_enquiry(browser_instance):
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()

    # 1. Verify scrolling to bottom on /about does NOT auto-advance to /hod-desk
    page.goto(f'{BASE_URL}/about', wait_until='networkidle')
    page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
    page.wait_for_timeout(1600)
    assert page.url.endswith('/about'), f'Unexpected auto-navigation after scroll: {page.url}'

    # 2. Verify Gallery Lightbox opens cleanly
    page.goto(f'{BASE_URL}/gallery', wait_until='networkidle')
    page.locator('main button:has(img)').first.click()
    dialog = page.get_by_role('dialog')
    assert dialog.is_visible()
    page.get_by_label('Close lightbox').click()
    assert not dialog.is_visible()

    # 3. Verify Project Detail Route works cleanly
    page.goto(f'{BASE_URL}/projects', wait_until='networkidle')
    page.locator('a[href^="/projects/"]').first.click()
    page.wait_for_url('**/projects/*')
    page.locator('h1').wait_for(state='visible')

    # 4. Verify Private portal gate blocks unauthenticated users
    page.goto(f'{BASE_URL}/portal/settings/integrations', wait_until='networkidle')
    assert 'Private Workspace' in page.locator('h1').inner_text()

    context.close()


def test_homepage_compact_hologram_stats_and_motion(browser_instance):
    ctx = browser_instance.new_context(viewport={'width': 375, 'height': 800})
    page = ctx.new_page()
    page.goto(f'{BASE_URL}/', wait_until='networkidle')
    page.wait_for_timeout(750)

    # 1. Verify approved CSE Hologram & real DB-driven stats strip
    holos = page.locator('[data-cse-hologram]')
    assert holos.count() >= 1
    assert any(holos.nth(i).is_visible() for i in range(holos.count()))
    assert page.locator('[data-home-hero]').bounding_box()['height'] <= 210
    assert page.locator('[data-home-stats]').bounding_box()['height'] <= 80

    # 2. Verify mobile More menu & Overview/Updates tab switching
    page.locator('[data-home-quick] button:has-text("More")').click()
    assert page.locator('[data-home-quick]').get_by_role('menuitem', name='Research').is_visible()
    page.get_by_role('tab', name='Vision').click()
    assert 'excellence' in page.locator('[data-home-overview]').inner_text().lower()
    page.get_by_role('tab', name='Events').click()
    assert page.locator('[data-home-updates]').is_visible()

    # 3. Verify smooth navigation + Back/Forward
    page.locator('[data-home-quick] a[href="/academics"]').first.click()
    page.wait_for_url('**/academics')
    page.go_back()
    page.wait_for_url(f'{BASE_URL}/')
    assert 'Computer Science' in page.locator('h1').first.inner_text()

    # 4. Footer hidden on phones and visible at tablet and desktop widths
    assert not page.locator('footer').is_visible()
    assert page.get_by_role('navigation', name='Mobile quick navigation').is_visible()
    page.set_viewport_size({'width': 1280, 'height': 800})
    page.wait_for_timeout(120)
    desk_h = page.locator('footer').bounding_box()['height']
    assert desk_h >= 250, f'Unexpected desktop footer regression height: {desk_h}'

    ctx.close()


def test_about_investigation_workspace_responsive_and_accessible(browser_instance):
    ctx = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = ctx.new_page()
    page.goto(f'{BASE_URL}/about', wait_until='networkidle')
    page.wait_for_timeout(300)

    # Desktop two-column (~25% index / 75% window), hologram visible, SectionFlow absent
    idx_box = page.locator('[data-about-index]').bounding_box()
    pane_box = page.locator('[data-about-investigation]').bounding_box()
    assert idx_box and pane_box and pane_box['x'] > idx_box['x']
    assert 0.22 <= idx_box['width'] / (idx_box['width'] + pane_box['width']) <= 0.28
    assert page.locator('[data-about-investigation] [data-cse-hologram]').first.is_visible()
    assert page.locator('[aria-label="Page navigation"]').count() == 0

    # Keyboard navigation & record switching
    tabs = page.locator('[data-about-index] [role="tab"]')
    assert tabs.count() >= 4
    tabs.first.focus()
    page.keyboard.press('ArrowDown')
    page.wait_for_timeout(320)
    assert 'Vision & Mission' in page.locator('[data-about-window-title]').inner_text()
    page.keyboard.press('ArrowDown')
    page.wait_for_timeout(320)
    assert 'Milestones' in page.locator('[data-about-window-title]').inner_text()
    page.keyboard.press('End')
    page.wait_for_timeout(320)
    assert page.locator('[data-about-window-title]').inner_text().strip()

    # Desktop footer height preserved
    desk_footer_h = page.locator('footer').bounding_box()['height']
    assert desk_footer_h >= 250

    # Mobile (< 768px): compact selector replaces desktop index and footer is hidden
    page.set_viewport_size({'width': 375, 'height': 800})
    page.wait_for_timeout(160)
    assert not page.locator('[data-about-index]').is_visible()
    sel = page.locator('[data-about-mobile-selector] select')
    assert sel.is_visible()
    sel.select_option('identity')
    page.wait_for_timeout(320)
    assert 'Department Identity' in page.locator('[data-about-window-title]').inner_text()
    assert page.locator('[data-about-investigation] [data-cse-hologram]').first.is_visible()
    assert page.evaluate('document.documentElement.scrollWidth - window.innerWidth') <= 1
    assert not page.locator('footer').is_visible()
    page.set_viewport_size({'width': 768, 'height': 1024})
    assert page.locator('footer').is_visible()

    ctx.close()
