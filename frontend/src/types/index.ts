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
};

export type NotificationPreferences = {
  email_alerts: boolean;
  academic_updates: boolean;
  event_reminders: boolean;
  notice_digest: boolean;
};

export type User = {
  username: string;
  role: Role | string;
  full_name?: string;
  email?: string;
  alternate_email?: string;
  phone?: string;
  bio?: string;
  profile_photo_url?: string;
  office_location?: string;
  department?: string;
  designation?: string;
  employee_id?: string;
  enrollment_number?: string;
  roll_number?: string;
  academic_year?: string;
  semester?: string;
  division?: string;
  social_links?: SocialLinks;
  notification_prefs?: NotificationPreferences;
  active?: boolean;
  updated_at?: string;
  profile_completion?: ProfileCompletion;
  recently_reauthenticated?: boolean;
};

export type ActiveSessionItem = {
  session_id: string;
  user_agent: string;
  ip_address: string;
  created_at: string | null;
  expires: string | null;
  is_current: boolean;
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
