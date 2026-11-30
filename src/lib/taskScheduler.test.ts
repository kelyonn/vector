import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getNextScheduledDate, getTasksByStatus, isTaskOverdue } from './taskScheduler';
import { localDay, task } from '@/test/fixtures';

vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {} }));

// Monday 30 Nov 2026, 10:00 local time.
const NOW = new Date(2026, 10, 30, 10, 0, 0);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const local = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h, 0, 0);
const next = (from: Date, r: Parameters<typeof getNextScheduledDate>[1]) => {
  const out = getNextScheduledDate(from.toISOString(), r);
  return out ? new Date(out) : null;
};

describe('recurring tasks (BUG-001, BUG-035)', () => {
  it('returns nothing for a one-off task', () => {
    expect(getNextScheduledDate(NOW.toISOString(), 'none')).toBeNull();
  });

  it('moves a daily task to tomorrow at the same local time', () => {
    const d = next(local(2026, 11, 30, 18), 'daily')!;
    expect([d.getDate(), d.getHours()]).toEqual([1, 18]);
  });

  it('skips the weekend for a weekday task scheduled on Friday', () => {
    const d = next(local(2026, 12, 4, 18), 'weekdays')!; // Fri 4 Dec, still in the future
    expect(d.getDay()).toBe(1);
    expect(d.getDate()).toBe(7);
  });

  it('goes from Sunday to Saturday for a weekend task', () => {
    const d = next(local(2026, 12, 6), 'weekends')!; // Sun 6 Dec
    expect([d.getDay(), d.getDate()]).toEqual([6, 12]);
  });

  it('catches up past now when the app was closed for a while, instead of scheduling in the past', () => {
    const d = next(local(2026, 11, 1), 'weekly')!; // Sun 1 Nov, weeks ago
    expect(d.getTime()).toBeGreaterThan(NOW.getTime());
    expect(d.getDay()).toBe(0);
    expect(d.getDate()).toBe(6);
  });

  it('keeps the local wall-clock time across the change of month', () => {
    const d = next(local(2026, 12, 15, 7), 'monthly')!;
    expect([d.getMonth(), d.getDate(), d.getHours()]).toEqual([0, 15, 7]);
  });
});

describe('status filters (BUG-017, BUG-018)', () => {
  it('a task due yesterday is overdue and not immediate', () => {
    const t = task({ dueDate: localDay(NOW, -1) + 'T00:00:00' });
    expect(isTaskOverdue(t)).toBe(true);
    const s = getTasksByStatus([t]);
    expect(s.immediate).toHaveLength(0);
    expect(s.overdue).toHaveLength(1);
  });

  it('a task due today is not overdue until the day ends', () => {
    const t = task({ dueDate: localDay(NOW) + 'T00:00:00' });
    expect(isTaskOverdue(t)).toBe(false);
    expect(getTasksByStatus([t]).immediate).toHaveLength(1);
  });

  it("today's earlier, still-open scheduled task stays in Scheduled", () => {
    const t = task({ scheduledFor: local(2026, 11, 30, 8).toISOString() });
    const s = getTasksByStatus([t]);
    expect(s.scheduled).toHaveLength(1);
    expect(s.today).toHaveLength(1);
    expect(s.upcoming).toHaveLength(0);
  });

  it('completed tasks appear in no list', () => {
    const t = task({ completed: true, dueDate: localDay(NOW, -3) });
    expect(Object.values(getTasksByStatus([t])).every((l) => l.length === 0)).toBe(true);
  });
});
