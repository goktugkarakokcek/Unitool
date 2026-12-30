import type { LegacyMigrationPayload } from '../types/api';
import { getTodayDateString } from './calculations';

export const LEGACY_DATA_KEYS = [
  'unitool_courses',
  'unitool_schedule',
  'unitool_att_logs',
  'unitool_gpa_courses',
  'unitool_gpa_settings',
  'unitool_saved_exams',
] as const;

export const LEGACY_KEY_TO_REMOVE_ONLY = 'unitool_gemini_key';
export const MIGRATED_FLAG_KEY = 'unitool_migrated_v2';
export const LEGACY_BACKUP_KEY = 'unitool_v1_backup';

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function isLegacyAlreadyMarkedMigrated(): boolean {
  try {
    return localStorage.getItem(MIGRATED_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function readLegacyPayload(): LegacyMigrationPayload {
  const courses = safeParseJson<unknown[]>(localStorage.getItem('unitool_courses'), []);
  const scheduleItems = safeParseJson<unknown[]>(localStorage.getItem('unitool_schedule'), []);
  const attendanceLogs = safeParseJson<Record<string, unknown>>(
    localStorage.getItem('unitool_att_logs'),
    {}
  );
  const gpaCourses = safeParseJson<unknown[]>(localStorage.getItem('unitool_gpa_courses'), []);
  const gpaSettings = safeParseJson<Record<string, unknown> | null>(
    localStorage.getItem('unitool_gpa_settings'),
    null
  );
  const savedExams = safeParseJson<unknown[]>(localStorage.getItem('unitool_saved_exams'), []);

  return {
    courses: Array.isArray(courses) ? courses : [],
    scheduleItems: Array.isArray(scheduleItems) ? scheduleItems : [],
    attendanceLogs:
      attendanceLogs && typeof attendanceLogs === 'object' && !Array.isArray(attendanceLogs)
        ? attendanceLogs
        : {},
    gpaCourses: Array.isArray(gpaCourses) ? gpaCourses : [],
    gpaSettings:
      gpaSettings && typeof gpaSettings === 'object' && !Array.isArray(gpaSettings)
        ? gpaSettings
        : null,
    savedExams: Array.isArray(savedExams) ? savedExams : [],
  };
}

export interface LegacySummaryCounts {
  courses: number;
  scheduleItems: number;
  attendanceLogs: number;
  gpaCourses: number;
  savedExams: number;
  hasGpaSettings: boolean;
  totalItems: number;
}

export function getLegacySummaryCounts(): LegacySummaryCounts {
  const payload = readLegacyPayload();
  const attendanceLogCount = Object.keys(payload.attendanceLogs).length;
  const hasGpaSettings = payload.gpaSettings !== null;
  const totalItems =
    payload.courses.length +
    payload.scheduleItems.length +
    attendanceLogCount +
    payload.gpaCourses.length +
    payload.savedExams.length +
    (hasGpaSettings ? 1 : 0);

  return {
    courses: payload.courses.length,
    scheduleItems: payload.scheduleItems.length,
    attendanceLogs: attendanceLogCount,
    gpaCourses: payload.gpaCourses.length,
    savedExams: payload.savedExams.length,
    hasGpaSettings,
    totalItems,
  };
}

export function hasPendingLegacyData(): boolean {
  try {
    if (isLegacyAlreadyMarkedMigrated()) return false;
    return getLegacySummaryCounts().totalItems > 0;
  } catch {
    return false;
  }
}

export function downloadLegacyBackupJSON(): void {
  const payload = readLegacyPayload();
  const backupDoc = {
    version: '4.4-legacy-backup',
    exportedAt: new Date().toISOString(),
    ...payload,
  };

  const blob = new Blob([JSON.stringify(backupDoc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `unitool_v1_yedek_${getTodayDateString()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Safely moves legacy keys into unitool_v1_backup, removes old keys (including unitool_gemini_key),
 * and sets unitool_migrated_v2 = "true".
 * MUST ONLY be called after 200 OK from backend OR explicit user confirmation on 409 Conflict!
 */
export function archiveLegacyDataAndMarkMigrated(): void {
  const payload = readLegacyPayload();
  const backupSnapshot = {
    archivedAt: new Date().toISOString(),
    ...payload,
  };

  localStorage.setItem(LEGACY_BACKUP_KEY, JSON.stringify(backupSnapshot));
  for (const key of LEGACY_DATA_KEYS) {
    localStorage.removeItem(key);
  }
  localStorage.removeItem(LEGACY_KEY_TO_REMOVE_ONLY);
  localStorage.setItem(MIGRATED_FLAG_KEY, 'true');
}
