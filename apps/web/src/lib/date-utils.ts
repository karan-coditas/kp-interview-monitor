/** Format a Date to YYYY-MM-DD */
export function toDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Format a Date to HH:mm */
export function toTimeString(d: Date): string {
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** Format a Date to "dd MMM" e.g. "14 Dec" */
export function toDayMonth(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

/** Format a Date to "dd MMM HH:mm" */
export function toDayMonthTime(d: Date): string {
  return `${toDayMonth(d)} ${toTimeString(d)}`;
}

/** Format a Date to "dd MMM HH:mm:ss" */
export function toDayMonthTimeSec(d: Date): string {
  const sec = String(d.getSeconds()).padStart(2, '0');
  return `${toDayMonthTime(d)}:${sec}`;
}

/** Subtract days from today and return YYYY-MM-DD */
export function subDaysString(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toDateString(d);
}

/** Today as YYYY-MM-DD */
export function todayString(): string {
  return toDateString(new Date());
}

/** Tomorrow as YYYY-MM-DD */
export function tomorrowString(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toDateString(d);
}
