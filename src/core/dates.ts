/**
 * Calendar days as local YYYY-MM-DD strings. Arithmetic goes through UTC noon so daylight saving
 * can never skip or repeat a day; only `dayOf` looks at the device's clock.
 */
export type Day = string;

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export function dayOf(d: Date): Day {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toUtc(day: Day): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
}

function fromUtc(ms: number): Day {
  return new Date(ms).toISOString().slice(0, 10);
}

export const addDays = (day: Day, n: number): Day => fromUtc(toUtc(day) + n * DAY_MS);

/** Whole days from a to b. Negative when b is earlier. */
export const daysBetween = (a: Day, b: Day): number => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

/** 0 = Monday … 6 = Sunday. */
export const weekday = (day: Day): number => (new Date(toUtc(day)).getUTCDay() + 6) % 7;

export const weekStart = (day: Day): Day => addDays(day, -weekday(day));
export const weekEnd = (day: Day): Day => addDays(weekStart(day), 6);
export const monthStart = (day: Day): Day => `${day.slice(0, 7)}-01`;

export function monthEnd(day: Day): Day {
  const [y, m] = day.split('-').map(Number);
  return fromUtc(Date.UTC(y, m, 0, 12));
}

/** Every day from a to b, both included. Empty when b is before a. */
export function dayRange(a: Day, b: Day): Day[] {
  const n = daysBetween(a, b);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => addDays(a, i));
}

/** The device-local moment of HH:MM on a day. */
export function at(day: Day, time: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

export function isDay(v: unknown): v is Day {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(toUtc(v)) && fromUtc(toUtc(v)) === v;
}

export const isTime = (v: unknown): v is string =>
  typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
