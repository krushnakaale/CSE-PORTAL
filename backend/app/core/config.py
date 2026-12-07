import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / '.env')

MONGODB_URI = os.getenv('MONGODB_URI', 'mongodb://127.0.0.1:27017')
MONGODB_DATABASE = os.getenv('MONGODB_DATABASE', 'cse_portal')
DEMO_DATABASE_NAME = 'cse_portal_demo'
COOKIE_SECURE = os.getenv('COOKIE_SECURE', 'false').lower() == 'true'
# Local Vite stays the default only for development; hosted HTTPS must use an exact origin.
APP_ORIGIN = os.getenv('APP_ORIGIN', '' if COOKIE_SECURE else 'http://127.0.0.1:5173')
ALLOWED_ORIGINS = {o.strip().rstrip('/') for o in APP_ORIGIN.split(',') if o.strip()}
# Render supplies its actual public URL at runtime, avoiding hardcoded hostnames.
RENDER_EXTERNAL_URL = os.getenv('RENDER_EXTERNAL_URL', '').rstrip('/')
if RENDER_EXTERNAL_URL.startswith('https://'):
    ALLOWED_ORIGINS.add(RENDER_EXTERNAL_URL)
SESSION_TTL_HOURS = int(os.getenv('SESSION_TTL_HOURS', '8'))
SESSION_IDLE_MINUTES = int(os.getenv('SESSION_IDLE_MINUTES', '60'))
EMAIL_FROM = (os.getenv('EMAIL_FROM') or os.getenv('SMTP_FROM') or 'noreply@cse-portal.example.com').strip()
PUBLIC_PORTAL_URL = (os.getenv('PUBLIC_PORTAL_URL') or RENDER_EXTERNAL_URL or APP_ORIGIN.split(',')[0].strip() or 'http://127.0.0.1:5173').rstrip('/')
DEPARTMENT_NAME = os.getenv('DEPARTMENT_NAME', 'Computer Science & Engineering')
REQUIRE_PRIVILEGED_MFA = COOKIE_SECURE or os.getenv('REQUIRE_PRIVILEGED_MFA', 'true').lower() == 'true'

SEMESTER_YEAR_MAP: dict[int, str] = {
    1: 'First Year',
    2: 'First Year',
    3: 'Second Year',
    4: 'Second Year',
    5: 'Third Year',
    6: 'Third Year',
    7: 'Final Year',
    8: 'Final Year',
}
ACTIVE_REG_SEMESTERS: tuple[int, ...] = (3, 4, 5, 6, 7, 8)

DEFAULT_STORAGE_DIR = ROOT_DIR / 'storage'
if MONGODB_DATABASE == DEMO_DATABASE_NAME:
    DEFAULT_STORAGE_DIR /= 'demo'
STORAGE_DIR = Path(os.getenv('PORTAL_STORAGE_DIR') or DEFAULT_STORAGE_DIR)
PUBLIC_STORAGE_DIR = STORAGE_DIR / 'public'
PRIVATE_STORAGE_DIR = STORAGE_DIR / 'private'
TEMP_STORAGE_DIR = STORAGE_DIR / 'temporary'

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB limit per upload
ALLOWED_UPLOAD_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.pdf'}
ALLOWED_UPLOAD_MIMES = {
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
}
