export type Role = 'admin' | 'hod' | 'faculty' | 'student';

export type ProfileCompletion = {
  percent: number;
  completed: number;
  total: number;
  missing: string[];
};

export type SocialLinks = {
  github: string;
  linkedin: string;
  portfolio: string;
  orcid: string;
  google_scholar?: string;
};

export type NotificationPreferences = {
  email_alerts: boolean;
  academic_updates: boolean;
  event_reminders: boolean;
  notice_digest: boolean;
};

export type CoordinatorAssignment = {
  _id?: string;
  department?: string;
  academic_year: string;
  semester: string;
  semester_num?: number;
  division: string;
  coordinator_type: 'class' | 'batch';
  batch?: string;
  faculty_username: string;
  faculty_name?: string;
};

export type User = {
  username: string;
  role: Role | string;
  status?: 'pending_activation' | 'pending_verification' | 'pending_approval' | 'active' | 'suspended' | 'deactivated' | 'rejected' | string;
  full_name?: string;
  email?: string;
  email_verified?: boolean;
  alternate_email?: string;
  phone?: string;
  bio?: string;
  profile_photo_url?: string;
  office_location?: string;
  department?: string;
  designation?: string;
  faculty_id?: string;
  employee_id?: string;
  student_id?: string;
  enrollment_number?: string;
  roll_number?: string;
  admission_year?: string;
  academic_year?: string;
  batch?: string;
  semester?: string;
  year_of_study?: string;
  division?: string;
  skills?: string[];
  qualifications?: string;
  teaching_experience?: string;
  specializations?: string;
  research_interests?: string;
  publications_summary?: string;
  certifications?: string;
  professional_achievements?: string;
  allocation_scoped?: boolean;
  allocations?: FacultyAllocation[];
  coordinators?: CoordinatorAssignment[];
  mfa_enabled?: boolean;
  mfa_required?: boolean;
  mfa_setup_recommended?: boolean;
  social_links?: SocialLinks;
  notification_prefs?: NotificationPreferences;
  active?: boolean;
  updated_at?: string;
  profile_completion?: ProfileCompletion;
  recently_reauthenticated?: boolean;
  session_mfa_verified?: boolean;
  trusted_device_active?: boolean;
  trusted_device_used?: boolean;
  trusted_device_expires_at?: string | null;
};

export type TrustedDeviceItem = {
  device_id: string;
  username?: string;
  device_name: string;
  browser: string;
  os: string;
  ip_address: string;
  last_ip_address: string;
  verification_method: string;
  verified_at: string | null;
  last_used_at: string | null;
  expires_at: string | null;
  revoked: boolean;
  revoked_at: string | null;
  revocation_reason: string;
  status: 'active' | 'expired' | 'revoked';
  is_current?: boolean;
};

export type ActiveSessionItem = {
  session_id: string;
  user_agent: string;
  device_label?: string;
  ip_address: string;
  mfa_verified?: boolean;
  created_at: string | null;
  last_activity_at?: string | null;
  expires: string | null;
  is_current: boolean;
};

export type SignupSemesterOption = {
  number: number;
  name: string;
  label: string;
  year_of_study: string;
};

export type SignupOptionsResponse = {
  academic_years: string[];
  semesters: SignupSemesterOption[];
  divisions: Array<{ code: string; batches: string[] }>;
  email_delivery_configured: boolean;
  department: string;
};

export type MfaStatusResponse = {
  mfa_enabled: boolean;
  mfa_required: boolean;
  pending_setup: boolean;
  remaining_recovery_codes: number;
};

export type StudentMasterRecord = {
  student_id: string;
  enrollment_number: string;
  roll_number: string;
  full_name: string;
  registered_email: string;
  department: string;
  admission_year: string;
  academic_year: string;
  batch: string;
  current_semester: string;
  semester_num?: number;
  year_of_study?: string;
  division: string;
  academic_status: 'active' | 'backlog' | 'detained' | 'repeat' | 'lateral_entry' | 'graduated';
  account_status?: string;
  claimed_username?: string;
};

