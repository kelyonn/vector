import { del, get, set } from 'idb-keyval';
import type { StateStorage } from 'zustand/middleware';

let onError: (message: string) => void = () => {};
export const onStorageError = (cb: (message: string) => void) => {
  onError = cb;
};

let lastWrite: Promise<void> = Promise.resolve();
/** Resolves once the latest save is on disk, and rejects if it failed. */
export const saved = () => lastWrite;

export const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: async (name, value) => {
    lastWrite = set(name, value);
    try {
      await lastWrite;
    } catch (e) {
      console.error('Saving failed:', e);
      onError('Could not save. Free some space, then export a backup from Yours.');
    }
  },
  removeItem: (name) => del(name),
};

/** What Vector 2 saved, in IndexedDB or, older still, localStorage. It is read and never changed. */
export async function readVersion2(): Promise<Record<string, unknown> | null> {
  const raw = (await get<string>('vector-storage')) ?? localStorage.getItem('vector-storage');
  if (!raw) return null;
  const parsed = JSON.parse(raw) as { state?: Record<string, unknown> };
  return parsed.state ?? null;
}
