import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { unitoolApi } from '../api/endpoints';
import { getTodayDateString } from '../lib/calculations';

export const queryKeys = {
  me: ['me'] as const,
  courses: ['courses'] as const,
  schedule: ['schedule'] as const,
  checkins: (dateStr: string) => ['checkins', dateStr] as const,
  gpa: ['gpa'] as const,
  exams: ['exams'] as const,
};

export function useMe(enabled = true) {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: unitoolApi.getMe,
    enabled,
  });
}

export function useCourses() {
  return useQuery({
    queryKey: queryKeys.courses,
    queryFn: unitoolApi.listCourses,
  });
}

export function useSchedule() {
  return useQuery({
    queryKey: queryKeys.schedule,
    queryFn: unitoolApi.listSchedule,
  });
}

export function useTodayCheckins() {
  const today = getTodayDateString();
  return useQuery({
    queryKey: queryKeys.checkins(today),
    queryFn: () => unitoolApi.listDailyCheckins(today),
  });
}

export function useGpaOverview() {
  return useQuery({
    queryKey: queryKeys.gpa,
    queryFn: unitoolApi.getGpaOverview,
  });
}

export function useSavedExams() {
  return useQuery({
    queryKey: queryKeys.exams,
    queryFn: unitoolApi.listSavedExams,
  });
}

export function useCourseMutations(onError?: (err: Error) => void) {
  const qc = useQueryClient();

  const invalidateCourses = () => qc.invalidateQueries({ queryKey: queryKeys.courses });

  const createCourse = useMutation({
    mutationFn: unitoolApi.createCourse,
    onSuccess: invalidateCourses,
    onError,
  });

  const deleteCourse = useMutation({
    mutationFn: unitoolApi.deleteCourse,
    onSuccess: invalidateCourses,
    onError,
  });

  const addAbsence = useMutation({
    mutationFn: ({
      courseId,
      hours,
      occurred_on,
      note,
    }: {
      courseId: string;
      hours: number;
      occurred_on?: string;
      note?: string;
    }) => unitoolApi.addAbsence(courseId, { hours, occurred_on, note }),
    onSuccess: invalidateCourses,
    onError,
  });

  const decrementAbsence = useMutation({
    mutationFn: unitoolApi.decrementAbsence,
    onSuccess: invalidateCourses,
    onError,
  });

  const deleteAbsenceLog = useMutation({
    mutationFn: ({ courseId, logId }: { courseId: string; logId: string }) =>
      unitoolApi.deleteAbsenceLog(courseId, logId),
    onSuccess: invalidateCourses,
    onError,
  });

  return { createCourse, deleteCourse, addAbsence, decrementAbsence, deleteAbsenceLog };
}

export function useScheduleMutations(onError?: (err: Error) => void) {
  const qc = useQueryClient();
  const today = getTodayDateString();

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: queryKeys.schedule });
    qc.invalidateQueries({ queryKey: queryKeys.courses });
    qc.invalidateQueries({ queryKey: queryKeys.checkins(today) });
  };

  const createSlot = useMutation({
    mutationFn: unitoolApi.createScheduleSlot,
    onSuccess: invalidateAll,
    onError,
  });

  const bulkCreateSlots = useMutation({
    mutationFn: unitoolApi.bulkCreateSchedule,
    onSuccess: invalidateAll,
    onError,
  });

  const deleteSlot = useMutation({
    mutationFn: unitoolApi.deleteScheduleSlot,
    onSuccess: invalidateAll,
    onError,
  });

  const syncToAttendance = useMutation({
    mutationFn: unitoolApi.syncScheduleToAttendance,
    onSuccess: invalidateAll,
    onError,
  });

  const answerCheckin = useMutation({
    mutationFn: unitoolApi.createDailyCheckin,
    onSuccess: invalidateAll,
    onError,
  });

  const parseFile = useMutation({
    mutationFn: unitoolApi.parseScheduleFile,
    onError,
  });

  return {
    createSlot,
    bulkCreateSlots,
    deleteSlot,
    syncToAttendance,
    answerCheckin,
    parseFile,
  };
}

export function useGpaMutations(onError?: (err: Error) => void) {
  const qc = useQueryClient();
  const invalidateGpa = () => qc.invalidateQueries({ queryKey: queryKeys.gpa });

  const updateSettings = useMutation({
    mutationFn: unitoolApi.updateGpaSettings,
    onSuccess: invalidateGpa,
    onError,
  });

  const createCourse = useMutation({
    mutationFn: unitoolApi.createGpaCourse,
    onSuccess: invalidateGpa,
    onError,
  });

  const updateCourse = useMutation({
    mutationFn: ({
      courseId,
      body,
    }: {
      courseId: string;
      body: { name?: string; credits?: number; grade_value?: number | null; is_target?: boolean };
    }) => unitoolApi.updateGpaCourse(courseId, body),
    onSuccess: invalidateGpa,
    onError,
  });

  const deleteCourse = useMutation({
    mutationFn: unitoolApi.deleteGpaCourse,
    onSuccess: invalidateGpa,
    onError,
  });

  const importFromAttendance = useMutation({
    mutationFn: unitoolApi.importGpaFromAttendance,
    onSuccess: invalidateGpa,
    onError,
  });

  return { updateSettings, createCourse, updateCourse, deleteCourse, importFromAttendance };
}

export function useExamMutations(onError?: (err: Error) => void) {
  const qc = useQueryClient();
  const invalidateExams = () => qc.invalidateQueries({ queryKey: queryKeys.exams });

  const createExam = useMutation({
    mutationFn: unitoolApi.createSavedExam,
    onSuccess: invalidateExams,
    onError,
  });

  const deleteExam = useMutation({
    mutationFn: unitoolApi.deleteSavedExam,
    onSuccess: invalidateExams,
    onError,
  });

  return { createExam, deleteExam };
}
