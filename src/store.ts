import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { fromVersion2 } from '@/lib/backup';
import { dateKey } from '@/lib/days';
import { MAX_HABITS, applyTaps, freshData, tapped, withDay, type Data, type Habit, type Look, type Reminder } from '@/lib/model';
import { idbStorage, readVersion2 } from '@/lib/storage';
import type { Tap } from '@/lib/widgets';

interface Store extends Data {
  started: boolean;
  /** The number of the last widget tap counted. */
  lastTap: number;
  applyTaps: (taps: Tap[]) => void;
  tap: (id: string, key?: string) => void;
  /** Put a habit back to what it was, for undo. */
  setProgress: (id: string, p: number, key?: string) => void;
  addHabit: (name: string) => void;
  updateHabit: (id: string, patch: Partial<Omit<Habit, 'id'>>) => void;
  removeHabit: (id: string) => void;
  moveHabit: (id: string, by: -1 | 1) => void;
  setLook: (patch: Partial<Look>) => void;
  setReminder: (patch: Partial<Reminder>) => void;
  replace: (data: Partial<Data>) => void;
}

const now = () => new Date().toISOString();

export const useStore = create<Store>()(
  persist(
    (set) => {
      /** Change the habits and re-score today against them. Past days keep the score they had. */
      const setHabits = (next: (habits: Habit[]) => Habit[]) =>
        set((s) => {
          const habits = next(s.habits);
          const today = dateKey();
          const days = s.days[today] ? withDay(s.days, today, habits, s.days[today].p) : s.days;
          return { habits, days, changedAt: now() };
        });

      return {
        ...freshData(),
        started: false,
        lastTap: 0,
        applyTaps: (taps) =>
          set((s) => {
            const next = applyTaps(s.habits, s.days, s.lastTap, taps);
            return next.lastTap === s.lastTap ? s : { ...next, changedAt: now() };
          }),
        tap: (id, key = dateKey()) => set((s) => ({ days: tapped(s.habits, s.days, key, id), changedAt: now() })),
        setProgress: (id, p, key = dateKey()) =>
          set((s) => ({ days: withDay(s.days, key, s.habits, { ...s.days[key]?.p, [id]: p }), changedAt: now() })),
        addHabit: (name) =>
          setHabits((habits) =>
            name.trim() && habits.length < MAX_HABITS
              ? [...habits, { id: crypto.randomUUID(), name: name.trim().slice(0, 18), step: 1 }]
              : habits,
          ),
        updateHabit: (id, patch) => setHabits((habits) => habits.map((h) => (h.id === id ? { ...h, ...patch } : h))),
        removeHabit: (id) => setHabits((habits) => habits.filter((h) => h.id !== id)),
        moveHabit: (id, by) =>
          setHabits((habits) => {
            const from = habits.findIndex((h) => h.id === id);
            const to = from + by;
            if (from < 0 || to < 0 || to >= habits.length) return habits;
            const next = [...habits];
            [next[from], next[to]] = [next[to], next[from]];
            return next;
          }),
        setLook: (patch) => set((s) => ({ look: { ...s.look, ...patch }, changedAt: now() })),
        setReminder: (patch) => set((s) => ({ reminder: { ...s.reminder, ...patch }, changedAt: now() })),
        replace: (data) => set({ changedAt: now(), ...data }),
      };
    },
    { name: 'vector-mercury', version: 1, storage: createJSONStorage(() => idbStorage) },
  ),
);

export const dataOf = ({ habits, days, look, reminder, changedAt }: Store): Data => ({ habits, days, look, reminder, changedAt });

/**
 * Wait for saved data, and on the first run bring Vector 2 across.
 * Returns true if it did, so old reminders can be cleared.
 */
export async function start(): Promise<boolean> {
  if (!useStore.persist.hasHydrated()) {
    await new Promise<void>((resolve) => useStore.persist.onFinishHydration(() => resolve()));
  }
  if (useStore.getState().started) return false;
  const old = await readVersion2();
  if (useStore.getState().started) return false;
  const moved = old ? fromVersion2(old) : null;
  useStore.setState({
    started: true,
    ...(moved ? { days: moved.days, ...(moved.habits.length ? { habits: moved.habits } : {}) } : {}),
  });
  return !!moved;
}
