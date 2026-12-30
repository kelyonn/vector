import { describe, expect, it } from 'vitest';
import { addRule, addTodo, changeTerms, offDaysUsed, pauseRule, resumeRule, retireRule, setAmount, tap, toggleOff } from './actions';
import { addDays, at, dayOf, dayRange, daysBetween, monthEnd, weekday, weekStart } from './dates';
import type { Day } from './dates';
import { fromV2, readState } from './load';
import { emptyState } from './model';
import type { Cadence, Rule, State } from './model';
import { MAX_NOTICES, planNotices } from './notices';
import { fromPreset, PRESETS } from './presets';
import { aimStatus, canLog, itemsOn, levelOf, levels, scoreOn, standing, xpForLevel, yearOf } from './score';

// 4 January 2027 is a Monday.
const MON = '2027-01-04';
const d = (n: number): Day => addDays(MON, n);
const evening = (day: Day) => at(day, '20:00');

const rule = (id: string, cadence: Cadence = { per: 'day' }, extra: Partial<Rule> = {}, iron = true, target = 1): Rule => ({
  id, name: id, area: 'strength', kind: 'check', terms: [{ from: MON, cadence, target, iron }], ...extra,
});
const make = (rules: Rule[], log: State['log'] = {}): State => ({ ...emptyState(MON), rules, log });
const doneOn = (id: string, days: Day[]) => Object.fromEntries(days.map((x) => [x, { [id]: 1 }]));

describe('dates', () => {
  it('handles weeks, months and leap years', () => {
    expect(weekday(MON)).toBe(0);
    expect(weekStart('2027-01-10')).toBe(MON);
    expect(monthEnd('2028-02-10')).toBe('2028-02-29');
    expect(dayRange('2027-01-01', '2027-12-31')).toHaveLength(365);
  });
  it('does not skip or repeat a day when the clocks change', () => {
    expect(addDays('2027-03-13', 1)).toBe('2027-03-14');
    expect(addDays('2027-03-14', 1)).toBe('2027-03-15');
    expect(daysBetween('2027-03-01', '2027-04-01')).toBe(31);
  });
  it('closes yesterday at noon on the days the clocks change', () => {
    for (const day of ['2027-03-14', '2027-11-07']) {
      const s = { ...emptyState('2027-01-01'), rules: [rule('a')] };
      expect(canLog(s, addDays(day, -1), at(day, '11:59'))).toBe(true);
      expect(canLog(s, addDays(day, -1), at(day, '12:00'))).toBe(false);
      expect(dayOf(at(day, '02:30'))).toBe(day);
    }
  });
  it('uses the local day either side of midnight', () => {
    expect(dayOf(new Date(2027, 0, 4, 0, 5))).toBe(MON);
    expect(dayOf(new Date(2027, 0, 4, 23, 55))).toBe(MON);
  });
});

describe('daily score', () => {
  it('gives part credit for a part-filled count', () => {
    const water = rule('water', { per: 'day' }, { kind: 'count' }, true, 3);
    const s = make([water, rule('gym')], { [MON]: { water: 1.5, gym: 1 } });
    expect(scoreOn(s, MON)).toEqual({ done: 1, of: 2, score: 0.75 });
  });
  it('leaves out rules not asked for that weekday, and has no score when nothing is', () => {
    const s = make([rule('x', { per: 'day', on: [2] })]);
    expect(scoreOn(s, MON).score).toBeNull();
    expect(scoreOn(s, d(2)).score).toBe(0);
  });
  it('judges the past by the terms it was lived under', () => {
    let s = make([rule('water', { per: 'day' }, { kind: 'count' }, true, 2)], { [MON]: { water: 2 } });
    s = changeTerms(s, 'water', { target: 4 }, evening(d(1)));
    s = setAmount(s, 'water', d(1), 2, evening(d(1)));
    expect(scoreOn(s, MON).score).toBe(1);
    expect(scoreOn(s, d(1)).score).toBe(0.5);
  });
});

