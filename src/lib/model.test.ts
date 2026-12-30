import { describe, expect, it } from 'vitest';
import { fromVersion2, makeBackup, readBackup } from './backup';
import { dateKey, dayOfYear, shift } from './days';
import { MAX_HABITS, amount, reminderTimes, applyTaps, bestRun, currentRun, freshData, tapped, yearOf, type Days, type Habit } from './model';

const habits: Habit[] = [
  { id: 'a', name: 'A', step: 1 },
  { id: 'w', name: 'Water', step: 0.25, goal: 2, unit: 'L' },
];
const kept = { p: {}, share: 1 };

describe('days', () => {
  it('uses the local date just after midnight and just before it', () => {
    expect(dateKey(new Date(2026, 2, 8, 0, 30))).toBe('2026-03-08');
    expect(dateKey(new Date(2026, 2, 8, 23, 30))).toBe('2026-03-08');
  });
  it('steps across months, years and daylight saving', () => {
    expect(shift('2026-03-08', 1)).toBe('2026-03-09');
    expect(shift('2026-12-31', 1)).toBe('2027-01-01');
    expect(shift('2028-03-01', -1)).toBe('2028-02-29');
    expect(dayOfYear('2026-12-31')).toBe(365);
  });
});

describe('tapping', () => {
  it('adds a step at a time and scores the day', () => {
    let days: Days = {};
    days = tapped(habits, days, '2026-01-01', 'w');
    expect(days['2026-01-01']).toEqual({ p: { w: 0.25 }, share: 0.125 });
    for (let i = 0; i < 3; i++) days = tapped(habits, days, '2026-01-01', 'w');
    days = tapped(habits, days, '2026-01-01', 'a');
    expect(days['2026-01-01'].share).toBe(1);
  });
  it('finishes thirds exactly and clears a finished habit', () => {
    const third: Habit[] = [{ id: 't', name: 'T', step: 1 / 3 }];
    let days: Days = {};
    for (let i = 0; i < 3; i++) days = tapped(third, days, 'd', 't');
    expect(days.d.p.t).toBe(1);
    expect(tapped(third, days, 'd', 't').d.p.t).toBe(0);
  });
  it('ignores a habit that no longer exists', () => {
    expect(tapped(habits, {}, '2026-01-01', 'gone')).toEqual({});
  });
  it('words an amount', () => {
    expect(amount(habits[1], 0.5)).toBe('1 of 2 L');
    expect(amount(habits[1], 1)).toBe('2 L');
    expect(amount(habits[0], 1)).toBe('');
  });
});

describe('widget taps', () => {
  const taps = [
    { n: 5, date: '2026-01-01', id: 'w' },
    { n: 6, date: '2026-01-02', id: 'a' },
  ];
  it('counts each tap once, on the day it was made, however often it is handed over', () => {
    const first = applyTaps(habits, {}, 0, taps);
    expect(first.lastTap).toBe(6);
    expect(first.days['2026-01-01'].p.w).toBe(0.25);
    expect(first.days['2026-01-02'].p.a).toBe(1);
    expect(applyTaps(habits, first.days, first.lastTap, taps).days).toBe(first.days);
  });
});

describe('runs and years', () => {
  const days: Days = { '2026-01-01': kept, '2026-01-02': kept, '2026-01-03': kept, '2026-01-05': kept };

  it('keeps the current run alive until today is over', () => {
    expect(currentRun(days, '2026-01-04')).toBe(3);
    expect(currentRun(days, '2026-01-06')).toBe(1);
    expect(currentRun(days, '2026-01-07')).toBe(0);
  });
  it('breaks the best run on a gap or a missed day', () => {
    expect(bestRun(days)).toBe(3);
    expect(bestRun({ ...days, '2026-01-02': { p: {}, share: 0.5 } })).toBe(1);
  });
  it('counts skipped days as nothing, and only since the start', () => {
    const year = yearOf(days, 2026, '2026-01-08');
    expect(year.months[0]).toBeCloseTo(4 / 8);
    expect(year.months[1]).toBeNull();
    expect(yearOf({ '2026-02-10': kept }, 2026, '2026-02-10').months).toEqual([null, 1, ...Array(10).fill(null)]);
    expect(yearOf({}, 2026).average).toBeNull();
  });
});

describe('backups', () => {
  it('round-trips', () => {
    const data = { ...freshData(), days: { '2026-01-01': { p: { sleep: 1 }, share: 0.2 } } };
    const read = readBackup(makeBackup(data));
    expect(read.habits).toEqual(data.habits);
    expect(read.days).toEqual(data.days);
  });
  it('leaves history alone for a setup file', () => {
    const read = readBackup(JSON.stringify({ habits: [{ name: 'One' }, { name: 'Two', step: 0.5, goal: 10, unit: 'min' }] }));
    expect(read.days).toBeUndefined();
    expect(read.look).toBeUndefined();
    expect(read.habits).toHaveLength(2);
  });
  it('caps habits and keeps ids apart', () => {
    const read = readBackup(JSON.stringify({ habits: Array(12).fill({ name: 'Same' }) }));
    expect(read.habits).toHaveLength(MAX_HABITS);
    expect(new Set(read.habits!.map((h) => h.id)).size).toBe(MAX_HABITS);
  });
  it('refuses other files', () => {
    expect(() => readBackup('{"hello":1}')).toThrow();
    expect(() => readBackup('nonsense')).toThrow();
  });
});

describe('moving from version 2', () => {
  const state = {
    attributes: {},
    lastResetDate: new Date(2026, 0, 3, 12).toDateString(),
    protocols: [{ text: 'Sleep', isSystem: true }, { text: 'Stretch', isSystem: true }],
    tasks: [{ text: 'Sleep', isSystem: true, completed: true }],
    snapshots: [
      { date: '2026-01-02', tasksCompleted: 3, tasksTotal: 4 },
      { date: '2026-01-01', tasksCompleted: 0, tasksTotal: 4, synthetic: true },
    ],
  };
  it('brings across rules, history and what is ticked today', () => {
    const moved = fromVersion2(state, '2026-01-03');
    expect(moved.habits.map((h) => h.name)).toEqual(['Sleep', 'Stretch']);
    expect(moved.days['2026-01-02'].share).toBe(0.75);
    expect(moved.days['2026-01-01']).toBeUndefined();
    expect(moved.days['2026-01-03']).toEqual({ p: { sleep: 1 }, share: 0.5 });
  });
  it('reads a version 2 export', () => {
    expect(readBackup(JSON.stringify({ version: '2.0.0', data: state })).habits).toHaveLength(2);
  });
});

describe('reminderTimes', () => {
  it('starts today when the time is still ahead, else tomorrow, at local wall time', () => {
    const ahead = reminderTimes('20:00', new Date(2026, 11, 30, 17, 0), 3);
    expect(ahead.map((d) => [d.getDate(), d.getHours(), d.getMinutes()])).toEqual([[30, 20, 0], [31, 20, 0], [1, 20, 0]]);
    expect(reminderTimes('17:00', new Date(2026, 11, 30, 17, 0), 1)[0].getDate()).toBe(31);
  });
  it('keeps the hour across daylight saving', () => {
    expect(reminderTimes('08:30', new Date(2026, 2, 7, 12), 3).map((d) => d.getHours())).toEqual([8, 8, 8]);
  });
});
