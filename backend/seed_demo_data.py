"""Generate and verify synthetic TGPCET records in the isolated MongoDB demo database."""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from io import BytesIO
from pathlib import Path
from typing import Any

from openpyxl import load_workbook
from pymongo import MongoClient, UpdateOne
from pymongo.uri_parser import parse_uri

from app.core.config import DEMO_DATABASE_NAME
from app.services.bulk_import_engine import build_export_bytes, parse_spreadsheet_upload
from demo_dataset import AS_OF, DEMO_TAG, SESSION, STAMP, Dataset, build_dataset, validate_dataset


DEMO_DATABASE = DEMO_DATABASE_NAME
LOCAL_URI = 'mongodb://127.0.0.1:27017'
NOTICE_BANNER = '[DEMO DATA — Synthetic showcase content, not official TGPCET records.]'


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


def write_workbooks(data: Dataset, directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    students = [
        [f'TBCS26{901 + i:03}', name, f'import-student-{i + 1}@example.com', f'0000090{i + 1:03}',
         'A' if i < 3 else 'B', f'{91 + i % 3:02}']
        for i, name in enumerate(('Nisha Khare', 'Aman Rege', 'Rucha Gupte', 'Soham Date', 'Isha Warde', 'Ayan Shirodkar'))
    ]
    faculty = [
        [f'AT00900{i + 1}', name, f'import-faculty-{i + 1}@example.com', f'0000190{i + 1:03}', designation]
        for i, (name, designation) in enumerate([
            ('Pranali Barve', 'Professor'), ('Ajit Kamat', 'Associate Professor'), ('Manasi Purohit', 'Assistant Professor'),
        ])
    ]
    staff = [row['username'] for row in data.rows['users'] if row['role'] == 'faculty' and row['active']]
    teaching = []
    for allocation in (row for row in data.rows['faculty_allocations'] if row['semester_num'] == 3):
        if len(teaching) >= 3 and allocation['teaching_type'] != 'Practical':
            continue
        alternate = next(user for user in staff if user != allocation['faculty_username'])
        teaching.append([alternate, '3', allocation['division'], allocation['subject_code'],
                         allocation['teaching_type'], allocation['batch']])
    workbooks = [
        ('Student_Registration', ['enrollment_id', 'name', 'email', 'phone', 'division', 'roll_number'], students,
         ['Select academic session 2026-27, Semester 3 and division mode per row.', 'These identifiers are separate from seeded accounts.'],
         [['BAD-ID', '', 'not-an-email', 'x', 'Z', '01']]),
        ('Faculty_Registration', ['faculty_id', 'name', 'email', 'phone', 'designation'], faculty,
         ['Select designation mode per row.', 'IDs are text in the AT plus six digits format.'],
         [['AT1', 'Invalid Example', 'bad-email', 'x', 'Unknown Designation']]),
        ('Faculty_Teaching_Allocation', ['faculty_id', 'semester', 'division', 'subject_code', 'type', 'batch'], teaching,
         ['Load the demo subjects and accounts before previewing this file.', 'Select academic session 2026-27.'],
         [['AT999999', '2', 'Z', 'MISSING01', 'Practical', '']]),
    ]
    for title, headers, rows, instructions, invalid in workbooks:
        for suffix, sample in [('', rows), ('_Validation_Test', [rows[0], rows[0], *invalid])]:
            workbook = load_workbook(BytesIO(build_export_bytes(headers, sample, fmt='xlsx', sheet_title='Data')))
            notes = workbook.create_sheet('Instructions')
            notes.append(['Isolated development demo only'])
            for line in instructions:
                notes.append([line])
            if suffix:
                notes.append(['This file intentionally includes a duplicate and an invalid record.'])
            notes.column_dimensions['A'].width = 90
            out = directory / f'{title}{suffix}.xlsx'
            workbook.save(out)
            parsed = parse_spreadsheet_upload(out.name, out.read_bytes())
            if len(parsed) != len(sample):
                raise ValueError(f'Workbook round-trip changed the row count for {out.name}.')


def demo_client(args):
    uri = os.environ.get('DEMO_MONGODB_URI', LOCAL_URI)
    if not uri.startswith(('mongodb://', 'mongodb+srv://')):
        raise ValueError('DEMO_MONGODB_URI must be a MongoDB connection URI.')
    if uri.startswith('mongodb+srv://') and not args.confirm_atlas:
        raise ValueError('Remote demo access requires --confirm-atlas.')
    target = parse_uri(uri, validate=True)
    if target['database'] not in (None, DEMO_DATABASE):
        raise ValueError(f'The connection URI may only select {DEMO_DATABASE}.')
    local = uri.startswith('mongodb://') and len(target['nodelist']) == 1 and target['nodelist'][0][0] in {'127.0.0.1', 'localhost', '::1'}
    if not local and not args.confirm_atlas:
        raise ValueError('Remote demo access requires --confirm-atlas.')
    options = {'directConnection': True} if local else {'tls': True}
    return MongoClient(uri, tz_aware=True, serverSelectionTimeoutMS=5000, **options)


def _seed_password() -> str:
    from fastapi import HTTPException
    from app.security.auth import validate_password_policy

    password = os.environ.get('DEMO_SEED_PASSWORD')
    if password is None:
        if not sys.stdin.isatty():
            raise ValueError('Use an interactive terminal or set DEMO_SEED_PASSWORD for this process.')
        password = getpass.getpass('Demo account password: ')
        if password != getpass.getpass('Confirm demo account password: '):
            raise ValueError('Passwords did not match.')
    try:
        validate_password_policy(password)
    except HTTPException as exc:
        raise ValueError(exc.detail) from exc
    return password


def apply_dataset(db, data: Dataset) -> int:
    from app.database.mongo import init_db
    from app.security.auth import hash_password

    if db.name != DEMO_DATABASE:
        raise ValueError('Refusing to write outside the dedicated demonstration database.')
    marker = db.academic_years.find_one({'demo_tag': DEMO_TAG}, {'seed_batch': 1})
    if marker and marker.get('seed_batch') != data.batch:
        raise ValueError('A different demo profile already exists. Confirm a demo reset before switching profiles.')
    current = db.academic_years.find_one({'year': SESSION, 'demo_tag': {'$ne': DEMO_TAG}})
    if current:
        raise ValueError('An existing academic configuration owns this session. Use an empty dedicated demo database.')
    db.client.admin.command('ping')
    existing_ids = {
        row['_id'] for row in db.users.find({'demo_tag': DEMO_TAG, 'seed_batch': data.batch}, {'_id': 1})
    }
    password_accounts = [row for row in data.rows['users']
                         if row['_id'] not in existing_ids and row['status'] != 'pending_activation']
    password = _seed_password() if password_accounts else None
    init_db(db, seed_defaults=False)
    inserted = 0
    for collection, rows in data.rows.items():
        for offset in range(0, len(rows), 500):
            commands = []
            for row in rows[offset:offset + 500]:
                document = row
                if collection == 'users' and row['_id'] not in existing_ids:
                    document = {**row, 'password': '' if row['status'] == 'pending_activation' else hash_password(password)}
                ownership = {'_id': row['_id'], 'demo_tag': DEMO_TAG, 'seed_batch': data.batch}
                commands.append(UpdateOne(ownership, {'$setOnInsert': document}, upsert=True))
            inserted += db[collection].bulk_write(commands, ordered=True).upserted_count
    return inserted


def verify_database(db, expected: Dataset) -> None:
    actual = Dataset(expected.profile)
    selector = {'demo_tag': DEMO_TAG, 'seed_batch': expected.batch}
    for collection, planned in expected.rows.items():
        projection = {'password': 0}
        items = list(db[collection].find(selector, projection))
        if {row['_id'] for row in items} != {row['_id'] for row in planned}:
            raise ValueError(f'{collection}: demo records do not match the planned batch.')
        actual.rows[collection] = items
    validate_dataset(actual)
    print('Database verification passed. Demo identity, counts and relationships match.')


def reset_database(db, data: Dataset) -> None:
    if db.name != DEMO_DATABASE:
        raise ValueError('Refusing to reset outside the dedicated demonstration database.')
    selector = {'demo_tag': DEMO_TAG, 'seed_batch': data.batch}
    for collection in reversed(data.rows):
        removed = db[collection].delete_many(selector).deleted_count
        print(f'{collection}: removed {removed} generated records')


def main() -> None:
    parser = argparse.ArgumentParser(description='Generate a synthetic dataset for cse_portal_demo.')
    operations = parser.add_mutually_exclusive_group()
    operations.add_argument('--dry-run', action='store_true', help='Validate and count records without connecting to MongoDB (default).')
    operations.add_argument('--apply', action='store_true', help='Apply idempotent inserts to the demo database.')
    operations.add_argument('--verify', action='store_true', help='Check the demo database against the selected profile.')
    operations.add_argument('--reset-demo', action='store_true', help='Delete only records tagged with the selected demo batch.')
    parser.add_argument('--profile', default='full', choices=['small', 'full'])
    parser.add_argument('--confirm', action='store_true', help='Confirm writing to the dedicated demo database.')
    parser.add_argument('--confirm-atlas', action='store_true', help='Explicitly authorize access to a remote demo database.')
    parser.add_argument('--publish-demo-content', action='store_true', help='Publish Demo-labelled content on first insert in the isolated database.')
    parser.add_argument('--excel-dir', type=Path, help='Export standalone illustrative workbooks without writing MongoDB.')
    args = parser.parse_args()
    if (args.apply or args.reset_demo) and not args.confirm:
        parser.error('--apply and --reset-demo require explicit --confirm.')
    data = build_dataset(args.profile, build_faculty_profiles(), publish=args.publish_demo_content)
    try:
        validate_dataset(data)
        print(f'Profile: {data.profile} | Database: {DEMO_DATABASE} | Batch: {data.batch} | Snapshot: {AS_OF}')
        for name, records in data.rows.items():
            print(f'  {name:<24} {len(records):>6,}')
        if args.excel_dir:
            write_workbooks(data, args.excel_dir)
            print('Exported six Excel files and verified spreadsheet round-trips.')
        if not (args.apply or args.verify or args.reset_demo):
            print('Dry-run passed. No MongoDB connection or writes.')
            return
        with demo_client(args) as client:
            db = client[DEMO_DATABASE]
            if args.reset_demo:
                reset_database(db, data)
            elif args.apply:
                print(f'Inserted {apply_dataset(db, data):,} new demo records.')
                verify_database(db, data)
            else:
                verify_database(db, data)
    except ValueError as exc:
        parser.exit(1, f'{exc}\n')
    except Exception as exc:
        parser.exit(1, f'Demo operation failed ({type(exc).__name__}). Review the selected profile, file paths and demo database settings.\n')


if __name__ == '__main__':
    main()
