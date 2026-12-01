"""Idempotent, non-destructive demo dataset generator for TGPCET CSE-PORTAL.

Usage examples (PowerShell from repository root or backend/):
  $env:DEMO_SEED_PASSWORD = "YourStrongDemoPassword123!"
  .\\backend\\.venv\\Scripts\\python.exe backend\\seed_demo_data.py --dry-run
  .\\backend\\.venv\\Scripts\\python.exe backend\\seed_demo_data.py
  .\\backend\\.venv\\Scripts\\python.exe backend\\seed_demo_data.py --confirm-atlas
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

BACKEND_DIR = Path(__file__).resolve().parent
REPO_ROOT = BACKEND_DIR.parent
PUBLIC_ASSETS_DIR = REPO_ROOT / 'frontend' / 'public'

if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from pymongo import ReturnDocument  # noqa: E402

from app.core.config import MONGODB_DATABASE, MONGODB_URI, PUBLIC_STORAGE_DIR  # noqa: E402
from app.database.mongo import client, db, init_db  # noqa: E402
from app.schemas.auth import AdminUserCreate  # noqa: E402
from app.schemas.portal import (  # noqa: E402
    AssignmentCreate,
    AttendanceBatchRequest,
    AttendanceEntry,
    EnquiryCreate,
    EntrySchema,
    ExamResultCreate,
    FeedbackCreate,
    NotificationCreate,
    SubjectCreate,
    TimetableSlotCreate,
)
from app.security.auth import hash_password  # noqa: E402

DEMO_TAG = 'tgpcet-cse-demo-v1'
NOTICE_BANNER = '[DEMO DATA — Synthetic showcase content, not official TGPCET records.]'
VALID_ASSETS = {
    '/academics/curriculum-preview.svg',
    '/academics/calendar-preview.svg',
    '/academics/btech-cse-curriculum-2026.pdf',
    '/academics/even-sem-calendar-2026.pdf',
    '/academics/lab-evaluation-rubrics.pdf',
    '/showcase/ai-hpc-lab.svg',
    '/showcase/systems-security-lab.svg',
    '/showcase/iot-robotics-lab.svg',
    '/showcase/gallery-hackathon.svg',
    '/showcase/gallery-orientation.svg',
    '/showcase/gallery-research.svg',
    '/showcase/project-energy.svg',
    '/showcase/project-devmentor.svg',
    '/showcase/project-medvault.svg',
    '/showcase/project-neuronav.svg',
    *[f'/faculty/f{i}.svg' for i in range(1, 9)],
}


def _mask_mongo_target(uri: str) -> tuple[str, bool]:
    parsed = urlparse(uri)
    host = parsed.hostname or 'localhost'
    scheme = parsed.scheme or 'mongodb'
    is_atlas_or_remote = (
        scheme == 'mongodb+srv'
        or host not in {'localhost', '127.0.0.1', '::1'}
    )
    return f'{scheme}://{host}/{MONGODB_DATABASE}', is_atlas_or_remote


def _resolve_demo_password(dry_run: bool) -> str:
    env_pw = (os.getenv('DEMO_SEED_PASSWORD') or '').strip()
    if env_pw:
        if not 12 <= len(env_pw) <= 256:
            raise ValueError('DEMO_SEED_PASSWORD must be between 12 and 256 characters.')
        return env_pw
    if dry_run:
        return ''
    if sys.stdin.isatty():
        pw = getpass.getpass('Enter demo account password (12+ chars, used cleanly for seeded accounts): ')
        if not 12 <= len(pw) <= 256:
            raise ValueError('Demo password must contain 12-256 characters.')
        return pw
    raise RuntimeError(
        'Missing DEMO_SEED_PASSWORD environment variable in non-interactive mode. '
        'Set $env:DEMO_SEED_PASSWORD (12+ chars) or run interactively.'
    )


def _compute_grade(pct: float) -> str:
    if pct >= 90:
        return 'O'
    if pct >= 80:
        return 'A+'
    if pct >= 70:
        return 'A'
    if pct >= 60:
        return 'B+'
    if pct >= 50:
        return 'B'
    if pct >= 40:
        return 'P'
    return 'F'


def _working_days(end_date: datetime, count: int) -> list[str]:
    days: list[str] = []
    cur = end_date
    while len(days) < count:
        if cur.weekday() < 5:  # Mon-Fri
            days.append(cur.strftime('%Y-%m-%d'))
        cur -= timedelta(days=1)
    days.reverse()
    return days


# ---------------------------------------------------------------------------
# Builders (Templates & Loops — Zero Static JSON Blobs)
# ---------------------------------------------------------------------------


def build_faculty_profiles() -> list[dict[str, Any]]:
    specs = [
        ('Dr. Aarav R. Deshmukh', 'Professor & Head of Department', 'Ph.D. (CSE, IIT Nagpur Track) · M.Tech.', '18+ Years', '48+ Indexed Papers', 'Block B, Room 301', 'Distributed Systems, Cloud Architecture, Edge AI'),
        ('Dr. Meera S. Kulkarni', 'Professor', 'Ph.D. (Machine Learning) · M.Tech. (CSE)', '16+ Years', '41+ IEEE/ACM Papers', 'Block B, Room 302', 'Explainable AI, Computer Vision, Healthcare ML'),
        ('Dr. Rohan V. Joshi', 'Associate Professor', 'Ph.D. (Information Security) · M.E.', '14+ Years', '34+ Conference Papers', 'Block B, Room 304', 'Zero-Trust Security, Applied Cryptography, Network Defense'),
        ('Dr. Sneha N. Verma', 'Associate Professor', 'Ph.D. (Data Engineering) · M.Tech.', '13+ Years', '31+ Journal Articles', 'Block B, Room 305', 'Graph Databases, Streaming ETL, Big Data Systems'),
        ('Prof. Kabir D. Patil', 'Assistant Professor', 'M.Tech. (Computer Science) · Ph.D. Pursuing', '10+ Years', '19+ Technical Papers', 'Block B, Room 307', 'Full-Stack Architecture, DevOps, Microservices'),
        ('Prof. Ananya M. Sawant', 'Assistant Professor', 'M.Tech. (CSE, VNIT Track)', '9+ Years', '16+ Indexed Papers', 'Block B, Room 309', 'Algorithms, Compiler Optimization, Competitive Coding'),
        ('Prof. Vikram P. Shinde', 'Assistant Professor', 'M.E. (Embedded & IoT Systems)', '8+ Years', '14+ Papers & 2 Patents', 'Block B, Room 310', 'IoT Telemetry, Embedded Linux, Edge Inference'),
        ('Prof. Priya K. Gokhale', 'Assistant Professor', 'M.Tech. (Software Systems)', '8+ Years', '12+ Conference Papers', 'Block B, Room 312', 'Software Engineering, Automated Testing, Design Systems'),
        ('Prof. Siddharth L. Kale', 'Assistant Professor', 'M.Tech. (AI & Robotics)', '7+ Years', '11+ Journal Papers', 'Block B, Room 314', 'Natural Language Processing, Retrieval Systems, LLMs'),
        ('Prof. Neha B. Chavan', 'Assistant Professor', 'M.E. (Computer Engineering)', '6+ Years', '10+ Technical Papers', 'Block B, Room 315', 'Cloud Native Systems, Kubernetes, Observability'),
        ('Prof. Aditya G. More', 'Assistant Professor', 'M.Tech. (Network Engineering)', '6+ Years', '9+ Papers', 'Block B, Room 316', 'High-Speed Networks, SDN, Protocol Simulation'),
        ('Prof. Kavita H. Jadhav', 'Assistant Professor', 'M.E. (CSE · Data Analytics)', '5+ Years', '8+ Papers', 'Block B, Room 318', 'DBMS, Business Intelligence, Human-Computer Interaction'),
    ]
    profiles = []
    for idx, (name, desig, qual, exp, pubs, office, spec) in enumerate(specs, start=1):
        handle = f'demo_fac_{idx:02d}'
        photo = f'/faculty/f{((idx - 1) % 8) + 1}.svg'
        profiles.append({
            'username': handle,
            'full_name': name,
            'designation': desig,
            'qualification': qual,
            'experience': exp,
            'publications': pubs,
            'office': office,
            'phone': f'+91 712 200 41{idx:02d}',
            'email': f'{handle}@example.com',
            'photo': photo,
            'specialization': spec,
            'bio': f'{NOTICE_BANNER} Mentors TGPCET CSE demo cohorts in {spec.split(",")[0]} and oversees student project studios.',
        })
    return profiles


def build_subjects(faculty_handles: list[str]) -> list[dict[str, Any]]:
    sem_catalog = [
        ('Semester I', [('CS101', 'Programming in C & Problem Solving', 4), ('CS102', 'Digital Logic & Computer Organization', 4), ('CS103', 'Discrete Mathematical Structures', 3)]),
        ('Semester II', [('CS201', 'Data Structures & Memory Algorithms', 4), ('CS202', 'Object-Oriented Programming Systems', 4), ('CS203', 'Python & Data Visualization Studio', 3)]),
        ('Semester III', [('CS301', 'Computer Architecture & Microprocessors', 4), ('CS302', 'Formal Languages & Automata Theory', 3), ('CS303', 'Unix Systems & Shell Engineering', 3)]),
        ('Semester IV', [('CS401', 'Design & Analysis of Algorithms', 4), ('CS402', 'Database Management Systems', 4), ('CS403', 'Software Engineering & Testing', 3)]),
        ('Semester V', [('CS501', 'Theory of Computation & Compilers', 4), ('CS502', 'Computer Networks & Protocols', 4), ('CS503', 'Artificial Intelligence Foundations', 3)]),
        ('Semester VI', [('CS601', 'Operating Systems & Kernel Design', 4), ('CS602', 'Machine Learning & Deep Learning', 4), ('CS603', 'Full-Stack Web & FastAPI Systems', 3)]),
        ('Semester VII', [('CS701', 'Cloud Native & Distributed Systems', 4), ('CS702', 'Cryptography & Zero-Trust Security', 4), ('CS703', 'Edge Computing & IoT Architecture', 3)]),
        ('Semester VIII', [('CS801', 'Scalable MLOps & Production Systems', 4), ('CS802', 'Information Retrieval & LLM Systems', 3), ('CS803', 'Major Capstone Engineering Project', 6)]),
    ]
    subjects: list[dict[str, Any]] = []
    f_idx = 0
    for sem, courses in sem_catalog:
        for code, name, credits in courses:
            subjects.append({
                'code': code,
                'name': name,
                'semester': sem,
                'credits': credits,
                'faculty_username': faculty_handles[f_idx % len(faculty_handles)],
            })
            f_idx += 1
    return subjects


def build_demo_users(faculty_profiles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    first_names = ['Aarav', 'Diya', 'Ishaan', 'Anika', 'Vihaan', 'Saanvi', 'Advait', 'Myra', 'Reyansh', 'Kavya', 'Arjun', 'Riya', 'Shaurya', 'Tara', 'Pranav']
    last_names = ['Desai', 'Pande', 'Kulkarni', 'Nemade', 'Raut', 'Wagh', 'Bhosale', 'Gajbhiye', 'Thakre', 'Agrawal', 'Jain', 'Tiwari']

    users: list[dict[str, Any]] = [
        {
            'username': 'demo_admin',
            'role': 'admin',
            'full_name': 'TGPCET Portal Demo Administrator',
            'email': 'demo_admin@example.com',
            'employee_id': 'DEMO-ADM-001',
            'designation': 'Portal Administrator (Demo)',
            'department': 'Computer Science & Engineering',
            'office_location': 'Admin Cell, Block A',
            'phone': '+91 712 200 4001',
            'bio': f'{NOTICE_BANNER} Administrative demonstration account.',
            'active': True,
        },
        {
            'username': 'demo_hod',
            'role': 'hod',
            'full_name': faculty_profiles[0]['full_name'],
            'email': 'demo_hod@example.com',
            'employee_id': 'DEMO-HOD-001',
            'designation': 'Professor & Head of Department (Demo)',
            'department': 'Computer Science & Engineering',
            'office_location': faculty_profiles[0]['office'],
            'phone': faculty_profiles[0]['phone'],
            'bio': faculty_profiles[0]['bio'],
            'active': True,
        },
    ]

    for i, fp in enumerate(faculty_profiles, start=1):
        users.append({
            'username': fp['username'],
            'role': 'faculty',
            'full_name': fp['full_name'],
            'email': fp['email'],
            'employee_id': f'DEMO-FAC-{i:03d}',
            'designation': fp['designation'],
            'department': 'Computer Science & Engineering',
            'office_location': fp['office'],
            'phone': fp['phone'],
            'bio': fp['bio'],
            'active': True,
        })

    # 60 synthetic students evenly across 4 even semesters (II, IV, VI, VIII) & 2 divisions (A, B)
    cohorts = [
        ('Semester II', 'FY', '2025-26'),
        ('Semester IV', 'SY', '2025-26'),
        ('Semester VI', 'TY', '2025-26'),
        ('Semester VIII', 'BE', '2025-26'),
    ]
    for s_idx in range(1, 61):
        sem, yr_code, ay = cohorts[(s_idx - 1) // 15]
        within = (s_idx - 1) % 15
        div = 'A' if within < 8 else 'B'
        div_roll = (within + 1) if div == 'A' else (within - 7)
        fn = first_names[(s_idx - 1) % len(first_names)]
        ln = last_names[((s_idx - 1) * 5) % len(last_names)]
        uname = f'demo_stu_{s_idx:02d}'
        users.append({
            'username': uname,
            'role': 'student',
            'full_name': f'{fn} {ln}',
            'email': f'{uname}@example.com',
            'enrollment_number': f'TBCS25{s_idx:03d}',
            'roll_number': f'{yr_code}-CSE-{div}-{div_roll:02d}',
            'semester': sem,
            'division': div,
            'academic_year': ay,
            'department': 'Computer Science & Engineering',
            'phone': f'+91 90000 {s_idx:05d}',
            'bio': f'{NOTICE_BANNER} {yr_code} CSE {sem} Division {div} demonstration student profile.',
            'social_links': {
                'github': f'https://github.com/example-{uname}',
                'linkedin': f'https://www.linkedin.com/in/example-{uname}',
                'portfolio': f'https://{uname}.example.com',
                'orcid': '',
            },
            'notification_prefs': {
                'email_alerts': True,
                'academic_updates': True,
                'event_reminders': s_idx % 3 != 0,
                'notice_digest': True,
            },
            'active': s_idx not in {29, 59},  # Include 2 inactive alumni/demo flags for directory testing
        })
    return users


def build_public_cms_entries(faculty_profiles: list[dict[str, Any]]) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []

    def add(category: str, title: str, body: str, published: bool = True) -> None:
        entries.append({'category': category, 'title': title, 'body': body, 'published': published})

    # 1. Home (3 highlights)
    add('Home', 'TGPCET CSE Department Showcase Portal (Demo)',
        f'{NOTICE_BANNER}\nWelcome to the demonstration academic workspace for the Department of Computer Science & Engineering, Tulsiramji Gaikwad-Patil College of Engineering & Technology (TGPCET Demo Cohort). Explore curriculum tables, laboratories, placements, and student innovation.')
    add('Home', 'Department Highlight Metrics 2025-26 (Demo)',
        f'{NOTICE_BANNER}\nIntake & Cohorts: 4 Academic Years across Divisions A & B | 12 Demonstration Faculty Mentors | 6 Specialized Computing Labs | 24 Structured Courses across 8 Semesters.')
    add('Home', 'Accreditation, Clubs & Coding Culture Banner (Demo)',
        f'{NOTICE_BANNER}\nActive demonstration student chapters across Open Source, Competitive Programming, AI Research Circles, and Cloud Security Sandboxes.')

    # 2. About (4 entries)
    add('About', 'Department Vision & Mission (Demo)',
        f'Vision: To serve as a regional center of excellence in Computer Science & Engineering demonstration education, applied AI research, and ethical software craftsmanship.\n'
        f'Mission: Deliver outcome-based technical learning in systems, algorithms, and cloud architectures while empowering TGPCET CSE demonstration students with real-world problem solving.')
    add('About', 'Program Educational Objectives (PEOs — Demo)',
        f'{NOTICE_BANNER}\n1. Apply core CS algorithms, DBMS, OS, and networking principles to production software engineering.\n2. Pursue lifelong learning across Artificial Intelligence, Edge Computing, and Cloud Native DevOps.\n3. Demonstrate professional ethics, teamwork, and societal responsibility.')
    add('About', 'Department Timeline & Growth Milestones (Demo)',
        f'{NOTICE_BANNER}\n2010: Foundation of Undergraduate CSE Batch | 2016: High-Performance Computing Lab Expansion | 2021: AI & IoT Innovation Studio | 2026: Integrated Full-Stack Portal & Academic Analytics Launch.')
    add('About', 'Teaching & Mentoring Pedagogy (Demo)',
        f'{NOTICE_BANNER}\nContinuous practical assessment combines weekly lab implementations, structured rubric reviews, capstone sprints, and peer code clinics guided by 12 department faculty mentors.')

    # 3. HOD Desk (2 entries)
    add('HOD Desk', 'Message from the Head of Department (Demo)',
        f'{NOTICE_BANNER}\nWelcome to the TGPCET CSE Department Demonstration Portal. Our focus balances strong computer science fundamentals with hands-on capability in machine learning, cloud systems, and secure engineering. Every student is encouraged to ship clean software, collaborate openly, and question deeply. — {faculty_profiles[0]["full_name"]}, Example HOD ({faculty_profiles[0]["email"]}).')
    add('HOD Desk', 'Academic Excellence & Research Priorities (Demo)',
        f'{NOTICE_BANNER}\nFor 2025-26, priority focus tracks include Applied AI/ML, Zero-Trust Systems Security, Cloud Engineering, and Faculty-Guided Undergraduate Research.')

    # 4. Faculty (12 entries)
    for fp in faculty_profiles:
        add('Faculty', fp['full_name'],
            f"Designation: {fp['designation']}\n"
            f"Higher Education: {fp['qualification']}\n"
            f"Experience: {fp['experience']}\n"
            f"Publications: {fp['publications']}\n"
            f"Office: {fp['office']}\n"
            f"Phone: {fp['phone']}\n"
            f"Photo: {fp['photo']}\n"
            f"Specialization: {fp['specialization']}\n"
            f"Email: {fp['email']}\n"
            f"Bio: {fp['bio']}")

    # 5. Academics (8 Semesters + Calendar & Guidelines = 10 entries)
    sem_summaries = [
        ('Semester I', 'First-year programming foundations in C, digital logic circuits, discrete mathematics, and foundational problem-solving labs.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester II', 'Core linear data structures, object-oriented design patterns, and Python data visualization coursework.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester III', 'Processor organization, automata theory, and systems programming with Unix shell & process internals.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester IV', 'Algorithm design techniques, relational & NoSQL database architecture, and agile software testing cycles.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester V', 'Compiler construction passes, TCP/IP network engineering, and foundational search & reasoning in AI.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester VI', 'Kernel memory & scheduling, supervised/deep learning pipelines, and production FastAPI + React development.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester VII', 'Microservices orchestration, applied cryptography, and embedded IoT sensor-to-cloud architectures.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
        ('Semester VIII', 'Production MLOps, LLM retrieval pipelines, mandatory industry internship, and major capstone thesis defense.', '/academics/curriculum-preview.svg', '/academics/btech-cse-curriculum-2026.pdf'),
    ]
    for sem, desc, img, pdf in sem_summaries:
        add('Academics', f'B.Tech. CSE {sem} Curriculum Overview (Demo)',
            f'Type: Curriculum\nSemester: {sem}\nUpdated: April 2026\nImage: {img}\nPDF: {pdf}\n'
            f'PDF Label: TGPCET Demo Syllabus ({sem})\nSummary: {NOTICE_BANNER} {desc}')
    add('Academics', 'Academic Calendar — Even Semester 2026 (Demo)',
        f'Type: Academic Calendar\nSemester: Even Sem 2026\nUpdated: January 2026\nImage: /academics/calendar-preview.svg\n'
        f'PDF: /academics/even-sem-calendar-2026.pdf\nPDF Label: Demo Academic Calendar 2026\n'
        f'Summary: {NOTICE_BANNER} Classes Commence: Jan 12 | Mid-Sem: Mar 9-14 | Practicals: Apr 20-25 | End-Sem: May 4-18.')
    add('Academics', 'Laboratory & Practical Evaluation Rubrics (Demo)',
        f'Type: Guidelines\nSemester: All CSE Batches\nUpdated: March 2026\nPDF: /academics/lab-evaluation-rubrics.pdf\n'
        f'PDF Label: Lab Assessment Rubrics (Demo)\nSummary: {NOTICE_BANNER} Continuous evaluation split across weekly code demos, viva-voce, documentation, and mini-project sprints.')

    # 6. Infrastructure (6 labs/facilities)
    infra_labs = [
        ('AI & High-Performance Computing Lab (Demo)', 'Block B · Room 201 · 60 GPU-accelerated Linux workstations supporting PyTorch, deep learning benchmarks, and dataset engineering workshops.'),
        ('Systems, Cloud & Cybersecurity Sandbox (Demo)', 'Block B · Room 204 · Virtualized Docker/Kubernetes nodes, network packet-capture stations, and isolated CTF security sandboxes.'),
        ('IoT, Embedded & Robotics Innovation Studio (Demo)', 'Block B · Room 208 · Raspberry Pi clusters, ESP32 sensor arrays, edge-AI kits, and oscilloscope test benches for hardware co-design.'),
        ('Database & Full-Stack Software Lab (Demo)', 'Block B · Room 210 · Dual-monitor developer workstations configured for PostgreSQL, MongoDB Atlas workshops, FastAPI, and React TypeScript builds.'),
        ('Networking & Compiler Systems Lab (Demo)', 'Block B · Room 212 · Managed L2/L3 routers, LLVM toolchain workstations, and protocol traffic emulators for Semester V-VII practicals.'),
        ('CSE Seminar Hall & Project Collaboration Commons (Demo)', 'Block B · Room 320 · 140-seat interactive lecture auditorium equipped for hackathon pitches, alumni talks, and capstone evaluations.'),
    ]
    for title, desc in infra_labs:
        add('Infrastructure', title, f'{NOTICE_BANNER} {desc}')

    # 7. Achievements (12 records)
    ach_topics = [
        ('Smart India Hackathon Demo Track — National Finalists', 'Synthetic student team CloudPulse reached the grand finale with a smart grid fault-detection dashboard.'),
        ('IEEE Student Branch Best Demo Paper Honors', 'Synthetic undergraduate research paper on quantized TinyML inference recognized at regional computing symposium.'),
        ('ACM ICPC Asia Regional Qualification (Demo)', 'Demo competitive programming squad BitShifters placed in the top 5% of online regional qualifiers.'),
        ('National Cybersecurity CTF — Top 10 Finishers', 'CSE Cybersecurity club members solved all web and cryptography challenges at a national university CTF.'),
        ('NPTEL Gold + Top 1% Elite Certification Cohort', '14 demonstration CSE students earned Elite+Gold honors across Operating Systems and Deep Learning.'),
        ('Open-Source Summer Fellowship Selections (Demo)', '3 final-year demonstration contributors merged upstream patches in Python async tooling and TypeScript linters.'),
        ('Patent Published: Smart Irrigation Edge Node (Demo)', 'Faculty-student team published an Indian utility patent concept for low-power soil moisture telemetry.'),
        ('State-Level Project Expo 1st Runner-Up (Demo)', 'MedVault zero-knowledge health record prototype awarded runner-up prize among 90 engineering entries.'),
        ('GATE CS Top Percentile Qualifier Cohort (Demo)', '9 synthetic final-year scholars qualified GATE CS with scores above the 96th percentile.'),
        ('University Coding Marathon Gold Medalist (Demo)', 'Second-year CSE cohort led departmental tally at the inter-collegiate algorithmic marathon.'),
        ('AWS & Linux Foundation Cloud Challenge Winners', 'Student cloud club finished first in infrastructure-as-code automation timed sprint.'),
        ('TGPCET CSE Innovation Pitch Award 2026 (Demo)', 'Best departmental capstone pitch recognized by visiting demo engineering panel.'),
    ]
    for title, desc in ach_topics:
        add('Achievements', title, f'{NOTICE_BANNER} {desc}')

    # 8. Events (10 upcoming & completed events, with max_participants for student registration testing)
    event_specs = [
        ('CodeSprint TGPCET Demo — 24-Hour Hackathon', 'Upcoming flagship 24-hour product engineering hackathon (AI, FinTech, DevTools). Venue: Block B Auditorium. Contact: events-demo@example.com.', 120),
        ('Hands-On Workshop: Production FastAPI + MongoDB Atlas', 'Full-day engineering workshop on schema indexing, Argon2 auth, and Docker single-origin deployment.', 80),
        ('Generative AI & RAG Engineering Clinic (Demo)', 'Practical lab covering vector search evaluation, prompt safety, and structured outputs.', 75),
        ('Open-Source Git Sprint & First PR Camp', 'Interactive mentoring session helping SY/TY students ship clean documentation and test fixes.', 90),
        ('Zero-Trust & Web App Security CTF Night', 'Evening capture-the-flag challenge hosted inside the Cybersecurity Sandbox Lab.', 60),
        ('Alumni Mock System Design Roundtable (Demo)', 'Synthetic alumni engineers conducting whiteboard scalability walk-throughs and resume reviews.', 100),
        ('IoT Sensor Telemetry & Edge Inference Bootcamp', 'Completed two-day maker bootcamp featuring MQTT brokers and Raspberry Pi inference demos.', 50),
        ('Annual TGPCET CSE Research Poster Colloquium', 'Completed department symposium showcasing 18 undergraduate and faculty research posters.', 150),
        ('Competitive Programming Dynamic Programming Ladder', 'Weekly Saturday algorithmic contest in Programming Lab 2 focusing on graph and DP patterns.', 70),
        ('Cloud Cost & Kubernetes Observability Seminar', 'Completed guest talk exploring Prometheus metrics, Grafana dashboards, and SRE incident drills.', 110),
    ]
    for i, (title, desc, cap) in enumerate(event_specs, start=1):
        status_label = 'Upcoming' if i <= 6 else 'Completed'
        entries.append({
            'category': 'Events',
            'title': title,
            'body': f'Status: {status_label} | Capacity: {cap}\n{NOTICE_BANNER} {desc}',
            'published': True,
            'max_participants': cap,
        })

    # 9. Gallery (15 records)
    gallery_albums = ['Hackathons', 'Campus Life', 'Symposiums', 'Laboratories', 'Workshops']
    gallery_imgs = ['/showcase/gallery-hackathon.svg', '/showcase/gallery-orientation.svg', '/showcase/gallery-research.svg', '/showcase/ai-hpc-lab.svg', '/showcase/iot-robotics-lab.svg']
    for i in range(1, 16):
        alb = gallery_albums[(i - 1) % len(gallery_albums)]
        img = gallery_imgs[(i - 1) % len(gallery_imgs)]
        add('Gallery', f'CSE {alb} Moment #{i:02d} (Demo)',
            f'Album: {alb}\nImage: {img}\n{NOTICE_BANNER} Demonstration snapshot #{i:02d} capturing {alb.lower()} collaboration in the TGPCET CSE studios.')

    # 10. Placements (1 summary + 10 companies + 20 student placement records = 31 clean records, covering both 10 companies & 20 student placements)
    companies = [
        ('ApexCloud Demo Systems', '14.5 LPA', 'Cloud Infrastructure Engineer'),
        ('VortexAI Labs (Fictional)', '12.0 LPA', 'Applied ML Engineer'),
        ('ByteForge Technologies', '9.5 LPA', 'Backend FastAPI Developer'),
        ('CipherGuard Security (Demo)', '11.2 LPA', 'Application Security Analyst'),
        ('DataLoom Analytics', '8.4 LPA', 'Data Pipeline Engineer'),
        ('NovaStack Digital', '7.8 LPA', 'Full-Stack TypeScript Engineer'),
        ('EdgePulse Robotics (Demo)', '8.8 LPA', 'Embedded Systems Developer'),
        ('FinScale Platforms', '10.4 LPA', 'Distributed Systems SDE-1'),
        ('GridMetrics Solutions', '6.8 LPA', 'Software QA Automation Engineer'),
        ('OrbitWeb Services (Demo)', '7.2 LPA', 'DevOps & SRE Associate'),
    ]
    recruiter_csv = ', '.join(c[0] for c in companies[:6])
    add('Placements', 'TGPCET CSE Demo Placement Overview 2025-26',
        f'{NOTICE_BANNER} Synthetic batch demo summary — 92% eligible cohort placed across product engineering, ML, and security roles. '
        f'Top recruiters include {recruiter_csv}.')
    for comp, ctc, role in companies:
        add('Placements', f'Recruiter Drive: {comp}',
            f'Type: Recruiter Company\nCompany: {comp}\nRole: {role}\nCompensation Band: {ctc}\n{NOTICE_BANNER} Synthetic campus drive showcase for {role} positions (Coordinator: placements-demo@example.com).')
    stu_aliases = ['Aarav D.', 'Diya P.', 'Ishaan K.', 'Anika N.', 'Vihaan R.', 'Saanvi W.', 'Advait B.', 'Myra G.', 'Reyansh T.', 'Kavya A.',
                   'Arjun J.', 'Riya T.', 'Shaurya M.', 'Tara S.', 'Pranav L.', 'Nisha V.', 'Omkar C.', 'Snehal P.', 'Karan D.', 'Pooja K.']
    for i, alias in enumerate(stu_aliases):
        comp, ctc, role = companies[i % len(companies)]
        add('Placements', f'Placed Student Demo #{i + 1:02d}: {alias} — {comp}',
            f'Type: Student Placement\nStudent: {alias}\nCompany: {comp}\nRole: {role}\nPackage: {ctc}\nBatch: 2025-26 (Demo)\n{NOTICE_BANNER} Synthetic placement celebration record for demonstration purposes.')

    # 11. Research (8 records)
    research_topics = [
        ('Explainable Deep Learning for Rural Healthcare Diagnostics', 'Applied AI Group', 'Open-source Grad-CAM benchmark evaluating interpretable retinal screening networks.'),
        ('LLVM Static Analysis Passes for Memory Safety', 'Compiler Systems Lab', 'Custom Clang/LLVM pass detecting use-after-free bugs in embedded C benchmarks.'),
        ('Lightweight Zero-Trust Authentication for Edge IoT', 'Security Research Circle', 'Evaluates Mutual TLS overhead vs ephemeral ECDH session tokens on ARM devices.'),
        ('Low-Resource Marathi & Hindi Academic QA Retrieval', 'Indic NLP Group', 'Hybrid BM25 + dense vector retrieval for regional STEM lecture transcripts.'),
        ('Serverless Cold-Start Mitigation via Snapshot Pools', 'Cloud Architecture Lab', 'Comparative micro-VM checkpoint scheduling across high-concurrency API bursts.'),
        ('Graph Neural Networks for Campus Energy Forecasting', 'Smart Systems Group', 'Hourly load prediction combining occupancy telemetry and weather covariates.'),
        ('Differential Privacy in Student Academic Analytics', 'Ethics & Data Lab', 'Noise-calibrated KPI reporting preventing single-student re-identification.'),
        ('Automated SQL & NoSQL Query Plan Regression Guard', 'Database Engineering Group', 'CI index verification tool flagging unindexed MongoDB aggregations.'),
    ]
    for title, group, desc in research_topics:
        add('Research', f'{title} (Demo)', f'Category: {group}\n{NOTICE_BANNER} {desc}')

    # 12. Projects (15 student projects with varied tech tags for filter chips)
    project_specs = [
        ('Smart Campus Energy & Attendance Telemetry', 'IoT, FastAPI, React, MongoDB, Python', 'Live energy & classroom occupancy monitor with anomaly alerts.'),
        ('DevMentor — Automated PR Review & Quiz Assistant', 'Python, FastAPI, AI, React', 'AST static analyzer turning Git commits into practice quizzes.'),
        ('MedVault — Zero-Knowledge Clinical Record Exchange', 'Cloud, Python, FastAPI, MongoDB, Docker', 'Consent-audited medical document sharing prototype.'),
        ('NeuroNav — Offline Campus Block Wayfinding PWA', 'React, Graph, Python', 'Accessible graph pathfinder helping first-year visitors navigate Block A-D.'),
        ('QueryLens — MongoDB Index & Explain Visualizer', 'MongoDB, FastAPI, React, Python', 'Developer cockpit analyzing collection scan ratios cleanly.'),
        ('EdgeSense — Greenhouse LoRaWAN Node Monitor', 'IoT, Python, MongoDB, Docker', 'Low-power microcontroller dashboard for agricultural telemetry.'),
        ('CipherBox — Client-Side Encrypted File Locker', 'React, FastAPI, Cloud', 'WebCrypto key-wrapping utility with expirable share tokens.'),
        ('CodePulse — Real-Time DSA Contest Leaderboard', 'FastAPI, React, Docker, MongoDB', 'WebSocket scoreboard supporting C++ & Python test sandboxes.'),
        ('DocuRAG — Syllabus-Grounded Study Assistant', 'AI, Python, FastAPI, React', 'Citation-verified question answering over departmental curriculum PDFs.'),
        ('RouteOpt — Green Fleet Delivery Graph Planner', 'Graph, Python, Docker', 'Simulated annealing route optimizer minimizing idle transit distance.'),
        ('PodWatch — Kubernetes Namespace Resource Explorer', 'Docker, Cloud, React, Python', 'Unified pod CPU/memory timeline and restart diagnostics.'),
        ('SafePark — Vision-Based Campus Parking Counter', 'AI, Python, IoT, FastAPI', 'Edge camera occupancy classifier exposing occupancy REST endpoints.'),
        ('LabSync — Digital Practical Journal Sign-Off Tool', 'React, FastAPI, MongoDB', 'Structured faculty rubric evaluator for weekly lab submissions.'),
        ('NetTrace — Educational TCP Congestion Visualizer', 'Python, React, Graph', 'Interactive packet window simulator illustrating Reno & CUBIC phases.'),
        ('AlumniConnect — Mentoring Slot Scheduler (Demo)', 'React, FastAPI, MongoDB, Cloud', 'Role-gated session booking platform connecting alumni with TY cohorts.'),
    ]
    for title, tags, desc in project_specs:
        add('Projects', f'{title}', f'Technologies: {tags}\n{NOTICE_BANNER} {desc}')

    # 13. Notices (10 notices — mix Urgent / Important / General)
    notice_specs = [
        ('End-Semester Practical Examination Batch Schedule (Demo)', 'Important: Check Semester Timetable lab slots for April 20-25 practical assessments.', True),
        ('Project Synopsis & GitHub Repository Deadline (Demo)', 'Urgent: Final-year capstone teams must submit signed abstracts by Friday 5:00 PM.', True),
        ('Summer Internship NOC Window Open for TY CSE', 'Important notice for Third-Year students applying for summer engineering internships.', True),
        ('Competitive Programming Bootcamp Registrations Live', 'General: Weekly Saturday algorithm drills begin at 10:00 AM in Programming Lab 2.', True),
        ('Digital Library IEEE & ACM Access Renewal Notice', 'Campus Wi-Fi and proxy portal access updated for synthetic CSE research cohorts.', True),
        ('AI & HPC Lab Maintenance Window — Sunday 8 AM–12 PM', 'Important: GPU nodes offline for scheduled CUDA driver upgrades.', True),
        ('Departmental Hackathon CodeSprint Team Formation', 'Important: Teams of 3-4 across Semesters II-VIII may register via Events & Portal.', True),
        ('Library Book Bank Return Reminder — Even Term 2026', 'General: Return semester text-bank books prior to examination hall ticket issuance.', True),
        ('Mock Placement Technical Interview Roster Published', 'Important: Review assigned Seminar Hall B Friday time slots.', True),
        ('Draft: Guest Seminar on Quantum Error Correction', 'Tentative speaker coordination in progress (draft notice preview).', False),
    ]
    for title, msg, pub in notice_specs:
        add('Notices', title, f'{NOTICE_BANNER} {msg}', published=pub)

    # 14. Downloads (8 valid demo resources pointing to existing verified PDFs)
    download_specs = [
        ('TGPCET CSE Demo Syllabus & Credit Booklet (Sem I-VIII)', 'Curriculum', 'Semesters I-VIII', '/academics/btech-cse-curriculum-2026.pdf', 'Download Official Demo Syllabus PDF'),
        ('Even Semester 2026 Academic Calendar (Demo)', 'Academic Calendar', 'Even Sem 2026', '/academics/even-sem-calendar-2026.pdf', 'Download Calendar PDF'),
        ('Laboratory & Viva-Voce Continuous Evaluation Rubrics', 'Guidelines', 'All Batches', '/academics/lab-evaluation-rubrics.pdf', 'Download Lab Rubrics PDF'),
        ('Capstone Major Project Formatting Template Guide', 'Template', 'Semester VIII', '/academics/lab-evaluation-rubrics.pdf', 'Download Formatting Guide PDF'),
        ('Summer Internship NOC Request Guidelines (Demo)', 'Form', 'Semester VI', '/academics/even-sem-calendar-2026.pdf', 'Download NOC Guidelines PDF'),
        ('First-Year C & Python Lab Assignment Manual', 'Lab Manual', 'Semesters I-II', '/academics/btech-cse-curriculum-2026.pdf', 'Download FY Manual PDF'),
        ('DBMS & Operating Systems Practical Question Bank', 'Lab Manual', 'Semesters IV-VI', '/academics/lab-evaluation-rubrics.pdf', 'Download Lab Bank PDF'),
        ('Department Academic Integrity & Code Attribution Policy', 'Guidelines', 'All Batches', '/academics/even-sem-calendar-2026.pdf', 'Download Policy PDF'),
    ]
    for title, dtype, sem, pdf_path, label in download_specs:
        add('Downloads', title,
            f'Type: {dtype}\nSemester: {sem}\nUpdated: April 2026\nPDF: {pdf_path}\nPDF Label: {label}\nSummary: {NOTICE_BANNER} Verified static demo resource file.')

    # 15. Contact (2 clearly labelled demo entries)
    add('Contact', 'TGPCET CSE Department Office — Demonstration Contact',
        f'Location: Academic Block B, 3rd Floor, Demonstration Campus (Synthetic Record — Not Official TGPCET Information).\n'
        f'Office Hours: Monday to Friday, 9:30 AM - 5:00 PM | Email: cse-office-demo@example.com | Phone: +91 712 200 4099')
    add('Contact', 'Training, Placement & Student Cell — Demo Desk',
        f'Location: Seminar Block, Room 104 (Fictional Demonstration Contact).\n'
        f'Email: placements-demo@example.com | Website: https://cse-demo.example.com')

    return entries


def build_conflict_free_timetable(subjects: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Construct conflict-free weekly slots for Semesters II, IV, VI, VIII (no room/faculty/class overlap)."""
    by_sem: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for sub in subjects:
        if sub['semester'] in {'Semester II', 'Semester IV', 'Semester VI', 'Semester VIII'}:
            by_sem[sub['semester']].append(sub)

    days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    # Distinct non-overlapping time bands per semester offset so faculty/room/semester never collide
    time_bands = [
        ('09:00', '10:00', 'Lecture'),
        ('10:15', '11:15', 'Lecture'),
        ('11:30', '12:30', 'Tutorial'),
        ('13:30', '15:30', 'Practical'),
        ('15:45', '16:45', 'Seminar'),
    ]
    rooms = ['B-101', 'B-102', 'B-201', 'B-202', 'AI-Lab-1', 'Cloud-Lab-2', 'IoT-Lab-3', 'DB-Lab-4']

    slots: list[dict[str, Any]] = []
    occupied_room: set[tuple[str, str, str]] = set()
    occupied_fac: set[tuple[str, str, str]] = set()
    occupied_sem: set[tuple[str, str, str]] = set()

    sems = sorted(by_sem.keys())
    for sem_idx, sem in enumerate(sems):
        sem_subjects = by_sem[sem]
        # Give each active semester 6 weekly slots spread Mon-Sat
        for slot_idx in range(6):
            sub = sem_subjects[slot_idx % len(sem_subjects)]
            day = days[(slot_idx + sem_idx) % len(days)]
            # Pick first time band + room with zero conflict on faculty/sem/room
            placed = False
            for band_offset in range(len(time_bands)):
                start, end, stype = time_bands[(slot_idx + sem_idx + band_offset) % len(time_bands)]
                if slot_idx == 3:
                    stype = 'Practical'
                sem_key = (sem, day, f'{start}-{end}')
                fac_key = (sub['faculty_username'], day, f'{start}-{end}')
                if sem_key in occupied_sem or fac_key in occupied_fac:
                    continue
                for r in rooms:
                    room_key = (r, day, f'{start}-{end}')
                    if room_key not in occupied_room:
                        occupied_sem.add(sem_key)
                        occupied_fac.add(fac_key)
                        occupied_room.add(room_key)
                        slots.append({
                            'semester': sem,
                            'day': day,
                            'start_time': start,
                            'end_time': end,
                            'subject_code': sub['code'],
                            'faculty_username': sub['faculty_username'],
                            'room': r,
                            'slot_type': stype,
                        })
                        placed = True
                        break
                if placed:
                    break
            if not placed:
                raise RuntimeError(f'Unable to place conflict-free slot for {sem} #{slot_idx}')
    return slots


