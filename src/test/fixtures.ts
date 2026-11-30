import { INITIAL_ATTRS } from '@/constants';
import type { DailySnapshot, Task } from '@/types';

/** A local calendar date as YYYY-MM-DD, shifted by `offset` days from `base`. */
export function localDay(base: Date, offset = 0): string {
  const d = new Date(base);
  d.setDate(d.getDate() + offset);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function snap(date: string, done: number, total: number, extra: Partial<DailySnapshot> = {}): DailySnapshot {
  return {
    date,
    attributes: structuredClone(INITIAL_ATTRS),
    integrity: 100,
    energy: 100,
    wallet: 0,
    tasksCompleted: done,
    tasksTotal: total,
    evolutionStage: 1,
    synthetic: false,
    ...extra,
  };
}

let n = 0;
export function task(extra: Partial<Task> = {}): Task {
  n++;
  return {
    id: `${n.toString(16).padStart(8, '0')}-test`,
    text: `task ${n}`,
    type: 'work',
    completed: false,
    xpValue: 10,
    createdAt: new Date().toISOString(),
    recurrence: 'none',
    priority: 'medium',
    ...extra,
  };
}
