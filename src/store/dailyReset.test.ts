import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '@/test/fixtures';

// Keep persistence in memory: the real store writes to IndexedDB.
vi.mock('@/lib/persistStorage', () => {
  const mem = new Map<string, string>();
  return {
    idbStorage: {
      getItem: async (k: string) => mem.get(k) ?? null,
      setItem: async (k: string, v: string) => void mem.set(k, v),
      removeItem: async (k: string) => void mem.delete(k),
    },
    onStorageError: () => {},
  };
});
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { cancel: async () => {}, schedule: async () => {} } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: { impact: async () => {} }, ImpactStyle: {} }));

const { useVectorStore } = await import('./useVectorStore');
// The data half of the initial state; the actions stay on the store because setState merges.
const initialData = JSON.parse(JSON.stringify(useVectorStore.getState()));

beforeEach(() => {
  vi.useFakeTimers();
  useVectorStore.setState({ ...JSON.parse(JSON.stringify(initialData)), snapshots: [] });
});
afterEach(() => vi.useRealTimers());

/** Opens the app at `when` after it was last open on `lastOpen`. */
function openAppAt(when: Date, lastOpen: Date) {
  useVectorStore.setState({ lastResetDate: lastOpen.toDateString() });
  vi.setSystemTime(when);
  useVectorStore.getState().checkDailyReset();
  return useVectorStore.getState();
}

describe('midnight rollover', () => {
  it("labels the snapshot with yesterday's local date", () => {
    const now = new Date(2026, 10, 30, 0, 5);
    const s = openAppAt(now, new Date(2026, 10, 29, 22, 0));
    expect(s.snapshots.map((x) => x.date)).toEqual([localDay(now, -1)]);
    expect(s.snapshots[0].synthetic).toBe(false);
  });

  it("counts yesterday's late-evening completions in yesterday's snapshot", () => {
    vi.setSystemTime(new Date(2026, 10, 29, 9, 0));
    useVectorStore.getState().addTask('write', 'work', 10);
    const id = useVectorStore.getState().tasks.find((t) => t.text === 'write')!.id;
    vi.setSystemTime(new Date(2026, 10, 29, 23, 30));
    useVectorStore.getState().toggleTask(id);

    const s = openAppAt(new Date(2026, 10, 30, 7, 0), new Date(2026, 10, 29, 9, 0));
    expect(s.snapshots[0].date).toBe('2026-11-29');
    expect(s.snapshots[0].tasksCompleted).toBe(1);
  });

  it('charges 10 integrity per missed Iron Rule and resets the rules', () => {
    useVectorStore.setState({ integrity: 100 });
    const rules = useVectorStore.getState().protocols.length;
    const s = openAppAt(new Date(2026, 10, 30, 8, 0), new Date(2026, 10, 29, 8, 0));
    expect(s.integrity).toBe(Math.max(0, 100 - rules * 10));
    expect(s.tasks.filter((t) => t.isSystem).every((t) => !t.completed)).toBe(true);
    expect(s.energy).toBe(100);
  });

  it('does nothing when opened again on the same day', () => {
    const first = openAppAt(new Date(2026, 10, 30, 8, 0), new Date(2026, 10, 29, 8, 0));
    vi.setSystemTime(new Date(2026, 10, 30, 21, 0));
    useVectorStore.getState().checkDailyReset();
    expect(useVectorStore.getState().snapshots).toHaveLength(first.snapshots.length);
  });
});

describe('multi-day absence (BUG-003, LIM-003)', () => {
  it('writes one snapshot per missed day, the older ones synthetic, with no gaps or duplicates', () => {
    const now = new Date(2026, 10, 30, 9, 0);
    const s = openAppAt(now, new Date(2026, 10, 26, 20, 0));
    const dates = s.snapshots.map((x) => x.date);
    expect(dates).toEqual([localDay(now, -1), localDay(now, -2), localDay(now, -3), localDay(now, -4)]);
    expect(s.snapshots.slice(1).every((x) => x.synthetic)).toBe(true);
  });

  it('stops after 365 days however long the app was closed', () => {
    const s = openAppAt(new Date(2026, 10, 30, 9, 0), new Date(2023, 0, 1, 9, 0));
    expect(s.snapshots.length).toBeLessThanOrEqual(365);
    expect(s.lastResetDate).toBe(new Date(2026, 10, 30).toDateString());
  });

  it('integrity never goes below zero', () => {
    const s = openAppAt(new Date(2026, 10, 30, 9, 0), new Date(2026, 9, 1, 9, 0));
    expect(s.integrity).toBe(0);
  });
});

describe('toggling a task', () => {
  it('completing then un-completing leaves attributes, integrity and energy as they were (BUG-006)', () => {
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0));
    useVectorStore.getState().addTask('big', 'create', 260);
    const before = useVectorStore.getState();
    const id = before.tasks.find((t) => t.text === 'big')!.id;
    useVectorStore.getState().toggleTask(id);
    expect(useVectorStore.getState().attributes.create.level).toBe(3);
    useVectorStore.getState().toggleTask(id);
    const after = useVectorStore.getState();
    expect(after.attributes).toEqual(before.attributes);
    expect([after.integrity, after.energy]).toEqual([before.integrity, before.energy]);
  });
});