def validate_all(
    users: list[dict[str, Any]],
    cms: list[dict[str, Any]],
    subjects: list[dict[str, Any]],
    timetable: list[dict[str, Any]],
    attendance: list[dict[str, Any]],
    assignments: list[dict[str, Any]],
    results: list[dict[str, Any]],
    enquiries: list[dict[str, Any]],
    feedback: list[dict[str, Any]],
    notifications: list[dict[str, Any]],
    demo_pw: str,
) -> None:
    # 1. Unique user identifiers & Pydantic user validation
    unames = [u['username'] for u in users]
    assert len(unames) == len(set(unames)), 'Duplicate demo usernames generated'
    enrolls = [u['enrollment_number'] for u in users if u.get('enrollment_number')]
    assert len(enrolls) == len(set(enrolls)), 'Duplicate enrollment numbers generated'
    sample_pw = demo_pw or 'ValidationPlaceholder123!'
    for u in users[:5] + [users[-1]]:
        AdminUserCreate(
            username=u['username'],
            role=u['role'],
            password=sample_pw,
            full_name=u['full_name'],
            email=u['email'],
            semester=u.get('semester', ''),
            enrollment_number=u.get('enrollment_number', ''),
            employee_id=u.get('employee_id', ''),
            division=u.get('division', ''),
            academic_year=u.get('academic_year', ''),
        )

    # 2. Verify all CMS entries, assets on disk & @example.com emails
    for e in cms:
        EntrySchema(title=e['title'], body=e['body'], category=e['category'], published=e['published'])
        for token in ('/academics/', '/faculty/', '/showcase/'):
            if token in e['body']:
                for line in e['body'].splitlines():
                    for part in line.split():
                        if part.startswith(token):
                            clean = part.rstrip('.,;')
                            assert clean in VALID_ASSETS, f'Unverified asset reference: {clean}'
                            disk_file = PUBLIC_ASSETS_DIR / clean.lstrip('/')
                            assert disk_file.is_file(), f'Missing public asset on disk: {disk_file}'

    # 3. Validate Subjects, Timetable conflicts (room/faculty/semester overlaps)
    sub_codes = {s['code'] for s in subjects}
    assert len(sub_codes) == len(subjects), 'Duplicate subject codes'
    for s in subjects:
        SubjectCreate(**s)

    by_day: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for slot in timetable:
        TimetableSlotCreate(**slot)
        assert slot['start_time'] < slot['end_time']
        assert slot['subject_code'] in sub_codes
        for other in by_day[slot['day']]:
            if slot['start_time'] < other['end_time'] and slot['end_time'] > other['start_time']:
                assert slot['room'].lower() != other['room'].lower(), f'Room conflict in {slot}'
                assert slot['faculty_username'].lower() != other['faculty_username'].lower(), f'Faculty conflict in {slot}'
                assert slot['semester'].lower() != other['semester'].lower(), f'Class conflict in {slot}'
        by_day[slot['day']].append(slot)

    # 4. Attendance uniqueness & schema check
    att_keys = {(a['subject_code'], a['date'], a['student']) for a in attendance}
    assert len(att_keys) == len(attendance), 'Duplicate attendance composite keys'
    if attendance:
        first_att = attendance[0]
        AttendanceBatchRequest(
            subject_code=first_att['subject_code'],
            date=first_att['date'],
            records=[AttendanceEntry(student=first_att['student'], status=first_att['status'])],
            remarks=first_att['remarks'],
        )

    # 5. Assignments, Results, Comms schema validation
    for a in assignments:
        AssignmentCreate(
            subject_code=a['subject_code'],
            title=a['title'],
            instructions=a['instructions'],
            due_date=a['due_date'],
            max_marks=a['max_marks'],
        )
    res_keys = {(r['student'], r['semester'], r['subject_code'], r['exam_type']) for r in results}
    assert len(res_keys) == len(results), 'Duplicate exam result keys'
    for r in results[:20]:
        ExamResultCreate(
            student=r['student'],
            semester=r['semester'],
            subject_code=r['subject_code'],
            exam_type=r['exam_type'],
            marks_obtained=r['marks_obtained'],
            max_marks=r['max_marks'],
            published=r['published'],
        )
    for eq in enquiries:
        EnquiryCreate(name=eq['name'], email=eq['email'], topic=eq['topic'], message=eq['message'])
    for fb in feedback:
        FeedbackCreate(category=fb['category'], subject=fb['subject'], message=fb['message'], rating=fb['rating'])
    for n in notifications:
        NotificationCreate(title=n['title'], message=n['message'], target_role=n['target_role'], priority=n['priority'])


