import { get, set } from 'idb-keyval';
import { create } from 'zustand';
import { dayOf } from '../core/dates';
import type { Day } from '../core/dates';
import { fromV2, readState } from '../core/load';
import { DEFAULT_SETTINGS, emptyState } from '../core/model';
import type { Rule, State } from '../core/model';

const KEY = 'vector-3';
/** Version 2's data. It is read once and never written, so it stays as its own backup. */
const OLD_KEY = 'vector-storage';

interface Undo {
  label: string;
  prev: State;
}

interface Store {
  status: 'loading' | 'ready' | 'broken';
  state: State;
  now: Date;
  /** What could not be read, kept so it can be saved to a file. */
  raw?: string;
  error?: string;
  undo?: Undo;
}

export const useVector = create<Store>()(() => ({
  status: 'loading',
  state: emptyState(dayOf(new Date())),
  now: new Date(),
}));

const store = useVector;
export const setError = (error?: string) => store.setState({ error });

let saving: Promise<unknown> = Promise.resolve();
function save(state: State) {
  saving = saving
    .then(() => set(KEY, JSON.stringify(state)))
    .catch(() => setError('Could not save. Free up some space, then save a backup from Rules.'));
}

/** Apply a change. A label offers it for undo. */
export function act(change: (s: State, now: Date) => State, label?: string): boolean {
  const { state, status } = store.getState();
  if (status !== 'ready') return false;
  const now = new Date();
  const next = change(state, now);
  if (next === state) return false;
  store.setState({ state: next, now, undo: label ? { label, prev: state } : undefined });
  save(next);
  return true;
}

export function undo() {
  const u = store.getState().undo;
  if (u) act(() => u.prev);
}
export const clearUndo = () => store.setState({ undo: undefined });

export function replace(state: State) {
  store.setState({ state, status: 'ready', raw: undefined, undo: undefined });
  save(state);
}

export const tick = () => store.setState({ now: new Date() });

function parseOld(raw: string, now: Date): State {
  const old = JSON.parse(raw);
  return fromV2(old?.state ?? old, now);
}

export async function load() {
  const now = new Date();
  let raw: string | undefined;
  try {
    raw = await get<string>(KEY);
    if (raw) return store.setState({ state: readState(JSON.parse(raw), dayOf(now)), status: 'ready', now });
    raw = (await get<string>(OLD_KEY)) ?? localStorage.getItem(OLD_KEY) ?? undefined;
    if (raw) return replace(parseOld(raw, now));
    store.setState({ status: 'ready', now });
  } catch {
    store.setState({ status: 'broken', raw });
  }
}

/** A setup file may have been written a while ago. Its rules begin today, so no one is charged for days before it. */
function startNow(setup: State, today: Day): State {
  const rules = setup.rules.map((r): Rule => {
    const later = r.terms.filter((t) => t.from > today);
    const current = r.terms.filter((t) => t.from <= today).at(-1);
    return { ...r, terms: current ? [{ ...current, from: today }, ...later] : later };
  });
  return { ...setup, startedOn: today, rules };
}

/** Read a file the user picked: a version 3 backup or setup file, or a version 2 backup. */
export function readFile(text: string, now: Date): State {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Vector file');
  }
  if ((raw as { schema?: unknown } | null)?.schema === 3) {
    const state = readState(raw, dayOf(now));
    return isSetup(state) ? startNow(state, dayOf(now)) : state;
  }
  const old = raw as { protocols?: unknown; data?: { protocols?: unknown }; state?: { protocols?: unknown } } | null;
  const body = old?.state ?? old;
  if (!old?.data?.protocols && !(body as { protocols?: unknown } | null)?.protocols) throw new Error('That file is not a Vector file');
  return fromV2(body, now);
}

/** True when a file only brings rules, so it can be added to what is already here. */
export const isSetup = (s: State): boolean => !Object.keys(s.log).length && !s.legacy && s.rules.length > 0;

const missingFrom = <T extends { id: string }>(have: T[], extra: T[]): T[] =>
  extra.filter((x) => !have.some((h) => h.id === x.id));

/**
 * Add a setup file's rules, one-offs and settings, keeping the history. A rule already here is left as it
 * is, and so is a setting the file does not change from the default.
 */
export function mergeSetup(state: State, setup: State): State {
  const changed = Object.entries(setup.settings).filter(([k, v]) => v !== DEFAULT_SETTINGS[k as keyof typeof DEFAULT_SETTINGS]);
  return {
    ...state,
    settings: { ...state.settings, ...Object.fromEntries(changed) },
    rules: [...state.rules, ...missingFrom(state.rules, setup.rules)],
    todos: [...state.todos, ...missingFrom(state.todos, setup.todos)],
  };
}
