const WITA_OFFSET_MS = 8 * 3600_000;

/** WITA (Asia/Makassar, UTC+8, no DST) calendar date of an instant, as YYYY-MM-DD. */
export function witaDate(instant: Date | string | number = new Date()): string {
  const ms = typeof instant === 'string' || typeof instant === 'number' ? new Date(instant).getTime() : instant.getTime();
  return new Date(ms + WITA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Today's WITA calendar date as YYYY-MM-DD. The single source of "today" for expiry logic. */
export function todayWita(now: Date = new Date()): string {
  return witaDate(now);
}

export function addDaysToDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is in the past. */
export function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00.000Z`).getTime();
  const b = new Date(`${to}T00:00:00.000Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
