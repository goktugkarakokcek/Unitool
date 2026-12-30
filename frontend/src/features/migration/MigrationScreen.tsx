import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Download,
  Loader2,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { ApiError } from '../../api/client';
import { unitoolApi } from '../../api/endpoints';
import {
  archiveLegacyDataAndMarkMigrated,
  downloadLegacyBackupJSON,
  getLegacySummaryCounts,
  readLegacyPayload,
} from '../../lib/legacyStorage';
import { supabase } from '../../lib/supabase';
import type { LegacyMigrationResponse } from '../../types/api';

interface MigrationScreenProps {
  userEmail: string | null;
  onComplete: () => void;
}

type MigrationPhase = 'ready' | 'migrating' | 'success' | 'conflict_409' | 'error';

export function MigrationScreen({ userEmail, onComplete }: MigrationScreenProps) {
  const [phase, setPhase] = useState<MigrationPhase>('ready');
  const [result, setResult] = useState<LegacyMigrationResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictMigratedAt, setConflictMigratedAt] = useState<string | null>(null);
  const [downloadedBackup, setDownloadedBackup] = useState(false);

  const summary = getLegacySummaryCounts();

  function handleDownloadBackup() {
    downloadLegacyBackupJSON();
    setDownloadedBackup(true);
  }

  async function handleStartMigration() {
    setPhase('migrating');
    setErrorMsg(null);

    try {
      const payload = readLegacyPayload();
      const response = await unitoolApi.importLegacyData(payload);

      // ONLY archive and mark unitool_migrated_v2 AFTER 200 OK!
      archiveLegacyDataAndMarkMigrated();
      setResult(response);
      setPhase('success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // RULE 2: NEVER silently clear localStorage on 409 Conflict!
        const migratedAt =
          err.detail && typeof err.detail === 'object' && 'migrated_at' in err.detail
            ? String((err.detail as { migrated_at?: string }).migrated_at || '')
            : null;
        setConflictMigratedAt(migratedAt || null);
        setPhase('conflict_409');
        return;
      }

      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Veri aktarımı sırasında beklenmeyen bir hata oluştu. Yerel verilerin korundu.'
      );
      setPhase('error');
    }
  }

  function handleConfirmConflictCleanup() {
    // Only executed after explicit user confirmation on 409 Conflict
    archiveLegacyDataAndMarkMigrated();
    onComplete();
  }

  return (
    <div className="min-h-screen bg-[#090d16] px-4 py-8 text-slate-50">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-indigo-600 px-2.5 py-1 text-sm font-black text-white">
              UT
            </span>
            <div>
              <h1 className="text-base font-bold text-white leading-none">Güvenli Veri Aktarımı</h1>
              <p className="mt-1 text-[11px] text-slate-400">{userEmail || 'Giriş Yapıldı'}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Çıkış
          </button>
        </div>

        {/* READY / ERROR PHASE */}
        {(phase === 'ready' || phase === 'error') && (
          <div className="rounded-2xl border border-indigo-500/40 bg-slate-900 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <CloudUpload className="mt-0.5 h-6 w-6 shrink-0 text-indigo-400" />
              <div>
                <h2 className="text-sm font-bold text-white">
                  Yerel Verilerin Bulut Hesabına Aktarılmaya Hazır
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Aktarım tek bir atomik işlemde gerçekleşir. Sunucudan onay alınmadan tarayıcıdaki
                  verilerin değiştirilmez ve eski verilerin <code>unitool_v1_backup</code> altında
                  saklanır.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Devamsızlık Dersi:</span>
                <strong className="text-white">{summary.courses}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Program Bloğu:</span>
                <strong className="text-white">{summary.scheduleItems}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Yoklama Yanıtı:</span>
                <strong className="text-white">{summary.attendanceLogs}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">GPA Dersi:</span>
                <strong className="text-white">{summary.gpaCourses}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Kayıtlı Sınav:</span>
                <strong className="text-white">{summary.savedExams}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">GPA Ayarı:</span>
                <strong className="text-emerald-400">{summary.hasGpaSettings ? 'Var' : 'Yok'}</strong>
              </div>
            </div>

            {phase === 'error' && errorMsg && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleStartMigration}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-xs font-bold text-white shadow-lg transition active:scale-98"
              >
                <CloudUpload className="h-4 w-4" />
                {phase === 'error' ? 'Aktarımı Tekrar Dene' : 'Verilerimi Hesabıma Aktar'}
              </button>

              <button
                type="button"
                onClick={handleDownloadBackup}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-xs font-semibold text-indigo-300 transition active:scale-98"
              >
                <Download className="h-4 w-4" />
                Verilerimi JSON Olarak İndir {downloadedBackup ? '✓' : ''}
              </button>
            </div>
          </div>
        )}

        {/* MIGRATING PHASE */}
        {phase === 'migrating' && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center space-y-3">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
            <h2 className="text-sm font-bold text-white">Verilerin buluta aktarılıyor...</h2>
            <p className="text-xs text-slate-400">
              Lütfen sayfayı kapatma. Tüm kayıtlar tek işlemde doğrulanıp yazılıyor.
            </p>
          </div>
        )}

        {/* SUCCESS PHASE */}
        {phase === 'success' && result && (
          <div className="rounded-2xl border border-emerald-500/40 bg-slate-900 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
              <div>
                <h2 className="text-sm font-bold text-white">Aktarım Başarıyla Tamamlandı!</h2>
                <p className="mt-1 text-xs text-slate-300">
                  Tüm verilerin PostgreSQL hesabına güvenle kaydedildi ve yerel kopya{' '}
                  <code>unitool_v1_backup</code> olarak arşivlendi.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs">
              <div>
                Ders: <strong className="text-white">{result.imported_courses}</strong>
              </div>
              <div>
                Devamsızlık Kaydı:{' '}
                <strong className="text-white">{result.imported_absence_logs}</strong>
              </div>
              <div>
                Program Bloğu:{' '}
                <strong className="text-white">{result.imported_schedule_slots}</strong>
              </div>
              <div>
                Yoklama Yanıtı:{' '}
                <strong className="text-white">{result.imported_daily_checkins}</strong>
              </div>
              <div>
                GPA Dersi: <strong className="text-white">{result.imported_gpa_courses}</strong>
              </div>
              <div>
                Kayıtlı Sınav: <strong className="text-white">{result.imported_saved_exams}</strong>
              </div>
            </div>

            {result.reconciled_legacy_hours > 0 && (
              <p className="rounded-xl border border-indigo-500/30 bg-indigo-950/30 p-2.5 text-[11px] text-indigo-200">
                ℹ️ Eski sürümden kalan tarihsiz <strong>{result.reconciled_legacy_hours} saat</strong>{' '}
                devamsızlık kaydı “Güncelleme Öncesi” etiketiyle eşitlendi.
              </p>
            )}

            {result.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 space-y-1">
                <p className="text-[11px] font-bold text-amber-300">
                  Aktarım Uyarıları ({result.warnings.length}):
                </p>
                <ul className="max-h-32 list-disc space-y-1 overflow-y-auto pl-4 text-[11px] text-amber-200/90">
                  {result.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={onComplete}
              className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow-lg transition active:scale-98"
            >
              UniTool&apos;a Geç
            </button>
          </div>
        )}

        {/* 409 CONFLICT PHASE (EXPLICIT USER CONFIRMATION REQUIRED) */}
        {phase === 'conflict_409' && (
          <div className="rounded-2xl border border-amber-500/40 bg-slate-900 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
              <div>
                <h2 className="text-sm font-bold text-amber-300">
                  Bu Hesapta Zaten Bulut Verisi Var
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                  Bu hesapta zaten daha önce aktarılmış bulut verisi bulunuyor
                  {conflictMigratedAt ? ` (${conflictMigratedAt.slice(0, 10)})` : ''}. Çift kayıt
                  oluşmaması için otomatik aktarım durduruldu ve bu cihazdaki yerel verilerin{' '}
                  <strong>silinmedi</strong>.
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  İstersen bu cihazdaki yerel veriyi aşağıdan <strong>JSON olarak indirip</strong>{' '}
                  saklayabilir, ardından onaylayarak yerel veriyi <code>unitool_v1_backup</code>{' '}
                  altına arşivleyip bulut hesabınla devam edebilirsin.
                </p>
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200 transition active:scale-98"
              >
                <Download className="h-4 w-4" />
                Bu Cihazdaki Veriyi JSON Olarak İndir {downloadedBackup ? '✓' : ''}
              </button>

              <button
                type="button"
                onClick={handleConfirmConflictCleanup}
                className="w-full rounded-xl bg-indigo-600 py-3 text-xs font-bold text-white shadow-lg transition active:scale-98"
              >
                Onaylıyorum: Yerel Veriyi Arşivle ve Bulut Hesabımla Devam Et
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
