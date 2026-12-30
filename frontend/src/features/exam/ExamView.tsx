import { useEffect, useState } from 'react';
import { calculateExamRequirements } from '../../lib/calculations';
import type { ExamMode, SavedExam } from '../../types/api';

interface ExamViewProps {
  courseNames: string[];
  savedExams: SavedExam[];
  resetSignal: number;
  onSaveExam: (body: {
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
  }) => void;
  onDeleteExam: (examId: string) => void;
  isMutating: boolean;
}

export function ExamView({
  courseNames,
  savedExams,
  resetSignal,
  onSaveExam,
  onDeleteExam,
  isMutating,
}: ExamViewProps) {
  const [mode, setMode] = useState<ExamMode>('absolute');
  const [courseName, setCourseName] = useState('');
  const [midtermScore, setMidtermScore] = useState(65);
  const [midtermWeight, setMidtermWeight] = useState(40);
  const [extraScore, setExtraScore] = useState(80);
  const [extraWeight, setExtraWeight] = useState(0);
  const [finalWeight, setFinalWeight] = useState(60);
  const [finalCutoff, setFinalCutoff] = useState(50);
  const [classMean, setClassMean] = useState(45);
  const [classStdDev, setClassStdDev] = useState(15);

  useEffect(() => {
    if (resetSignal === 0) return;
    setCourseName('');
    setMidtermScore(65);
    setMidtermWeight(40);
    setExtraScore(80);
    setExtraWeight(0);
    setFinalWeight(60);
    setFinalCutoff(50);
    setClassMean(45);
    setClassStdDev(15);
  }, [resetSignal]);

  const calc = calculateExamRequirements({
    mode,
    midtermScore,
    midtermWeight,
    extraScore,
    extraWeight,
    finalWeight,
    finalCutoff,
    classMean,
    classStdDev,
  });

  function handleSave() {
    onSaveExam({
      name: courseName.trim() || `Ders ${savedExams.length + 1}`,
      mode,
      midterm_score: midtermScore,
      midterm_weight: midtermWeight,
      extra_score: extraScore,
      extra_weight: extraWeight,
      final_weight: finalWeight,
      final_cutoff: finalCutoff,
      class_mean: mode === 'curve' ? classMean : null,
      class_std_dev: mode === 'curve' ? classStdDev : null,
    });
  }

  return (
    <section className="space-y-5">
      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-900 p-1.5">
        <button
          type="button"
          onClick={() => setMode('absolute')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            mode === 'absolute' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
          }`}
        >
          📏 Mutlak Sistem (Sabit)
        </button>
        <button
          type="button"
          onClick={() => setMode('curve')}
          className={`rounded-xl py-2.5 text-xs font-bold transition ${
            mode === 'curve' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
          }`}
        >
          🔔 Çan Eğrisi (Bağıl / T-Skor)
        </button>
      </div>

      {/* Parameters Card */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Ders &amp; Not Parametreleri
          </span>
          <select
            value=""
            onChange={(e) => {
              if (e.target.value) setCourseName(e.target.value);
            }}
            className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1 text-xs text-indigo-300"
          >
            <option value="">Kayıtlı Dersten Seç...</option>
            {courseNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-slate-400">Ders Adı (Kaydetmek İçin)</label>
          <input
            type="text"
            value={courseName}
            onChange={(e) => setCourseName(e.target.value)}
            placeholder="Örn: Veri Yapıları"
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950 p-2.5">
            <span className="mb-2 block text-[11px] font-semibold text-indigo-400">
              1. Vize Sınavı
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">Notun</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={midtermScore}
                  onChange={(e) => setMidtermScore(parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-sm font-bold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">Etki (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={midtermWeight}
                  onChange={(e) => {
                    const mW = parseFloat(e.target.value) || 0;
                    setMidtermWeight(mW);
                    setFinalWeight(Math.max(0, 100 - (mW + extraWeight)));
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-sm font-semibold text-slate-300"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800/80 bg-slate-950 p-2.5">
            <span className="mb-2 block text-[11px] font-semibold text-emerald-400">
              2. Ödev / Lab / Quiz
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">Notun</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={extraScore}
                  onChange={(e) => setExtraScore(parseFloat(e.target.value) || 0)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-sm font-bold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-slate-500">Etki (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={extraWeight}
                  onChange={(e) => {
                    const eW = parseFloat(e.target.value) || 0;
                    setExtraWeight(eW);
                    setFinalWeight(Math.max(0, 100 - (midtermWeight + eW)));
                  }}
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-sm font-semibold text-slate-300"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Final Ağırlığı (%)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={finalWeight}
              onChange={(e) => setFinalWeight(parseFloat(e.target.value) || 0)}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-amber-400">
              Final Geçme Barajı
            </label>
            <input
              type="number"
              min={0}
              max={100}
              value={finalCutoff}
              onChange={(e) => setFinalCutoff(parseFloat(e.target.value) || 0)}
              className="w-full rounded-xl border border-amber-500/40 bg-slate-950 px-3 py-2 text-sm font-bold text-amber-300"
            />
          </div>
        </div>

        {mode === 'curve' && (
          <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-indigo-300">
                🔔 Sınıf Çan Parametreleri (T-Skoru)
              </span>
              <span className="text-[10px] text-indigo-400">T = 50 + 10·(X - μ)/σ</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] text-slate-300">
                  Sınıf Ortalaması (μ)
                </label>
                <input
                  type="number"
                  min={10}
                  max={95}
                  value={classMean}
                  onChange={(e) => setClassMean(parseFloat(e.target.value) || 45)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-sm font-bold text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-slate-300">Standart Sapma (σ)</label>
                <input
                  type="number"
                  min={2}
                  max={40}
                  value={classStdDev}
                  onChange={(e) => setClassStdDev(Math.max(1, parseFloat(e.target.value) || 15))}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-sm font-bold text-white"
                />
              </div>
            </div>
          </div>
        )}

        {Math.abs(calc.totalWeight - 100) > 0.01 && (
          <p className="rounded-lg border border-rose-800/50 bg-rose-950/40 px-3 py-2 text-xs font-semibold text-rose-400">
            ⚠️ Ağırlıkların toplamı %{calc.totalWeight} yapıyor (100% olmalı).
          </p>
        )}
      </div>

      {/* Pocket Score + Save */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div>
          <span className="block text-[11px] text-slate-400">Final Öncesi Cepteki Puan</span>
          <span className="text-xl font-black text-white">
            {calc.currentPoints.toFixed(2)}{' '}
            <span className="text-xs font-normal text-slate-500">/ 100</span>
          </span>
        </div>
        <button
          type="button"
          disabled={isMutating}
          onClick={handleSave}
          className="rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow transition active:scale-95 disabled:opacity-50"
        >
          💾 Hesabı Kaydet
        </button>
      </div>

      {/* Target Letter Requirements */}
      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Hedef Harf İçin Gereken Final Notu
          </h3>
          <span className="text-[11px] font-medium text-amber-400">Final Barajı: {finalCutoff}</span>
        </div>

        <div className="space-y-2">
          {calc.rows.map((row) => {
            const highlightBorder =
              row.status === 'achievable' && (row.letter === 'CC' || row.letter === 'BB')
                ? 'border-indigo-500/30'
                : 'border-slate-800/90';

            return (
              <div
                key={row.letter}
                className={`flex items-center justify-between rounded-xl border ${highlightBorder} bg-slate-950 px-3.5 py-2.5`}
              >
                <div>
                  <span className="mr-2 text-sm font-black text-white">{row.letter}</span>
                  <span className="text-[11px] text-slate-400">
                    (Hedef Ort:{' '}
                    <strong className="text-slate-300">{row.targetTotalScore.toFixed(1)}</strong>
                    {mode === 'curve' ? ` • T:${row.tScoreMin}` : ''})
                  </span>
                </div>

                {row.status === 'impossible' && (
                  <span className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-xs font-bold text-rose-400">
                    İmkansız ({Math.ceil(row.rawNeededFinal)})
                  </span>
                )}
                {row.status === 'hard' && (
                  <span className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
                    En Az {row.effectiveNeededFinal}
                  </span>
                )}
                {row.status === 'achievable' && (
                  <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-400">
                    En Az {row.effectiveNeededFinal} {row.isCutoffEnforced ? '(Baraj)' : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Saved Exams List */}
      {savedExams.length > 0 && (
        <div className="space-y-2.5">
          <h3 className="pt-2 text-sm font-bold text-white">Kayıtlı Vize / Final Derslerin</h3>
          <div className="space-y-2">
            {savedExams.map((ex) => {
              const exCalc = calculateExamRequirements({
                mode: ex.mode,
                midtermScore: ex.midterm_score,
                midtermWeight: ex.midterm_weight,
                extraScore: ex.extra_score,
                extraWeight: ex.extra_weight,
                finalWeight: ex.final_weight,
                finalCutoff: ex.final_cutoff,
                classMean: ex.class_mean ?? 45,
                classStdDev: ex.class_std_dev ?? 15,
              });
              return (
                <div
                  key={ex.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3"
                >
                  <div>
                    <span className="block text-xs font-bold text-white">
                      {ex.name}{' '}
                      <span className="text-[10px] text-indigo-400">
                        ({ex.mode === 'curve' ? 'Çan' : 'Mutlak'})
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Vize: {ex.midterm_score} (%{ex.midterm_weight}) &bull; Cepte:{' '}
                      <strong className="text-slate-200">{exCalc.currentPoints.toFixed(1)}p</strong>{' '}
                      &bull; CC İçin Final:{' '}
                      <strong className="text-emerald-400">
                        {exCalc.ccFinal > 100 ? 'İmkansız' : exCalc.ccFinal}
                      </strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => onDeleteExam(ex.id)}
                    className="px-2 text-slate-400 hover:text-rose-400"
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
