from typing import Literal, Optional
from pydantic import BaseModel, Field


class EntrySchema(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=20000)
    category: str = Field(min_length=1, max_length=50)
    published: bool = False


class AcademicRecordSchema(BaseModel):
    kind: Literal['attendance', 'timetable', 'assignments', 'results']
    title: str = Field(min_length=1, max_length=200)
    details: str = Field(min_length=1, max_length=5000)
    student: str = Field(default='', max_length=100)


class SubjectCreate(BaseModel):
    code: str = Field(min_length=2, max_length=20)
    name: str = Field(min_length=2, max_length=140)
    semester: str = Field(min_length=1, max_length=30)
    credits: int = Field(default=4, ge=1, le=10)
    faculty_username: str = Field(default='', max_length=100)


class AttendanceEntry(BaseModel):
    student: str = Field(min_length=1, max_length=100)
    status: Literal['present', 'absent', 'leave']


class AttendanceBatchRequest(BaseModel):
    subject_code: str = Field(min_length=2, max_length=20)
    date: str = Field(pattern=r'^\d{4}-\d{2}-\d{2}$')
    records: list[AttendanceEntry] = Field(min_length=1, max_length=200)
    remarks: str = Field(default='', max_length=300)


class TimetableSlotCreate(BaseModel):
    semester: str = Field(min_length=1, max_length=30)
    day: Literal['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    start_time: str = Field(pattern=r'^\d{2}:\d{2}$')
    end_time: str = Field(pattern=r'^\d{2}:\d{2}$')
    subject_code: str = Field(min_length=2, max_length=20)
    faculty_username: str = Field(min_length=2, max_length=100)
    room: str = Field(min_length=1, max_length=40)
    slot_type: Literal['Lecture', 'Practical', 'Tutorial', 'Seminar'] = 'Lecture'


class AssignmentCreate(BaseModel):
    subject_code: str = Field(min_length=2, max_length=20)
    title: str = Field(min_length=2, max_length=200)
    instructions: str = Field(min_length=2, max_length=5000)
    due_date: str = Field(pattern=r'^\d{4}-\d{2}-\d{2}$')
    max_marks: int = Field(default=20, ge=1, le=200)


class SubmissionCreate(BaseModel):
    submission_url: str = Field(default='', max_length=500)
    notes: str = Field(min_length=2, max_length=3000)


class SubmissionGrade(BaseModel):
    marks: int = Field(ge=0, le=200)
    feedback: str = Field(default='', max_length=1000)


class ExamResultCreate(BaseModel):
    student: str = Field(min_length=2, max_length=100)
    semester: str = Field(min_length=1, max_length=30)
    subject_code: str = Field(min_length=2, max_length=20)
    exam_type: Literal['Mid-Sem', 'End-Sem', 'Practical', 'Internal'] = 'End-Sem'
    marks_obtained: float = Field(ge=0, le=500)
    max_marks: float = Field(gt=0, le=500)
    published: bool = False


class EnquiryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=150)
    topic: str = Field(min_length=2, max_length=80)
    message: str = Field(min_length=10, max_length=3000)


class EnquiryUpdate(BaseModel):
    status: Literal['open', 'in_review', 'resolved']
    response_note: str = Field(default='', max_length=1000)


class FeedbackCreate(BaseModel):
    category: Literal['Academic', 'Laboratory', 'Event', 'Portal', 'General']
    subject: str = Field(min_length=3, max_length=150)
    message: str = Field(min_length=10, max_length=2000)
    rating: int = Field(default=5, ge=1, le=5)


class FeedbackReply(BaseModel):
    status: Literal['open', 'reviewed', 'resolved']
    reply: str = Field(min_length=2, max_length=1000)


class NotificationCreate(BaseModel):
    title: str = Field(min_length=2, max_length=150)
    message: str = Field(min_length=2, max_length=1000)
    target_role: Literal['all', 'admin', 'hod', 'faculty', 'student'] = 'all'
    priority: Literal['info', 'important', 'urgent'] = 'info'


class ThemeStudioPayload(BaseModel):
    slug: str = Field(min_length=2, max_length=40, pattern=r'^[a-z0-9-]+$')
    name: str = Field(min_length=2, max_length=60)
    accent: str = Field(pattern=r'^#[0-9A-Fa-f]{6}$')
    accent_dark: Optional[str] = Field(default=None, pattern=r'^#[0-9A-Fa-f]{6}$')
    card_radius_px: int = Field(default=12, ge=4, le=24)
    button_radius_px: int = Field(default=8, ge=4, le=20)
    font_heading: Literal['Plus Jakarta Sans', 'Inter', 'System Sans'] = 'Plus Jakarta Sans'
