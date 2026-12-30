import { describe, expect, it } from 'vitest';
import { addTodo, changeTerms, pauseRule, resumeRule, setAmount, tap, toggleOff, toggleTodo } from './actions';
import { addDays, at, dayRange } from './dates';
import { formOn } from './form';
import { readState } from './load';
import { emptyState } from './model';
import type { State } from './model';
import { MAX_NOTICES, planNotices } from './notices';
import { fromPreset, PRESETS } from './presets';
import { itemsOn, scoreOn, standing, yearOf } from './score';

const FIRST = '2027-01-01';
const LAST = '2027-12-31';

/** The same numbers every run, so a failure can be repeated. */
function dice(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const rules = [...PRESETS, { ...PRESETS[2], id: 'floss' }, { ...PRESETS[10], id: 'draw', cadence: { per: 'month', times: 2 } as const }];

/** A year of someone using the app, mostly keeping up. `seen` is called every evening. */
function live(seen?: (s: State, now: Date) => void): State {
  const roll = dice();
  let s: State = { ...emptyState(FIRST), rules: rules.map((p) => fromPreset(p, FIRST)) };
  const log = (day: string, now: Date, chance: number) => {
    for (const { rule, terms, done } of itemsOn(s, day)) {
      if (done || roll() > chance) continue;
      if (rule.kind === 'measure') s = setAmount(s, rule.id, day, 60 + roll() * 20, now);
      else if (roll() < 0.1) s = tap(s, rule.id, day, now);
      else s = setAmount(s, rule.id, day, rule.kind === 'count' ? terms.target : 1, now);
    }
  };
  for (const day of dayRange(FIRST, LAST)) {
    log(addDays(day, -1), at(day, '09:00'), 0.3);
    const now = at(day, '20:00');
    log(day, now, 0.8);
    log(day, now, 0.8);
    if (roll() < 0.04) s = toggleOff(s, day, now);
    if (roll() < 0.02) s = pauseRule(s, 'gym', now);
    if (roll() < 0.1) s = resumeRule(s, 'gym', now);
    if (roll() < 0.02) s = changeTerms(s, 'water', { target: 2 + Math.round(roll() * 2) }, now);
    if (roll() < 0.02) s = changeTerms(s, 'study', { cadence: roll() < 0.5 ? { per: 'day' } : { per: 'week', times: 4 } }, now);
    if (roll() < 0.1) s = addTodo(s, { id: day, text: 'Errand', day: addDays(day, 2), remindAt: '11:00' });
    if (roll() < 0.1 && s.todos.length) s = toggleTodo(s, s.todos.at(-1)!.id, now);
    seen?.(s, now);
  }
  return s;
}

describe('a year of use', () => {
  it('keeps every number in bounds, every day', () => {
    let day = FIRST;
    let moved = 0;
    live((s, now) => {
      const { integrity, streak, best } = standing(s, now);
      expect(integrity).toBeGreaterThanOrEqual(0);
      expect(integrity).toBeLessThanOrEqual(100);
      expect(best).toBeGreaterThanOrEqual(streak);
      if (integrity < 100 && integrity > 0) moved++;
      const { score, done, of } = scoreOn(s, day);
      expect(done).toBeLessThanOrEqual(of);
      if (score !== null) expect(score >= 0 && score <= 1).toBe(true);
      const plan = planNotices(s, now);
      expect(plan.length).toBeLessThanOrEqual(MAX_NOTICES);
      expect(new Set(plan.map((n) => n.id)).size).toBe(plan.length);
      expect(plan.every((n) => n.at > now && n.id > 0 && n.id < 1_000_000_000)).toBe(true);
      expect(readState(JSON.parse(JSON.stringify(s)), day)).toEqual(s);
      day = addDays(day, 1);
    });
    expect(moved).toBeGreaterThan(20);
  });

  it('only ever grows the form', () => {
    const s = live();
    let last = formOn(s, addDays(FIRST, -1)).reach;
    for (const day of dayRange(FIRST, LAST)) {
      const { reach } = formOn(s, day);
      expect(reach.every((r, i) => r >= last[i] && r < 1)).toBe(true);
      last = reach;
    }
    expect(last.every((r) => r > 0.4)).toBe(true);
  });

  it('is quick enough to work out while drawing', () => {
    const base = live();
    const now = at(LAST, '20:00');
    const calls: Record<string, (s: State) => unknown> = {
      items: (s) => itemsOn(s, LAST),
      standing: (s) => standing(s, now),
      year: (s) => yearOf(s, 2027, now),
      form: (s) => formOn(s, LAST),
      notices: (s) => planNotices(s, now),
      read: (s) => readState(JSON.parse(JSON.stringify(s)), LAST),
    };
    for (const [name, call] of Object.entries(calls)) {
      // A fresh copy each time, as after a tap, so nothing is already worked out.
      const times = Array.from({ length: 15 }, () => {
        const s = { ...base };
        const t = performance.now();
        call(s);
        return performance.now() - t;
      });
      const median = times.sort((a, b) => a - b)[7];
      if (process.env.TIMINGS) console.log(name, 'median', median.toFixed(2), 'worst', times.at(-1)!.toFixed(2), 'ms');
      expect(median, name).toBeLessThan(50);
    }
  });
});
