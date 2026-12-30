import type {
  Course,
  DailyCheckin,
  ExamMode,
  GpaCourse,
  GpaOverview,
  GpaScale,
  GpaSettings,
  LegacyMigrationPayload,
  LegacyMigrationResponse,
  ParsedScheduleItem,
  SavedExam,
  ScheduleParseResponse,
  ScheduleSlot,
  UserProfile,
} from '../types/api';
import { apiRequest } from './client';

export const unitoolApi = {
  getMe: () => apiRequest<UserProfile>('/me'),

  // Courses & Absences
  listCourses: () => apiRequest<Course[]>('/courses'),
  createCourse: (body: {
    name: string;
    weekly_hours: number;
    total_weeks: number;
    required_attendance_pct: number;
  }) => apiRequest<Course>('/courses', { method: 'POST', body }),
  deleteCourse: (courseId: string) =>
    apiRequest<void>(`/courses/${courseId}`, { method: 'DELETE' }),
  addAbsence: (courseId: string, body: { hours: number; occurred_on?: string; note?: string }) =>
    apiRequest<Course>(`/courses/${courseId}/absences`, { method: 'POST', body }),
  decrementAbsence: (courseId: string) =>
    apiRequest<Course>(`/courses/${courseId}/absences/decrement`, { method: 'POST' }),
  deleteAbsenceLog: (courseId: string, logId: string) =>
    apiRequest<Course>(`/courses/${courseId}/absences/${logId}`, { method: 'DELETE' }),

  // Schedule & Check-ins
  listSchedule: () => apiRequest<ScheduleSlot[]>('/schedule'),
  createScheduleSlot: (body: {
    course_name: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    hours: number;
    sync_to_attendance?: boolean;
  }) => apiRequest<ScheduleSlot>('/schedule', { method: 'POST', body }),
  bulkCreateSchedule: (body: { items: ParsedScheduleItem[]; sync_to_attendance?: boolean }) =>
    apiRequest<ScheduleSlot[]>('/schedule/bulk', { method: 'POST', body }),
  deleteScheduleSlot: (slotId: string) =>
    apiRequest<void>(`/schedule/${slotId}`, { method: 'DELETE' }),
  syncScheduleToAttendance: () =>
    apiRequest<{ created_courses: number; updated_courses: number }>(
      '/schedule/sync-to-attendance',
      { method: 'POST' }
    ),

  listDailyCheckins: (dateStr: string) =>
    apiRequest<DailyCheckin[]>(`/checkins?date=${encodeURIComponent(dateStr)}`),
  createDailyCheckin: (body: {
    schedule_slot_id: string;
    checkin_date: string;
    status: 'present' | 'absent';
  }) => apiRequest<DailyCheckin>('/checkins', { method: 'POST', body }),

  // Gemini OCR / PDF Parser
  parseScheduleFile: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<ScheduleParseResponse>('/parser/schedule', {
      method: 'POST',
      formData,
    });
  },

  // GPA
  getGpaOverview: () => apiRequest<GpaOverview>('/gpa'),
  updateGpaSettings: (body: {
    scale: GpaScale;
    prev_credits: number;
    prev_gpa: number;
    target_gpa: number;
  }) => apiRequest<GpaSettings>('/gpa/settings', { method: 'PUT', body }),
  createGpaCourse: (body: { name: string; credits: number; grade_value: number | null }) =>
    apiRequest<GpaCourse>('/gpa/courses', { method: 'POST', body }),
  updateGpaCourse: (
    courseId: string,
    body: { name?: string; credits?: number; grade_value?: number | null; is_target?: boolean }
  ) => apiRequest<GpaCourse>(`/gpa/courses/${courseId}`, { method: 'PATCH', body }),
  deleteGpaCourse: (courseId: string) =>
    apiRequest<void>(`/gpa/courses/${courseId}`, { method: 'DELETE' }),
  importGpaFromAttendance: () =>
    apiRequest<{ added_count: number; courses: GpaCourse[] }>(
      '/gpa/courses/import-from-attendance',
      { method: 'POST' }
    ),

  // Saved Exams
  listSavedExams: () => apiRequest<SavedExam[]>('/exams'),
  createSavedExam: (body: {
    name: string;
    mode: ExamMode;
    midterm_score: number;
    midterm_weight: number;
    extra_score: number;
    extra_weight: number;
    final_weight: number;
    final_cutoff: number;
    class_mean?: number | null;
    class_std_dev?: number | null;
  }) => apiRequest<SavedExam>('/exams', { method: 'POST', body }),
  deleteSavedExam: (examId: string) =>
    apiRequest<void>(`/exams/${examId}`, { method: 'DELETE' }),

  // Legacy LocalStorage Migration
  importLegacyData: (payload: LegacyMigrationPayload) =>
    apiRequest<LegacyMigrationResponse>('/migration/import', {
      method: 'POST',
      body: payload,
    }),
};