export type FacultyAllocation = {
  _id: string;
  faculty_username: string;
  faculty_name: string;
  faculty_id?: string;
  department: string;
  academic_year: string;
  semester: string;
  semester_num?: number;
  division: string;
  subject_code: string;
  teaching_type?: 'Theory' | 'Practical' | 'Tutorial' | string;
  batch?: string;
  student_group: string;
  status?: string;
};

export type BulkOptionsResponse = {
  department: string;
  academic_years: Array<{ year: string; is_current?: boolean; active?: boolean }>;
  default_academic_year: string;
  semesters: Array<{ number: number; name: string; label?: string; active?: boolean }>;
  divisions: Array<{ code: string; batches: string[]; active?: boolean }>;
  designations: Array<{ name: string; order: number; active: boolean }>;
  subjects: Array<{ code: string; name: string; semester: string }>;
  teaching_types: string[];
};

export type BulkPreviewRow<T = Record<string, any>> = {
  row_number: number;
  status: 'valid' | 'duplicate' | 'conflict' | 'invalid';
  valid: boolean;
  errors: string[];
  data: T;
};

export type BulkPreviewResponse<T = Record<string, any>> = {
  total_rows: number;
  valid_rows: number;
  duplicate_rows: number;
  conflict_rows: number;
  invalid_rows: number;
  rows: BulkPreviewRow<T>[];
  department?: string;
  academic_year?: string;
  semester?: string;
  semester_num?: number;
  year_of_study?: string;
  filename?: string;
  file_size?: number;
};

export type BulkFacultyDirectoryItem = {
  username: string;
  faculty_id: string;
  full_name: string;
  email: string;
  phone: string;
  designation: string;
  department: string;
  status: string;
  active: boolean;
  allocation_count: number;
  allocations: FacultyAllocation[];
  workload: {
    weekly_hours: number;
    theory_hours: number;
    practical_hours: number;
    tutorial_hours: number;
    timetable_slots: number;
  };
  coordinators: CoordinatorAssignment[];
};

export type ImportBatchItem = {
  import_ref: string;
  import_type: 'student' | 'faculty' | 'allocation';
  filename: string;
  imported_by: string;
  user_role: string;
  department: string;
  academic_year: string;
  semester: string;
  total_records: number;
  successful: number;
  rejected: number;
  skipped: number;
  status: 'completed' | 'rolled_back' | string;
  created_at: string | null;
  rolled_back_at?: string | null;
  rolled_back_by?: string;
};

export type SecurityCenterOverview = {
  summary: {
    active_sessions: number;
    failed_logins_24h: number;
    pending_approvals: number;
    suspended_or_inactive: number;
  };
  mfa_stats: {
    admin_total: number;
    admin_enrolled: number;
    hod_total: number;
    hod_enrolled: number;
    faculty_enrolled: number;
    student_enrolled: number;
  };
  pending_approvals: User[];
  restricted_accounts: User[];
  auth_attempts: {
    items: Array<{
      identifier: string;
      ip_address: string;
      success: boolean;
      reason: string;
      event: string;
      created_at: string;
    }>;
    total: number;
    page: number;
    pages: number;
  };
  security_events: AuditLogItem[];
};

