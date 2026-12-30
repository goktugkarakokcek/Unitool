import { useEffect, useState } from 'react';
import { calculateGpaAndTarget, GRADE_SCALES } from '../../lib/calculations';
import type { GpaCourse, GpaOverview, GpaScale } from '../../types/api';

interface GpaViewProps {
  overview: GpaOverview | undefined;
  onUpdateSettings: (body: {
    scale: GpaScale;
    prev_credits: number;
    prev_gpa: number;
    target_gpa: number;
  }) => void;
  onCreateCourse: () => void;
  onUpdateCourse: (
    courseId: string,
    body: { name?: string; credits?: number; grade_value?: number | null; is_target?: boolean }
  ) => void;
  onDeleteCourse: (courseId: string) => void;
  onImportFromAttendance: () => void;
  isMutating: boolean;
}

export function GpaView({
  overview,
  onUpdateSettings,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onImportFromAttendance,
  isMutating,
}: GpaViewProps) {
  const [scale, setScale] = useState<GpaScale>(overview?.settings.scale ?? 'standard');
  const [prevCredits, setPrevCredits] = useState<number>(overview?.settings.prev_credits ?? 0);
  const [prevGpa, setPrevGpa] = useState<number>(overview?.settings.prev_gpa ?? 0);
  const [targetGpa, setTargetGpa] = useState<number>(overview?.settings.target_gpa ?? 3.0);

  // Local edits for instant client-side GPA responsiveness before blur/commit
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [draftCredits, setDraftCredits] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!overview) return;
    setScale(overview.settings.scale);
    setPrevCredits(overview.settings.prev_credits);
    setPrevGpa(overview.settings.prev_gpa);
    setTargetGpa(overview.settings.target_gpa);
  }, [overview]);

  const rawCourses = overview?.courses ?? [];
  const effectiveCourses: GpaCourse[] = rawCourses.map((c) => ({
    ...c,
    name: draftNames[c.id] ?? c.name,
    credits: draftCredits[c.id] ?? c.credits,
  }));

  const activeScale = GRADE_SCALES[scale] || GRADE_SCALES.standard;
  const calc = calculateGpaAndTarget(
    { scale, prev_credits: prevCredits, prev_gpa: prevGpa, target_gpa: targetGpa },
    effectiveCourses
  );

  function commitSettings(next?: Partial<{
    scale: GpaScale;
    prev_credits: number;
    prev_gpa: number;
    target_gpa: number;
  }>) {
    onUpdateSettings({
      scale: next?.scale ?? scale,
      prev_credits: next?.prev_credits ?? prevCredits,
      prev_gpa: next?.prev_gpa ?? prevGpa,
      target_gpa: next?.target_gpa ?? targetGpa,
    });
  }

  return (
    <section className="space-y-5">
      {/* Live Summary Card */}
      <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-indigo-950/70 to-slate-900 p-4 shadow-lg">
        <div className="grid grid-cols-3 gap-2 divide-x divide-slate-800 text-center">
          <div>
            <span className="block text-[11px] text-slate-400">Dönem (YANO)</span>
            <span className="text-2xl font-black text-white">{calc.semesterGpa.toFixed(2)}</span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-400">Genel (GANO)</span>
            <span className="text-2xl font-black text-indigo-400">
              {calc.cumulativeGpa.toFixed(2)}
            </span>
          </div>
          <div>
            <span className="block text-[11px] text-slate-400">Bu Dönem AKTS</span>
            <span className="text-2xl font-black text-emerald-400">
              {calc.totalSemesterCredits}
            </span>
          </div>
        </div>
      </div>

      {/* Settings Card */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Hesaplama &amp; Hedef Ayarları
          </h2>
          <select
            value={scale}
            onChange={(e) => {
              const nextScale = e.target.value as GpaScale;
              setScale(nextScale);
              commitSettings({ scale: nextScale });
            }}
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="standard">AA / BA / BB (0.5 Katsayı)</option>
            <option value="plusminus">A / A- / B+ (4.0 - 3.7 - 3.3)</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2.5 pt-1">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Geçmiş AKTS</label>
            <input
              type="number"
              min={0}
              max={500}
              step={1}
              value={prevCredits}
              onChange={(e) => setPrevCredits(Math.max(0, parseFloat(e.target.value) || 0))}
              onBlur={() => commitSettings()}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm font-semibold text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Mevcut GANO</label>
            <input
              type="number"
              min={0}
              max={4}
              step={0.01}
              value={prevGpa}
              onChange={(e) =>
                setPrevGpa(Math.min(4, Math.max(0, parseFloat(e.target.value) || 0)))
              }
              onBlur={() => commitSettings()}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm font-semibold text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-bold text-indigo-400">Hedef GANO</label>
            <input
              type="number"
              min={0}
              max={4}
              step={0.01}
              value={targetGpa}
              onChange={(e) =>
                setTargetGpa(Math.min(4, Math.max(0, parseFloat(e.target.value) || 0)))
              }
              onBlur={() => commitSettings()}
              className="w-full rounded-xl border border-indigo-500/50 bg-indigo-950/40 px-3 py-2 text-sm font-bold text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Target GPA Advisor Box */}
      {calc.advisorStatus !== 'none' && (
        <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-400">
              🎯 Hedef GPA Analizi
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                calc.advisorStatus === 'impossible'
                  ? 'border-rose-500/30 bg-rose-500/20 text-rose-400'
                  : calc.advisorStatus === 'guaranteed' || calc.advisorStatus === 'reached'
                    ? 'border-emerald-500/30 bg-emerald-500/20 text-emerald-400'
                    : calc.advisorStatus === 'short'
                      ? 'border-amber-500/30 bg-amber-500/20 text-amber-300'
                      : 'border-indigo-500/30 bg-indigo-950/40 text-indigo-300'
              }`}
            >
              {calc.badgeText}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-slate-300">
            {calc.advisorStatus === 'impossible' && (
              <>
                Belirsiz bıraktığın <strong>{calc.openCredits} AKTS</strong>&apos;lik derslerin
                tamamından <strong>{activeScale[0].label} (4.00)</strong> alsan bile ulaşabileceğin
                maksimum GANO:{' '}
                <strong className="text-white">{calc.maxPossibleGpa?.toFixed(2)}</strong>.
              </>
            )}
            {calc.advisorStatus === 'guaranteed' && (
              <>
                Mevcut puanlarınla <strong>{targetGpa.toFixed(2)}</strong> hedefini zaten aşmış
                durumdasın.
              </>
            )}
            {calc.advisorStatus === 'achievable' && (
              <>
                <strong>{targetGpa.toFixed(2)} GANO</strong> hedefine ulaşmak için{' '}
                <strong>?</strong> olarak bıraktığın derslerden alman gereken en dengeli minimum harf
                notu kombinasyonu:
              </>
            )}
            {calc.advisorStatus === 'reached' && (
              <>
                Seçtiğin harf notlarıyla genel ortalaman{' '}
                <strong>{calc.cumulativeGpa.toFixed(2)}</strong> oluyor ve{' '}
                <strong>{targetGpa.toFixed(2)}</strong> hedefini sağlıyorsun.
              </>
            )}
            {calc.advisorStatus === 'short' && (
              <>
                Seçtiğin notlarla GANO <strong>{calc.cumulativeGpa.toFixed(2)}</strong> kalıyor.
                Bazı dersleri <strong>? (Hedef Hesapla)</strong> olarak bırakıp gereken harfleri
                görebilirsin.
              </>
            )}
          </p>

          {calc.recommendations.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {calc.recommendations.map((rec) => (
                <div
                  key={rec.courseId}
                  className="flex items-center justify-between rounded-lg border border-slate-800/90 bg-slate-950 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-slate-200">
                    {rec.name} <span className="text-slate-400">({rec.credits} AKTS)</span>
                  </span>
                  <span className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-bold text-emerald-400">
                    Min: {rec.gradeLabel} ({rec.gradeValue.toFixed(2)})
                  </span>
                </div>
              ))}
              {calc.achievedTotalGpa !== null && (
                <p className="pt-1 text-right text-[11px] text-slate-400">
                  Bu kombinasyon ile oluşan GANO:{' '}
                  <strong className="text-white">{calc.achievedTotalGpa.toFixed(2)}</strong>
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Courses Header */}
      <div className="flex items-center justify-between pt-1">
        <h3 className="text-sm font-bold text-white">Dönem Dersleri &amp; Harf Notları</h3>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isMutating}
            onClick={onImportFromAttendance}
            className="text-xs font-medium text-indigo-400 disabled:opacity-50"
          >
            İçe Aktar
          </button>
          <span className="text-xs text-slate-500">|</span>
          <button
            type="button"
            disabled={isMutating}
            onClick={onCreateCourse}
            className="text-xs font-semibold text-emerald-400 disabled:opacity-50"
          >
            + Ders Ekle
          </button>
        </div>
      </div>

      {/* GPA Course List */}
      {effectiveCourses.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-800 px-4 py-12 text-center">
          <p className="mb-3 text-xs text-slate-400">GPA hesabı için henüz ders eklenmedi.</p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              disabled={isMutating}
              onClick={onImportFromAttendance}
              className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-semibold text-indigo-300"
            >
              Devamsızlıktan Aktar
            </button>
            <button
              type="button"
              disabled={isMutating}
              onClick={onCreateCourse}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white"
            >
              + Yeni Ders Ekle
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {effectiveCourses.map((course) => {
            const isTarget = course.grade_value === null;
            return (
              <div
                key={course.id}
                className={`flex items-center gap-2 rounded-xl border ${
                  isTarget ? 'border-indigo-500/40' : 'border-slate-800'
                } bg-slate-900 p-3`}
              >
                <input
                  type="text"
                  value={course.name}
                  onChange={(e) =>
                    setDraftNames((prev) => ({ ...prev, [course.id]: e.target.value }))
                  }
                  onBlur={() => {
                    const nextName = (draftNames[course.id] ?? course.name).trim();
                    if (nextName) onUpdateCourse(course.id, { name: nextName });
                  }}
                  placeholder="Ders Adı"
                  className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs font-medium text-white focus:border-indigo-500 focus:outline-none"
                />
                <div className="w-16">
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={course.credits}
                    onChange={(e) =>
                      setDraftCredits((prev) => ({
                        ...prev,
                        [course.id]: Math.max(1, parseFloat(e.target.value) || 1),
                      }))
                    }
                    onBlur={() =>
                      onUpdateCourse(course.id, {
                        credits: draftCredits[course.id] ?? course.credits,
                      })
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-2 text-center text-xs font-bold text-emerald-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={isTarget ? 'TARGET' : String(course.grade_value)}
                  onChange={(e) => {
                    if (e.target.value === 'TARGET') {
                      onUpdateCourse(course.id, { is_target: true });
                    } else {
                      onUpdateCourse(course.id, {
                        is_target: false,
                        grade_value: parseFloat(e.target.value),
                      });
                    }
                  }}
                  className={`w-36 rounded-lg border bg-slate-950 px-2 py-2 text-xs font-semibold focus:border-indigo-500 focus:outline-none ${
                    isTarget
                      ? 'border-indigo-500/60 text-indigo-300'
                      : 'border-slate-800 text-white'
                  }`}
                >
                  <option value="TARGET">🎯 ? (Hedef Hesapla)</option>
                  {activeScale.map((g) => (
                    <option key={g.label} value={String(g.value)}>
                      {g.label} ({g.value.toFixed(2)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => onDeleteCourse(course.id)}
                  className="px-1 text-base leading-none text-slate-400 hover:text-rose-400"
                >
                  &times;
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
