import { DAY_NAMES, formatTimeShort, getTodayDateString } from '../../lib/calculations';
import type { DailyCheckin, ScheduleSlot } from '../../types/api';

interface DailyCheckinBannerProps {
  scheduleSlots: ScheduleSlot[];
  todayCheckins: DailyCheckin[];
  isSubmitting: boolean;
  onAnswer: (slotId: string, status: 'present' | 'absent') => void;
}

export function DailyCheckinBanner({
  scheduleSlots,
  todayCheckins,
  isSubmitting,
  onAnswer,
}: DailyCheckinBannerProps) {
  const todayDayNum = new Date().getDay();
  const answeredSlotIds = new Set(todayCheckins.map((c) => c.schedule_slot_id));

  const unanswered = scheduleSlots
    .filter((item) => item.day_of_week === todayDayNum && !answeredSlotIds.has(item.id))
    .sort((a, b) => a.start_time.localeCompare(b.start_time));

  if (unanswered.length === 0) return null;

  return (
    <div className="rounded-2xl border border-indigo-500/40 bg-gradient-to-br from-indigo-950/70 to-slate-900 p-4 shadow-lg space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-indigo-300">
          🔔 Bugünün Yoklama Kontrolü
        </span>
        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
          {DAY_NAMES[todayDayNum]?.full || getTodayDateString()}
        </span>
      </div>
      <p className="text-xs text-slate-300">
        Bugünkü derslerine katıldın mı? (&quot;Gitmedim&quot; seçersen devamsızlığına otomatik
        eklenir.)
      </p>
      <div className="space-y-2">
        {unanswered.map((item) => (
          <div
            key={item.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
          >
            <div className="min-w-0">
              <span className="block truncate text-xs font-bold text-white">{item.course_name}</span>
              <span className="text-[11px] text-slate-400">
                {formatTimeShort(item.start_time)} - {formatTimeShort(item.end_time)} ({item.hours}{' '}
                Saat)
              </span>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onAnswer(item.id, 'present')}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-300 transition active:scale-95 disabled:opacity-50"
              >
                ✅ Gittim
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onAnswer(item.id, 'absent')}
                className="rounded-lg border border-rose-500/30 bg-rose-500/20 px-2.5 py-1.5 text-xs font-bold text-rose-300 transition active:scale-95 disabled:opacity-50"
              >
                ❌ Gitmedim (+{item.hours}s)
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
