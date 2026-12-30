import type { Course, ExamMode, GpaCourse, GpaScale, GpaSettings } from '../types/api';

export const DAY_NAMES: Record<number, { short: string; full: string }> = {
  1: { short: 'Pzt', full: 'Pazartesi' },
  2: { short: 'Sal', full: 'Salı' },
  3: { short: 'Çar', full: 'Çarşamba' },
  4: { short: 'Per', full: 'Perşembe' },
  5: { short: 'Cum', full: 'Cuma' },
  6: { short: 'Cmt', full: 'Cumartesi' },
  0: { short: 'Paz', full: 'Pazar' },
};

export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const TR_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

export function getTodayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatTurkishDate(occurredOn: string | null, dateLabel?: string | null): string {
  if (occurredOn && /^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) {
    const [y, m, day] = occurredOn.split('-').map(Number);
    const d = new Date(y, m - 1, day);
    return `${String(d.getDate()).padStart(2, '0')} ${TR_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }
  if (dateLabel && dateLabel.trim().length > 0) {
    return dateLabel.trim();
  }
  return 'Tarihsiz Kayıt';
}

export function formatTimeShort(raw: string): string {
  if (!raw) return '09:00';
  return raw.slice(0, 5);
}

// --- ATTENDANCE CALCULATIONS (Client-Side) ---
export interface AttendanceStats {
  totalHours: number;
  absenceAllowancePercent: number;
  exactAllowed: number;
  safeMax: number;
  remaining: number;
  currentAbsencePercent: string;
  progressPercent: number;
  status: 'failed' | 'borderline' | 'risk' | 'safe';
}

export function calculateAttendanceStats(course: Pick<
  Course,
  'weekly_hours' | 'total_weeks' | 'required_attendance_pct' | 'current_absence'
>): AttendanceStats {
  const totalHours = course.weekly_hours * course.total_weeks;
  const absenceAllowancePercent = Math.max(0, 100 - course.required_attendance_pct);
  const exactAllowed = totalHours * (absenceAllowancePercent / 100);
  const safeMax = Math.floor(exactAllowed);
  const remaining = safeMax - course.current_absence;
  const currentAbsencePercent =
    totalHours > 0 ? ((course.current_absence / totalHours) * 100).toFixed(1) : '0.0';
  const progressPercent = safeMax > 0 ? Math.min(100, (course.current_absence / safeMax) * 100) : 100;

  let status: AttendanceStats['status'] = 'safe';
  if (course.current_absence > safeMax) {
    status = 'failed';
  } else if (course.current_absence === safeMax) {
    status = 'borderline';
  } else if (remaining <= course.weekly_hours) {
    status = 'risk';
  }

  return {
    totalHours,
    absenceAllowancePercent,
    exactAllowed,
    safeMax,
    remaining,
    currentAbsencePercent,
    progressPercent,
    status,
  };
}

// --- GPA & TARGET SOLVER (Client-Side) ---
export interface GradeOption {
  label: string;
  value: number;
}

export const GRADE_SCALES: Record<GpaScale, GradeOption[]> = {
  standard: [
    { label: 'AA', value: 4.0 },
    { label: 'BA', value: 3.5 },
    { label: 'BB', value: 3.0 },
    { label: 'CB', value: 2.5 },
    { label: 'CC', value: 2.0 },
    { label: 'DC', value: 1.5 },
    { label: 'DD', value: 1.0 },
    { label: 'FD', value: 0.5 },
    { label: 'FF', value: 0.0 },
  ],
  plusminus: [
    { label: 'A', value: 4.0 },
    { label: 'A-', value: 3.7 },
    { label: 'B+', value: 3.3 },
    { label: 'B', value: 3.0 },
    { label: 'B-', value: 2.7 },
    { label: 'C+', value: 2.3 },
    { label: 'C', value: 2.0 },
    { label: 'C-', value: 1.7 },
    { label: 'D+', value: 1.3 },
    { label: 'D', value: 1.0 },
    { label: 'F', value: 0.0 },
  ],
};

export interface TargetRecommendation {
  courseId: string;
  name: string;
  credits: number;
  gradeLabel: string;
  gradeValue: number;
}

export interface GpaCalculationResult {
  semesterGpa: number;
  cumulativeGpa: number;
  totalSemesterCredits: number;
  openCredits: number;
  advisorStatus: 'none' | 'impossible' | 'guaranteed' | 'achievable' | 'reached' | 'short';
  badgeText: string;
  requiredAvgOpen: number | null;
  maxPossibleGpa: number | null;
  achievedTotalGpa: number | null;
  shortBy: number | null;
  recommendations: TargetRecommendation[];
}

export function calculateGpaAndTarget(
  settings: Pick<GpaSettings, 'scale' | 'prev_credits' | 'prev_gpa' | 'target_gpa'>,
  gpaCourses: GpaCourse[]
): GpaCalculationResult {
  const activeScale = GRADE_SCALES[settings.scale] || GRADE_SCALES.standard;
  const prevCredits = Number(settings.prev_credits) || 0;
  const prevGpa = Number(settings.prev_gpa) || 0;
  const targetGpa = Number(settings.target_gpa) || 0;
  const prevPoints = prevCredits * prevGpa;

  let fixedCredits = 0;
  let fixedPoints = 0;
  let openCredits = 0;
  const openCourses: GpaCourse[] = [];

  for (const c of gpaCourses) {
    const cr = Number(c.credits) || 0;
    if (c.grade_value === null) {
      openCredits += cr;
      openCourses.push({ ...c, credits: cr });
    } else {
      const gr = Number(c.grade_value) || 0;
      fixedCredits += cr;
      fixedPoints += cr * gr;
    }
  }

  const totalSemesterCredits = fixedCredits + openCredits;
  const semesterGpa = fixedCredits > 0 ? fixedPoints / fixedCredits : 0;
  const currentCumCredits = prevCredits + fixedCredits;
  const cumulativeGpa = currentCumCredits > 0 ? (prevPoints + fixedPoints) / currentCumCredits : 0;

  if (gpaCourses.length === 0) {
    return {
      semesterGpa,
      cumulativeGpa,
      totalSemesterCredits,
      openCredits,
      advisorStatus: 'none',
      badgeText: '',
      requiredAvgOpen: null,
      maxPossibleGpa: null,
      achievedTotalGpa: null,
      shortBy: null,
      recommendations: [],
    };
  }

  const totalAllCredits = prevCredits + totalSemesterCredits;
  const totalRequiredPoints = totalAllCredits * targetGpa;
  const pointsNeededFromOpen = totalRequiredPoints - (prevPoints + fixedPoints);

  if (openCourses.length > 0 && openCredits > 0) {
    const reqAvgOpen = pointsNeededFromOpen / openCredits;
    const maxPossibleGpa = (prevPoints + fixedPoints + openCredits * 4.0) / totalAllCredits;

    if (reqAvgOpen > 4.0001) {
      return {
        semesterGpa,
        cumulativeGpa,
        totalSemesterCredits,
        openCredits,
        advisorStatus: 'impossible',
        badgeText: 'Matematiksel Olarak İmkansız',
        requiredAvgOpen: reqAvgOpen,
        maxPossibleGpa,
        achievedTotalGpa: null,
        shortBy: null,
        recommendations: [],
      };
    }

    if (reqAvgOpen <= 0) {
      return {
        semesterGpa,
        cumulativeGpa,
        totalSemesterCredits,
        openCredits,
        advisorStatus: 'guaranteed',
        badgeText: 'Hedef Garantide',
        requiredAvgOpen: 0,
        maxPossibleGpa,
        achievedTotalGpa: null,
        shortBy: null,
        recommendations: [],
      };
    }

    const scaleLen = activeScale.length;
    const assignments = openCourses.map((c) => ({ ...c, scaleIndex: scaleLen - 1 }));
    const currentOpenPoints = () =>
      assignments.reduce((sum, a) => sum + a.credits * activeScale[a.scaleIndex].value, 0);

    let guard = 0;
    while (currentOpenPoints() < pointsNeededFromOpen - 1e-6 && guard < 500) {
      guard++;
      const upgradable = assignments.filter((a) => a.scaleIndex > 0);
      if (upgradable.length === 0) break;
      upgradable.sort((a, b) =>
        b.scaleIndex !== a.scaleIndex ? b.scaleIndex - a.scaleIndex : b.credits - a.credits
      );
      upgradable[0].scaleIndex -= 1;
    }

    for (let i = assignments.length - 1; i >= 0; i--) {
      while (assignments[i].scaleIndex < scaleLen - 1) {
        const nextIdx = assignments[i].scaleIndex + 1;
        const diff =
          assignments[i].credits *
          (activeScale[assignments[i].scaleIndex].value - activeScale[nextIdx].value);
        if (currentOpenPoints() - diff >= pointsNeededFromOpen - 1e-6) {
          assignments[i].scaleIndex = nextIdx;
        } else {
          break;
        }
      }
    }

    const achievedTotalGpa = (prevPoints + fixedPoints + currentOpenPoints()) / totalAllCredits;
    return {
      semesterGpa,
      cumulativeGpa,
      totalSemesterCredits,
      openCredits,
      advisorStatus: 'achievable',
      badgeText: `Gereken Ort: ${reqAvgOpen.toFixed(2)}`,
      requiredAvgOpen: reqAvgOpen,
      maxPossibleGpa,
      achievedTotalGpa,
      shortBy: null,
      recommendations: assignments.map((a) => ({
        courseId: a.id,
        name: a.name,
        credits: a.credits,
        gradeLabel: activeScale[a.scaleIndex].label,
        gradeValue: activeScale[a.scaleIndex].value,
      })),
    };
  }

  if (cumulativeGpa >= targetGpa - 1e-6) {
    return {
      semesterGpa,
      cumulativeGpa,
      totalSemesterCredits,
      openCredits,
      advisorStatus: 'reached',
      badgeText: 'Hedefe Ulaşıldı',
      requiredAvgOpen: null,
      maxPossibleGpa: null,
      achievedTotalGpa: cumulativeGpa,
      shortBy: 0,
      recommendations: [],
    };
  }

  const diff = targetGpa - cumulativeGpa;
  return {
    semesterGpa,
    cumulativeGpa,
    totalSemesterCredits,
    openCredits,
    advisorStatus: 'short',
    badgeText: `${diff.toFixed(2)} Puan Eksik`,
    requiredAvgOpen: null,
    maxPossibleGpa: null,
    achievedTotalGpa: cumulativeGpa,
    shortBy: diff,
    recommendations: [],
  };
}

// --- EXAM & CURVE (T-SCORE) CALCULATIONS (Client-Side) ---
export const EXAM_THRESHOLDS = [
  { letter: 'AA', gpaVal: 4.0, absMin: 90, tScoreMin: 67 },
  { letter: 'BA', gpaVal: 3.5, absMin: 85, tScoreMin: 62 },
  { letter: 'BB', gpaVal: 3.0, absMin: 80, tScoreMin: 57 },
  { letter: 'CB', gpaVal: 2.5, absMin: 70, tScoreMin: 52 },
  { letter: 'CC', gpaVal: 2.0, absMin: 60, tScoreMin: 47 },
  { letter: 'DC', gpaVal: 1.5, absMin: 55, tScoreMin: 42 },
  { letter: 'DD', gpaVal: 1.0, absMin: 50, tScoreMin: 37 },
] as const;

export interface ExamCalculationParams {
  mode: ExamMode;
  midtermScore: number;
  midtermWeight: number;
  extraScore: number;
  extraWeight: number;
  finalWeight: number;
  finalCutoff: number;
  classMean: number;
  classStdDev: number;
}

export interface ExamRequirementRow {
  letter: string;
  tScoreMin: number;
  targetTotalScore: number;
  rawNeededFinal: number;
  effectiveNeededFinal: number;
  isCutoffEnforced: boolean;
  status: 'impossible' | 'hard' | 'achievable';
}

export function calculateExamRequirements(params: ExamCalculationParams): {
  totalWeight: number;
  currentPoints: number;
  rows: ExamRequirementRow[];
  ccFinal: number;
} {
  const totalWeight = params.midtermWeight + params.extraWeight + params.finalWeight;
  const currentPoints =
    params.midtermScore * (params.midtermWeight / 100) +
    params.extraScore * (params.extraWeight / 100);
  const safeStd = Math.max(1, params.classStdDev || 15);

  const rows: ExamRequirementRow[] = EXAM_THRESHOLDS.map((item) => {
    let targetTotalScore: number = item.absMin;
    if (params.mode === 'curve') {
      targetTotalScore = params.classMean + ((item.tScoreMin - 50) / 10) * safeStd;
      targetTotalScore = Math.max(35, Math.min(98, targetTotalScore));
    }

    const rawNeededFinal =
      params.finalWeight > 0
        ? (targetTotalScore - currentPoints) / (params.finalWeight / 100)
        : 999;
    const effectiveNeededFinal = Math.max(params.finalCutoff, Math.ceil(rawNeededFinal));
    const isCutoffEnforced = Math.ceil(rawNeededFinal) < params.finalCutoff;

    let status: ExamRequirementRow['status'] = 'achievable';
    if (effectiveNeededFinal > 100) status = 'impossible';
    else if (effectiveNeededFinal >= 85) status = 'hard';

    return {
      letter: item.letter,
      tScoreMin: item.tScoreMin,
      targetTotalScore,
      rawNeededFinal,
      effectiveNeededFinal,
      isCutoffEnforced,
      status,
    };
  });

  const ccRow = rows.find((r) => r.letter === 'CC');
  return {
    totalWeight,
    currentPoints,
    rows,
    ccFinal: ccRow ? ccRow.effectiveNeededFinal : 101,
  };
}
