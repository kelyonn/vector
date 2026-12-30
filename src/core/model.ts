import type { Day } from './dates';

export const AREAS = ['strength', 'intellect', 'create', 'mind', 'work', 'others'] as const;
export type Area = (typeof AREAS)[number];

/**
 * How often a rule is owed.
 * - daily: every day, or only on the listed weekdays (0 = Monday)
 * - week / month: `times` in that period, on whichever days suit
 */
export type Cadence =
  | { per: 'day'; on?: number[] }
  | { per: 'week'; times: number }
  | { per: 'month'; times: number };

/**
 * What one tap records.
 * - check: done or not
 * - count: adds up over the day until it reaches the target (water, protein)
 * - measure: a reading, where the latest wins and any reading counts as done (weight)
 */
export type Kind = 'check' | 'count' | 'measure';

/** The part of a rule that can change over time. History is judged by the terms in force that day. */
export interface Terms {
  from: Day;
  cadence: Cadence;
  /** Daily amount for a count. Ignored by check and measure. */
  target: number;
  /** Iron rules cost integrity when missed. The rest only cost the day's score. */
  iron: boolean;
}

/** A long-range line to follow, such as a reading going from one number to another by a date. */
export interface Aim {
  from: Day;
  start: number;
  by: Day;
  end: number;
}

export interface Rule {
  id: string;
  name: string;
  area: Area;
  kind: Kind;
  unit?: string;
  /** Amounts offered as one-tap buttons on a count or measure. */
  quick?: number[];
  /** Oldest first. The first entry's `from` is the day the rule starts. */
  terms: Terms[];
  /** Last day the rule applies. Set when it is retired, so its history stays. */
  until?: Day;
  /** Stretches when the rule is not owed. One with no `to` is still running. */
  pauses?: { from: Day; to?: Day }[];
  remindAt?: string;
  aim?: Aim;
}

export interface Todo {
  id: string;
  text: string;
  day: Day;
  remindAt?: string;
  doneOn?: Day;
}

export interface Settings {
  notify: boolean;
  morning: string;
  lastCall: string;
  review: string;
  /** Until this time, yesterday can still be logged. */
  closesAt: string;
  offDaysPerMonth: number;
}

/** A day kept from version 2, where only the totals were recorded. */
export interface OldDay {
  done: number;
  total: number;
}

/**
 * Everything the app saves. Scores, streaks, levels and integrity are all worked out from this, so
 * there is no midnight job to miss and undoing a tap undoes everything it caused.
 */
export interface State {
  schema: 3;
  startedOn: Day;
  rules: Rule[];
  log: Record<Day, Record<string, number>>;
  offDays: Day[];
  todos: Todo[];
  settings: Settings;
  legacy?: { days: Record<Day, OldDay>; xp: Partial<Record<Area, number>> };
}

export const DEFAULT_SETTINGS: Settings = {
  notify: true,
  morning: '08:00',
  lastCall: '21:30',
  review: '19:00',
  closesAt: '12:00',
  offDaysPerMonth: 2,
};

export function emptyState(today: Day): State {
  return {
    schema: 3,
    startedOn: today,
    rules: [],
    log: {},
    offDays: [],
    todos: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}
