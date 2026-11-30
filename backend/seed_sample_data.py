import sys
from datetime import datetime, timezone
from pathlib import Path
from pymongo import ReturnDocument

sys.path.insert(0, str(Path(__file__).resolve().parent))
from main import db, init_db  # noqa: E402

SAMPLE_CONTENT = [
    # About
    {
        'category': 'About',
        'title': 'Department Vision & Mission',
        'body': (
            'Vision: To be a center of excellence in Computer Science and Engineering education, '
            'research, and innovation that empowers students to solve real-world technological challenges.\n\n'
            'Mission: Deliver outcome-based technical education, foster interdisciplinary research in AI, '
            'systems, and cybersecurity, and cultivate ethical leadership with strong industry collaboration.'
        ),
        'published': True,
    },
    {
        'category': 'About',
        'title': 'Department Overview & Accreditations',
        'body': (
            'Established to nurture next-generation computing professionals, the Department of Computer '
            'Science & Engineering offers undergraduate, postgraduate, and doctoral programs supported by '
            'modern computing laboratories, active student chapters, and dedicated faculty mentors.'
        ),
        'published': True,
    },
    # HOD Desk
    {
        'category': 'HOD Desk',
        'title': 'Message from the Head of Department',
        'body': (
            'Welcome to the Department of Computer Science & Engineering. Our focus is to blend strong '
            'theoretical foundations in algorithms, operating systems, and software engineering with '
            'hands-on experience in Artificial Intelligence, Cloud Computing, and Cybersecurity. '
            'We encourage every student to build, publish, and collaborate beyond the classroom.'
        ),
        'published': True,
    },
    # Faculty
    {
        'category': 'Faculty',
        'title': 'Dr. A. R. Deshmukh',
        'body': (
            'Designation: Professor & HOD\n'
            'Higher Education: Ph.D. (CSE, IIT Bombay) · M.Tech. (CSE)\n'
            'Experience: 18+ Years\n'
            'Publications: 45+ IEEE & ACM Papers\n'
            'Office: Block B, Room 301\n'
            'Phone: +91 20 2550 7101\n'
            'Photo: /faculty/f1.svg\n'
            'Specialization: Distributed Systems, Cloud Architecture, Edge Computing\n'
            'Email: ar.deshmukh@campus.edu\n'
            'Bio: Leading departmental research in scalable distributed architectures and mentoring doctoral and undergraduate capstone teams.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. S. M. Kulkarni',
        'body': (
            'Designation: Associate Professor\n'
            'Higher Education: M.Tech. (CSE, NIT Surathkal) · Ph.D. Pursuing\n'
            'Experience: 13+ Years\n'
            'Publications: 28+ Indexed Journals\n'
            'Office: Block B, Room 304\n'
            'Phone: +91 20 2550 7102\n'
            'Photo: /faculty/f2.svg\n'
            'Specialization: Machine Learning, NLP, Computer Vision, Explainable AI\n'
            'Email: sm.kulkarni@campus.edu\n'
            'Bio: Faculty coordinator for the AI & Data Science Research Group, focusing on interpretable deep learning for healthcare diagnostics.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Dr. R. S. Verma',
        'body': (
            'Designation: Associate Professor\n'
            'Higher Education: Ph.D. (Data Engineering) · M.E. (Computer Engg.)\n'
            'Experience: 12+ Years\n'
            'Publications: 32+ Research Papers\n'
            'Office: Block B, Room 306\n'
            'Phone: +91 20 2550 7103\n'
            'Photo: /faculty/f3.svg\n'
            'Specialization: Big Data Analytics, Graph Databases, Cloud Pipelines\n'
            'Email: rs.verma@campus.edu\n'
            'Bio: Principal Investigator for the Campus Smart Analytics Initiative and mentor for database systems coursework.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. P. V. Joshi',
        'body': (
            'Designation: Assistant Professor\n'
            'Higher Education: M.Tech. (Information Security, IIIT Hyderabad)\n'
            'Experience: 9+ Years\n'
            'Publications: 16+ Conference Papers\n'
            'Office: Block B, Room 308\n'
            'Phone: +91 20 2550 7104\n'
            'Photo: /faculty/f4.svg\n'
            'Specialization: Network Security, Cryptography, Ethical Hacking, Zero-Trust\n'
            'Email: pv.joshi@campus.edu\n'
            'Bio: Mentors student teams for national cybersecurity CTFs, hackathons, and manages the Cybersecurity Sandbox Lab.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. N. K. Patil',
        'body': (
            'Designation: Assistant Professor\n'
            'Higher Education: M.E. (Computer Engineering, COEP)\n'
            'Experience: 8+ Years\n'
            'Publications: 12+ Technical Papers\n'
            'Office: Block B, Room 310\n'
            'Phone: +91 20 2550 7105\n'
            'Photo: /faculty/f5.svg\n'
            'Specialization: Full-Stack Web, DBMS, DevOps, Microservices\n'
            'Email: nk.patil@campus.edu\n'
            'Bio: Training & Placement Coordinator for CSE, guiding students through industry readiness, DSA, and system design.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. M. T. Sawant',
        'body': (
            'Designation: Assistant Professor\n'
            'Higher Education: M.Tech. (Computer Science, VNIT Nagpur)\n'
            'Experience: 7+ Years\n'
            'Publications: 10+ Papers\n'
            'Office: Block B, Room 312\n'
            'Phone: +91 20 2550 7106\n'
            'Photo: /faculty/f6.svg\n'
            'Specialization: Compiler Design, Algorithms, Competitive Programming, LLVM\n'
            'Email: mt.sawant@campus.edu\n'
            'Bio: Faculty Advisor for the ACM Student Chapter and coach for ACM ICPC regional qualifying teams.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. K. D. Shinde',
        'body': (
            'Designation: Assistant Professor\n'
            'Higher Education: M.Tech. (Embedded & IoT Systems)\n'
            'Experience: 6+ Years\n'
            'Publications: 9+ Papers\n'
            'Office: Block B, Room 315\n'
            'Phone: +91 20 2550 7107\n'
            'Photo: /faculty/f7.svg\n'
            'Specialization: IoT Architecture, Embedded Linux, Edge AI, Robotics\n'
            'Email: kd.shinde@campus.edu\n'
            'Bio: Leads the IoT & Robotics Innovation Studio, supporting hardware-software co-design projects.'
        ),
        'published': True,
    },
    {
        'category': 'Faculty',
        'title': 'Prof. A. S. Gokhale',
        'body': (
            'Designation: Assistant Professor\n'
            'Higher Education: M.E. (Software Engineering)\n'
            'Experience: 6+ Years\n'
            'Publications: 8+ Papers\n'
            'Office: Block B, Room 318\n'
            'Phone: +91 20 2550 7108\n'
            'Photo: /faculty/f8.svg\n'
            'Specialization: Software Testing, Agile Engineering, UI/UX Systems, Cloud\n'
            'Email: as.gokhale@campus.edu\n'
            'Bio: Coordinates first-year programming foundations, software engineering labs, and student project reviews.'
        ),
        'published': True,
    },
    # Academics
    {
        'category': 'Academics',
        'title': 'B.Tech. CSE Curriculum & Credit Structure (2026–27)',
        'body': (
            'Type: Curriculum\n'
            'Semester: Semesters I–VIII\n'
            'Updated: April 2026\n'
            'Image: /academics/curriculum-preview.svg\n'
            'PDF: /academics/btech-cse-curriculum-2026.pdf\n'
            'PDF Label: B.Tech. CSE Official Curriculum & Syllabus Booklet\n'
            'Summary: Four-year outcome-based curriculum covering Data Structures, Algorithms, Operating Systems, Computer Networks, DBMS, Compiler Design, Machine Learning, and Cloud Native Engineering, along with mandatory industry internships and capstone projects.'
        ),
        'published': True,
    },
    {
        'category': 'Academics',
        'title': 'Academic Calendar — Even Semester 2026',
        'body': (
            'Type: Academic Calendar\n'
            'Semester: Even Sem 2026\n'
            'Updated: January 2026\n'
            'Image: /academics/calendar-preview.svg\n'
            'PDF: /academics/even-sem-calendar-2026.pdf\n'
            'PDF Label: Even Semester 2026 Official Schedule\n'
            'Summary: Classes Commence: January 12 | Mid-Semester Assessment: March 9–14 | Practical & Project Reviews: April 20–25 | End-Semester Examinations: May 4–18.'
        ),
        'published': True,
    },
    {
        'category': 'Academics',
        'title': 'Laboratory & Continuous Evaluation Rubrics',
        'body': (
            'Type: Guidelines\n'
            'Semester: All CSE Batches\n'
            'Updated: March 2026\n'
            'PDF: /academics/lab-evaluation-rubrics.pdf\n'
            'PDF Label: CSE Lab & Viva-Voce Assessment Rubrics\n'
            'Summary: Detailed breakdown of 50-mark practical continuous assessment covering weekly lab journals, code quality, viva-voce, and mini-project demonstrations.'
        ),
        'published': True,
    },
    # Infrastructure
    {
        'category': 'Infrastructure',
        'title': 'AI & High-Performance Computing Lab',
        'body': (
            'Equipped with 60 high-memory workstations, GPU compute nodes for deep learning model training, '
            'and dedicated Python, PyTorch, and TensorFlow environments.'
        ),
        'published': True,
    },
    {
        'category': 'Infrastructure',
        'title': 'Systems, Cloud & Cybersecurity Lab',
        'body': (
            'Dual-boot Linux/Windows infrastructure with virtualized network sandboxes, Docker/Kubernetes '
            'clusters, and packet-analysis tools for hands-on systems and security coursework.'
        ),
        'published': True,
    },
    # Achievements
    {
        'category': 'Achievements',
        'title': 'Smart India Hackathon 2026 — National Finalists',
        'body': (
            'Team "ByteCrafters" from Third-Year CSE secured a top national finalist spot for building '
            'an AI-powered real-time traffic and emergency routing platform.'
        ),
        'published': True,
    },
    {
        'category': 'Achievements',
        'title': 'Best Paper Award at IEEE Computing Conference',
        'body': (
            'Dr. A. R. Deshmukh and final-year students received the Best Paper Award for their work on '
            'low-latency federated learning in resource-constrained IoT networks.'
        ),
        'published': True,
    },
    # Events
    {
        'category': 'Events',
        'title': 'CodeSprint 2026 — 24-Hour Departmental Hackathon',
        'body': (
            'Annual flagship coding and product-building hackathon open to all CSE students. '
            'Tracks include Generative AI, FinTech, Campus Automation, and Cybersecurity. Venue: Main Auditorium.'
        ),
        'published': True,
    },
    {
        'category': 'Events',
        'title': 'Hands-On Workshop: Building Production LLM Apps',
        'body': (
            'A full-day technical workshop covering prompt engineering, RAG pipelines, FastAPI backends, '
            'and deployment best practices. Open for Second & Third-Year students.'
        ),
        'published': True,
    },
    {
        'category': 'Events',
        'title': 'Alumni Tech Talk: Cracking Systems Design Interviews',
        'body': (
            'Interactive career session by CSE alumni working as Senior Software Engineers. '
            'Includes live architecture walkthroughs and Q&A.'
        ),
        'published': True,
    },
    {
        'category': 'Events',
        'title': 'Open-Source Contribution Sprint & Git Clinic',
        'body': (
            'Learn branching workflows, pull request etiquette, and contribute your first patch '
            'to student-maintained campus repositories.'
        ),
        'published': True,
    },
    {
        'category': 'Achievements',
        'title': 'ACM ICPC Asia West Regional Qualification',
        'body': (
            'Two CSE undergraduate teams qualified for the ACM ICPC Asia West Regional Contest '
            'after finishing in the top 5% of the online preliminary round.'
        ),
        'published': True,
    },
    {
        'category': 'Infrastructure',
        'title': 'IoT, Embedded & Robotics Innovation Studio',
        'body': (
            'Dedicated maker space stocked with Raspberry Pi clusters, ESP32 kits, logic analyzers, '
            'and edge-AI inference boards for hardware-software co-design.'
        ),
        'published': True,
    },
    {
        'category': 'Placements',
        'title': 'Summer Internship Cohort — 2026 Offers',
        'body': (
            '68 Third-Year CSE students secured paid summer internships in Backend Engineering, '
            'ML Ops, and Cloud Infrastructure across 19 partner organizations.'
        ),
        'published': True,
    },
    {
        'category': 'Research',
        'title': 'Compiler Optimization & Static Analysis Group',
        'body': (
            'Exploring LLVM-based static analysis passes, automated vulnerability detection, '
            'and memory-safe code generation for embedded targets.'
        ),
        'published': True,
    },
    # Gallery
    {
        'category': 'Gallery',
        'title': 'CodeSprint Hackathon & Demo Day Showcase',
        'body': (
            'Over 45 student teams presented working prototypes to industry judges during the annual '
            'CSE Demo Day and project exhibition.'
        ),
        'published': True,
    },
    {
        'category': 'Gallery',
        'title': 'First-Year CSE Orientation & Lab Tour',
        'body': (
            'Incoming batch orientation featuring faculty introductions, coding club booths, '
            'and guided tours of the AI and Systems laboratories.'
        ),
        'published': True,
    },
    # Placements
    {
        'category': 'Placements',
        'title': 'Placement Highlights — 2025–26 Batch',
        'body': (
            '92% eligible students placed across Software Engineering, Data Science, Cloud DevOps, and '
            'Product roles. Top recruiters include TCS Digital, Infosys SP, Persistent Systems, '
            'Cognizant, Accenture, and fast-growing AI startups.'
        ),
        'published': True,
    },
    {
        'category': 'Placements',
        'title': 'Campus Placement & Internship Readiness Drive',
        'body': (
            'Weekly DSA coding assessments, mock technical interviews, and resume review clinics '
            'conducted every Friday at 3:00 PM in Seminar Hall B.'
        ),
        'published': True,
    },
    # Research
    {
        'category': 'Research',
        'title': 'Explainable AI & Healthcare Diagnostics Group',
        'body': (
            'Investigating interpretable deep learning models for medical imaging and early anomaly '
            'detection with reproducible benchmarks and open-source toolkits.'
        ),
        'published': True,
    },
    {
        'category': 'Research',
        'title': 'Distributed Cloud & Zero-Trust Security Lab',
        'body': (
            'Researching microservice resilience, container orchestration, and lightweight cryptographic '
            'protocols for edge and IoT deployments.'
        ),
        'published': True,
    },
    # Projects
    {
        'category': 'Projects',
        'title': 'Smart Campus Energy & Attendance Analytics',
        'body': (
            'Final-year capstone project combining IoT sensor telemetry with a FastAPI + React dashboard '
            'to monitor classroom occupancy and optimize campus power usage.'
        ),
        'published': True,
    },
    {
        'category': 'Projects',
        'title': 'DevMentor — Automated Code Review & Quiz Bot',
        'body': (
            'Student-built platform that analyzes GitHub pull requests, highlights complexity issues, '
            'and generates practice quizzes for junior CSE students.'
        ),
        'published': True,
    },
    {
        'category': 'Projects',
        'title': 'MedVault — Zero-Knowledge Health Record Exchange',
        'body': (
            'Privacy-preserving patient record sharing prototype built with cryptographic proofs, '
            'role-based access control, and encrypted cloud storage.'
        ),
        'published': True,
    },
    {
        'category': 'Projects',
        'title': 'NeuroNav — Offline Campus Wayfinding Assistant',
        'body': (
            'Progressive web app using lightweight indoor graph routing and voice guidance '
            'to help visitors navigate academic blocks and laboratories.'
        ),
        'published': True,
    },
    # Notices
    {
        'category': 'Notices',
        'title': 'End-Semester Practical Examination Schedule Released',
        'body': (
            'All Second, Third, and Final-Year CSE students are notified that practical examinations '
            'will be conducted batch-wise from April 20 to April 25. Check your lab slot on the Portal.'
        ),
        'published': True,
    },
    {
        'category': 'Notices',
        'title': 'Final-Year Project Synopsis Submission Deadline',
        'body': (
            'Final-year project groups must submit their signed synopsis and GitHub repository link '
            'to their respective faculty guides by Friday, 5:00 PM.'
        ),
        'published': True,
    },
    {
        'category': 'Notices',
        'title': 'Summer Internship NOC & Verification Window Open',
        'body': (
            'Students selected for summer internships can apply for the departmental NOC through '
            'the Downloads section and submit offer letters at the CSE office.'
        ),
        'published': True,
    },
    {
        'category': 'Notices',
        'title': 'Competitive Programming Bootcamp — Registration Open',
        'body': (
            'Weekly problem-solving sessions on Graphs, Dynamic Programming, and Trees start '
            'this Saturday at 10:00 AM in Programming Lab 2.'
        ),
        'published': True,
    },
    {
        'category': 'Notices',
        'title': 'Library & Digital Journal Access Renewal (IEEE / ACM)',
        'body': (
            'All CSE students and researchers can access IEEE Xplore and ACM Digital Library '
            'from campus Wi-Fi using their institutional credentials.'
        ),
        'published': True,
    },
    {
        'category': 'Notices',
        'title': 'Draft: Upcoming Guest Lecture on Quantum Computing',
        'body': (
            'Tentative schedule under review with visiting speaker. Dates to be finalized next week.'
        ),
        'published': False,
    },
    # Downloads
    {
        'category': 'Downloads',
        'title': 'B.Tech. CSE Complete Syllabus & Credit Booklet',
        'body': (
            'Official semester-wise syllabus, course outcomes (COs), and lab list for Semesters I–VIII. '
            'Available at the CSE Academic Cell and department repository.'
        ),
        'published': True,
    },
    {
        'category': 'Downloads',
        'title': 'Internship NOC & Bonafide Request Format',
        'body': (
            'Standard template for requesting No Objection Certificate (NOC) and bonafide letters '
            'for industrial training and summer internships.'
        ),
        'published': True,
    },
    {
        'category': 'Downloads',
        'title': 'Capstone Project Report Formatting Guidelines',
        'body': (
            'Includes title page format, abstract layout, chapter numbering, and IEEE citation style '
            'for final-year B.Tech. project submissions.'
        ),
        'published': True,
    },
    # Contact
    {
        'category': 'Contact',
        'title': 'CSE Department Office & Academic Desk',
        'body': (
            'Location: 3rd Floor, Academic Block B, Department of Computer Science & Engineering.\n'
            'Office Hours: Monday to Friday, 9:30 AM – 5:00 PM | Email: cse.office@campus.edu'
        ),
        'published': True,
    },
]

SAMPLE_ACADEMIC = [
    {
        'kind': 'attendance',
        'title': 'CS301 — Operating Systems (April Summary)',
        'details': 'Attended 26 out of 28 lectures (92.8%). Eligible for end-semester examination.',
        'student': 'student',
        'owner': 'faculty',
    },
    {
        'kind': 'attendance',
        'title': 'CS302 — Database Management Systems (April Summary)',
        'details': 'Attended 24 out of 27 lectures (88.9%). Lab attendance: 100%.',
        'student': 'student',
        'owner': 'faculty',
    },
    {
        'kind': 'timetable',
        'title': 'Third-Year CSE — Weekly Lecture & Lab Schedule',
        'details': (
            'Mon: OS (9:30), DBMS (10:30), AI Lab (2:00) | '
            'Tue: Networks (9:30), Software Engg (11:30) | '
            'Wed: DBMS Lab (10:30), Seminar (3:00)'
        ),
        'student': '',
        'owner': 'hod',
    },
    {
        'kind': 'assignments',
        'title': 'Assignment 3 — REST API & MongoDB Indexing',
        'details': (
            'Build a FastAPI service with Argon2 authentication and indexed MongoDB queries. '
            'Submit GitHub repo link and test report by next Monday.'
        ),
        'student': '',
        'owner': 'faculty',
    },
    {
        'kind': 'results',
        'title': 'Mid-Semester Assessment — Semester VI',
        'details': 'Operating Systems: 27/30 | DBMS: 28/30 | Computer Networks: 25/30 | SGPA Est: 9.1',
        'student': 'student',
        'owner': 'admin',
    },
    {
        'kind': 'assignments',
        'title': 'Assignment 4 — Distributed Consensus & Raft Simulation',
        'details': (
            'Implement leader election and log replication across 3 local nodes in Python. '
            'Include fault-injection test cases.'
        ),
        'student': '',
        'owner': 'faculty',
    },
    {
        'kind': 'timetable',
        'title': 'Final-Year CSE — Capstone Review & Seminar Slots',
        'details': (
            'Thu: Project Review Group A–D (10:00 AM – 1:00 PM, Lab 1) | '
            'Fri: Placement Mock Interviews (3:00 PM, Seminar Hall B)'
        ),
        'student': '',
        'owner': 'hod',
    },
    {
        'kind': 'attendance',
        'title': 'CS303 — Computer Networks (April Summary)',
        'details': 'Attended 23 out of 25 lectures (92.0%). Practical journal verified.',
        'student': 'student',
        'owner': 'faculty',
    },
    {
        'kind': 'results',
        'title': 'Practical & Lab Evaluation — Semester VI',
        'details': 'OS Lab: 48/50 | DBMS Lab: 49/50 | AI Mini-Project: 47/50',
        'student': 'student',
        'owner': 'faculty',
    },
]


SAMPLE_SUBJECTS = [
    {'code': 'CS301', 'name': 'Operating Systems', 'semester': 'Semester VI', 'credits': 4, 'faculty_username': 'faculty'},
    {'code': 'CS302', 'name': 'Database Management Systems', 'semester': 'Semester VI', 'credits': 4, 'faculty_username': 'faculty'},
    {'code': 'CS303', 'name': 'Computer Networks', 'semester': 'Semester VI', 'credits': 3, 'faculty_username': 'faculty'},
    {'code': 'CS304', 'name': 'Machine Learning & AI', 'semester': 'Semester VI', 'credits': 4, 'faculty_username': 'hod'},
    {'code': 'CS401', 'name': 'Distributed Cloud Systems', 'semester': 'Semester VIII', 'credits': 4, 'faculty_username': 'hod'},
]

SAMPLE_TIMETABLE = [
    {'semester': 'Semester VI', 'day': 'Monday', 'start_time': '09:30', 'end_time': '10:30', 'subject_code': 'CS301', 'faculty_username': 'faculty', 'room': 'B-301', 'slot_type': 'Lecture'},
    {'semester': 'Semester VI', 'day': 'Monday', 'start_time': '10:45', 'end_time': '11:45', 'subject_code': 'CS302', 'faculty_username': 'faculty', 'room': 'B-302', 'slot_type': 'Lecture'},
    {'semester': 'Semester VI', 'day': 'Monday', 'start_time': '14:00', 'end_time': '16:00', 'subject_code': 'CS304', 'faculty_username': 'hod', 'room': 'AI-Lab-1', 'slot_type': 'Practical'},
    {'semester': 'Semester VI', 'day': 'Tuesday', 'start_time': '09:30', 'end_time': '10:30', 'subject_code': 'CS303', 'faculty_username': 'faculty', 'room': 'B-301', 'slot_type': 'Lecture'},
    {'semester': 'Semester VI', 'day': 'Wednesday', 'start_time': '10:45', 'end_time': '12:45', 'subject_code': 'CS302', 'faculty_username': 'faculty', 'room': 'DB-Lab-2', 'slot_type': 'Practical'},
    {'semester': 'Semester VI', 'day': 'Thursday', 'start_time': '11:30', 'end_time': '12:30', 'subject_code': 'CS304', 'faculty_username': 'hod', 'room': 'B-305', 'slot_type': 'Lecture'},
    {'semester': 'Semester VI', 'day': 'Friday', 'start_time': '15:00', 'end_time': '16:30', 'subject_code': 'CS301', 'faculty_username': 'faculty', 'room': 'Seminar-Hall-B', 'slot_type': 'Seminar'},
]

SAMPLE_ATTENDANCE = [
    {'subject_code': 'CS301', 'date': '2026-04-01', 'student': 'student', 'status': 'present', 'remarks': 'Process scheduling'},
    {'subject_code': 'CS301', 'date': '2026-04-03', 'student': 'student', 'status': 'present', 'remarks': 'Deadlocks & Bankers algorithm'},
    {'subject_code': 'CS301', 'date': '2026-04-06', 'student': 'student', 'status': 'present', 'remarks': 'Virtual memory'},
    {'subject_code': 'CS301', 'date': '2026-04-08', 'student': 'student', 'status': 'absent', 'remarks': ''},
    {'subject_code': 'CS302', 'date': '2026-04-02', 'student': 'student', 'status': 'present', 'remarks': 'B+ Trees & indexing'},
    {'subject_code': 'CS302', 'date': '2026-04-05', 'student': 'student', 'status': 'present', 'remarks': 'MongoDB aggregation pipelines'},
    {'subject_code': 'CS302', 'date': '2026-04-07', 'student': 'student', 'status': 'leave', 'remarks': 'Hackathon duty'},
    {'subject_code': 'CS303', 'date': '2026-04-02', 'student': 'student', 'status': 'present', 'remarks': 'TCP congestion control'},
    {'subject_code': 'CS303', 'date': '2026-04-09', 'student': 'student', 'status': 'present', 'remarks': 'TLS 1.3 handshake'},
]

SAMPLE_ASSIGNMENTS = [
    {
        'subject_code': 'CS302',
        'title': 'REST API & MongoDB Indexing Benchmark',
        'instructions': 'Design compound indexes for a multi-tenant academic portal and submit a GitHub repository + benchmark report.',
        'due_date': '2026-05-15',
        'max_marks': 25,
        'faculty_username': 'faculty',
    },
    {
        'subject_code': 'CS301',
        'title': 'CPU Scheduler Simulation in Python',
        'instructions': 'Compare FCFS, SJF, and Round-Robin scheduling turnaround and waiting times across 50 synthetic workloads.',
        'due_date': '2026-05-20',
        'max_marks': 20,
        'faculty_username': 'faculty',
    },
]

SAMPLE_RESULTS = [
    {'student': 'student', 'semester': 'Semester VI', 'subject_code': 'CS301', 'exam_type': 'Mid-Sem', 'marks_obtained': 27.0, 'max_marks': 30.0, 'percentage': 90.0, 'grade': 'O', 'published': True, 'owner': 'faculty'},
    {'student': 'student', 'semester': 'Semester VI', 'subject_code': 'CS302', 'exam_type': 'Mid-Sem', 'marks_obtained': 28.0, 'max_marks': 30.0, 'percentage': 93.3, 'grade': 'O', 'published': True, 'owner': 'faculty'},
    {'student': 'student', 'semester': 'Semester VI', 'subject_code': 'CS303', 'exam_type': 'Mid-Sem', 'marks_obtained': 24.0, 'max_marks': 30.0, 'percentage': 80.0, 'grade': 'A+', 'published': True, 'owner': 'faculty'},
    {'student': 'student', 'semester': 'Semester VI', 'subject_code': 'CS304', 'exam_type': 'Internal', 'marks_obtained': 45.0, 'max_marks': 50.0, 'percentage': 90.0, 'grade': 'O', 'published': False, 'owner': 'hod'},
]

SAMPLE_NOTIFICATIONS = [
    {
        'title': 'Portal v2.0 Upgrade Active',
        'message': 'Welcome to the upgraded CSE Portal featuring structured attendance tracking, conflict-free timetables, assignment submissions, and Theme Studio.',
        'target_role': 'all',
        'priority': 'info',
        'created_by': 'admin',
        'read_by': [],
    },
    {
        'title': 'Even Semester Practical Exams Schedule',
        'message': 'Check the Timetable tab for lab slots and submit pending practical journals before deadline.',
        'target_role': 'student',
        'priority': 'important',
        'created_by': 'hod',
        'read_by': [],
    },
]


def seed():
    init_db()
    now = datetime.now(timezone.utc)
    inserted_content = 0
    for item in SAMPLE_CONTENT:
        if db.content.find_one({'title': item['title'], 'category': item['category']}):
            continue
        counter = db.counters.find_one_and_update(
            {'_id': 'content'},
            {'$inc': {'value': 1}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        db.content.insert_one({'id': counter['value'], **item, 'created_at': now, 'updated_at': now})
        inserted_content += 1

    inserted_academic = 0
    for rec in SAMPLE_ACADEMIC:
        if db.academic.find_one({'kind': rec['kind'], 'title': rec['title']}):
            continue
        db.academic.insert_one({**rec, 'created_at': now})
        inserted_academic += 1

    for sub in SAMPLE_SUBJECTS:
        db.subjects.update_one({'code': sub['code']}, {'$setOnInsert': {**sub, 'created_by': 'admin', 'created_at': now}}, upsert=True)

    for slot in SAMPLE_TIMETABLE:
        if not db.timetable.find_one({'day': slot['day'], 'start_time': slot['start_time'], 'semester': slot['semester']}):
            db.timetable.insert_one({**slot, 'created_by': 'hod', 'created_at': now})

    for att in SAMPLE_ATTENDANCE:
        db.attendance.update_one(
            {'subject_code': att['subject_code'], 'date': att['date'], 'student': att['student']},
            {'$setOnInsert': {**att, 'marked_by': 'faculty', 'created_at': now, 'updated_at': now}},
            upsert=True,
        )

    for asg in SAMPLE_ASSIGNMENTS:
        if not db.assignments.find_one({'subject_code': asg['subject_code'], 'title': asg['title']}):
            db.assignments.insert_one({**asg, 'created_at': now})

    for res in SAMPLE_RESULTS:
        db.results.update_one(
            {'student': res['student'], 'semester': res['semester'], 'subject_code': res['subject_code'], 'exam_type': res['exam_type']},
            {'$setOnInsert': {**res, 'created_at': now, 'updated_at': now}},
            upsert=True,
        )

    for note in SAMPLE_NOTIFICATIONS:
        if not db.notifications.find_one({'title': note['title']}):
            db.notifications.insert_one({**note, 'created_at': now})

    # Non-destructively populate institutional profile fields if missing on demo accounts
    demo_meta = {
        'admin': {'full_name': 'Portal Administrator', 'employee_id': 'CSE-ADM-001', 'designation': 'System Administrator', 'department': 'Computer Science & Engineering', 'email': 'admin.cse@campus.edu'},
        'hod': {'full_name': 'Dr. A. R. Deshmukh', 'employee_id': 'CSE-FAC-101', 'designation': 'Professor & Head of Department', 'department': 'Computer Science & Engineering', 'email': 'hod.cse@campus.edu', 'office_location': 'Block B, Room 301'},
        'faculty': {'full_name': 'Prof. S. M. Kulkarni', 'employee_id': 'CSE-FAC-104', 'designation': 'Associate Professor', 'department': 'Computer Science & Engineering', 'email': 'faculty.cse@campus.edu', 'office_location': 'Block B, Room 304'},
        'student': {'full_name': 'Aarav Kulkarni', 'enrollment_number': 'EN2023CSE042', 'roll_number': 'TY-CSE-42', 'semester': 'Semester VI', 'division': 'A', 'academic_year': '2025-26', 'department': 'Computer Science & Engineering', 'email': 'student.cse@campus.edu'},
    }
    for uname, fields in demo_meta.items():
        existing_u = db.users.find_one({'username': uname})
        if existing_u:
            missing = {k: v for k, v in fields.items() if not existing_u.get(k)}
            if missing:
                db.users.update_one({'_id': existing_u['_id']}, {'$set': missing})

    print(
        f'Seed complete: +{inserted_content} content entries '
        f'(total={db.content.count_documents({})}), '
        f'+{inserted_academic} legacy academic records '
        f'(total={db.academic.count_documents({})}), '
        f'subjects={db.subjects.count_documents({})}, '
        f'attendance={db.attendance.count_documents({})}, '
        f'timetable={db.timetable.count_documents({})}, '
        f'assignments={db.assignments.count_documents({})}, '
        f'results={db.results.count_documents({})}.'
    )


if __name__ == '__main__':
    seed()
