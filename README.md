# CSE-PORTAL

**Computer Science & Engineering Department Portal**

A responsive full-stack academic website with 15 public sections, six themes, light/dark/system modes, four login roles and an admin content management system.

## Technology Stack

React · TypeScript · Vite · Python · FastAPI · PostgreSQL · SQLAlchemy

## Project Features

- Public department website and published notices
- Admin content creation, editing, deletion and draft/publish workflow
- Admin, HOD, Faculty and Student authentication
- Six theme presets and locally stored preferences
- Database-backed content and sessions

## Getting Started


## Windows setup
Create PostgreSQL database `cse_portal` and a dedicated owner `cse_user` with a strong password using pgAdmin. In PowerShell from the root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
.\.venv\Scripts\python.exe setup_db.py
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
Set the real database URL in .env (URL-encode special password characters). In a second terminal from root:
```powershell
cd frontend
npm install
npm run dev
```
Open http://127.0.0.1:5173 (use this exact origin). API docs http://127.0.0.1:8000/docs. Database check http://127.0.0.1:8000/api/health.

## Verification
Sign in as admin; create draft content, verify it is not public, publish it, verify it appears in its section, restart backend and verify persistence. Sign in as other roles and verify admin API returns 403. Run npm run build. Test all themes at mobile and desktop widths.

## Limitations
Local development only. No live database or browser verification performed. Academic dashboards are placeholders, CMS supports text only, theme preferences are local only. No migrations, rate limiting, password reset, audit logs, media uploads, production deployment, or automated tests yet. Do not use real student records or expose this starter publicly before security review. Plain CSS and fetch used to keep dependencies small instead of the previously proposed UI libraries. Schema bootstrap uses create_all; introduce Alembic before schema evolution.

## About the Developer

<div align="center">

### Krushna Kale

Passionate about Python, web development and building practical applications through continuous learning.

[GitHub](https://github.com/krushnakaale) · [Portfolio](https://krushnakaale.vercel.app) · [LinkedIn](https://www.linkedin.com/in/krushnakaale/)

</div>

## License

[MIT License](LICENSE)
