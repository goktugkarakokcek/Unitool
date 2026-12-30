import { useState } from 'react';
import {
  calculateAttendanceStats,
  formatTurkishDate,
  getTodayDateString,
} from '../../lib/calculations';
import type { Course } from '../../types/api';

interface AttendanceViewProps {
  courses: Course[];
  isLoading: boolean;
  isModalOpen: boolean;
  onCloseModal: () => void;
  onOpenModal: () => void;
  onGoToSchedule: () => void;
  onCreateCourse: (data: {
    name: string;
    weekly_hours: number;
    total_weeks: number;
    required_attendance_pct: number;
  }) => Promise<void>;
  onDeleteCourse: (courseId: string) => void;
  onAddAbsence: (courseId: string, hours: number, occurredOn?: string) => void;
  onDecrementAbsence: (courseId: string) => void;
  onDeleteAbsenceLog: (courseId: string, logId: string) => void;
  isMutating: boolean;
}

export function AttendanceView({
  courses,
  isLoading,
  isModalOpen,
  onCloseModal,
  onOpenModal,
  onGoToSchedule,
  onCreateCourse,
  onDeleteCourse,
  onAddAbsence,
  onDecrementAbsence,
  onDeleteAbsenceLog,
  isMutating,
}: AttendanceViewProps) {
  const [openHistory, setOpenHistory] = useState<Record<string, boolean>>({});
  const [manualDates, setManualDates] = useState<Record<string, string>>({});
  const [manualHours, setManualHours] = useState<Record<string, number>>({});

  // Modal form state
  const [name, setName] = useState('');
  const [weeklyHours, setWeeklyHours] = useState(3);
  const [totalWeeks, setTotalWeeks] = useState(14);
  const [reqAttendance, setReqAttendance] = useState(70);

  // Live summary stats computed client-side
  let riskCount = 0;
  let failedCount = 0;
  const computedList = courses.map((course) => {
    const stats = calculateAttendanceStats(course);
    if (stats.status === 'failed') failedCount++;
    else if (stats.status === 'borderline' || stats.status === 'risk') riskCount++;
    return { course, stats };
  });

  // Live modal preview
  const previewAbsencePct = Math.max(0, 100 - reqAttendance);
  const previewTotal = weeklyHours * totalWeeks;
  const previewExact = previewTotal * (previewAbsencePct / 100);
  const previewSafe = Math.floor(previewExact);

  async function handleSubmitCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await onCreateCourse({
        name: name.trim(),
        weekly_hours: weeklyHours,
        total_weeks: totalWeeks,
        required_attendance_pct: reqAttendance,
      });
      setName('');
      setWeeklyHours(3);
      setTotalWeeks(14);
      setReqAttendance(70);
      onCloseModal();
    } catch {
      // Error feedback is already displayed via mutation onError toast
    }
  }

  return (
    <section className="space-y-4">
      {isLoading && courses.length === 0 ? (
        <div className="space-y-3">
          <div className="h-20 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
          <div className="h-44 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/60" />
        </div>
      ) : courses.length === 0 ? (
        <div className="mt-4 space-y-3 rounded-2xl border border-dashed border-slate-800 px-4 py-12 text-center">
          <p className="text-sm text-slate-400">Henüz takip edilen bir ders yok.</p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={onGoToSchedule}
              className="rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white transition active:scale-95"
            >
              📸 Fotoğraf / PDF&apos;ten Yükle
            </button>
            <button
              type="button"
              onClick={onOpenModal}
              className="rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition active:scale-95"
            >
              + Elle Ders Ekle
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Summary Bar */}
          <div className="mb-5 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-center">
              <span className="block text-xs text-slate-400">Toplam Ders</span>
              <span className="text-lg font-bold text-white">{courses.length}</span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-center">
              <span className="block text-xs text-slate-400">Sınırda / Riskli</span>
              <span className="text-lg font-bold text-amber-400">{riskCount}</span>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-center">
              <span className="block text-xs text-slate-400">Kalan Ders</span>
              <span className="text-lg font-bold text-rose-500">{failedCount}</span>
            </div>
          </div>

          {/* Course Cards */}
          <div className="space-y-4">
            {computedList.map(({ course, stats }) => {
              const isHistoryOpen = Boolean(openHistory[course.id]);
              const barColor =
                stats.status === 'failed'
                  ? 'bg-rose-500'
                  : stats.status === 'borderline' || stats.status === 'risk'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
              const borderColor =
                stats.status === 'failed'
                  ? 'border-rose-500/40'
                  : stats.status === 'borderline'
                    ? 'border-amber-500/40'
                    : 'border-slate-800';

              const dateVal = manualDates[course.id] ?? getTodayDateString();
              const hoursVal = manualHours[course.id] ?? 1;

              return (
                <div
                  key={course.id}
                  className={`rounded-2xl border ${borderColor} bg-slate-900 p-4 shadow-md`}
                >
                  <div className="mb-2 flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-bold leading-snug text-white">{course.name}</h3>
                      <p className="mt-0.5 text-xs text-slate-400">
                        Haftalık {course.weekly_hours}s &bull; {course.total_weeks} Hafta (
                        {stats.totalHours}s) &bull; %{course.required_attendance_pct} Zorunlu
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => {
                        if (window.confirm(`"${course.name}" dersini silmek istediğine emin misin?`)) {
                          onDeleteCourse(course.id);
                        }
                      }}
                      className="px-1.5 py-1 text-xs text-slate-400 hover:text-rose-400"
                    >
                      Sil
                    </button>
                  </div>

                  <div className="my-3 flex items-center justify-between">
                    {stats.status === 'failed' && (
                      <span className="rounded-full border border-rose-500/30 bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-400">
                        KALDI (Sınır Aşıldı)
                      </span>
                    )}
                    {stats.status === 'borderline' && (
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                        SINIRDA (Son Hak!)
                      </span>
                    )}
                    {stats.status === 'risk' && (
                      <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-400">
                        Riskli ({stats.remaining}s kaldı)
                      </span>
                    )}
                    {stats.status === 'safe' && (
                      <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-400">
                        Güvende ({stats.remaining}s hak var)
                      </span>
                    )}

                    <span className="text-xs text-slate-400">
                      Fiili: <strong className="text-slate-200">%{stats.currentAbsencePercent}</strong>{' '}
                      / Maks: %{stats.absenceAllowancePercent}
                    </span>
                  </div>

                  <div className="mb-4 h-2.5 w-full overflow-hidden rounded-full border border-slate-800 bg-slate-950">
                    <div
                      className={`h-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${stats.progressPercent}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950 p-2">
                    <div className="pl-2">
                      <span className="block text-[11px] text-slate-400">
                        Yapılan / Güvenli Sınır
                      </span>
                      <span className="text-lg font-black text-white">
                        {course.current_absence}{' '}
                        <span className="text-sm font-normal text-slate-400">
                          / {stats.safeMax} saat
                        </span>
                      </span>
                      {stats.exactAllowed % 1 !== 0 && (
                        <span className="block text-[10px] text-slate-500">
                          (Matematiksel: {stats.exactAllowed.toFixed(1)}s)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isMutating || course.current_absence <= 0}
                        onClick={() => onDecrementAbsence(course.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-lg font-bold text-white transition active:scale-90 disabled:opacity-40"
                      >
                        &minus;
                      </button>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => onAddAbsence(course.id, 1, getTodayDateString())}
                        className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-lg font-bold text-white transition active:scale-90 disabled:opacity-50"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() =>
                          onAddAbsence(course.id, course.weekly_hours, getTodayDateString())
                        }
                        className="flex h-10 items-center justify-center rounded-lg bg-slate-800 px-2.5 text-xs font-semibold text-indigo-300 transition active:scale-90 disabled:opacity-50"
                      >
                        +{course.weekly_hours}s
                      </button>
                    </div>
                  </div>

                  {/* Expandable Absence History */}
                  <div className="mt-3 border-t border-slate-800 pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenHistory((prev) => ({ ...prev, [course.id]: !prev[course.id] }))
                      }
                      className="flex w-full items-center justify-between py-1 text-xs font-semibold text-indigo-300"
                    >
                      <span>📅 Devamsızlık Tarihleri ({course.absence_logs.length} kayıt)</span>
                      <span className="text-[11px] text-slate-400">
                        {isHistoryOpen ? 'Kapat' : 'Aç'}
                      </span>
                    </button>

                    {isHistoryOpen && (
                      <div className="mt-2 space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-2.5">
                        <div className="max-h-48 space-y-1.5 overflow-y-auto">
                          {course.absence_logs.length === 0 ? (
                            <p className="py-1.5 text-center text-[11px] text-slate-500">
                              Henüz tarihli devamsızlık kaydı bulunmuyor.
                            </p>
                          ) : (
                            course.absence_logs.map((rec) => (
                              <div
                                key={rec.id}
                                className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900 px-2.5 py-1.5 text-xs"
                              >
                                <span className="text-slate-200">
                                  &bull; {formatTurkishDate(rec.occurred_on, rec.date_label)} &mdash;{' '}
                                  <strong className="text-white">{rec.hours} Saat</strong>
                                  {rec.source === 'daily_checkin' && (
                                    <span className="ml-1 rounded border border-indigo-500/30 bg-indigo-950/40 px-1.5 py-0.5 text-[10px] text-indigo-300">
                                      Yoklama Bildirimi
                                    </span>
                                  )}
                                  {rec.source === 'legacy' && (
                                    <span className="ml-1 rounded border border-amber-500/30 bg-amber-950/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                                      Eski Kayıt
                                    </span>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => onDeleteAbsenceLog(course.id, rec.id)}
                                  className="px-1.5 text-base font-bold leading-none text-rose-400 transition active:scale-90"
                                  title="Kaydı Sil"
                                >
                                  &times;
                                </button>
                              </div>
                            ))
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 border-t border-slate-800 pt-2">
                          <input
                            type="date"
                            value={dateVal}
                            onChange={(e) =>
                              setManualDates((prev) => ({ ...prev, [course.id]: e.target.value }))
                            }
                            className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                          />
                          <input
                            type="number"
                            min={1}
                            max={20}
                            value={hoursVal}
                            onChange={(e) =>
                              setManualHours((prev) => ({
                                ...prev,
                                [course.id]: Math.max(1, parseInt(e.target.value, 10) || 1),
                              }))
                            }
                            title="Saat"
                            className="w-12 rounded-lg border border-slate-800 bg-slate-900 px-1.5 py-1.5 text-center text-xs font-bold text-emerald-400 focus:border-indigo-500 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isMutating}
                            onClick={() => onAddAbsence(course.id, hoursVal, dateVal)}
                            className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white transition active:scale-95 disabled:opacity-50"
                          >
                            Ekle
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Add Course Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white">Yeni Devamsızlık Dersi</h2>
              <button
                type="button"
                onClick={onCloseModal}
                className="text-2xl leading-none text-slate-400"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmitCourse} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Ders Adı</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn: Makine Öğrenmesi"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Haftalık Ders Saati
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={40}
                    value={weeklyHours}
                    onChange={(e) => setWeeklyHours(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Dönem Hafta Sayısı
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={52}
                    value={totalWeeks}
                    onChange={(e) => setTotalWeeks(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">Devam Zorunluluğu (%)</label>
                  <span className="text-xs font-semibold text-indigo-400">
                    Devamsızlık Hakkı: %{previewAbsencePct}
                  </span>
                </div>
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={reqAttendance}
                  onChange={(e) =>
                    setReqAttendance(Math.min(100, Math.max(1, parseFloat(e.target.value) || 70)))
                  }
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1 rounded-xl border border-slate-800/80 bg-slate-950/80 p-3 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span>Dönemlik Toplam Saat:</span>
                  <span className="font-bold text-white">{previewTotal} Saat</span>
                </div>
                <div className="flex justify-between">
                  <span>Matematiksel Sınır:</span>
                  <span className="text-slate-400">{previewExact.toFixed(1)} Saat</span>
                </div>
                <div className="mt-1 flex justify-between border-t border-slate-800 pt-1">
                  <span className="font-medium text-emerald-400">Güvenli Devamsızlık Hakkı:</span>
                  <span className="font-bold text-emerald-400">Maks. {previewSafe} Saat</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={isMutating}
                className="w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white shadow-lg transition active:scale-98 disabled:opacity-50"
              >
                Dersi Kaydet
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
