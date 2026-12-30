import { dateKey, shift } from './days';

export const MAX_HABITS = 8;
/** A day counts towards a streak when this much of it is done. */
export const KEPT = 0.8;

export interface Habit {
  id: string;
  name: string;
  /** What one tap adds, from 0 to 1. 1 means a single tap finishes it. */
  step: number;
  /** An optional amount to show, such as 2 "L". */
  goal?: number;
  unit?: string;
}

export interface Day {
  /** Habit id to how much of it is done, from 0 to 1. */
  p: Record<string, number>;
  /** How much of the whole day is done, fixed at the time it was logged. */
  share: number;
}

export type Days = Record<string, Day>;

export const ROOMS = ['#ff3d12', '#e9e6e1', '#1746ff', '#f2b8c6', '#b9d34a', '#17181b'];
export const METALS = ['Chrome', 'Gold', 'Oil', 'Pearl'] as const;
export const WIDGET_STYLES = ['colour', 'black', 'clear'] as const;

export interface Look {
  room: string;
  metal: (typeof METALS)[number];
  widget: (typeof WIDGET_STYLES)[number];
  card: 'poster' | 'photo';
  nums: boolean;
}

export interface Reminder {
  on: boolean;
  /** HH:MM, 24 hour. */
  time: string;
}

export interface Data {
  habits: Habit[];
  days: Days;
  look: Look;
  reminder: Reminder;
  /** When anything was last changed by the user, for sync. */
  changedAt: string;
}

export const DEFAULT_LOOK: Look = { room: ROOMS[0], metal: 'Chrome', widget: 'colour', card: 'poster', nums: true };
export const DEFAULT_REMINDER: Reminder = { on: false, time: '20:00' };

/** The next `count` local times for a daily HH:MM reminder, starting today if it is still ahead. */
export function reminderTimes(time: string, now: Date, count: number): Date[] {
  const [hour, minute] = time.split(':').map(Number);
  const first = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute) > now ? 0 : 1;
  return Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + first + i, hour, minute));
}

/** Generic starters only. Your own list comes from a setup file, which stays on your phone. */
export const STARTERS: Habit[] = [
  { id: 'sleep', name: 'Sleep', step: 1 },
  { id: 'water', name: 'Water', step: 0.25, goal: 2, unit: 'L' },
  { id: 'move', name: 'Move', step: 1 },
  { id: 'read', name: 'Read', step: 1 },
  { id: 'tidy', name: 'Tidy up', step: 1 },
];

export const freshData = (): Data => ({
  habits: STARTERS.map((h) => ({ ...h })),
  days: {},
  look: { ...DEFAULT_LOOK },
  reminder: { ...DEFAULT_REMINDER },
  changedAt: '',
});

const clamp = (x: number) => (x > 0.999 ? 1 : x > 0 ? x : 0);
export const progress = (day: Day | undefined, id: string) => day?.p[id] ?? 0;

export function shareOf(habits: Habit[], p: Record<string, number>): number {
  return habits.length ? clamp(habits.reduce((sum, h) => sum + (p[h.id] ?? 0), 0) / habits.length) : 0;
}

/** Recompute one day against the habits as they are now. */
export function withDay(days: Days, key: string, habits: Habit[], p: Record<string, number>): Days {
  return { ...days, [key]: { p, share: shareOf(habits, p) } };
}

/** One tap: add a step, or clear a habit that was already finished. */
export function tapped(habits: Habit[], days: Days, key: string, id: string): Days {
  const habit = habits.find((h) => h.id === id);
  if (!habit) return days;
  const was = progress(days[key], id);
  return withDay(days, key, habits, { ...days[key]?.p, [id]: was >= 1 ? 0 : clamp(was + habit.step) });
}

export const amount = (h: Habit, p: number): string =>
  h.goal ? (p >= 1 ? `${h.goal} ${h.unit ?? ''}` : `${+(p * h.goal).toFixed(2)} of ${h.goal} ${h.unit ?? ''}`).trim() : '';

const isKept = (days: Days, key: string) => (days[key]?.share ?? 0) >= KEPT - 1e-9;

/** Days in a row up to today. Today does not break the run until it is over. */
export function currentRun(days: Days, today = dateKey()): number {
  let key = isKept(days, today) ? today : shift(today, -1);
  let run = 0;
  while (isKept(days, key)) {
    run++;
    key = shift(key, -1);
  }
  return run;
}

export function bestRun(days: Days): number {
  let best = 0;
  let run = 0;
  let prev = '';
  for (const key of Object.keys(days).sort()) {
    run = isKept(days, key) ? (prev && shift(prev, 1) === key && run > 0 ? run + 1 : 1) : 0;
    best = Math.max(best, run);
    prev = key;
  }
  return best;
}

/**
 * The average day of each month, counting every day since you started (a skipped day is 0).
 * null for months with nothing to say.
 */
export function yearOf(days: Days, year: number, today = dateKey()): { months: (number | null)[]; average: number | null } {
  const first = Object.keys(days).sort()[0];
  const sums = Array<number>(12).fill(0);
  const counts = Array<number>(12).fill(0);
  if (first) {
    let key = first > `${year}-01-01` ? first : `${year}-01-01`;
    while (key <= today && key.startsWith(`${year}-`)) {
      const month = Number(key.slice(5, 7)) - 1;
      sums[month] += days[key]?.share ?? 0;
      counts[month]++;
      key = shift(key, 1);
    }
  }
  const total = counts.reduce((a, b) => a + b, 0);
  return {
    months: sums.map((s, i) => (counts[i] ? s / counts[i] : null)),
    average: total ? sums.reduce((a, b) => a + b, 0) / total : null,
  };
}

/**
 * Count the widget taps numbered after lastTap. lastTap is saved along with the days, so a tap that
 * is handed over twice (the app died before clearing it) is still only counted once.
 */
export function applyTaps(habits: Habit[], days: Days, lastTap: number, taps: { n: number; date: string; id: string }[]) {
  for (const tap of taps) {
    if (tap.n <= lastTap) continue;
    days = tapped(habits, days, tap.date, tap.id);
    lastTap = tap.n;
  }
  return { days, lastTap };
}
