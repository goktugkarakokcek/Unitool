import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DAY_NAMES, DAY_ORDER, formatTimeShort } from '../../lib/calculations';
import { exportScheduleToICS } from '../../lib/ics';
import { prepareFileForParser } from '../../lib/imageCompress';
import type { DailyCheckin, ParsedScheduleItem, ScheduleSlot } from '../../types/api';

interface ScheduleViewProps {
  scheduleSlots: ScheduleSlot[];
  todayCheckins: DailyCheckin[];
  isModalOpen: boolean;
  onOpenModal: () => void;
  onCloseModal: () => void;
  onCreateSlot: (data: {
    course_name: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    hours: number;
    sync_to_attendance: boolean;
  }) => Promise<void>;
  onBulkCreateSlots: (items: ParsedScheduleItem[]) => Promise<void>;
  onDeleteSlot: (slotId: string) => void;
  onSyncToAttendance: () => void;
  onParseFile: (file: File) => Promise<{ items: ParsedScheduleItem[]; model: string }>;
  onNotify: (type: 'success' | 'error' | 'offline', text: string) => void;
  isMutating: boolean;
}

export function ScheduleView({
  scheduleSlots,
  todayCheckins,
  isModalOpen,
  onOpenModal,
  onCloseModal,
  onCreateSlot,
  onBulkCreateSlots,
  onDeleteSlot,
  onSyncToAttendance,
  onParseFile,
  onNotify,
  isMutating,
}: ScheduleViewProps) {
  const initialDay = new Date().getDay();
  const [selectedDay, setSelectedDay] = useState<number>(initialDay === 0 ? 1 : initialDay);
  const [pendingAiItems, setPendingAiItems] = useState<ParsedScheduleItem[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [parseStatusMsg, setParseStatusMsg] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  // Manual slot modal state
  const [courseName, setCourseName] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<number>(selectedDay);
  const [hours, setHours] = useState<number>(2);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsParsing(true);
    setParseStatusMsg(null);
    setPendingAiItems([]);

    try {
      const prepared = await prepareFileForParser(file);
      const res = await onParseFile(prepared);
      if (res.items.length === 0) {
        setParseStatusMsg('Belgeden ders çıkarılamadı. Farklı bir görsel veya PDF deneyebilirsin.');
      } else {
        setPendingAiItems(res.items);
      }
    } catch (err) {
      setParseStatusMsg(err instanceof Error ? err.message : 'Ders programı ayrıştırılamadı.');
    } finally {
      setIsParsing(false);
    }
  }

  async function handleConfirmAiImport() {
    const valid = pendingAiItems.filter((item) => item.course_name.trim().length > 0);
    if (valid.length === 0) return;
    try {
      await onBulkCreateSlots(valid);
      setPendingAiItems([]);
      onNotify('success', `${valid.length} ders programa eklendi ve devamsızlığa eşitlendi.`);
    } catch {
      // Error feedback is already displayed via mutation onError toast
    }
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!courseName.trim()) return;
    if (endTime <= startTime) {
      onNotify('error', 'Bitiş saati başlangıç saatinden sonra olmalıdır.');
      return;
    }
    try {
      await onCreateSlot({
        course_name: courseName.trim(),
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        hours,
        sync_to_attendance: true,
      });
      setSelectedDay(dayOfWeek);
      setCourseName('');
      onCloseModal();
    } catch {
      // Error feedback is already displayed via mutation onError toast
    }
  }

  function handleRequestNotif() {
    if (!('Notification' in window)) {
      onNotify(
        'error',
        'iOS üzerinde en garantili alarm için "iPhone Alarmı Kur (.ics)" butonunu kullanabilirsin.'
      );
      return;
    }
    Notification.requestPermission().then((perm) => setNotifPerm(perm));
  }

  function handleExportICS() {
    const ok = exportScheduleToICS(scheduleSlots);
    if (!ok) {
      onNotify('error', 'Önce haftalık programa ders eklemelisin.');
    }
  }

  const dayCourses = scheduleSlots
    .filter((x) => x.day_of_week === selectedDay)
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  const isTodaySelected = selectedDay === new Date().getDay();
  const checkinMap = new Map(todayCheckins.map((c) => [c.schedule_slot_id, c.status]));

  return (
    <section className="space-y-5">
      {/* Gemini Image & PDF Parser Card */}
      <div className="space-y-3 rounded-2xl border border-indigo-500/40 bg-slate-900 p-4 shadow-lg">
        <div>
          <h2 className="text-sm font-bold text-white">📸 Fotoğraf veya PDF&apos;ten Otomatik Program</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
            Ders programı ekran görüntüsünü veya PDF belgesini yükle; yapay zeka ders kodlarını ve
            derslikleri temizleyip haftalık programı çıkarsın.
          </p>
        </div>

        <label className="block w-full cursor-pointer rounded-xl bg-indigo-600 px-3 py-3 text-center text-xs font-bold text-white shadow transition active:scale-98">
          {isParsing ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Gemini AI ile analiz ediliyor...
            </span>
          ) : (
            '🖼️ Program Fotoğrafı veya PDF Seç'
          )}
          <input
            type="file"
            accept="image/*,.pdf,application/pdf"
            disabled={isParsing}
            className="hidden"
            onChange={handleFileUpload}
          />
        </label>

        {parseStatusMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-slate-950 p-3 text-xs text-rose-300">
            {parseStatusMsg}
          </div>
        )}

        {pendingAiItems.length > 0 && (
          <div className="space-y-2.5 border-t border-slate-800 pt-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-emerald-400">
                ✅ Tespit Edilen Dersler ({pendingAiItems.length})
              </p>
              <button
                type="button"
                onClick={() =>
                  setPendingAiItems((prev) => [
                    ...prev,
                    {
                      course_name: 'Yeni Ders',
                      day_of_week: selectedDay,
                      start_time: '09:00',
                      end_time: '11:00',
                      hours: 2,
                    },
                  ])
                }
                className="text-[11px] font-semibold text-indigo-400"
              >
                + Satır Ekle
              </button>
            </div>

            <div className="max-h-[60vh] space-y-1.5 overflow-y-auto">
              {pendingAiItems.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs"
                >
                  <input
                    type="text"
                    value={item.course_name}
                    onChange={(e) =>
                      setPendingAiItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, course_name: e.target.value } : row
                        )
                      )
                    }
                    className="min-w-0 flex-1 rounded border border-slate-800 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  />
                  <select
                    value={item.day_of_week}
                    onChange={(e) =>
                      setPendingAiItems((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, day_of_week: parseInt(e.target.value, 10) } : row
                        )
                      )
                    }
                    className="rounded border border-slate-800 bg-slate-900 px-1.5 py-1.5 text-xs font-semibold text-indigo-300"
                  >
                    {DAY_ORDER.map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d].short}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={item.hours}
                    onChange={(e) =>
                      setPendingAiItems((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, hours: Math.max(1, parseInt(e.target.value, 10) || 1) }
                            : row
                        )
                      )
                    }
                    className="w-10 rounded border border-slate-800 bg-slate-900 px-1 py-1.5 text-center text-xs font-bold text-emerald-400"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingAiItems((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-1 text-base font-bold text-rose-400"
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={isMutating}
              onClick={handleConfirmAiImport}
              className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white shadow transition active:scale-98 disabled:opacity-50"
            >
              Onayla ve Devamsızlık Sistemine Eşitle
            </button>
          </div>
        )}
      </div>

      {/* Notification & ICS Export Card */}
      <div className="space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
            🔔 Günlük Yoklama Bildirimleri
          </span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
              notifPerm === 'granted'
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {notifPerm === 'unsupported'
              ? 'iOS (.ics Önerilir)'
              : notifPerm === 'granted'
                ? 'İzin Verildi ✓'
                : 'İzin Yok'}
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">
          Her ders günü yoklama sorusu alabilmek için bildirim izni verebilir veya iPhone&apos;da{' '}
          <strong>%100 garantili kilit ekranı alarmı</strong> için programı tek tıkla Takvime
          aktarabilirsin.
        </p>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={handleRequestNotif}
            className="rounded-xl border border-slate-800 bg-slate-800 px-3 py-2 text-xs font-semibold text-indigo-300"
          >
            🔔 Bildirim İzni Ver
          </button>
          <button
            type="button"
            onClick={handleExportICS}
            className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300"
          >
            📲 iPhone Alarmı Kur (.ics)
          </button>
        </div>
      </div>

      {/* Weekly Schedule Selector & Day List */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Haftalık Ders Programı</h3>
          <button
            type="button"
            disabled={isMutating}
            onClick={onSyncToAttendance}
            className="text-xs font-semibold text-emerald-400 disabled:opacity-50"
          >
            ⚡ Devamsızlığa Eşitle
          </button>
        </div>

        <div className="mb-3 grid grid-cols-7 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {DAY_ORDER.map((d) => {
            const count = scheduleSlots.filter((x) => x.day_of_week === d).length;
            const isSelected = selectedDay === d;
            return (
              <button
                key={d}
                type="button"
                onClick={() => setSelectedDay(d)}
                className={`rounded-lg py-2 text-center transition ${
                  isSelected ? 'bg-indigo-600 font-bold text-white shadow' : 'text-slate-400'
                }`}
              >
                <span className="block text-xs">{DAY_NAMES[d].short}</span>
                <span className={`text-[10px] ${isSelected ? 'text-indigo-200' : 'text-slate-500'}`}>
                  {count > 0 ? `${count} ders` : '-'}
                </span>
              </button>
            );
          })}
        </div>

        {dayCourses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 px-4 py-12 text-center">
            <p className="mb-2 text-xs text-slate-400">
              {DAY_NAMES[selectedDay]?.full} günü için kayıtlı ders yok.
            </p>
            <button
              type="button"
              onClick={() => {
                setDayOfWeek(selectedDay);
                onOpenModal();
              }}
              className="text-xs font-semibold text-indigo-400 underline"
            >
              + Bu Güne Ders Ekle
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {dayCourses.map((item) => {
              const logStatus = checkinMap.get(item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-3.5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-white">{item.course_name}</span>
                      {isTodaySelected && logStatus === 'present' && (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                          Bugün Katıldın ✓
                        </span>
                      )}
                      {isTodaySelected && logStatus === 'absent' && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-400">
                          Bugün Gitmedin (+{item.hours}s)
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 block text-xs font-medium text-indigo-400">
                      🕒 {formatTimeShort(item.start_time)} - {formatTimeShort(item.end_time)} &bull;{' '}
                      <strong className="text-emerald-400">{item.hours} Ders Saati</strong>
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => onDeleteSlot(item.id)}
                    className="px-2 text-lg text-slate-400 hover:text-rose-400"
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Schedule Slot Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-lg font-bold text-white">Programa Ders Ekle</h2>
              <button
                type="button"
                onClick={onCloseModal}
                className="text-2xl leading-none text-slate-400"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Ders Adı</label>
                <input
                  type="text"
                  required
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  placeholder="Örn: Yapay Zeka"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Gün</label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(parseInt(e.target.value, 10))}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {DAY_ORDER.map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d].full}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Kaç Saat Sürüyor?
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={12}
                    value={hours}
                    onChange={(e) => setHours(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Başlangıç Saati
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Bitiş Saati</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isMutating}
                className="w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white shadow-lg transition active:scale-98 disabled:opacity-50"
              >
                Programa ve Devamsızlığa Ekle
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