describe('weekly rules', () => {
  const gym = rule('gym', { per: 'week', times: 4 });
  it('are free until no spare days are left', () => {
    const owed = (n: number) => itemsOn(make([gym]), d(n))[0].owed;
    expect([owed(0), owed(2), owed(3), owed(4)]).toEqual(['free', 'free', 'due', 'due']);
  });
  it('stop asking once met, and an extra still counts', () => {
    const s = make([gym], doneOn('gym', [d(0), d(1), d(2), d(3), d(5)]));
    expect(itemsOn(s, d(4))[0].owed).toBe('met');
    expect(scoreOn(s, d(4)).score).toBeNull();
    expect(scoreOn(s, d(5)).score).toBe(1);
  });
  it('cost one miss for the whole week, not one a day', () => {
    const s = make([gym]);
    expect(standing(s, evening(d(6))).integrity).toBe(100);
    expect(standing(s, evening(d(7))).integrity).toBe(90);
  });
  it('ask for less in a part week', () => {
    const late = { ...gym, terms: [{ ...gym.terms[0], from: d(4) }] };
    expect(itemsOn(make([late]), d(4))[0].quota).toEqual({ done: 0, of: 2 });
  });
  it('ask for less when days are taken off', () => {
    const s = { ...make([gym]), offDays: [d(0), d(1)] };
    expect(itemsOn(s, d(2))[0].quota?.of).toBe(3);
  });
});

describe('changes partway through', () => {
  it('asks for less in the week the app was started, whenever the rule says it began', () => {
    const gym = rule('gym', { per: 'week', times: 4 });
    const s = { ...make([gym]), startedOn: d(4) };
    expect(itemsOn(s, d(4))[0].quota).toEqual({ done: 0, of: 2 });
  });
  it('judges a week by the terms it ends on, counting what was done before the change', () => {
    let s = make([rule('gym', { per: 'week', times: 5 })], doneOn('gym', [d(0), d(1)]));
    s = changeTerms(s, 'gym', { cadence: { per: 'week', times: 2 } }, evening(d(3)));
    expect(itemsOn(s, d(3))[0].owed).toBe('met');
    expect(standing(s, evening(d(7))).integrity).toBe(100);
  });
  it('asks nothing of a rule that starts later', () => {
    const s = make([{ ...rule('a'), terms: [{ ...rule('a').terms[0], from: d(3) }] }]);
    expect(itemsOn(s, d(2))).toHaveLength(0);
    expect(standing(s, evening(d(3))).integrity).toBe(100);
    expect(setAmount(s, 'a', MON, 1, evening(MON))).toBe(s);
  });
});

describe('integrity and streak', () => {
  const s = make([rule('a'), rule('b')], { [d(0)]: { a: 1, b: 1 }, [d(1)]: { a: 1 }, [d(2)]: { a: 1, b: 1 } });
  it('drops 10 per miss, regains 4 per clean day', () => {
    expect(standing(s, evening(d(2))).integrity).toBe(90);
    expect(standing(s, evening(d(3))).integrity).toBe(94);
    expect(standing(s, evening(d(4))).integrity).toBe(74);
  });
  it('holds yesterday open until noon', () => {
    expect(standing(s, at(d(2), '09:00')).integrity).toBe(100);
    expect(standing(s, at(d(2), '12:00')).integrity).toBe(90);
    expect(canLog(s, d(1), at(d(2), '11:59'))).toBe(true);
    expect(canLog(s, d(1), at(d(2), '12:00'))).toBe(false);
    expect(canLog(s, d(3), at(d(2), '09:00'))).toBe(false);
  });
  it('counts today once complete and does not break while it is open', () => {
    const run = make([rule('a')], doneOn('a', [d(0), d(1)]));
    expect(standing(run, evening(d(2))).streak).toBe(2);
    expect(standing(tap(run, 'a', d(2), evening(d(2))), evening(d(2))).streak).toBe(3);
  });
  it('charges for every day away, and stays within 0 and 100', () => {
    expect(standing(make([rule('a')]), evening(d(3))).integrity).toBe(70);
    expect(standing(make([rule('a')]), evening(d(40))).integrity).toBe(0);
  });
  it('lets a day off neither break nor extend the streak', () => {
    const base = make([rule('a')], doneOn('a', [d(0), d(2)]));
    expect(standing({ ...base, offDays: [d(1)] }, evening(d(3)))).toEqual({ integrity: 100, streak: 2, best: 2 });
  });
  it('limits days off to the monthly allowance', () => {
    let t = make([rule('a')]);
    for (const n of [0, 1, 2]) t = toggleOff(t, d(n), evening(d(n)));
    expect(t.offDays).toEqual([d(0), d(1)]);
    expect(toggleOff(t, d(1), evening(d(1))).offDays).toEqual([d(0)]);
  });
});

