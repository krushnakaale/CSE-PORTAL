<div align="center">

<img src="docs/assets/readme-banner.svg" alt="CSE Portal — Computer Science and Engineering" width="100%" />

# CSE-PORTAL

**Learn. Innovate. Lead.**

A modern departmental website and academic workspace connecting students, faculty and the wider academic community.

![Status](https://img.shields.io/badge/Status-Development-475569?style=flat-square) ![License](https://img.shields.io/badge/License-MIT-2563eb?style=flat-square) ![Architecture](https://img.shields.io/badge/Architecture-Full%20Stack-0f172a?style=flat-square) ![Last commit](https://img.shields.io/github/last-commit/krushnakaale/CSE-PORTAL?style=flat-square&color=475569)

[Overview](#overview) · [Features](#features) · [Themes](#themes) · [Setup](#windows-setup) · [Developer](#about-the-developer)

</div>

---

## Overview

CSE-PORTAL combines a responsive public department website with authenticated academic workspaces and a database-backed content management system.

| Public experience | Private workspace |
| :--- | :--- |
| 15 department sections | Four account roles |
| Published notices and content | Admin content management |
| Six visual presets | Database-backed authentication |

## Technology Stack

<p align="center"><sub>FRONTEND &nbsp; / &nbsp; BACKEND &nbsp; / &nbsp; DATA</sub></p>

<div align="center">

![React](https://img.shields.io/badge/React-18-087ea4?style=flat-square&logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)

![Python](https://img.shields.io/badge/Python-Backend-3776ab?style=flat-square&logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?style=flat-square&logo=fastapi&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-Database-047857?style=flat-square&logo=mongodb&logoColor=white) ![PyMongo](https://img.shields.io/badge/PyMongo-Driver-475569?style=flat-square)

</div>

## Features

- **Public website (15 distinct layouts):** Home editorial layout, About storytelling & timeline, HOD Desk executive letter, searchable Faculty directory (directory & table toggle), Academics with semester tabs & real curriculum table, photography-led Infrastructure showcase, interactive Achievements timeline, Events calendar & details, Masonry Gallery + accessible Lightbox, Placements directory, Research publications table, Projects showcase + `/projects/:id` detail pages, searchable Notices with priority/date filters, Downloads repository table, and Contact page with live Enquiry form.
- **Role-based SaaS workspaces:** Dedicated dashboards for Admin, HOD, Faculty, and Student with structured Attendance calculation, conflict-checked Timetables, Assignments/Grading, Results draft-to-publish workflow, CMS Studio with Revisions & Media Uploads, Analytics charts, Theme Studio, and an enterprise **Compact User Directory** featuring single-line user strips, portal contextual action menus (mobile bottom sheet), server-side MongoDB search/pagination, session revocation, and audit activity history.
- **Advanced User Profile & Sessions:** Dedicated Profile & Account Settings (`/portal/profile`) for all four roles featuring validated avatar uploads, completion progress, notification/theme preferences synced to MongoDB, active session viewer & revocation, and password changes — while keeping institutional fields locked to Administrators.
- **Secure Integrations & API Key Vault (`Settings → Integrations → API Keys`):** Supports read-only environment integrations and AES-256-GCM database-encrypted overrides (`API_KEYS_MASTER_KEY` kept strictly in env, never MongoDB), masked key readout, rotation, rollback, SSRF-safe connection testing, recent re-authentication gates, and audit history.
- **Appearance:** Six built-in presets with light, dark, and system modes.

## Themes

<p align="center"><sub>ONE DESIGN SYSTEM · SIX VISUAL IDENTITIES · THREE APPEARANCE MODES</sub></p>

| Preset | Visual direction |
| :--- | :--- |
| ![Academic Blue](https://img.shields.io/badge/Academic%20Blue-2563eb?style=flat-square) | Institutional blue |
| ![Noir Minimal](https://img.shields.io/badge/Noir%20Minimal-18181b?style=flat-square) | Monochrome |
| ![Emerald Tech](https://img.shields.io/badge/Emerald%20Tech-047857?style=flat-square) | Technology-inspired green |
| ![Royal Indigo](https://img.shields.io/badge/Royal%20Indigo-6366f1?style=flat-square) | Elegant indigo |
| ![Modern Slate](https://img.shields.io/badge/Modern%20Slate-475569?style=flat-square) | Neutral slate |
| ![Academic Maroon](https://img.shields.io/badge/Academic%20Maroon-991b1b?style=flat-square) | Traditional burgundy |

## Project Structure

```text
CSE-PORTAL/
├── frontend/             React + TypeScript + Tailwind CSS v4 + Vite
│   ├── public/           Static previews, avatars & PDFs
│   └── src/
│       ├── components/   Reusable UI primitives & navigation
│       ├── layouts/      Public layout wrapper
│       ├── pages/        15 distinct public pages, auth & role dashboards
│       ├── routes/       Clean route definitions & legacy hash redirects
│       ├── services/     Typed fetch client & Zod validation helper
│       ├── themes/       Six built-in themes + Theme Studio overrides
│       └── utils/        Structured content & formatters
├── backend/              FastAPI + PyMongo modular REST API
│   ├── app/
│   │   ├── api/v1/       Auth, CMS, Users, Academics, Events, Media, Comms, Themes
│   │   ├── core/         Environment & upload configuration
│   │   ├── database/     MongoDB client, collections & indexes
│   │   ├── dependencies/ Session & role authorization guards
│   │   ├── middleware/   Origin/CSRF guard & security headers
│   │   ├── schemas/      Pydantic request validation models
│   │   └── security/     Argon2, login rate limiter, safe uploads, audit logs
│   ├── tests/            Pytest API integration tests
│   ├── main.py           Compatibility entrypoint (mounts /api/v1 & /api)
│   └── setup_db.py
├── README.md
└── LICENSE
```

## Development Roadmap

- [x] Initial frontend and backend foundation
- [x] Tailwind CSS v4 migration & route-based code splitting
- [x] Distinct purpose-driven layouts across all 15 public routes
- [x] Universal theme system (6 presets × 3 modes) & Theme Studio
- [x] Modular FastAPI backend (`/api/v1/*`) & MongoDB indexes
- [x] Advanced User Profiles, Photo Upload & Active Session Management
- [x] Secure Integrations & Encrypted API Key Manager (AES-256-GCM)
- [x] Structured academics (attendance, conflict-checked timetable, assignments, results)
- [x] Automated Pytest security/API tests & Playwright 320px–2560px 6-theme checks
- [ ] Authenticated Playwright UI E2E in CI & production HTTPS/MongoDB auth deployment

## Cloud deployment

A single-origin Docker preview deployment for **Render + MongoDB Atlas** is configured in `Dockerfile` and `render.yaml`. See [deployment instructions](docs/DEPLOYMENT.md). Free hosting is **demo-only**: local uploads are ephemeral, and example public content must be replaced before any official launch.

## Windows setup
Install MongoDB Community Server and start its local service. MongoDB Compass is optional. Keep the development server bound to localhost. In PowerShell from the root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Generate a 32+ character API_KEYS_MASTER_KEY into backend\.env:
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
.\.venv\Scripts\python.exe setup_db.py
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
Set `MONGODB_URI`, `MONGODB_DATABASE`, and `API_KEYS_MASTER_KEY` in `backend/.env` (never commit `.env`). In a second terminal from root:
```powershell
cd frontend
npm install
npm run dev
```
Open http://127.0.0.1:5173 (use this exact origin). API docs http://127.0.0.1:8000/docs. Database check http://127.0.0.1:8000/api/v1/health.

## Verification
- Backend & security tests: `.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_api.py -v`
- Browser responsive & theme tests (requires running dev servers): `.\backend\.venv\Scripts\python.exe -m pytest backend\tests\test_e2e_browser.py -v`
- Production build: `npm --prefix frontend run build`

## Limitations & Security Scope
Configured for local HTTP development (`COOKIE_SECURE=false`). Production deployment must configure TLS/HTTPS, `COOKIE_SECURE=true`, authenticated MongoDB access, external secrets management for `API_KEYS_MASTER_KEY`, and backup retention automation before handling real student records.


---

## About the Developer

<div align="center">

### Krushna Kale

<sub>PROJECT CREATOR</sub>

**Python & Web Development Enthusiast**

Building practical applications through thoughtful design, maintainable code and continuous learning.

[![GitHub](https://img.shields.io/badge/GitHub-181717?style=flat-square&logo=github&logoColor=white)](https://github.com/krushnakaale)
[![Portfolio](https://img.shields.io/badge/Portfolio-2563eb?style=flat-square&logo=vercel&logoColor=white)](https://krushnakaale.vercel.app)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-0a66c2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/krushnakaale/)
[![Instagram](https://img.shields.io/badge/Instagram-475569?style=flat-square&logo=instagram&logoColor=white)](https://www.instagram.com/krushnakaale/)

</div>

## License

[MIT License](LICENSE)

---

<div align="center">

**CSE-PORTAL** · Designed for learning, collaboration and innovation.

</div>
