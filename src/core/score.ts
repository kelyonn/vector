import { addDays, at, dayOf, dayRange, daysBetween, monthEnd, monthStart, weekday, weekEnd, weekStart } from './dates';
import type { Day } from './dates';
import { AREAS } from './model';
import type { Aim, Area, Rule, State, Terms } from './model';

export const MISS_COST = 10;
export const KEPT_GAIN = 4;
const XP = { iron: 15, soft: 10 };

/** The terms in force on a day, or undefined when the rule was not running. */
export function termsOn(rule: Rule, day: Day): Terms | undefined {
  if (rule.until && day > rule.until) return undefined;
  if (rule.pauses?.some((p) => day >= p.from && (!p.to || day <= p.to))) return undefined;
  return rule.terms.filter((t) => t.from <= day).at(-1);
}

export const isOff = (state: State, day: Day): boolean => state.offDays.includes(day);

export const amountOn = (state: State, rule: Rule, day: Day): number | undefined => state.log[day]?.[rule.id];

/** How much of the rule was met that day, 0 to 1. */
function progressOn(state: State, rule: Rule, terms: Terms, day: Day): number {
  const amount = amountOn(state, rule, day);
  if (amount === undefined) return 0;
  if (rule.kind === 'measure') return 1;
  if (rule.kind === 'check') return amount > 0 ? 1 : 0;
  return terms.target > 0 ? Math.min(1, Math.max(0, amount / terms.target)) : 1;
}

interface Period {
  end: Day;
  quota: number;
  /** Days in the period on which the rule could be done. */
  open: Set<Day>;
  done: Set<Day>;
}

/** State is never mutated, so the periods worked out for one can be kept as long as it lives. */
const periods = new WeakMap<State, Map<string, Period>>();

/** The week or month around a day. The quota shrinks with days off, pauses and part-periods. */
function periodOf(state: State, rule: Rule, terms: Terms, day: Day): Period {
  const { cadence } = terms;
  if (cadence.per === 'day') throw new Error('A daily rule has no period');
  const week = cadence.per === 'week';
  const start = week ? weekStart(day) : monthStart(day);
  const key = `${rule.id}|${start}|${cadence.per}|${cadence.times}`;
  let cache = periods.get(state);
  if (!cache) periods.set(state, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) return hit;

  const end = week ? weekEnd(day) : monthEnd(day);
  const days = dayRange(start, end);
  const open = new Set(days.filter((d) => d >= state.startedOn && !isOff(state, d) && termsOn(rule, d)));
  const done = new Set(
    days.filter((d) => {
      const t = termsOn(rule, d);
      return t && progressOn(state, rule, t, d) >= 1;
    }),
  );
  const quota = Math.min(open.size, Math.round((cadence.times * open.size) / days.length));
  const period = { end, quota, open, done };
  cache.set(key, period);
  return period;
}

export interface Item {
  rule: Rule;
  terms: Terms;
  amount: number | undefined;
  progress: number;
  done: boolean;
  /**
   * due: owed today. For a weekly or monthly rule, no spare days are left.
   * free: still to do this period, but another day would do.
   * met: this period's share is already done.
   */
  owed: 'due' | 'free' | 'met';
  /** Done so far and needed this period. Absent on daily rules. */
  quota?: { done: number; of: number };
}

/** The rules to show on a day, in the user's order. */
export function itemsOn(state: State, day: Day): Item[] {
  return state.rules.flatMap((rule): Item[] => {
    const terms = termsOn(rule, day);
    if (!terms) return [];
    const progress = progressOn(state, rule, terms, day);
    const base = { rule, terms, amount: amountOn(state, rule, day), progress, done: progress >= 1 };
    if (terms.cadence.per === 'day') {
      const { on } = terms.cadence;
      return on && !on.includes(weekday(day)) ? [] : [{ ...base, owed: 'due' }];
    }
    const { quota, open, done } = periodOf(state, rule, terms, day);
    if (quota === 0) return [];
    const before = [...done].filter((d) => d < day).length;
    const left = [...open].filter((d) => d >= day).length;
    const need = quota - before;
    const owed = need <= 0 ? 'met' : need >= left ? 'due' : 'free';
    return [{ ...base, owed, quota: { done: done.size, of: quota } }];
  });
}

