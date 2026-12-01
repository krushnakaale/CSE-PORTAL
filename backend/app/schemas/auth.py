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
    trust_device: bool = False


class ReauthRequest(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    totp_code: str = Field(default='', max_length=20)


class DeviceOtpVerifyRequest(BaseModel):
    otp: str = Field(min_length=4, max_length=12)
    trust_device: Optional[bool] = None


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
    google_scholar: str = Field(default='', max_length=250)

    @field_validator('github', 'linkedin', 'portfolio', 'orcid', 'google_scholar')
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
    skills: list[str] = Field(default_factory=list, max_length=30)
    qualifications: str = Field(default='', max_length=400)
    teaching_experience: str = Field(default='', max_length=200)
    specializations: str = Field(default='', max_length=400)
    research_interests: str = Field(default='', max_length=500)
    publications_summary: str = Field(default='', max_length=1500)
    certifications: str = Field(default='', max_length=800)
    professional_achievements: str = Field(default='', max_length=800)

    @field_validator('skills')
    @classmethod
    def clean_skills(cls, values: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for item in values[:30]:
            s = str(item or '').strip()[:40]
            if s and s.lower() not in seen:
                seen.add(s.lower())
                cleaned.append(s)
        return cleaned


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
    status: Optional[Literal['pending_verification', 'pending_approval', 'active', 'suspended', 'deactivated', 'rejected']] = None
    reason: str = Field(default='', max_length=300)


class StudentSignupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    enrollment_number: str = Field(min_length=3, max_length=50)
    registered_email: str = Field(min_length=5, max_length=150)
    academic_year: str = Field(min_length=4, max_length=30)
    semester: str = Field(min_length=1, max_length=30)
    division: str = Field(min_length=1, max_length=20)
    batch: str = Field(default='', max_length=20)
    username: str = Field(min_length=3, max_length=60, pattern=r'^[a-zA-Z0-9_.-]+$')
    password: str = Field(min_length=12, max_length=256)
    confirm_password: str = Field(min_length=12, max_length=256)


class ForgotPasswordRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=150)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)
    confirm_password: str = Field(min_length=12, max_length=256)


class VerifyOtpOrTokenRequest(BaseModel):
    token: str = Field(default='', max_length=256)
    email: str = Field(default='', max_length=150)
    otp: str = Field(default='', max_length=12)


class ResendOtpRequest(BaseModel):
    email: str = Field(min_length=5, max_length=150)
    purpose: Literal['signup_verify', 'email_change'] = 'signup_verify'


class MfaChallengeVerifyRequest(BaseModel):
    code: str = Field(min_length=6, max_length=20)
    trust_device: Optional[bool] = None


class MfaDisableOrRegenRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    code: str = Field(default='', max_length=20)


class InviteCreateRequest(BaseModel):
    role: Literal['hod', 'faculty', 'admin']
    email: str = Field(min_length=5, max_length=150)
    full_name: str = Field(default='', max_length=120)
    department: str = Field(default='Computer Science & Engineering', max_length=100)
    designation: str = Field(default='', max_length=100)
    employee_id: str = Field(default='', max_length=50)
    expires_hours: int = Field(default=48, ge=1, le=168)


class InviteAcceptRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)
    username: str = Field(min_length=3, max_length=60, pattern=r'^[a-zA-Z0-9_.-]+$')
    full_name: str = Field(default='', max_length=120)
    password: str = Field(min_length=12, max_length=256)
    confirm_password: str = Field(min_length=12, max_length=256)


class EmailChangeInitiateRequest(BaseModel):
    new_email: str = Field(min_length=5, max_length=150)
    current_password: str = Field(min_length=1, max_length=256)


class EmailChangeConfirmRequest(BaseModel):
    otp: str = Field(min_length=4, max_length=12)


class AccountActivationOtpRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=120)


class AccountActivationCompleteRequest(BaseModel):
    identifier: str = Field(min_length=2, max_length=120)
    otp: str = Field(min_length=4, max_length=12)
    new_password: str = Field(min_length=12, max_length=256)
    confirm_password: str = Field(min_length=12, max_length=256)
    trust_device: bool = False


class NameCorrectionRequest(BaseModel):
    requested_name: str = Field(min_length=2, max_length=120)
    reason: str = Field(default='', max_length=400)
