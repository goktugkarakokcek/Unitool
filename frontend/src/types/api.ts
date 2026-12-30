export type TabId = 'attendance' | 'schedule' | 'gpa' | 'exam';

export interface Semester {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string | null;
  has_migrated_legacy_data: boolean;
  legacy_migrated_at: string | null;
  active_semester: Semester;
}

export interface AttendanceLog {
  id: string;
  course_id: string;
  schedule_slot_id: string | null;
  occurred_on: string | null;
  date_label: string | null;
  hours: number;
  source: 'manual' | 'daily_checkin' | 'legacy';
  note: string | null;
  created_at: string;
}

export interface Course {
  id: string;
  semester_id: string;
  name: string;
  weekly_hours: number;
  total_weeks: number;
  required_attendance_pct: number;
  current_absence: number;
  absence_logs: AttendanceLog[];
  created_at: string;
  updated_at: string;
}

export interface ScheduleSlot {
  id: string;
  semester_id: string;
  course_id: string | null;
  course_name: string;
  day_of_week: number;
  start_time: string; // HH:MM or HH:MM:SS
  end_time: string;
  hours: number;
  created_at: string;
}

export interface DailyCheckin {
  id: string;
  schedule_slot_id: string;
  checkin_date: string;
  status: 'present' | 'absent';
  attendance_log_id: string | null;
  created_at: string;
}

export interface ParsedScheduleItem {
  course_name: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  hours: number;
}

export interface ScheduleParseResponse {
  items: ParsedScheduleItem[];
  model: string;
}

export type GpaScale = 'standard' | 'plusminus';

export interface GpaSettings {
  scale: GpaScale;
  prev_credits: number;
  prev_gpa: number;
  target_gpa: number;
  updated_at: string;
}

export interface GpaCourse {
  id: string;
  semester_id: string;
  course_id: string | null;
  name: string;
  credits: number;
  grade_value: number | null; // null === TARGET
  created_at: string;
}

export interface GpaOverview {
  settings: GpaSettings;
  courses: GpaCourse[];
}

export type ExamMode = 'absolute' | 'curve';

export interface SavedExam {
  id: string;
  semester_id: string;
  course_id: string | null;
  name: string;
  mode: ExamMode;
  midterm_score: number;
  midterm_weight: number;
  extra_score: number;
  extra_weight: number;
  final_weight: number;
  final_cutoff: number;
  class_mean: number | null;
  class_std_dev: number | null;
  created_at: string;
}

export interface LegacyMigrationPayload {
  courses: unknown[];
  scheduleItems: unknown[];
  attendanceLogs: Record<string, unknown>;
  gpaCourses: unknown[];
  gpaSettings: Record<string, unknown> | null;
  savedExams: unknown[];
}

export interface LegacyMigrationResponse {
  status: 'migrated';
  semester_id: string;
  imported_courses: number;
  imported_absence_logs: number;
  reconciled_legacy_hours: number;
  imported_schedule_slots: number;
  imported_daily_checkins: number;
  imported_gpa_courses: number;
  imported_saved_exams: number;
  warnings: string[];
}
