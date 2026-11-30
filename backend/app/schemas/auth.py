from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


def _validate_http_url(v: str) -> str:
    s = v.strip()
    if not s:
        return ''
    if not (s.startswith('https://') or s.startswith('http://')):
        raise ValueError('Social links must start with https:// or http://')
    return s


class Credentials(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=256)


class ReauthRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)
    revoke_other_sessions: bool = True


class UserPreferencesUpdate(BaseModel):
    theme: str = Field(min_length=1, max_length=50)
    mode: Literal['light', 'dark', 'system']


class NotificationPreferencesSchema(BaseModel):
    email_alerts: bool = True
    academic_updates: bool = True
    event_reminders: bool = True
    notice_digest: bool = True


class SocialLinksSchema(BaseModel):
    github: str = Field(default='', max_length=250)
    linkedin: str = Field(default='', max_length=250)
    portfolio: str = Field(default='', max_length=250)
    orcid: str = Field(default='', max_length=250)

    @field_validator('github', 'linkedin', 'portfolio', 'orcid')
    @classmethod
    def check_urls(cls, v: str) -> str:
        return _validate_http_url(v)


class UserSelfProfileUpdate(BaseModel):
    """Strictly personal fields editable by the authenticated account owner."""
    model_config = ConfigDict(extra='forbid')

    full_name: str = Field(default='', max_length=120)
    phone: str = Field(default='', max_length=40)
    alternate_email: str = Field(default='', max_length=150)
    bio: str = Field(default='', max_length=1000)
    office_location: str = Field(default='', max_length=120)
    social_links: SocialLinksSchema = Field(default_factory=SocialLinksSchema)
    notification_prefs: Optional[NotificationPreferencesSchema] = None


class AdminUserCreate(BaseModel):
    username: str = Field(min_length=2, max_length=100)
    role: Literal['admin', 'hod', 'faculty', 'student']
    password: str = Field(min_length=12, max_length=256)
    full_name: str = Field(default='', max_length=120)
    email: str = Field(default='', max_length=150)
    semester: str = Field(default='', max_length=40)
    designation: str = Field(default='', max_length=100)
    enrollment_number: str = Field(default='', max_length=50)
    roll_number: str = Field(default='', max_length=40)
    employee_id: str = Field(default='', max_length=50)
    division: str = Field(default='', max_length=20)
    academic_year: str = Field(default='', max_length=30)
    department: str = Field(default='Computer Science & Engineering', max_length=100)


class AdminUserUpdate(BaseModel):
    """Institutional & profile fields managed strictly by Administrators."""
    role: Optional[Literal['admin', 'hod', 'faculty', 'student']] = None
    full_name: Optional[str] = Field(default=None, max_length=120)
    email: Optional[str] = Field(default=None, max_length=150)
    alternate_email: Optional[str] = Field(default=None, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=40)
    bio: Optional[str] = Field(default=None, max_length=1000)
    office_location: Optional[str] = Field(default=None, max_length=120)
    semester: Optional[str] = Field(default=None, max_length=40)
    designation: Optional[str] = Field(default=None, max_length=100)
    enrollment_number: Optional[str] = Field(default=None, max_length=50)
    roll_number: Optional[str] = Field(default=None, max_length=40)
    employee_id: Optional[str] = Field(default=None, max_length=50)
    division: Optional[str] = Field(default=None, max_length=20)
    academic_year: Optional[str] = Field(default=None, max_length=30)
    department: Optional[str] = Field(default=None, max_length=100)


class AdminPasswordReset(BaseModel):
    password: str = Field(min_length=12, max_length=256)


class UserStatusUpdate(BaseModel):
    active: bool
