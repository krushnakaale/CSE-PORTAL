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

![React](https://img.shields.io/badge/React-18-087ea4?style=flat-square&logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-6-646cff?style=flat-square&logo=vite&logoColor=white)

![Python](https://img.shields.io/badge/Python-Backend-3776ab?style=flat-square&logo=python&logoColor=white) ![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?style=flat-square&logo=fastapi&logoColor=white) ![MongoDB](https://img.shields.io/badge/MongoDB-Database-047857?style=flat-square&logo=mongodb&logoColor=white)

![CSS](https://img.shields.io/badge/CSS-Design%20System-475569?style=flat-square&logo=css3&logoColor=white) ![PyMongo](https://img.shields.io/badge/PyMongo-Driver-475569?style=flat-square)

</div>

## Features

- **Public website:** Home, About, HOD Desk, Faculty, Academics, Infrastructure, Achievements, Events, Gallery, Placements, Research, Projects, Notices, Downloads and Contact.
- **Content studio:** Create, edit, delete, draft and publish text content.
- **Unified authentication:** Admin, HOD, Faculty and Student roles.
- **Persistence:** MongoDB-backed content and sessions.
- **Appearance:** Six presets with light, dark and system modes.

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
├── frontend/       React + TypeScript
│   └── src/        UI and theme styles
├── backend/        FastAPI + PyMongo
│   ├── main.py
│   ├── setup_db.py
│   └── requirements.txt
├── README.md
└── LICENSE
```

## Development Roadmap

- [x] Initial frontend and backend source
- [x] Theme presets and appearance controls
- [x] Role-based authentication foundation
- [x] Text content management foundation
- [ ] Academic management modules
- [ ] Advanced Theme Studio and media management
- [ ] Automated tests and production security review

## Windows setup
Install MongoDB Community Server and start its local service. MongoDB Compass is optional. Keep the development server bound to localhost. In PowerShell from the root:

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
notepad .env
.\.venv\Scripts\python.exe setup_db.py
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```
Set MONGODB_URI and MONGODB_DATABASE in .env if using non-default settings. Never commit credentials. In a second terminal from root:
```powershell
cd frontend
npm install
npm run dev
```
Open http://127.0.0.1:5173 (use this exact origin). API docs http://127.0.0.1:8000/docs. Database check http://127.0.0.1:8000/api/health.

## Verification
Sign in as admin; create draft content, verify it is not public, publish it, verify it appears in its section, restart backend and verify persistence. Sign in as other roles and verify admin API returns 403. Run npm run build. Test all themes at mobile and desktop widths.

## Limitations
Local development only. No live database or browser verification performed. Academic dashboards are placeholders, CMS supports text only, theme preferences are local only. No data migration from PostgreSQL, rate limiting, password reset, audit logs, media uploads, production deployment, or automated tests yet. Do not use real student records or expose this starter publicly before security review. Plain CSS and fetch used to keep dependencies small instead of the previously proposed UI libraries. Database setup creates indexes and initial users; introduce explicit document migrations before schema evolution.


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