describe('tapping', () => {
  const now = evening(MON);
  it('flips a check, and undo takes the XP back too', () => {
    const before = make([rule('a')]);
    const after = tap(before, 'a', MON, now);
    expect(levels(after, MON).areas.strength.xp).toBe(15);
    expect(tap(after, 'a', MON, now)).toEqual(before);
  });
  it('steps a count to its target, then clears it', () => {
    let s = make([rule('w', { per: 'day' }, { kind: 'count', quick: [0.1] }, true, 0.3)]);
    for (let i = 0; i < 3; i++) s = tap(s, 'w', MON, now);
    expect(s.log[MON].w).toBe(0.3);
    expect(tap(s, 'w', MON, now).log[MON]).toBeUndefined();
  });
  it('refuses a settled day', () => {
    const s = make([rule('a')]);
    expect(tap(s, 'a', MON, evening(d(5)))).toBe(s);
  });
});

describe('pausing and retiring', () => {
  it('asks nothing while paused and picks up again after', () => {
    let s = pauseRule(make([rule('a')], doneOn('a', [MON])), 'a', evening(d(1)));
    expect(itemsOn(s, d(2))).toHaveLength(0);
    s = resumeRule(s, 'a', evening(d(5)));
    expect(itemsOn(s, d(4))).toHaveLength(0);
    expect(itemsOn(s, d(5))).toHaveLength(1);
    expect(standing(s, evening(d(5))).integrity).toBe(100);
  });
  it('keeps history when retired, and removes one that never ran', () => {
    const s = make([rule('a')], doneOn('a', [MON]));
    const retired = retireRule(s, 'a', evening(d(3)));
    expect(scoreOn(retired, MON).score).toBe(1);
    expect(itemsOn(retired, d(3))).toHaveLength(0);
    expect(retireRule(s, 'a', evening(MON)).rules).toHaveLength(0);
  });
});

describe('retiring twice and starting again', () => {
  const old = retireRule(make([rule('a')], doneOn('a', [MON])), 'a', evening(d(1)));
  it('does not stretch a retired rule over the days since', () => {
    expect(retireRule(old, 'a', evening(d(9)))).toBe(old);
  });
  it('takes a retired rule up again without charging for the gap', () => {
    const fresh = { ...rule('a'), terms: [{ ...rule('a').terms[0], from: d(5) }] };
    const s = addRule(old, fresh);
    expect(s.rules.map((r) => r.id)).toEqual(['a', 'a-2']);
    expect(standing(s, evening(d(5))).integrity).toBe(100);
    expect(scoreOn(s, MON).score).toBe(1);
  });
  it('does not add a running rule twice', () => {
    const s = make([rule('a')]);
    expect(addRule(s, rule('a'))).toBe(s);
  });
});

