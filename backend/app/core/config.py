import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / '.env')

MONGODB_URI = os.getenv('MONGODB_URI', 'mongodb://127.0.0.1:27017')
MONGODB_DATABASE = os.getenv('MONGODB_DATABASE', 'cse_portal')
COOKIE_SECURE = os.getenv('COOKIE_SECURE', 'false').lower() == 'true'
# Local Vite stays the default only for development; hosted HTTPS must use an exact origin.
APP_ORIGIN = os.getenv('APP_ORIGIN', '' if COOKIE_SECURE else 'http://127.0.0.1:5173')
ALLOWED_ORIGINS = {o.strip().rstrip('/') for o in APP_ORIGIN.split(',') if o.strip()}
# Render supplies its actual public URL at runtime, avoiding hardcoded hostnames.
RENDER_EXTERNAL_URL = os.getenv('RENDER_EXTERNAL_URL', '').rstrip('/')
if RENDER_EXTERNAL_URL.startswith('https://'):
    ALLOWED_ORIGINS.add(RENDER_EXTERNAL_URL)
SESSION_TTL_HOURS = int(os.getenv('SESSION_TTL_HOURS', '8'))

STORAGE_DIR = ROOT_DIR / 'storage'
PUBLIC_STORAGE_DIR = STORAGE_DIR / 'public'
PRIVATE_STORAGE_DIR = STORAGE_DIR / 'private'
TEMP_STORAGE_DIR = STORAGE_DIR / 'temporary'

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB limit per upload
ALLOWED_UPLOAD_EXTENSIONS = {'.png', '.jpg', '.jpeg', '.webp', '.svg', '.pdf'}
ALLOWED_UPLOAD_MIMES = {
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/svg+xml',
    'application/pdf',
}
