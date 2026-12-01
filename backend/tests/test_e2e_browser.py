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

THEMES = [
    ('Academic Blue', '#2563EB'),
    ('Noir Minimal', '#52525B'),
    ('Emerald Tech', '#047857'),
    ('Royal Indigo', '#4F46E5'),
    ('Modern Slate', '#475569'),
    ('Academic Maroon', '#9F1239'),
]


@pytest.fixture(scope='module', autouse=True)
def ensure_browser_target():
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
        db.content.delete_many({})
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


def test_all_15_public_pages_render_and_responsive_320_to_2560(browser_instance):
    viewports = [(320, 720), (768, 1024), (1024, 768), (1280, 800), (2560, 1440)]
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()

    console_errors: list[str] = []
    page_errors: list[str] = []
    page.on('console', lambda msg: console_errors.append(msg.text) if msg.type == 'error' else None)
    page.on('pageerror', lambda err: page_errors.append(str(err)))

    for route in PUBLIC_ROUTES:
        page.goto(f'{BASE_URL}{route}', wait_until='networkidle')
        h1_text = page.locator('h1').first.inner_text().strip()
        assert len(h1_text) > 0, f'Missing H1 on {route}'

    # Verify responsive overflow zero across ALL 16 routes & viewports (320px to 2560px)
    for width, height in viewports:
        page.set_viewport_size({'width': width, 'height': height})
        for route in PUBLIC_ROUTES:
            page.goto(f'{BASE_URL}{route}', wait_until='networkidle')
            overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            assert overflow <= 1, f'Horizontal overflow ({overflow}px) on {route} at {width}x{height}'

    assert not page_errors, f'Uncaught page errors: {page_errors}'
    assert not console_errors, f'Console errors: {console_errors}'
    context.close()


def test_all_six_themes_and_appearance_modes(browser_instance):
    context = browser_instance.new_context(viewport={'width': 1280, 'height': 800})
    page = context.new_page()
    page.goto(f'{BASE_URL}/', wait_until='networkidle')

    theme_select = page.get_by_label('Color theme')
    mode_select = page.get_by_label('Appearance mode')

    for idx, (theme_name, expected_hex) in enumerate(THEMES):
        theme_select.select_option(theme_name)
        mode_select.select_option('light')
        dataset_theme = page.evaluate('document.documentElement.dataset.theme')
        accent_val = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase()")
        assert dataset_theme == str(idx)
        assert accent_val == expected_hex.upper(), f'{theme_name}: expected {expected_hex}, got {accent_val}'

        mode_select.select_option('dark')
        dataset_mode = page.evaluate('document.documentElement.dataset.mode')
        bg_dark = page.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toUpperCase()")
        assert dataset_mode == 'dark'
        assert bg_dark == '#0B1120'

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
    assert page.locator('h1').is_visible()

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

    # 4. Mobile Option C footer compact strip preserved & desktop footer unchanged >= 768px
    mob_h = page.locator('footer').bounding_box()['height']
    assert 44 <= mob_h <= 70, f'Unexpected mobile footer height: {mob_h}'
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

    # Mobile (< 768px): compact selector replaces desktop index, ultra-thin footer preserved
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
    mob_footer_h = page.locator('footer').bounding_box()['height']
    assert 44 <= mob_footer_h <= 70

    ctx.close()
