import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_ATTRS } from '@/constants';
import { calculateAchievements, calculateStatistics } from './statistics';
import { localDay, snap } from '@/test/fixtures';

// 10:00 local time on a Monday. Each run sets TZ, so "local" is UTC in one run and IST in the other.
const NOW = new Date(2026, 10, 30, 10, 0, 0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const day = (offset: number) => localDay(NOW, offset);

describe('streaks (BUG-008: walk consecutive calendar days)', () => {
  it('counts a run of strong days that ends yesterday as the current streak', () => {
    // Today's snapshot is only written at the next midnight, so yesterday is the latest possible day.
    const s = [snap(day(-3), 5, 5), snap(day(-2), 4, 5), snap(day(-1), 5, 5)];
    const stats = calculateStatistics(s);
    expect(stats.longestStreak).toBe(3);
    expect(stats.currentStreak).toBe(3);
  });

  it('also counts today when a snapshot for today exists', () => {
    const s = [snap(day(-1), 5, 5), snap(day(0), 5, 5)];
    expect(calculateStatistics(s).currentStreak).toBe(2);
  });

  it('breaks the current streak on a gap before yesterday', () => {
    const s = [snap(day(-5), 5, 5), snap(day(-4), 5, 5), snap(day(-2), 5, 5)];
    const stats = calculateStatistics(s);
    expect(stats.currentStreak).toBe(0);
    expect(stats.longestStreak).toBe(2);
  });

  it('restarts the streak after a missing calendar day instead of joining across it', () => {
    const s = [snap(day(-6), 5, 5), snap(day(-5), 5, 5), snap(day(-3), 5, 5), snap(day(-2), 5, 5), snap(day(-1), 5, 5)];
    const stats = calculateStatistics(s);
    expect(stats.longestStreak).toBe(3);
    expect(stats.currentStreak).toBe(3);
  });

  it('needs at least 80% of tasks done for a day to count', () => {
    const s = [snap(day(-2), 4, 5), snap(day(-1), 3, 5)];
    const stats = calculateStatistics(s);
    expect(stats.longestStreak).toBe(1);
    expect(stats.currentStreak).toBe(0);
  });

  it('never counts a day with no tasks as strong', () => {
    expect(calculateStatistics([snap(day(-1), 0, 0)]).longestStreak).toBe(0);
  });

  it('walks across a month boundary', () => {
    const s = [snap('2026-10-30', 5, 5), snap('2026-10-31', 5, 5), snap('2026-11-01', 5, 5)];
    expect(calculateStatistics(s).longestStreak).toBe(3);
  });

  it('ignores input order', () => {
    const s = [snap(day(-1), 5, 5), snap(day(-3), 5, 5), snap(day(-2), 5, 5)];
    expect(calculateStatistics(s).longestStreak).toBe(3);
  });
});

describe('synthetic days (LIM-003: days the app was closed)', () => {
  it('are excluded from task totals and day counts', () => {
    const s = [snap(day(-3), 5, 5), snap(day(-2), 0, 5, { synthetic: true }), snap(day(-1), 4, 5)];
    const stats = calculateStatistics(s);
    expect(stats.totalDays).toBe(2);
    expect(stats.totalTasksCompleted).toBe(9);
  });

  it('do not count towards the perfectionist achievement', () => {
    const s = [snap(day(-1), 0, 0, { synthetic: true }), snap(day(-2), 3, 5)];
    const a = calculateAchievements(s, 1, INITIAL_ATTRS);
    expect(a.find((x) => x.id === 'perfectionist')?.unlocked).toBe(false);
  });
});

describe('achievements', () => {
  it('first_day unlocks on the earliest snapshot, whatever the input order (BUG-009)', () => {
    const s = [snap(day(-1), 1, 5), snap(day(-9), 1, 5), snap(day(-4), 1, 5)];
    const first = calculateAchievements(s, 1, INITIAL_ATTRS).find((x) => x.id === 'first_day');
    expect(first?.unlocked).toBe(true);
    expect(first?.unlockedAt).toBe(day(-9));
  });

  it('week_streak needs seven consecutive strong days', () => {
    const six = Array.from({ length: 6 }, (_, i) => snap(day(-1 - i), 5, 5));
    expect(calculateAchievements(six, 1, INITIAL_ATTRS).find((x) => x.id === 'week_streak')?.unlocked).toBe(false);
    const seven = [...six, snap(day(-7), 5, 5)];
    expect(calculateAchievements(seven, 1, INITIAL_ATTRS).find((x) => x.id === 'week_streak')?.unlocked).toBe(true);
  });

  it('lists unlocked achievements first', () => {
    const a = calculateAchievements([snap(day(-1), 5, 5)], 1, INITIAL_ATTRS);
    const firstLocked = a.findIndex((x) => !x.unlocked);
    expect(a.slice(firstLocked).every((x) => !x.unlocked)).toBe(true);
  });
});

describe('empty history', () => {
  it('returns zeros rather than NaN', () => {
    const stats = calculateStatistics([]);
    expect(stats).toMatchObject({ totalDays: 0, currentStreak: 0, longestStreak: 0, averageIntegrity: 0 });
  });
});