export type UserDirectoryResponse = {
  items: User[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  role_counts: {
    all: number;
    student: number;
    faculty: number;
    hod: number;
    admin: number;
  };
};

export type IntegrationProvider = {
  provider_id: string;
  name: string;
  category: string;
  description: string;
  env_var_name: string;
  db_override_allowed: boolean;
  supports_expiration: boolean;
  supports_connection_test: boolean;
  config_source: 'database' | 'environment' | 'unconfigured';
  masked_key: string;
  enabled: boolean;
  status: 'active' | 'disabled' | 'env_configured' | 'unconfigured' | 'expired';
  expires_at: string | null;
  note: string;
  version: number;
  has_previous_version: boolean;
  previous_masked_key: string;
  last_tested_at: string | null;
  last_test_status: 'success' | 'failed' | null;
  last_test_message: string;
  updated_at: string | null;
  updated_by: string;
};

export type IntegrationsOverview = {
  encryption_configured: boolean;
  integrations: IntegrationProvider[];
};

export type Entry = {
  id: number;
  title: string;
  body: string;
  category: string;
  published: boolean;
  updated_at?: string;
};

export type ContentRevision = {
  content_id: number;
  revision: number;
  title: string;
  body: string;
  category: string;
  published: boolean;
  edited_by: string;
  action: string;
  created_at: string;
};

export type Subject = {
  _id: string;
  code: string;
  name: string;
  semester: string;
  credits: number;
  faculty_username: string;
};

export type AttendanceSummary = {
  student: string;
  subject_code: string;
  subject_name: string;
  total: number;
  present: number;
  absent: number;
  percentage: number;
  below_threshold: boolean;
};

export type AttendanceRecord = {
  _id: string;
  subject_code: string;
  date: string;
  student: string;
  status: 'present' | 'absent' | 'leave';
  remarks?: string;
  marked_by: string;
};

export type TimetableSlot = {
  _id: string;
  semester: string;
  day: string;
  start_time: string;
  end_time: string;
  subject_code: string;
  faculty_username: string;
  room: string;
  slot_type: string;
};

export type AssignmentItem = {
  _id: string;
  subject_code: string;
  title: string;
  instructions: string;
  due_date: string;
  max_marks: number;
  faculty_username: string;
};

export type AssignmentSubmission = {
  _id: string;
  assignment_id: string;
  student: string;
  submission_url: string;
  notes: string;
  is_late: boolean;
  status: string;
  marks: number | null;
  feedback: string;
  submitted_at: string;
};

export type ExamResult = {
  _id: string;
  student: string;
  semester: string;
  subject_code: string;
  exam_type: string;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade: string;
  published: boolean;
  owner: string;
};

export type LegacyAcademicRecord = {
  _id: string;
  kind: string;
  title: string;
  details: string;
  student: string;
  owner: string;
};

export type RegistrationItem = {
  event_id: number;
  username: string;
  created?: string;
};

export type MediaAsset = {
  media_id: string;
  original_name: string;
  stored_name: string;
  title: string;
  kind: string;
  size_bytes: number;
  mime: string;
  url: string;
  uploaded_by: string;
  created_at: string;
};

export type EnquiryItem = {
  _id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  response_note: string;
  handled_by?: string;
  created_at: string;
};

export type FeedbackItem = {
  _id: string;
  username: string;
  role: string;
  category: string;
  subject: string;
  message: string;
  rating: number;
  status: string;
  reply: string;
  created_at: string;
};

export type NotificationItem = {
  _id: string;
  title: string;
  message: string;
  target_role: string;
  priority: 'info' | 'important' | 'urgent';
  created_by: string;
  created_at: string;
  read: boolean;
};

export type StudioTheme = {
  slug: string;
  name: string;
  accent: string;
  accent_dark?: string;
  card_radius_px: number;
  button_radius_px: number;
  font_heading: 'Plus Jakarta Sans' | 'Inter' | 'System Sans';
  published?: boolean;
  updated_at?: string;
};

export type AnalyticsOverview = {
  counts: Record<string, number>;
  content_by_category: Array<{ category: string; total: number; published: number }>;
  users_by_role: Array<{ role: string; count: number }>;
};

export type DepartmentStats = {
  faculty_count: number;
  courses_count: number;
  labs_count: number;
  projects_count: number;
  published_total: number;
};

export type AuditLogItem = {
  actor: string;
  role: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
};

export type AppearanceMode = 'light' | 'dark' | 'system';

export type ApiFn = <T = any>(path: string, method?: string, data?: unknown) => Promise<T>;

export const THEMES = [
  'Academic Blue',
  'Noir Minimal',
  'Emerald Tech',
  'Royal Indigo',
  'Modern Slate',
  'Academic Maroon',
] as const;

export const APPEARANCE_MODES: AppearanceMode[] = ['light', 'dark', 'system'];
