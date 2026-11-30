import os
from pathlib import Path
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / '.env')

MONGODB_URI = os.getenv('MONGODB_URI', 'mongodb://127.0.0.1:27017')
MONGODB_DATABASE = os.getenv('MONGODB_DATABASE', 'cse_portal')
APP_ORIGIN = os.getenv('APP_ORIGIN', 'http://127.0.0.1:5173')
ALLOWED_ORIGINS = {o.strip() for o in APP_ORIGIN.split(',') if o.strip()}
COOKIE_SECURE = os.getenv('COOKIE_SECURE', 'false').lower() == 'true'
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
