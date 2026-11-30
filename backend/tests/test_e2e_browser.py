import pytest
from playwright.sync_api import sync_playwright

BASE_URL = 'http://127.0.0.1:5173'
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
    page.locator('button:has-text("CodeSprint")').first.click()
    dialog = page.get_by_role('dialog')
    assert dialog.is_visible()
    page.get_by_label('Close lightbox').click()
    assert not dialog.is_visible()

    # 3. Verify Project Detail Route works cleanly
    page.goto(f'{BASE_URL}/projects', wait_until='networkidle')
    page.locator('a:has-text("View Full Architecture")').first.click()
    page.wait_for_url('**/projects/*')
    assert page.locator('h1').is_visible()

    # 4. Verify Private portal gate blocks unauthenticated users
    page.goto(f'{BASE_URL}/portal/settings/integrations', wait_until='networkidle')
    assert 'Private Workspace' in page.locator('h1').inner_text()

    context.close()