/** What counts towards the day: everything due, plus anything extra that was done. */
const counted = (items: Item[]): Item[] => items.filter((i) => i.owed === 'due' || i.done);

export interface DayScore {
  done: number;
  of: number;
  /** 0 to 1, with part credit for part-filled counts. Null when nothing was asked. */
  score: number | null;
}

export function scoreOn(state: State, day: Day): DayScore {
  if (isOff(state, day)) return { done: 0, of: 0, score: null };
  if (day < state.startedOn) {
    const old = state.legacy?.days[day];
    return old && old.total > 0
      ? { done: old.done, of: old.total, score: Math.min(1, old.done / old.total) }
      : { done: 0, of: 0, score: null };
  }
  const items = counted(itemsOn(state, day));
  if (!items.length) return { done: 0, of: 0, score: null };
  return {
    done: items.filter((i) => i.done).length,
    of: items.length,
    score: items.reduce((s, i) => s + i.progress, 0) / items.length,
  };
}

/** Yesterday stays open for logging until the closing time. Everything older is settled. */
export function lastClosedDay(state: State, now: Date): Day {
  const yesterday = addDays(dayOf(now), -1);
  return now >= at(dayOf(now), state.settings.closesAt) ? yesterday : addDays(yesterday, -1);
}

export function canLog(state: State, day: Day, now: Date): boolean {
  return day <= dayOf(now) && day > lastClosedDay(state, now) && day >= state.startedOn;
}

/**
 * Iron rules judged on a day, and the ones that failed. Daily rules are judged every day; weekly and
 * monthly ones once, on the period's last day, so four missed gym days cost the same as one.
 */
export function ironOn(state: State, day: Day): { judged: number; missed: Rule[] } {
  const missed: Rule[] = [];
  let judged = 0;
  for (const rule of state.rules) {
    const terms = termsOn(rule, day);
    if (!terms?.iron) continue;
    if (terms.cadence.per === 'day') {
      if (isOff(state, day)) continue;
      const { on } = terms.cadence;
      if (on && !on.includes(weekday(day))) continue;
      judged++;
      if (progressOn(state, rule, terms, day) < 1) missed.push(rule);
    } else {
      const { end, quota, done } = periodOf(state, rule, terms, day);
      if (day !== end || quota === 0) continue;
      judged++;
      if (done.size < quota) missed.push(rule);
    }
  }
  return { judged, missed };
}

export interface Standing {
  integrity: number;
  /** Days in a row with every iron rule kept. Days off neither add nor break. */
  streak: number;
  best: number;
}

export function standing(state: State, now: Date): Standing {
  let integrity = 100;
  let streak = 0;
  let best = 0;
  const settle = (missed: number) => {
    streak = missed ? 0 : streak + 1;
    best = Math.max(best, streak);
  };
  const closed = lastClosedDay(state, now);
  for (const day of dayRange(state.startedOn, closed)) {
    const { judged, missed } = ironOn(state, day);
    if (!judged) continue;
    integrity = missed.length
      ? Math.max(0, integrity - MISS_COST * missed.length)
      : Math.min(100, integrity + KEPT_GAIN);
    settle(missed.length);
  }
  // Open days can only help: they count once they are complete, and cannot break anything yet.
  for (const day of dayRange(addDays(closed, 1), dayOf(now))) {
    if (day < state.startedOn) continue;
    const { judged, missed } = ironOn(state, day);
    if (!judged) continue;
    if (missed.length) break;
    settle(0);
  }
  return { integrity, streak, best };
}

