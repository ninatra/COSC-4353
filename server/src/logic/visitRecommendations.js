import { median } from './waitEstimates.js';

const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const campusClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
});
const minimumVisits = 3;
export const visitHistoryDays = 56;

// Services store their hours as text. Recognize the format used by the form
// and demo services. Other formats can still show a historical pattern.
function standardHours(hours) {
  const match = hours?.trim().match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:\s*[-–]\s*(Sun|Mon|Tue|Wed|Thu|Fri|Sat))?,\s*(1[0-2]|[1-9]):([0-5]\d)\s*(AM|PM)\s*[-–]\s*(1[0-2]|[1-9]):([0-5]\d)\s*(AM|PM)$/i);
  if (!match) return null;
  const [, first, last = first, startHour, startMinute, startPeriod, endHour, endMinute, endPeriod] = match;
  const dayIndex = day => days.findIndex(value => value.toLowerCase() === day.toLowerCase());
  const minutes = (hour, minute, period) => (Number(hour) % 12 + (period.toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(minute);
  const opensAt = minutes(startHour, startMinute, startPeriod);
  const closesAt = minutes(endHour, endMinute, endPeriod);
  if (closesAt <= opensAt) return null;
  return { startDay: dayIndex(first), endDay: dayIndex(last), opensAt, closesAt };
}

export function bestVisitTime(visits, hours) {
  const schedule = standardHours(hours);
  const windows = new Map();
  for (const { entry: { joinedAt }, servedAt, completedAt } of visits) {
    if (servedAt < joinedAt || servedAt > completedAt) continue;

    const parts = campusClock.formatToParts(joinedAt);
    const weekday = parts.find(part => part.type === 'weekday').value;
    const hour = Number(parts.find(part => part.type === 'hour').value);
    const day = days.indexOf(weekday);
    if (schedule) {
      const daysFromStart = (day - schedule.startDay + 7) % 7;
      const daysOpen = (schedule.endDay - schedule.startDay + 7) % 7;
      if (daysFromStart > daysOpen || hour * 60 < schedule.opensAt || (hour + 1) * 60 > schedule.closesAt) continue;
    }

    const key = day * 24 + hour;
    if (!windows.has(key)) windows.set(key, { weekday, hour, waits: [] });
    windows.get(key).waits.push((servedAt - joinedAt) / 60000);
  }

  const recommendations = [...windows.values()]
    .filter(({ waits }) => waits.length >= minimumVisits)
    .map(({ weekday, hour, waits }) => ({ weekday, hour, medianWaitMinutes: median(waits), sampleCount: waits.length }))
    .sort((a, b) => a.medianWaitMinutes - b.medianWaitMinutes || b.sampleCount - a.sampleCount
      || days.indexOf(a.weekday) - days.indexOf(b.weekday) || a.hour - b.hour);
  return recommendations[0] ?? null;
}
