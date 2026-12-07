"""Deterministic academic fixtures for the isolated demonstration database."""

from collections import Counter, defaultdict
from datetime import date, datetime, time, timedelta, timezone
from hashlib import sha256
from pathlib import Path
from random import Random
from re import findall, fullmatch

from bson import ObjectId

from app.core.config import ACTIVE_REG_SEMESTERS, DEPARTMENT_NAME, SEMESTER_YEAR_MAP
from app.schemas.portal import (
    AssignmentCreate, AttendanceEntry, EnquiryCreate, EntrySchema, ExamResultCreate,
    FeedbackCreate, NotificationCreate, SubjectCreate, SubmissionCreate, TimetableSlotCreate,
)

DEMO_TAG = 'tgpcet-cse-demo'
SESSION = '2026-27'
ARCHIVE_SESSION = '2025-26'
AS_OF = date(2026, 12, 7)
STAMP = datetime.combine(AS_OF, time(9), timezone.utc)
DEMO_SEED = 2627
SEMESTERS = {3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII'}
DAYS = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday')
TIMES = (('09:00', '09:50'), ('10:00', '10:50'), ('11:00', '11:50'),
         ('12:00', '12:50'), ('14:00', '14:50'), ('15:00', '15:50'))
DESIGNATIONS = ('Professor', 'Associate Professor', 'Assistant Professor')
SOURCE_ASSETS = Path(__file__).resolve().parents[1] / 'frontend' / 'public'
RUBRIC = '/academics/lab-evaluation-rubrics.pdf'

CATALOG = {
    3: ('Data Structures', 'Object-Oriented Programming', 'Computer Architecture', 'Discrete Mathematics',
        'Data Structures Lab', 'Object-Oriented Programming Lab', 'Logic Tutorial', 'Programming Mini Project'),
    4: ('Database Management Systems', 'Design and Analysis of Algorithms', 'Software Engineering', 'Web Technologies',
        'Database Lab', 'Web Technologies Lab', 'Algorithms Tutorial', 'Web Applications Project'),
    5: ('Operating Systems', 'Computer Networks', 'Compiler Design', 'Artificial Intelligence',
        'Operating Systems Lab', 'Networks Lab', 'Compiler Tutorial', 'Systems Design Project'),
    6: ('Machine Learning', 'Cyber Security', 'Distributed Systems', 'Human-Computer Interaction',
        'Machine Learning Lab', 'Network Defense Lab', 'Applied AI Tutorial', 'Data Analytics Project'),
    7: ('Cloud Computing', 'Internet of Things', 'Data Engineering', 'Mobile Application Development',
        'Cloud Lab', 'Embedded Systems Lab', 'Architecture Tutorial', 'Capstone Project I'),
    8: ('Information Retrieval', 'Visual Analytics', 'Engineering Ethics', 'Software Quality',
        'Search Systems Lab', 'Software Testing Lab', 'Professional Practice Tutorial', 'Major Project'),
}


def identity(batch: str, key: str) -> ObjectId:
    return ObjectId(sha256(f'{batch}:{key}'.encode()).digest()[:12])


def semester_name(number: int) -> str:
    return f'Semester {SEMESTERS[number]}'


def term_session(number: int) -> str:
    return SESSION if number % 2 else ARCHIVE_SESSION


def grade(percentage: float) -> str:
    # Same illustrative scale used in the application; this is not an institutional GPA.
    return next(label for minimum, label in (
        (90, 'O'), (80, 'A+'), (70, 'A'), (60, 'B+'), (50, 'B'), (40, 'P'), (0, 'F'),
    ) if percentage >= minimum)


class Dataset:
    def __init__(self, profile: str):
        self.profile = profile
        self.batch = f'tgpcet-2026-27-v2-{profile}'
        self.rows: dict[str, list[dict]] = defaultdict(list)

    def add(self, collection: str, key: str, **fields) -> dict:
        doc = {
            '_id': identity(self.batch, f'{collection}:{key}'),
            **fields, 'demo_tag': DEMO_TAG, 'seed_batch': self.batch,
        }
        self.rows[collection].append(doc)
        return doc


def _configure(data: Dataset) -> None:
    for year in (SESSION, ARCHIVE_SESSION):
        data.add('academic_years', year, year=year, is_current=year == SESSION, active=True)
    for number in ACTIVE_REG_SEMESTERS:
        data.add('semesters', str(number), number=number, name=semester_name(number),
                 label=f'Semester {number} ({SEMESTERS[number]})', year_of_study=SEMESTER_YEAR_MAP[number],
                 active=True, demo_term='current' if number % 2 else 'upcoming')
    for division in ('A', 'B'):
        data.add('divisions', division, code=division, batches=['B1', 'B2'], active=True)
    for i, title in enumerate(DESIGNATIONS, 1):
        data.add('designations', title, name=title, active=True, order=i)


def _accounts(data: Dataset, faculty_profiles: list[dict]):
    faculty_count = 18 if data.profile == 'full' else 6
    for role, name in [('admin', 'Aditi Vartak'), ('hod', 'Sameer Saraf')]:
        username = f'demo_{role}'
        data.add('users', username, username=username, role=role, full_name=name,
                 email=f'{username}@example.com', email_lower=f'{username}@example.com',
                 designation='Demonstration ' + role.upper(), department=DEPARTMENT_NAME,
                 active=True, status='active', email_verified=False, created_at=STAMP)
    faculty = []
    for i in range(faculty_count):
        base = faculty_profiles[i % len(faculty_profiles)]
        name = base['full_name'] if i < len(faculty_profiles) else (
            'Pradnya Damle', 'Nikhil Borkar', 'Nandini Soman', 'Devendra Puranik',
            'Rashmi Nerkar', 'Omkar Rane',
        )[i - len(faculty_profiles)]
        fid = f'AT{i + 1:06}'
        status = 'pending_activation' if i == faculty_count - 1 else 'active'
        faculty.append(data.add('users', fid, username=fid, faculty_id=fid, employee_id=fid, role='faculty',
                                full_name=name, email=f'{fid.lower()}@example.com', email_lower=f'{fid.lower()}@example.com',
                                phone=f'+910000010{i + 1:03}', department=DEPARTMENT_NAME,
                                designation=DESIGNATIONS[min(i // 3, 2)], qualifications=base['qualification'],
                                specialization=base['specialization'], research_interests=base['specialization'],
                                experience_years=5 + i % 14, bio='Demo faculty profile for advising and teaching workflows.',
                                allocation_scoped=True, status=status, active=status == 'active',
                                email_verified=False, created_at=STAMP))

    first = ('Aarohi', 'Advait', 'Anushka', 'Dev', 'Ira', 'Ishaan', 'Janhavi', 'Kabir', 'Kavya',
             'Manas', 'Mihika', 'Neel', 'Ojas', 'Pari', 'Reva', 'Rishabh', 'Saee', 'Ved')
    last = ('Desai', 'Pande', 'Nagarkar', 'Nemade', 'Raut', 'Wagh', 'Sane', 'Gajbhiye', 'Thakre',
            'Modak', 'Jain', 'Tiwari', 'Belde', 'Gurte', 'Chitale', 'Somani', 'Phadke', 'Bapat',
            'Hingne', 'Bhandari')
    cohorts = defaultdict(list)
    numbers = ACTIVE_REG_SEMESTERS if data.profile == 'full' else (3, 5, 7)
    count = 30 if data.profile == 'full' else 5
    for number in numbers:
        for div_index, div in enumerate(('A', 'B')):
            for index in range(count):
                serial = (number - 3) * 60 + div_index * 30 + index
                enrollment = f'TBCS26{serial + 1:03}'
                sid = f'DEMO-STU-{enrollment}'
                name = f'{first[serial % len(first)]} {last[serial // len(first)]}'
                mail = f'{enrollment.lower()}@example.com'
                status = {3: 'pending_activation', 4: 'pending_approval', 5: 'suspended',
                          6: 'pending_verification'}.get(index % 30, 'active')
                academic_status = ('backlog' if index % 13 == 12 else 'detained' if index == 29 else 'active')
                group = {'department': DEPARTMENT_NAME, 'semester_num': number, 'academic_year': term_session(number),
                         'division': div, 'batch': 'B1' if index % 2 == 0 else 'B2'}
                cohort = 'current' if number % 2 else 'historical'
                user = data.add('users', enrollment, username=enrollment, role='student', full_name=name,
                                student_id=sid, enrollment_number=enrollment, roll_number=f'{index + 1:02}',
                                email=mail, email_lower=mail, semester=semester_name(number), **group,
                                phone=f'+9100000{serial + 1:05}', status=status, active=status == 'active',
                                email_verified=False, academic_status=academic_status, cohort_status=cohort,
                                skills=[('Python', 'SQL', 'Java', 'Git', 'Accessibility')[serial % 5], 'Team projects'],
                                bio='Demo student profile for coursework, laboratory practice and group projects.',
                                created_at=STAMP)
                cohorts[number, div].append(user)
                data.add('student_master', enrollment, **group, student_id=sid, enrollment_number=enrollment,
                         full_name=name, registered_email=mail, registered_email_lower=mail, roll_number=user['roll_number'],
                         current_semester=user['semester'], year_of_study=SEMESTER_YEAR_MAP[number],
                         academic_status=academic_status, cohort_status=cohort, account_status=status,
                         claimed_username=enrollment, created_by='demo_admin', created_at=STAMP, updated_at=STAMP)
                if number > 3:
                    previous = number - 1
                    data.add('semester_history', sid, student_id=sid, enrollment_number=enrollment,
                             semester_num=previous, semester=semester_name(previous), academic_year=ARCHIVE_SESSION,
                             division=div, batch=group['batch'], academic_status='active',
                             action_taken='promote' if academic_status == 'active' else academic_status,
                             recorded_by='demo_hod', recorded_at=STAMP - timedelta(days=145))
    return faculty, cohorts


def _schedule(data: Dataset, faculty: list[dict], cohorts: dict):
    slots_by_group = defaultdict(list)
    used_faculty = set()
    faculty_count = len(faculty) - 1  # Pending faculty has no assigned teaching.
    group_sizes = Counter(number for number, _ in cohorts)
    for number in group_sizes:
        for i, name in enumerate(CATALOG[number]):
            data.add('subjects', f'{number}:{i}', code=f'DC{number}{i + 1:02}', name=name,
                     semester=semester_name(number), semester_num=number,
                     credits=3 if i < 4 else 1 if i < 7 else 4,
                     component=('theory', 'theory', 'theory', 'elective', 'practical', 'practical', 'tutorial', 'project')[i],
                     curriculum_status='illustrative_demo', faculty_username=faculty[(number * 8 + i) % faculty_count]['username'],
                     created_by='demo_admin', created_at=STAMP)

    for group_idx, (number, division) in enumerate(cohorts):
        ay = term_session(number)
        for i, subject in enumerate(row for row in data.rows['subjects'] if row['semester_num'] == number):
            code = subject['code']
            teacher = faculty[(group_idx * 8 + i) % faculty_count]
            instructor = teacher['username']
            kind = 'Practical' if i in (4, 5) else 'Tutorial' if i == 6 else 'Theory'
            batch = f'B{i - 3}' if kind == 'Practical' else ''
            key = f'{number}:{division}:{code}'
            scope = {'academic_year': ay, 'semester': semester_name(number), 'semester_num': number,
                     'department': DEPARTMENT_NAME, 'division': division, 'batch': batch}
            data.add('faculty_allocations', key, **scope, subject_code=code, faculty_username=instructor,
                     faculty_name=teacher['full_name'], teaching_type=kind, student_group=batch,
                     status='active' if number % 2 else 'completed',
                     effective_from='2026-08-03' if number % 2 else '2026-01-05',
                     effective_to='' if number % 2 else '2026-04-18',
                     assigned_by='demo_hod', import_ref=f'{data.batch}-allocation', created_at=STAMP)
            day = DAYS[i % len(DAYS)]
            occupied = {(slot['day'], slot['start_time']) for slot in slots_by_group[number, division]}
            start, end = next(
                (start, end) for start, end in TIMES
                if (day, start) not in occupied and (ay, day, start, instructor) not in used_faculty
            )
            used_faculty.add((ay, day, start, instructor))
            slot_type = 'Practical' if kind == 'Practical' else 'Tutorial' if kind == 'Tutorial' else 'Seminar' if i == 7 else 'Lecture'
            slots_by_group[number, division].append(data.add(
                'timetable', key, **scope, subject_code=code, faculty_username=instructor,
                day=day, start_time=start, end_time=end, slot_type=slot_type,
                room=f'{"Lab" if kind == "Practical" else "Room"} {number}{division}',
                term_status='current' if number % 2 else 'historical', created_by='demo_hod', created_at=STAMP,
            ))
        slots = slots_by_group[number, division]
        for kind, batch, slot in [('class', '', slots[0]), ('batch', 'B1', slots[4]), ('batch', 'B2', slots[5])]:
            data.add('class_coordinators', f'{number}:{division}:{kind}:{batch}',
                     department=DEPARTMENT_NAME, academic_year=ay, semester=semester_name(number),
                     semester_num=number, division=division, batch=batch, coordinator_type=kind,
                     faculty_username=slot['faculty_username'], active=bool(number % 2),
                     assigned_by='demo_hod', created_at=STAMP)
    return slots_by_group


def _academic_records(data: Dataset, cohorts: dict, schedule: dict, rng: Random) -> None:
    full = data.profile == 'full'
    subject_by_code = {subject['code']: subject for subject in data.rows['subjects']}
    for (number, division), students in cohorts.items():
        scope = {'semester': semester_name(number), 'semester_num': number, 'division': division,
                 'academic_year': term_session(number)}
        slots = schedule[number, division]
        end_date = AS_OF - timedelta(days=1) if number % 2 else date(2026, 4, 18)
        days = [end_date - timedelta(days=i) for i in range(60) if (end_date - timedelta(days=i)).weekday() < 6]
        days = days[:45 if full else 12]
        for student in students:
            ident = student['username']
            allowed = [slot for slot in slots if not slot['batch'] or slot['batch'] == student['batch']]
            for slot in allowed:
                data.add('student_enrollments', f'{ident}:{slot["subject_code"]}', **scope,
                         student_id=student['student_id'], subject_code=slot['subject_code'], batch=student['batch'],
                         status='active' if number % 2 else 'completed', created_at=STAMP)
            rate = (0.96, 0.88, 0.77, 0.61)[(int(student['roll_number']) // 4) % 4]
            for day in days:
                for slot in allowed:
                    if slot['day'] != DAYS[day.weekday()]:
                        continue
                    sample = rng.random()
                    status = 'present' if sample < rate else 'leave' if sample < rate + 0.035 else 'absent'
                    data.add('attendance', f'{ident}:{slot["subject_code"]}:{day}', **scope,
                             student=ident, subject_code=slot['subject_code'], date=day.isoformat(), status=status,
                             batch=student['batch'], marked_by=slot['faculty_username'],
                             remarks='Demo attendance from weekly timetable', created_at=STAMP, updated_at=STAMP)

            result_slots = [*allowed[:3], next(slot for slot in allowed if slot['slot_type'] == 'Practical')]
            if full and int(student['roll_number']) <= 5:
                result_slots.append(allowed[-1])
            for offset, slot in enumerate(result_slots):
                exam = 'Practical' if slot['slot_type'] == 'Practical' else ('Mid-Sem', 'End-Sem', 'Internal', 'Internal', 'End-Sem')[offset]
                maximum = 30 if offset in (0, 2) else 50
                percentage = rng.randint(30 if student['academic_status'] == 'backlog' else 43, 98)
                obtained = round(maximum * percentage / 100, 1)
                pct = round(obtained / maximum * 100, 1)
                data.add('results', f'{ident}:{slot["subject_code"]}:{exam}', **scope, student=ident,
                         subject_code=slot['subject_code'], exam_type=exam, marks_obtained=obtained,
                         max_marks=maximum, percentage=pct, grade=grade(pct), passed=pct >= 40,
                         published=offset != 2, owner=slot['faculty_username'], created_at=STAMP, updated_at=STAMP)

        task_slots = [*slots[:3], slots[4], slots[5], slots[-1]] if full else [slots[0], slots[4], slots[-1]]
        for i, slot in enumerate(task_slots):
            key = f'{number}:{division}:{i}'
            subject = subject_by_code[slot['subject_code']]['name']
            draft = i == len(task_slots) - 1 and full
            due = end_date - timedelta(days=12 - i * 3) if not number % 2 else AS_OF + timedelta(days=-20 + i * 6)
            assigned_at = datetime.combine(due - timedelta(days=14), time(10), timezone.utc)
            task = data.add('assignments', key, **scope, batch=slot['batch'], subject_code=slot['subject_code'],
                            title=f'Demo {subject} — Division {division}',
                            instructions=f'For {subject}, submit a short implementation or analysis with a worked example and reflection.',
                            due_date=due.isoformat(), max_marks=25, faculty_username=slot['faculty_username'],
                            status='draft' if draft else 'published', published=not draft, created_at=assigned_at)
            if draft:
                continue
            eligible = [s for s in students if not slot['batch'] or slot['batch'] == s['batch']]
            for j, student in enumerate(eligible):
                if (j + i) % 8 == 7:
                    continue  # No row is the existing application's pending-submission representation.
                submitted = min(AS_OF, due + timedelta(days=1 if j % 6 == 5 else -2))
                graded = j % 3 != 2 and submitted < AS_OF
                data.add('assignment_submissions', f'{key}:{student["username"]}', assignment_id=str(task['_id']),
                         student=student['username'], submission_url='',
                         notes='Demo submission includes tested examples and a short implementation summary.',
                         is_late=submitted > due, status='graded' if graded else 'submitted',
                         marks=rng.randint(13, 25) if graded else None,
                         feedback=('Discuss the trade-offs and include an edge case.' if j % 5 == 0 else
                                   'Clear reasoning and correct test coverage.') if graded else '',
                         graded_by=slot['faculty_username'] if graded else '',
                         graded_at=datetime.combine(submitted + timedelta(days=1), time(14), timezone.utc) if graded else None,
                         submitted_at=datetime.combine(submitted, time(11), timezone.utc))


def _public_content(data: Dataset, faculty: list[dict], cohorts: dict, schedule: dict, publish: bool) -> None:
    full = data.profile == 'full'
    entries = []

    def add(category, title, body, **fields):
        entries.append({'category': category, 'title': f'Demo {title}', 'body': body, **fields})

    for instructor in faculty:
        add('Faculty', instructor['full_name'],
            f"Designation: {instructor['designation']}\nHigher Education: {instructor['qualifications']}\n"
            f"Email: {instructor['email']}\nSpecialization: {instructor['specialization']}\nBio: Fictional teaching profile.")

    topics = ('Accessibility Review', 'Open Data Workshop', 'Systems Design Clinic', 'Algorithms Practice',
              'Code Review Lab', 'Prototype Showcase', 'Research Reading Group', 'Career Skills Session',
              'Database Design Studio', 'Mobile App Testing', 'Network Design Lab', 'Energy Monitoring',
              'Software Quality Clinic', 'Peer Mentoring', 'Project Planning Lab', 'Data Visualization',
              'Cloud Cost Workshop', 'Web Usability Study', 'Robotics Demonstration', 'Research Poster Session')
    for i in range(20 if full else 4):
        event_date = AS_OF + timedelta(days=(i - 8) * 4)
        add('Events', topics[i], f'Date: {event_date.isoformat()}\nLocation: Demo Seminar Room {i % 3 + 1}\n'
            f'Overview: A synthetic department event about {topics[i].lower()}.', event_date=event_date.isoformat())
        add('Achievements', f'{topics[i]} Milestone', f'Fictional cohort milestone from {event_date.isoformat()}.')
    for i in range(12 if full else 3):
        add('Research', topics[i], f'Area: {topics[i]}\nSummary: Illustrative undergraduate research activity and methods discussion.')
    for i in range(25 if full else 5):
        add('Notices', f'{topics[i % 20]} Update {i + 1:02}', 'Review the demo portal for assignment, calendar and laboratory updates.')

    project_topics = (
        ('Lab Seat Availability', 'React, FastAPI, MongoDB', 'Track available lab workstations from reservations.'),
        ('Classroom Accessibility Map', 'TypeScript, OpenStreetMap', 'Map ramps, lift access and accessible entrances.'),
        ('Water Use Dashboard', 'ESP32, Python, MQTT', 'Collect tank readings and display daily usage trends.'),
        ('Study Group Planner', 'React, Python', 'Find compatible peer study times and maintain an agenda.'),
        ('Receipt Classifier', 'Python, scikit-learn', 'Categorize sample receipts and review uncertain predictions.'),
        ('Library Queue Assistant', 'TypeScript, MongoDB', 'Estimate queue lengths from synthetic arrival histories.'),
        ('Workshop Check-in', 'React, FastAPI', 'Create a local sign-in and capacity tracker for campus workshops.'),
        ('Energy Trend Explorer', 'Python, Pandas', 'Flag unusual readings in a simulated electricity dataset.'),
    )
    for group_index, ((number, division), students) in enumerate(cohorts.items()):
        for project_index in range(2 if full else 1):
            title, tools, abstract = project_topics[(group_index * 2 + project_index) % len(project_topics)]
            members = students[project_index * 4:project_index * 4 + 4]
            guide = schedule[number, division][-1]['faculty_username']
            team = ', '.join(student['full_name'] for student in members)
            project_title = f'{title} · S{number}{division}'
            for student in members:
                student.setdefault('project_participation', []).append(f'Demo {project_title}')
            add('Projects', project_title,
                f'Abstract: {abstract}\nTechnology: {tools}\nTeam: {team}\nGuide: {guide}\n'
                f'Academic Year: {term_session(number)}\nStatus: {"In progress" if number % 2 else "Completed"}\n'
                'Outcomes: Demo prototype and a short evaluation against the requirements.',
                team_usernames=[student['username'] for student in members], faculty_guide=guide)

    visuals = ('gallery-hackathon', 'gallery-orientation', 'gallery-research')
    for i in range(30 if full else 6):
        add('Gallery', f'Illustration {i + 1:02} · {topics[i % 20]}',
            f'Image: /showcase/{visuals[i % len(visuals)]}.svg\nCaption: Synthetic illustration, not a photograph of an actual event.')
    for i in range(60 if full else 8):
        add('Placements', f'Practice Interview Record {i + 1:02}',
            'Company: Fictional employer\nAcademic Year: 2026-27\nSummary: Practice placement record with no salary or offer claim.')
    for i in range(20 if full else 4):
        add('Downloads', f'{topics[i]} Worksheet', f'Type: Demo Worksheet\nPDF: {RUBRIC}\nPDF Label: Sample lab rubric')
    for i, lab in enumerate(('Programming Lab', 'Systems Lab', 'Data Lab', 'Networks Lab', 'IoT Studio', 'Software Studio')):
        if full or i < 3:
            add('Infrastructure', lab, 'Illustrative computing facility record for testing the infrastructure layout.')
    for i, subject in enumerate(data.rows['subjects']):
        if not full and i >= 12:
            break
        count = 2 if full and i < 12 else 1
        for resource in range(count):
            label = 'Lab Rubric' if resource == 0 else 'Revision Guide'
            add('Downloads', f'{subject["name"]} {label}',
                f'Type: Study Material\nSemester: {subject["semester"]}\nPDF: {RUBRIC}\nPDF Label: Sample lab rubric',
                subject_code=subject['code'], semester=subject['semester'], divisions=['A', 'B'])
    for index, entry in enumerate(entries, 1):
        cid = 262700000 + index
        row = data.add('content', str(cid), id=cid, **entry, published=publish,
                       created_at=STAMP, updated_at=STAMP, updated_by='demo_admin')
        data.add('content_revisions', str(cid), content_id=cid, revision=1, title=row['title'], body=row['body'],
                 category=row['category'], published=row['published'], action='demo_seed',
                 edited_by='demo_admin', created_at=STAMP)


def _communication(data: Dataset, cohorts: dict) -> None:
    full = data.profile == 'full'
    students = [student for group in cohorts.values() for student in group]
    events = [record for record in data.rows['content'] if record['category'] == 'Events']
    tasks = [row for row in data.rows['assignments'] if row['published']]
    for i in range(150 if full else 24):
        task = tasks[i % len(tasks)]
        event = events[i % len(events)]
        role = ('student', 'faculty', 'hod', 'admin', 'all')[i % 5]
        topic = ('Assignment deadline', 'Timetable review', 'Moderation reminder', 'Demo account review', 'Workshop registration')[i % 5]
        data.add('notifications', str(i), title=f'Demo {topic} {i + 1:03}',
                 message=f'{task["title"]} is due {task["due_date"]}. The event board includes {event["title"]}.',
                 target_role=role, priority='important' if i % 5 == 0 else 'info', read_by=[],
                 created_by='demo_hod', created_at=STAMP - timedelta(hours=i),
                 assignment_id=str(task['_id']), event_id=event['id'])
    for i in range(40 if full else 6):
        student = students[i % len(students)]
        data.add('feedback', str(i), username=student['username'], role='student',
                 category=('Academic', 'Laboratory', 'Event', 'Portal')[i % 4], subject=f'Demo Feedback {i + 1:02}',
                 message='Please add a worked example and a clearer rubric to the next laboratory activity.',
                 rating=3 + i % 3, status='reviewed' if i % 4 == 0 else 'open', created_at=STAMP)
    for i in range(15 if full else 4):
        data.add('enquiries', str(i), name=f'Demo Visitor {i + 1}', email=f'visitor{i + 1:02}@example.com',
                 topic=('Curriculum', 'Laboratory Facilities', 'Workshop Registration')[i % 3],
                 message='Synthetic enquiry for testing the department response workflow.',
                 status=('open', 'in_review', 'resolved')[i % 3], response_note='', created_at=STAMP, updated_at=STAMP)
    for i in range(60 if full else 8):
        student = students[i % len(students)]
        event = events[i % len(events)]
        data.add('event_registrations', f'{event["id"]}:{student["username"]}', event_id=event['id'],
                 username=student['username'], created=STAMP - timedelta(days=i % 4))
    for i, key in enumerate(('student', 'faculty', 'allocation')):
        collection = ('student_master', 'users', 'faculty_allocations')[i]
        count = len(students) if key == 'student' else sum(row.get('role') == 'faculty' for row in data.rows['users']) if key == 'faculty' else len(data.rows[collection])
        data.add('import_batches', key, import_ref=f'{data.batch}-{key}', import_type=key,
                 department=DEPARTMENT_NAME, academic_year=SESSION, filename=f'Demo_{key}.xlsx',
                 successful=count, attempted=count, rejected=0, skipped=0, status='completed',
                 created_by='demo_admin', created_at=STAMP)
        data.add('audit_logs', key, actor='demo_admin', role='admin', action=f'demo.import.{key}',
                 target=f'{data.batch}-{key}', details=f'{count} synthetic records.', created_at=STAMP)
    for i, user in enumerate(data.rows['users']):
        data.add('user_preferences', user['username'], username=user['username'],
                 mode=('system', 'light', 'dark')[i % 3], updated_at=STAMP)


def build_dataset(profile: str, faculty_profiles: list[dict], *, publish: bool = False) -> Dataset:
    data = Dataset(profile)
    _configure(data)
    faculty, cohorts = _accounts(data, faculty_profiles)
    schedule = _schedule(data, faculty, cohorts)
    _academic_records(data, cohorts, schedule, Random(DEMO_SEED))
    _public_content(data, faculty, cohorts, schedule, publish)
    _communication(data, cohorts)
    return data


def validate_dataset(data: Dataset) -> None:
    rows = data.rows
    schemas = {'subjects': SubjectCreate, 'timetable': TimetableSlotCreate, 'attendance': AttendanceEntry,
               'assignments': AssignmentCreate, 'assignment_submissions': SubmissionCreate,
               'results': ExamResultCreate, 'content': EntrySchema, 'feedback': FeedbackCreate,
               'enquiries': EnquiryCreate, 'notifications': NotificationCreate}
    for collection, records in rows.items():
        if len({record['_id'] for record in records}) != len(records):
            raise ValueError(f'Duplicate records in {collection}.')
        for record in records:
            if collection in schemas:
                schemas[collection].model_validate(record)
    users = {user['username']: user for user in rows['users']}
    students = {key: user for key, user in users.items() if user['role'] == 'student'}
    faculty = {key for key, user in users.items() if user['role'] == 'faculty'}
    if len(users) != len(rows['users']) or len(students) != (360 if data.profile == 'full' else 30):
        raise ValueError('Invalid or duplicated demo users.')
    if not all(fullmatch(r'AT[0-9]{6}', value) for value in faculty):
        raise ValueError('Invalid faculty ID.')
    if len({(x['semester'], x['division'], x['roll_number']) for x in students.values()}) != len(students):
        raise ValueError('Duplicate cohort roll number.')
    if not all(x['semester_num'] in ACTIVE_REG_SEMESTERS and x['division'] in {'A', 'B'} and x['batch'] in {'B1', 'B2'}
               and x['academic_year'] == term_session(x['semester_num']) for x in students.values()):
        raise ValueError('Invalid academic cohort.')
    subjects = {row['code'] for row in rows['subjects']}
    master = {row['student_id'] for row in rows['student_master']}
    if master != {user['student_id'] for user in students.values()}:
        raise ValueError('Student master relationships do not match accounts.')
    if any(record['student_id'] not in master or record.get('subject_code', '') not in subjects
           for record in rows['student_enrollments']) or any(record['student_id'] not in master for record in rows['semester_history']):
        raise ValueError('Orphaned enrollment or academic history.')
    allocations = {(r['semester'], r['division'], r['subject_code'], r['faculty_username'], r['batch'])
                   for r in rows['faculty_allocations']}
    if len(allocations) != len(rows['faculty_allocations']) or any(a[2] not in subjects or a[3] not in faculty for a in allocations):
        raise ValueError('Duplicate or orphaned allocation.')
    collisions = set()
    slots = {}
    for slot in rows['timetable']:
        key = (slot['semester'], slot['division'], slot['subject_code'], slot['faculty_username'], slot['batch'])
        if key not in allocations:
            raise ValueError('Unallocated timetable slot.')
        for kind, resource in [('faculty', slot['faculty_username']), ('room', slot['room']),
                               ('cohort', (slot['semester'], slot['division']))]:
            booked = (slot['academic_year'], slot['day'], slot['start_time'], kind, resource)
            if booked in collisions:
                raise ValueError(f'Timetable conflict for {kind}.')
            collisions.add(booked)
        if slot['start_time'] < '13:50' and slot['end_time'] > '13:00':
            raise ValueError('Timetable overlaps lunch.')
        slots[slot['semester'], slot['division'], slot['subject_code']] = slot
    for item in rows['attendance']:
        student = students[item['student']]
        day = date.fromisoformat(item['date'])
        slot = slots[student['semester'], student['division'], item['subject_code']]
        if day > AS_OF or day.weekday() == 6 or DAYS[day.weekday()] != slot['day']:
            raise ValueError('Attendance outside the timetable.')
        if slot['faculty_username'] != item['marked_by']:
            raise ValueError('Attendance marked by an unassigned lecturer.')
        if slot['batch'] and slot['batch'] != student['batch']:
            raise ValueError('Attendance outside a practical batch.')
    assignments = {str(row['_id']): row for row in rows['assignments']}
    for submission in rows['assignment_submissions']:
        task = assignments[submission['assignment_id']]
        student = students[submission['student']]
        if not task['published'] or task['semester'] != student['semester'] or task['division'] != student['division']:
            raise ValueError('Submission outside the assignment cohort.')
        if task['batch'] and task['batch'] != student['batch']:
            raise ValueError('Submission outside a practical batch.')
        if submission['submitted_at'] < task['created_at'] or submission['submitted_at'].date() > AS_OF:
            raise ValueError('Submission timestamp is outside the assignment window.')
    for result in rows['results']:
        student = students[result['student']]
        slot = slots[student['semester'], student['division'], result['subject_code']]
        if result['owner'] != slot['faculty_username'] or result['grade'] != grade(result['percentage']):
            raise ValueError('Result has invalid ownership or grade.')
    for item in rows['content']:
        for path in findall(r'(?m)^(?:Image|PDF): (/[^\s]+)', item['body']):
            if not (SOURCE_ASSETS / path.lstrip('/')).is_file():
                raise ValueError(f'Missing local demo resource {path}.')