/** XP needed to reach a level: 0, 50, 150, 300, … Steady effort levels up fast at first, then slower. */
export const xpForLevel = (level: number): number => 25 * level * (level - 1);

export interface Level {
  xp: number;
  level: number;
  /** How far into the level, 0 to 1. */
  into: number;
}

export function levelOf(xp: number): Level {
  const level = Math.floor((1 + Math.sqrt(1 + (4 * xp) / 25)) / 2);
  return { xp, level, into: (xp - xpForLevel(level)) / (xpForLevel(level + 1) - xpForLevel(level)) };
}

/** XP per area up to and including a day. */
export function areaXp(state: State, through: Day): Record<Area, number> {
  const xp = Object.fromEntries(AREAS.map((a) => [a, state.legacy?.xp[a] ?? 0])) as Record<Area, number>;
  const byId = new Map(state.rules.map((r) => [r.id, r]));
  for (const [day, entries] of Object.entries(state.log)) {
    if (day > through) continue;
    for (const id of Object.keys(entries)) {
      const rule = byId.get(id);
      const terms = rule && termsOn(rule, day);
      if (terms && progressOn(state, rule, terms, day) >= 1) xp[rule.area] += terms.iron ? XP.iron : XP.soft;
    }
  }
  return xp;
}

export function levels(state: State, through: Day): { areas: Record<Area, Level>; overall: Level } {
  const xp = areaXp(state, through);
  return {
    areas: Object.fromEntries(AREAS.map((a) => [a, levelOf(xp[a])])) as Record<Area, Level>,
    overall: levelOf(AREAS.reduce((s, a) => s + xp[a], 0) / AREAS.length),
  };
}

export interface YearDay {
  day: Day;
  score: number | null;
  off: boolean;
  future: boolean;
}

export interface Year {
  days: YearDay[];
  /** Average score per month, null where nothing was asked. */
  months: (number | null)[];
  average: number | null;
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function yearOf(state: State, year: number, now: Date): Year {
  const today = dayOf(now);
  const days = dayRange(`${year}-01-01`, `${year}-12-31`).map((day): YearDay => {
    const future = day > today;
    return { day, future, off: isOff(state, day), score: future ? null : scoreOn(state, day).score };
  });
  // Today is still being filled in, so it is drawn but does not drag the averages down.
  const settled = days.filter((d) => d.day < today && d.score !== null);
  return {
    days,
    months: Array.from({ length: 12 }, (_, m) =>
      mean(settled.filter((d) => Number(d.day.slice(5, 7)) === m + 1).map((d) => d.score as number)),
    ),
    average: mean(settled.map((d) => d.score as number)),
  };
}

export interface AimStatus {
  aim: Aim;
  value: number;
  /** Share of the way from start to end, 0 to 1. */
  done: number;
  /** Where a steady pace would be today. */
  expected: number;
  onPace: boolean;
}

/** Progress on a rule's long-range line: the latest reading, or the total since it began. */
export function aimStatus(state: State, rule: Rule, today: Day): AimStatus | null {
  const { aim } = rule;
  if (!aim) return null;
  const readings = Object.keys(state.log)
    .filter((d) => d >= aim.from && d <= today && state.log[d][rule.id] !== undefined)
    .sort()
    .map((d) => state.log[d][rule.id]);
  const value =
    rule.kind === 'measure' ? (readings.at(-1) ?? aim.start) : readings.reduce((a, b) => a + b, aim.start);
  const span = aim.end - aim.start;
  const total = daysBetween(aim.from, aim.by);
  const time = total > 0 ? Math.min(1, Math.max(0, daysBetween(aim.from, today) / total)) : 1;
  const done = span === 0 ? 1 : (value - aim.start) / span;
  return {
    aim,
    value,
    done: Math.min(1, Math.max(0, done)),
    expected: aim.start + span * time,
    onPace: done >= time,
  };
}
