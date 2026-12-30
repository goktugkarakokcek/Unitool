import type { ScheduleSlot } from '../types/api';

const ICS_DAYS: Record<number, string> = {
  0: 'SU',
  1: 'MO',
  2: 'TU',
  3: 'WE',
  4: 'TH',
  5: 'FR',
  6: 'SA',
};

export function exportScheduleToICS(scheduleSlots: ScheduleSlot[]): boolean {
  if (scheduleSlots.length === 0) return false;

  const now = new Date();
  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//UniTool//Academic Assistant//TR',
    'CALSCALE:GREGORIAN',
  ];

  const fmt = (d: Date) => {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  };

  for (const item of scheduleSlots) {
    const targetDay = Number(item.day_of_week);
    const diff = (targetDay - now.getDay() + 7) % 7;
    const firstDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const [endH, endM] = (item.end_time || '12:00').split(':').map(Number);
    const dtStart = new Date(
      firstDate.getFullYear(),
      firstDate.getMonth(),
      firstDate.getDate(),
      endH || 12,
      endM || 0,
      0
    );
    const dtEnd = new Date(dtStart.getTime() + 15 * 60000);

    icsLines.push(
      'BEGIN:VEVENT',
      `UID:unitool-${item.id}@unitool.app`,
      `DTSTAMP:${fmt(now)}`,
      `DTSTART:${fmt(dtStart)}`,
      `DTEND:${fmt(dtEnd)}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${ICS_DAYS[targetDay] || 'MO'};COUNT=15`,
      `SUMMARY:🔔 Yoklama: ${item.course_name} dersine gittin mi?`,
      `DESCRIPTION:${item.course_name} (${item.hours} saat) dersine gitmediysen UniTool'u açıp devamsızlığına işle: ${window.location.origin}`,
      'BEGIN:VALARM',
      'TRIGGER:-PT0M',
      'ACTION:DISPLAY',
      `DESCRIPTION:${item.course_name} dersine katıldın mı?`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  icsLines.push('END:VCALENDAR');
  const blob = new Blob([icsLines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'unitool_yoklama_alarmlari.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}