describe('levels, year and aims', () => {
  it('levels up exactly on the threshold', () => {
    for (const l of [1, 2, 9, 40]) expect(levelOf(xpForLevel(l)).level).toBe(l);
    expect(levelOf(xpForLevel(9) - 1).level).toBe(8);
  });
  it('averages finished days only', () => {
    const y = yearOf(make([rule('a')], doneOn('a', [d(0)])), 2027, evening(d(2)));
    expect(y.days).toHaveLength(365);
    expect(y.average).toBe(0.5);
    expect(y.months[0]).toBe(0.5);
    expect(y.months[1]).toBeNull();
    expect(y.days.at(-1)?.future).toBe(true);
  });
  it('tracks a falling aim by its latest reading, and a total by its sum', () => {
    const aim = { from: MON, by: d(100), start: 90, end: 80 };
    const w = rule('w', { per: 'week', times: 1 }, { kind: 'measure', aim });
    const s = make([w], { [d(7)]: { w: 89 }, [d(49)]: { w: 84 } });
    expect(aimStatus(s, w, d(50))).toMatchObject({ value: 84, done: 0.6, expected: 85, onPace: true });
    expect(aimStatus(s, w, d(80))?.onPace).toBe(false);
    const b = rule('b', { per: 'month', times: 1 }, { aim: { ...aim, start: 0, end: 4 } });
    expect(aimStatus(make([b], doneOn('b', [d(3), d(33)])), b, d(50))).toMatchObject({ value: 2, onPace: true });
  });
  it('works out ten full years quickly', () => {
    const rules = PRESETS.map((p) => fromPreset(p, '2017-01-01'));
    const s = { ...make(rules), startedOn: '2017-01-01' };
    const t = performance.now();
    standing(s, at('2026-12-31', '20:00'));
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe('notifications', () => {
  const water = rule('Water', { per: 'day' }, { kind: 'count', unit: 'L', quick: [0.5], remindAt: '16:00' }, true, 3);
  const early = at(MON, '07:00');
  const todays = (s: State, now: Date) => planNotices(s, now).filter((n) => n.day === dayOf(now));
  it('sends a morning list, the reminder and a last call', () => {
    const s = make([water], { [MON]: { Water: 1 } });
    expect(todays(s, early).map((n) => [n.title, n.body])).toEqual([
      ['1 due today', 'Water'],
      ['Water', 'Water, 2 L to go.'],
      ['1 iron rule left tonight', 'Water, 2 L to go.'],
    ]);
  });
  it('says nothing more about a rule once it is done', () => {
    expect(todays(make([water], { [MON]: { Water: 3 } }), early)).toEqual([]);
  });
  it('warns while yesterday can still be saved', () => {
    const n = todays(make([water]), at(d(1), '07:00'))[0];
    expect(n.title).toBe('Yesterday is still open');
    expect(n.body).toContain('12:00');
  });
  it('stays quiet on a day off and when switched off', () => {
    const s = make([water]);
    expect(todays({ ...s, offDays: [MON] }, early)).toEqual([]);
    expect(planNotices({ ...s, settings: { ...s.settings, notify: false } }, early)).toEqual([]);
  });
  it('reminds of a monthly rule only on Mondays until it is pressing', () => {
    const book = rule('Book', { per: 'month', times: 1 }, { remindAt: '21:00' }, false);
    const days = planNotices(make([book]), early).filter((n) => n.title === 'Book').map((n) => n.day);
    expect(days).toEqual([MON]);
  });
  it('sends one-off reminders and the Sunday review', () => {
    const s = addTodo(make([]), { id: 't', text: 'Pay rent', day: d(1), remindAt: '10:00' });
    expect(planNotices(s, early).map((n) => n.title)).toEqual(['Pay rent', 'Your week']);
  });
  it('keeps the id of a reminder when others are done or ticked off', () => {
    const rules = ['a', 'b', 'c'].map((id, i) => rule(id, { per: 'day' }, { remindAt: `1${i}:00` }));
    let s = make(rules);
    for (const id of ['t', 'u']) s = addTodo(s, { id, text: id, day: MON, remindAt: '15:00' });
    const idOf = (state: State, title: string) => todays(state, early).find((n) => n.title === title)?.id;
    const later = { ...tap(s, 'a', MON, early), todos: s.todos.map((t) => (t.id === 't' ? { ...t, doneOn: MON } : t)) };
    for (const title of ['b', 'c', 'u']) expect(idOf(later, title)).toBe(idOf(s, title));
  });
  it('covers a week ahead with unique ids, in order, under the iOS limit', () => {
    const many = Array.from({ length: 15 }, (_, i) => rule(`r${i}`, { per: 'day' }, { remindAt: `1${i % 10}:${i < 10 ? '00' : '30'}` }));
    const plan = planNotices(make(many), early);
    expect(plan).toHaveLength(MAX_NOTICES);
    expect(new Set(plan.map((n) => n.id)).size).toBe(plan.length);
    expect(plan.every((n, i) => !i || n.at >= plan[i - 1].at)).toBe(true);
    expect(planNotices(make([water]), early).at(-1)?.day).toBe(d(6));
  });
});

describe('loading', () => {
  it('reads back what it saved, and starts from a rules-only file', () => {
    const s = make(PRESETS.map((p) => fromPreset(p, MON)), { [MON]: { gym: 1 } });
    expect(readState(JSON.parse(JSON.stringify(s)), MON)).toEqual(s);
    expect(readState({ schema: 3, rules: s.rules }, MON).startedOn).toBe(MON);
  });
  it('drops what it cannot use, and never starts in the future', () => {
    const s = readState(
      {
        schema: 3, startedOn: d(9), rules: [rule('a')], offDays: [MON, MON, 'soon'], todos: [null, { id: 1 }],
        log: { [MON]: { a: 1, gone: 1 }, '2027-02-30': { a: 1 }, [d(1)]: { a: 'x' }, [d(2)]: null },
        settings: { morning: '25:00', closesAt: '10:00', offDaysPerMonth: -1 }, legacy: { xp: { mind: -5, work: 9, other: 1 } },
      },
      MON,
    );
    expect(s).toMatchObject({ startedOn: MON, log: { [MON]: { a: 1 } }, todos: [] });
    expect(Object.keys(s.log)).toEqual([MON]);
    expect(offDaysUsed(s, MON)).toBe(1);
    expect(s.settings).toMatchObject({ morning: '08:00', closesAt: '10:00', offDaysPerMonth: 2 });
    expect(s.legacy?.xp).toEqual({ work: 9 });
  });
  it('names what is wrong with a bad file', () => {
    expect(() => readState({}, MON)).toThrow('not a Vector 3 file');
    const bad = { ...rule('gym'), terms: [{ from: MON, target: 1, cadence: { per: 'week', times: 0 } }] };
    expect(() => readState({ schema: 3, rules: [bad] }, MON)).toThrow('Rule "gym"');
  });
  it('brings version 2 over', () => {
    const now = evening(MON);
    const iso = now.toISOString();
    const s = fromV2(
      {
        protocols: [{ id: 'p1', text: 'Sleep', type: 'mind' }, { id: 'p2', text: 'Water', type: 'strength' }],
        tasks: [
          { id: 'p1', text: 'Sleep', type: 'mind', isSystem: true, completed: true, completedAt: iso },
          { id: 'p2', text: 'Water', type: 'strength', isSystem: true, completed: false },
          { id: 't1', text: 'Stretch', type: 'strength', completed: false, recurrence: 'weekdays' },
          { id: 't2', text: 'Taxes', type: 'work', completed: false, recurrence: 'none', dueDate: d(3) },
          { id: 't3', text: 'Old', type: 'work', completed: true },
        ],
        snapshots: [
          { date: d(-1), tasksCompleted: 3, tasksTotal: 4 },
          { date: d(-2), tasksCompleted: 0, tasksTotal: 4, synthetic: true },
        ],
        attributes: { work: { level: 7, currentXP: 50, xpToNextLevel: 100 } },
      },
      now,
    );
    expect(s.rules.map((r) => [r.name, r.terms[0].iron])).toEqual([['Sleep', true], ['Water', true], ['Stretch', false]]);
    expect(s.log[MON]).toEqual({ p1: 1 });
    expect(s.todos).toEqual([{ id: 't2', text: 'Taxes', day: d(3) }]);
    expect(scoreOn(s, d(-1)).score).toBe(0.75);
    expect(scoreOn(s, d(-2)).score).toBeNull();
    expect(levels(s, MON).areas.work).toMatchObject({ level: 7, into: 0.5 });
    expect(standing(s, now).integrity).toBe(100);
    expect(readState(JSON.parse(JSON.stringify(s)), MON)).toEqual(s);
  });
});