def seed_all(args: argparse.Namespace) -> None:
    target_desc, is_remote = _mask_mongo_target(MONGODB_URI)
    demo_pw = _resolve_demo_password(args.dry_run)

    if is_remote and not args.dry_run and not args.confirm_atlas:
        if not sys.stdin.isatty():
            raise SystemExit(
                f'Refusing remote/Atlas write ({target_desc}) without --confirm-atlas flag.'
            )
        reply = input(f'Confirm inserting demo records into Atlas target [{target_desc}]? Type YES to proceed: ').strip()
        if reply != 'YES':
            raise SystemExit('Aborted by user.')

    now = datetime.now(timezone.utc)
    faculty_profiles = build_faculty_profiles()
    faculty_handles = [fp['username'] for fp in faculty_profiles]
    users = build_demo_users(faculty_profiles)
    subjects = build_subjects(faculty_handles)
    cms = build_public_cms_entries(faculty_profiles)
    timetable = build_conflict_free_timetable(subjects)

    students = [u for u in users if u['role'] == 'student']
    subs_by_sem: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for s in subjects:
        subs_by_sem[s['semester']].append(s)

    # 30 working days attendance for all 60 students across their first active semester subject (60 * 30 = 1800)
    work_dates = _working_days(now, 30)
    attendance: list[dict[str, Any]] = []
    for s_idx, stu in enumerate(students):
        sem_subs = subs_by_sem[stu['semester']]
        primary_sub = sem_subs[s_idx % len(sem_subs)]
        for d_idx, dt_str in enumerate(work_dates):
            # Deterministic attendance rate (~80-95%, with a few realistic <75% students)
            mod = (s_idx * 7 + d_idx * 3) % 20
            if s_idx % 12 == 0 and mod < 7:
                st = 'absent'
            elif mod == 0:
                st = 'absent'
            elif mod == 1:
                st = 'leave'
            else:
                st = 'present'
            attendance.append({
                'subject_code': primary_sub['code'],
                'date': dt_str,
                'student': stu['username'],
                'status': st,
                'remarks': f'{DEMO_TAG}: Lecture & lab roll call',
                'marked_by': primary_sub['faculty_username'],
            })

    # Structured Assignments (12) + Graded/Submitted Submissions (120)
    due_base = (now + timedelta(days=14)).strftime('%Y-%m-%d')
    assignments: list[dict[str, Any]] = []
    for idx, sem in enumerate(('Semester II', 'Semester IV', 'Semester VI', 'Semester VIII')):
        for sub in subs_by_sem[sem]:
            assignments.append({
                'subject_code': sub['code'],
                'title': f'{sub["code"]} Lab Sprint & Engineering Report ({sem} Demo)',
                'instructions': f'{NOTICE_BANNER} Implement benchmark exercises for {sub["name"]} and submit Git link + PDF summary.',
                'due_date': due_base if idx % 2 == 0 else (now + timedelta(days=21)).strftime('%Y-%m-%d'),
                'max_marks': 25,
                'faculty_username': sub['faculty_username'],
            })

    # Examination Results across active subjects for all 60 students (180 records, Mid-Sem + Practical + Draft Internal)
    results: list[dict[str, Any]] = []
    for s_idx, stu in enumerate(students):
        sem_subs = subs_by_sem[stu['semester']]
        for sub_pos, sub in enumerate(sem_subs):
            max_m = 30.0 if sub_pos < 2 else 50.0
            etype = 'Mid-Sem' if sub_pos < 2 else 'Internal'
            raw_ratio = 0.58 + (((s_idx * 11 + sub_pos * 7) % 39) / 100.0)
            obtained = round(max_m * min(raw_ratio, 0.98), 1)
            pct = round((obtained / max_m) * 100, 1)
            results.append({
                'student': stu['username'],
                'semester': stu['semester'],
                'subject_code': sub['code'],
                'exam_type': etype,
                'marks_obtained': obtained,
                'max_marks': max_m,
                'percentage': pct,
                'grade': _compute_grade(pct),
                'published': sub_pos < 2,  # Mid-Sem published; 3rd subject remains draft for grading workflow
                'owner': sub['faculty_username'],
            })

    # Legacy Academic History (12 records)
    legacy_academic = [
        {
            'kind': ['attendance', 'timetable', 'assignments', 'results'][i % 4],
            'title': f'Demo Academic Summary #{i + 1:02d} — {students[i * 5]["semester"]}',
            'details': f'{NOTICE_BANNER} Historical cohort archive item for {students[i * 5]["full_name"]} ({students[i * 5]["roll_number"]}).',
            'student': students[i * 5]['username'] if (i % 4 in {0, 3}) else '',
            'owner': faculty_handles[i % len(faculty_handles)],
        }
        for i in range(12)
    ]

    # Enquiries (6), Feedback (8), Notifications (8)
    enquiries = [
        {'name': f'Demo Visitor {i}', 'email': f'visitor{i}@example.com', 'topic': t,
         'message': f'{NOTICE_BANNER} Demonstration admission & curriculum inquiry regarding {t} track at TGPCET CSE.',
         'status': ['open', 'in_review', 'resolved'][i % 3],
         'response_note': '' if i % 3 == 0 else 'Reviewed by demo coordinator.'}
        for i, t in enumerate(['B.Tech CSE Curriculum', 'Laboratory Facilities', 'Summer Internship NOC', 'Transfer Credits', 'Hackathon Sponsorship', 'Research Collaboration'], start=1)
    ]
    feedback_items = [
        {'username': students[i * 7]['username'], 'role': 'student',
         'category': ['Academic', 'Laboratory', 'Event', 'Portal', 'General'][i % 5],
         'subject': f'Demo Portal & Lab Feedback #{i + 1}',
         'message': f'{NOTICE_BANNER} Demonstration student feedback appreciating structured timetable views and lab tooling.',
         'rating': 4 + (i % 2),
         'status': 'resolved' if i % 2 == 0 else 'open',
         'reply': 'Acknowledged by demo department coordinator.' if i % 2 == 0 else ''}
        for i in range(8)
    ]
    notifications = [
        {'title': f'Demo Announcement #{i + 1}: {ttl}',
         'message': f'{NOTICE_BANNER} Targeted portal notification for {role} cohort.',
         'target_role': role,
         'priority': prio,
         'created_by': 'demo_hod' if role in {'student', 'faculty'} else 'demo_admin',
         'read_by': []}
        for i, (ttl, role, prio) in enumerate([
            ('Even Term Demo Data Initialized', 'all', 'info'),
            ('Semester Practical Evaluation Schedule', 'student', 'important'),
            ('Mid-Sem Draft Marks Moderation Open', 'faculty', 'urgent'),
            ('Department Accreditation Audit Prep Review', 'hod', 'important'),
            ('Portal Encryption & Key Rotation Health Check', 'admin', 'info'),
            ('CodeSprint Hackathon Team Registration Open', 'student', 'info'),
            ('Lab Attendance Defaulter Review Notice', 'faculty', 'important'),
            ('Weekly Backup Export Verification Complete', 'admin', 'info'),
        ])
    ]

    # Built-in Demo Themes metadata (custom draft/unpublished presets, keeping default intact)
    demo_themes = [
        {'slug': 'tgpcet-demo-navy', 'name': 'TGPCET Academic Navy (Demo)', 'accent': '#1d4ed8', 'accent_dark': '#60a5fa',
         'card_radius_px': 12, 'button_radius_px': 8, 'font_heading': 'Plus Jakarta Sans', 'published': False},
        {'slug': 'tgpcet-demo-teal', 'name': 'TGPCET Compute Teal (Demo)', 'accent': '#0f766e', 'accent_dark': '#2dd4bf',
         'card_radius_px': 10, 'button_radius_px': 8, 'font_heading': 'Inter', 'published': False},
    ]

    validate_all(
        users, cms, subjects, timetable, attendance, assignments,
        results, enquiries, feedback_items, notifications, demo_pw,
    )

    planned_counts = {
        'users': len(users),
        'student_master': len(students) + 5,
        'user_preferences': len(users),
        'content': len(cms),
        'content_revisions': len(cms),
        'subjects': len(subjects),
        'timetable': len(timetable),
        'attendance': len(attendance),
        'assignments': len(assignments),
        'assignment_submissions': len(assignments) * 10,
        'results': len(results),
        'academic': len(legacy_academic),
        'event_registrations': 30,
        'feedback': len(feedback_items),
        'enquiries': len(enquiries),
        'notifications': len(notifications),
        'themes': len(demo_themes),
        'media': 6,
        'audit_logs': 12,
    }

    print(f'Target DB       : {target_desc}')
    print(f'Validation      : PASSED (schemas, uniqueness, conflict-free timetable, asset files verified)')
    if args.dry_run:
        print('Mode            : DRY-RUN (zero MongoDB writes performed)')
        for coll, cnt in planned_counts.items():
            print(f'  {coll:<24} planned_demo_records={cnt}')
        return

    # ------------------------------------------------------------------
    # Live Idempotent MongoDB Upserts (non-destructive to non-demo rows)
    # ------------------------------------------------------------------
    init_db()
    inserted_counts: dict[str, int] = defaultdict(int)

    # 1. Users & Preferences (hash per user with unique Argon2 salt only for newly inserted users)
    theme_names = ['Academic Blue', 'Noir Minimal', 'Emerald Tech', 'Royal Indigo', 'Modern Slate', 'Academic Maroon']
    mode_names = ['light', 'dark', 'system']
    user_ids: dict[str, Any] = {}
    for u_idx, u in enumerate(users):
        existing = db.users.find_one({'username': u['username']}, {'_id': 1})
        if existing:
            user_ids[u['username']] = existing['_id']
        else:
            doc = {
                **u,
                'password': hash_password(demo_pw),
                'demo_tag': DEMO_TAG,
                'created_at': now,
                'updated_at': now,
            }
            res = db.users.insert_one(doc)
            user_ids[u['username']] = res.inserted_id
            inserted_counts['users'] += 1

        pref_res = db.user_preferences.update_one(
            {'username': u['username']},
            {
                '$setOnInsert': {
                    'username': u['username'],
                    'theme': theme_names[u_idx % len(theme_names)],
                    'mode': mode_names[u_idx % len(mode_names)],
                    'demo_tag': DEMO_TAG,
                    'updated_at': now,
                }
            },
            upsert=True,
        )
        if pref_res.upserted_id:
            inserted_counts['user_preferences'] += 1

    # 1b. Student Master Records (matching all 60 students + 5 unclaimed TBCS25061..065 for signup testing)
    roman_num_map = {'Semester I': 1, 'Semester II': 2, 'Semester III': 3, 'Semester IV': 4, 'Semester V': 5, 'Semester VI': 6, 'Semester VII': 7, 'Semester VIII': 8}
    year_study_map = {1: 'First Year', 2: 'First Year', 3: 'Second Year', 4: 'Second Year', 5: 'Third Year', 6: 'Third Year', 7: 'Final Year', 8: 'Final Year'}
    for s_idx, stu in enumerate(students, start=1):
        sem_n = roman_num_map.get(stu['semester'], 2)
        div = stu['division']
        sm_res = db.student_master.update_one(
            {'enrollment_number': stu['enrollment_number']},
            {
                '$setOnInsert': {
                    'student_id': f'STU-DEMO-{s_idx:03d}',
                    'enrollment_number': stu['enrollment_number'],
                    'roll_number': stu['roll_number'],
                    'full_name': stu['full_name'],
                    'registered_email': stu['email'],
                    'registered_email_lower': stu['email'].lower(),
                    'department': stu['department'],
                    'admission_year': '2025',
                    'academic_year': stu['academic_year'],
                    'batch': f'{div}{((s_idx - 1) % 3) + 1}',
                    'current_semester': stu['semester'],
                    'semester_num': sem_n,
                    'year_of_study': year_study_map.get(sem_n, 'First Year'),
                    'division': div,
                    'academic_status': 'active',
                    'account_status': 'active' if stu.get('active', True) else 'deactivated',
                    'claimed_username': stu['username'],
                    'demo_tag': DEMO_TAG,
                    'created_by': 'demo_admin',
                    'created_at': now,
                    'updated_at': now,
                }
            },
            upsert=True,
        )
        if sm_res.upserted_id:
            inserted_counts['student_master'] += 1

    # 5 unclaimed master records ready for verifying Student Signup workflow end-to-end
    unclaimed_sems = [('Semester II', 2, 'A'), ('Semester IV', 4, 'A'), ('Semester VI', 6, 'B'), ('Semester VIII', 8, 'A'), ('Semester I', 1, 'B')]
    for idx_u, (u_sem, u_num, u_div) in enumerate(unclaimed_sems, start=61):
        u_enroll = f'TBCS25{idx_u:03d}'
        u_email = f'demo_candidate_{idx_u:02d}@example.com'
        sm_u = db.student_master.update_one(
            {'enrollment_number': u_enroll},
            {
                '$setOnInsert': {
                    'student_id': f'STU-DEMO-{idx_u:03d}',
                    'enrollment_number': u_enroll,
                    'roll_number': f'CAND-{idx_u:02d}',
                    'full_name': f'Candidate Demo {idx_u:02d}',
                    'registered_email': u_email,
                    'registered_email_lower': u_email,
                    'department': 'Computer Science & Engineering',
                    'admission_year': '2025',
                    'academic_year': '2025-26',
                    'batch': f'{u_div}1',
                    'current_semester': u_sem,
                    'semester_num': u_num,
                    'year_of_study': year_study_map[u_num],
                    'division': u_div,
                    'academic_status': 'active',
                    'account_status': 'unregistered',
                    'claimed_username': '',
                    'demo_tag': DEMO_TAG,
                    'created_by': 'demo_admin',
                    'created_at': now,
                    'updated_at': now,
                }
            },
            upsert=True,
        )
        if sm_u.upserted_id:
            inserted_counts['student_master'] += 1

    # 2. Content & Content Revisions
    event_ids: list[int] = []
    for item in cms:
        existing_c = db.content.find_one({'category': item['category'], 'title': item['title']}, {'id': 1})
        if existing_c:
            cid = existing_c['id']
        else:
            counter = db.counters.find_one_and_update(
                {'_id': 'content'}, {'$inc': {'value': 1}}, upsert=True, return_document=ReturnDocument.AFTER,
            )
            cid = counter['value']
            entry_doc = {
                'id': cid,
                **item,
                'demo_tag': DEMO_TAG,
                'created_at': now,
                'updated_at': now,
                'updated_by': 'demo_admin',
            }
            db.content.insert_one(entry_doc)
            db.content_revisions.insert_one({
                'content_id': cid,
                'revision': 1,
                'title': item['title'],
                'body': item['body'],
                'category': item['category'],
                'published': item['published'],
                'edited_by': 'demo_admin',
                'action': 'create',
                'demo_tag': DEMO_TAG,
                'created_at': now,
            })
            inserted_counts['content'] += 1
            inserted_counts['content_revisions'] += 1
        if item['category'] == 'Events':
            event_ids.append(cid)

    # 3. Subjects
    for sub in subjects:
        r = db.subjects.update_one(
            {'code': sub['code']},
            {'$setOnInsert': {**sub, 'demo_tag': DEMO_TAG, 'created_by': 'demo_admin', 'created_at': now}},
            upsert=True,
        )
        if r.upserted_id:
            inserted_counts['subjects'] += 1

    # 4. Timetable (insert only if same semester+day+start_time absent and no overlap exists in DB)
    for slot in timetable:
        if db.timetable.find_one({'semester': slot['semester'], 'day': slot['day'], 'start_time': slot['start_time']}):
            continue
        overlap_hit = False
        for ex in db.timetable.find({'day': slot['day']}):
            if slot['start_time'] < ex['end_time'] and slot['end_time'] > ex['start_time']:
                if (
                    ex['room'].lower() == slot['room'].lower()
                    or ex['faculty_username'].lower() == slot['faculty_username'].lower()
                    or ex['semester'].lower() == slot['semester'].lower()
                ):
                    overlap_hit = True
                    break
        if not overlap_hit:
            db.timetable.insert_one({**slot, 'demo_tag': DEMO_TAG, 'created_by': 'demo_hod', 'created_at': now})
            inserted_counts['timetable'] += 1

    # 5. Attendance
    for att in attendance:
        r = db.attendance.update_one(
            {'subject_code': att['subject_code'], 'date': att['date'], 'student': att['student']},
            {'$setOnInsert': {**att, 'demo_tag': DEMO_TAG, 'created_at': now, 'updated_at': now}},
            upsert=True,
        )
        if r.upserted_id:
            inserted_counts['attendance'] += 1

    # 6. Assignments & Student Submissions (10 students per assignment)
    for asg_idx, asg in enumerate(assignments):
        ex_asg = db.assignments.find_one({'subject_code': asg['subject_code'], 'title': asg['title']}, {'_id': 1})
        if ex_asg:
            asg_id_str = str(ex_asg['_id'])
        else:
            res_asg = db.assignments.insert_one({**asg, 'demo_tag': DEMO_TAG, 'created_at': now})
            asg_id_str = str(res_asg.inserted_id)
            inserted_counts['assignments'] += 1

        matching_students = [s for s in students if subs_by_sem[s['semester']] and asg['subject_code'] in {x['code'] for x in subs_by_sem[s['semester']]}]
        for m_idx, stu in enumerate(matching_students[:10]):
            graded = (m_idx + asg_idx) % 3 != 0
            r_sub = db.assignment_submissions.update_one(
                {'assignment_id': asg_id_str, 'student': stu['username']},
                {
                    '$setOnInsert': {
                        'assignment_id': asg_id_str,
                        'student': stu['username'],
                        'submission_url': f'https://github.com/example-{stu["username"]}/{asg["subject_code"].lower()}-lab',
                        'notes': f'{NOTICE_BANNER} Implemented solution and unit tests.',
                        'is_late': False,
                        'status': 'graded' if graded else 'submitted',
                        'marks': 18 + ((m_idx + asg_idx) % 7) if graded else None,
                        'feedback': 'Clean code structure and test coverage.' if graded else '',
                        'graded_by': asg['faculty_username'] if graded else '',
                        'graded_at': now if graded else None,
                        'submitted_at': now - timedelta(hours=m_idx + 1),
                        'demo_tag': DEMO_TAG,
                    }
                },
                upsert=True,
            )
            if r_sub.upserted_id:
                inserted_counts['assignment_submissions'] += 1

    # 7. Results
    for res_doc in results:
        r_res = db.results.update_one(
            {'student': res_doc['student'], 'semester': res_doc['semester'], 'subject_code': res_doc['subject_code'], 'exam_type': res_doc['exam_type']},
            {'$setOnInsert': {**res_doc, 'demo_tag': DEMO_TAG, 'created_at': now, 'updated_at': now}},
            upsert=True,
        )
        if r_res.upserted_id:
            inserted_counts['results'] += 1

    # 8. Legacy Academic Records
    for rec in legacy_academic:
        if not db.academic.find_one({'kind': rec['kind'], 'title': rec['title']}):
            db.academic.insert_one({**rec, 'demo_tag': DEMO_TAG, 'created_at': now})
            inserted_counts['academic'] += 1

    # 9. Event Registrations (30 registrations across students & seeded events)
    if event_ids:
        for reg_idx in range(30):
            eid = event_ids[reg_idx % len(event_ids)]
            stu = students[reg_idx % len(students)]
            uid = user_ids[stu['username']]
            reg_id = f'{eid}:{uid}'
            if not db.event_registrations.find_one({'_id': reg_id}):
                db.event_registrations.insert_one({
                    '_id': reg_id,
                    'event_id': eid,
                    'username': stu['username'],
                    'demo_tag': DEMO_TAG,
                    'created': now - timedelta(hours=reg_idx),
                })
                inserted_counts['event_registrations'] += 1

    # 10. Enquiries, Feedback, Notifications, Themes
    for eq in enquiries:
        if not db.enquiries.find_one({'email': eq['email'], 'topic': eq['topic']}):
            db.enquiries.insert_one({**eq, 'demo_tag': DEMO_TAG, 'created_at': now, 'updated_at': now})
            inserted_counts['enquiries'] += 1

    for fb in feedback_items:
        if not db.feedback.find_one({'username': fb['username'], 'subject': fb['subject']}):
            db.feedback.insert_one({**fb, 'demo_tag': DEMO_TAG, 'created_at': now, 'updated_at': now})
            inserted_counts['feedback'] += 1

    for note in notifications:
        if not db.notifications.find_one({'title': note['title']}):
            db.notifications.insert_one({**note, 'demo_tag': DEMO_TAG, 'created_at': now})
            inserted_counts['notifications'] += 1

    for th in demo_themes:
        r_th = db.themes.update_one(
            {'slug': th['slug']},
            {'$setOnInsert': {**th, 'updated_by': 'demo_admin', 'demo_tag': DEMO_TAG, 'created_at': now, 'updated_at': now}},
            upsert=True,
        )
        if r_th.upserted_id:
            inserted_counts['themes'] += 1

    # 11. Safe Local Media SVG Demo Assets inside PUBLIC_STORAGE_DIR + db.media
    PUBLIC_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    for m_idx in range(1, 7):
        mid = f'tgpcetdemo0000{m_idx:02d}'
        fname = f'{mid}.svg'
        dest = PUBLIC_STORAGE_DIR / fname
        svg_bytes = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">'
            f'<rect width="640" height="360" fill="#1e293b"/>'
            f'<text x="320" y="185" fill="#f8fafc" font-size="22" text-anchor="middle" font-family="sans-serif">'
            f'TGPCET CSE Demo Asset #{m_idx:02d}</text></svg>'
        ).encode('utf-8')
        if not dest.exists():
            dest.write_bytes(svg_bytes)
        r_m = db.media.update_one(
            {'media_id': mid},
            {
                '$setOnInsert': {
                    'media_id': mid,
                    'original_name': f'tgpcet-demo-showcase-{m_idx:02d}.svg',
                    'stored_name': fname,
                    'title': f'TGPCET CSE Demo Showcase Visual #{m_idx:02d}',
                    'kind': 'image',
                    'size_bytes': len(svg_bytes),
                    'mime': 'image/svg+xml',
                    'url': f'/api/v1/media/file/{fname}',
                    'uploaded_by': 'demo_admin',
                    'demo_tag': DEMO_TAG,
                    'created_at': now,
                }
            },
            upsert=True,
        )
        if r_m.upserted_id:
            inserted_counts['media'] += 1

    # 12. Audit Log Entries (12 idempotent entries keyed on demo_audit_key)
    for a_idx in range(1, 13):
        akey = f'{DEMO_TAG}:audit:{a_idx:02d}'
        if not db.audit_logs.find_one({'demo_audit_key': akey}):
            db.audit_logs.insert_one({
                'demo_audit_key': akey,
                'actor': 'demo_admin' if a_idx % 2 == 0 else 'demo_hod',
                'role': 'admin' if a_idx % 2 == 0 else 'hod',
                'action': ['cms.create', 'attendance.mark', 'result.upsert', 'subject.create'][a_idx % 4],
                'target': f'demo-target-{a_idx:02d}',
                'details': f'{NOTICE_BANNER} Sample audit trail event #{a_idx:02d}',
                'demo_tag': DEMO_TAG,
                'created_at': now - timedelta(hours=a_idx),
            })
            inserted_counts['audit_logs'] += 1

    print(f'Mode            : LIVE UPSERT COMPLETE (demo_tag={DEMO_TAG})')
    print('Collection      | Inserted | Total in DB')
    print('----------------+----------+------------')
    for coll in planned_counts:
        total = getattr(db, coll).count_documents({})
        print(f'{coll:<15} | {inserted_counts[coll]:>8} | {total:>11}')


def main() -> None:
    parser = argparse.ArgumentParser(description='Seed TGPCET CSE demo data into MongoDB safely.')
    parser.add_argument('--dry-run', action='store_true', help='Validate schemas, relationships & counts without DB writes.')
    parser.add_argument('--confirm-atlas', action='store_true', help='Explicitly confirm writing demo data to a remote/Atlas MongoDB.')
    args = parser.parse_args()
    seed_all(args)


if __name__ == '__main__':
    main()
