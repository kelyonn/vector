import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_ATTRS } from '@/constants';
import {
  applyCompletionRewards,
  countTasksForSnapshot,
  getSnapshotsInRange,
  migrateExportData,
  migrateTask,
  reverseCompletionRewards,
  reverseFromLedger,
  taskFromTemplateEntry,
  type StoreSlice,
} from './taskStoreHelpers';
import { localDay, snap, task } from '@/test/fixtures';

const NOW = new Date(2026, 10, 30, 10, 0, 0);
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

function slice(over: Partial<StoreSlice> = {}): StoreSlice {
  return { attributes: structuredClone(INITIAL_ATTRS), integrity: 80, energy: 80, tasks: [], protocols: [], evolutionStage: 1, ...over };
}

describe('completion rewards and their reversal (BUG-006, LIM-001)', () => {
  it('adds XP and costs one energy', () => {
    const { state } = applyCompletionRewards(slice(), task({ type: 'work', xpValue: 30 }));
    expect(state.attributes.work.currentXP).toBe(30);
    expect(state.energy).toBe(79);
  });

  it('levels up with carry-over and grows the next threshold by 1.5x', () => {
    const { state } = applyCompletionRewards(slice(), task({ type: 'work', xpValue: 260 }));
    // 100 to reach level 2, 150 to reach level 3, 10 left over.
    expect(state.attributes.work).toEqual({ level: 3, currentXP: 10, xpToNextLevel: 225 });
    expect(state.integrity).toBe(90);
  });

  it('caps integrity and energy at 100', () => {
    const { state } = applyCompletionRewards(slice({ integrity: 99, energy: 100 }), task({ xpValue: 100 }));
    expect(state.integrity).toBe(100);
    expect(state.energy).toBe(99);
  });

  it('undoing through the ledger restores the exact state before completion', () => {
    const before = slice({ integrity: 97, energy: 98 });
    const t = task({ type: 'mind', xpValue: 260 });
    const { state: after, ledger } = applyCompletionRewards(before, t);
    const undone = reverseFromLedger(after, ledger);
    expect(undone.attributes).toEqual(before.attributes);
    expect(undone.integrity).toBe(before.integrity);
    expect(undone.energy).toBe(before.energy);
    expect(undone.evolutionStage).toBe(before.evolutionStage);
  });

  it('the legacy reversal without a ledger never takes a level below 1 or XP below 0', () => {
    const undone = reverseCompletionRewards(slice(), task({ type: 'work', xpValue: 500 }));
    expect(undone.attributes.work.level).toBe(1);
    expect(undone.attributes.work.currentXP).toBe(0);
  });

  it('does not mutate the state it was given', () => {
    const before = slice();
    const copy = structuredClone(before);
    applyCompletionRewards(before, task({ xpValue: 500 }));
    expect(before).toEqual(copy);
  });
});

describe('per-day completion counts (BUG-010: by completedAt)', () => {
  const today = localDay(NOW);
  const at = (h: number, dayOffset = 0) => new Date(2026, 10, 30 + dayOffset, h, 0, 0).toISOString();

  it('counts a task completed at 00:30 local time on the local day', () => {
    const t = task({ completed: true, completedAt: at(0, 0) });
    expect(countTasksForSnapshot([t], today).tasksCompleted).toBe(1);
  });

  it('counts a task completed at 23:30 local time on the local day', () => {
    const t = task({ completed: true, completedAt: at(23, 0).replace(':00:00', ':30:00') });
    expect(countTasksForSnapshot([t], today).tasksCompleted).toBe(1);
  });

  it('drops regular tasks finished on an earlier day from the total, but keeps open ones', () => {
    const tasks = [
      task({ completed: true, completedAt: at(9, -1) }),
      task({ completed: false }),
      task({ completed: true, completedAt: at(9) }),
    ];
    expect(countTasksForSnapshot(tasks, today)).toEqual({ tasksCompleted: 1, tasksTotal: 2 });
  });

  it('always counts every Iron Rule in the total', () => {
    const tasks = [task({ isSystem: true }), task({ isSystem: true, completed: true, completedAt: at(8) })];
    expect(countTasksForSnapshot(tasks, today)).toEqual({ tasksCompleted: 1, tasksTotal: 2 });
  });
});

describe('goal date ranges (BUG-007)', () => {
  it('includes both ends of the range', () => {
    const s = ['2026-11-01', '2026-11-15', '2026-11-30', '2026-12-01'].map((d) => snap(d, 1, 1));
    // Callers pass local midnight and "now" as ISO strings, as the weekly and monthly goals do.
    const from = new Date(2026, 10, 1).toISOString();
    expect(getSnapshotsInRange(s, from, NOW.toISOString()).map((x) => x.date)).toEqual([
      '2026-11-01',
      '2026-11-15',
      '2026-11-30',
    ]);
  });
});

describe('migrations (BUG-027, LIM-002)', () => {
  it('turns a legacy notificationId into the reminder and at pair', () => {
    const legacy = { ...task({ reminderMinutes: 15 }), notificationId: 10500 };
    expect(migrateTask(legacy).notificationIds).toEqual({ reminder: 10500, at: 10501 });
    expect(migrateTask(legacy)).not.toHaveProperty('notificationId');
  });

  it('backfills completedAt on imported completed tasks', () => {
    const done = task({ completed: true, createdAt: '2026-11-20T08:00:00.000Z' });
    const out = migrateExportData({
      version: '1.0.0',
      exportedAt: '2026-11-21T00:00:00.000Z',
      data: { attributes: INITIAL_ATTRS, tasks: [done] } as never,
    });
    expect(out.data.tasks[0].completedAt).toBe('2026-11-20T08:00:00.000Z');
    expect(out.data.snapshots).toEqual([]);
  });

  it('rejects an export with no attributes', () => {
    expect(() => migrateExportData({ version: '2', exportedAt: '', data: {} as never })).toThrow('Invalid data format');
  });
});

describe('templates (BUG-019: no schedule or notification metadata)', () => {
  it('creates a fresh open task', () => {
    const t = taskFromTemplateEntry({
      text: 'Read',
      type: 'intellect',
      xpValue: 5,
      createdAt: 'old',
      scheduledFor: '2026-01-01T09:00:00.000Z',
      notificationIds: { at: 1 },
    } as never);
    expect(t.completed).toBe(false);
    expect(t.scheduledFor).toBeUndefined();
    expect(t.notificationIds).toBeUndefined();
    expect(t.createdAt).toBe(NOW.toISOString());
  });
});
