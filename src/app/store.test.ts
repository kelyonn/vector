import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setAmount, tap } from '../core/actions';
import { at } from '../core/dates';
import { DEFAULT_SETTINGS, emptyState } from '../core/model';
import type { Rule, State } from '../core/model';
import { itemsOn, standing } from '../core/score';

const disk = vi.hoisted(() => ({ data: new Map<string, unknown>(), get: vi.fn(), set: vi.fn() }));
vi.mock('idb-keyval', () => ({ get: disk.get, set: disk.set }));

const KEY = 'vector-3';
const OLD_KEY = 'vector-storage';
const MON = '2027-01-04';
const rule = (id: string, extra: Partial<Rule> = {}, from = MON): Rule => ({
  id, name: id, area: 'mind', kind: 'check', terms: [{ from, cadence: { per: 'day' }, target: 1, iron: true }], ...extra,
});
const saved = (): State => JSON.parse(disk.data.get(KEY) as string);
const flush = () => vi.advanceTimersByTimeAsync(0);

/** A fresh start of the app over whatever is on the disk. */
async function open() {
  vi.resetModules();
  const app = await import('./store');
  await app.load();
  return { ...app, get: app.useVector.getState };
}
const keep = (s: State) => disk.data.set(KEY, JSON.stringify(s));

beforeEach(() => {
  vi.useFakeTimers({ now: at(MON, '20:00') });
  disk.data.clear();
  disk.get.mockReset().mockImplementation(async (k: string) => disk.data.get(k));
  disk.set.mockReset().mockImplementation(async (k: string, v: unknown) => void disk.data.set(k, v));
  vi.stubGlobal('localStorage', { getItem: () => null });
});

describe('loading and saving', () => {
  it('starts empty without writing anything, then keeps what is done', async () => {
    const app = await open();
    expect(app.get().status).toBe('ready');
    expect(disk.set).not.toHaveBeenCalled();
    app.act((s) => ({ ...s, rules: [rule('a')] }));
    app.act((s, now) => tap(s, 'a', MON, now));
    await flush();
    expect((await open()).get().state).toEqual(app.get().state);
  });

  it.each([
    ['cut off', '{"schema":3,"rules":[{'],
    ['from a newer version', '{"schema":4}'],
  ])('never writes over data that is %s', async (_, raw) => {
    disk.data.set(KEY, raw);
    const app = await open();
    expect(app.get()).toMatchObject({ status: 'broken', raw });
    expect(app.act((s) => ({ ...s, offDays: [MON] }))).toBe(false);
    await flush();
    expect(disk.data.get(KEY)).toBe(raw);
  });

  it('is broken, not empty, when the disk cannot be read', async () => {
    disk.get.mockRejectedValue(new Error('no'));
    const app = await open();
    expect(app.get().status).toBe('broken');
    expect(app.act((s) => ({ ...s, offDays: [MON] }))).toBe(false);
  });

  it('writes in order, so a slow save cannot land on a newer one', async () => {
    keep({ ...emptyState(MON), rules: [rule('a', { kind: 'count' })] });
    const app = await open();
    let slow = 100;
    disk.set.mockImplementation(async (k: string, v: unknown) => {
      await new Promise((r) => setTimeout(r, slow));
      slow = 0;
      disk.data.set(k, v);
    });
    for (const n of [1, 2, 3]) app.act((s, now) => setAmount(s, 'a', MON, n, now));
    await vi.advanceTimersByTimeAsync(200);
    expect(saved().log[MON].a).toBe(3);
  });

  it('says so when a save fails, and still saves the next change', async () => {
    const app = await open();
    disk.set.mockRejectedValueOnce(new Error('full'));
    app.act((s) => ({ ...s, rules: [rule('a')] }));
    await flush();
    expect(app.get().error).toContain('Could not save');
    app.act((s) => ({ ...s, rules: [...s.rules, rule('b')] }));
    await flush();
    expect(saved().rules).toHaveLength(2);
  });

  it('brings version 2 over once and leaves its data alone', async () => {
    const old = JSON.stringify({
      state: {
        protocols: [{ id: 'p', text: 'Sleep', type: 'mind' }, { id: 'p', text: 'Again', type: 'mind' }, { id: 'q', text: '', type: 'mind' }],
        tasks: [{ id: 't', text: 'Stretch', type: 'strength', completed: false, recurrence: 'daily' }],
      },
      version: 2,
    });
    disk.data.set(OLD_KEY, old);
    await open();
    await flush();
    const again = await open();
    expect(again.get().status).toBe('ready');
    expect(again.get().state.rules.map((r) => r.name)).toEqual(['Sleep', 'Stretch']);
    expect(disk.data.get(OLD_KEY)).toBe(old);
  });
});

describe('undo', () => {
  it('takes back only the latest change', async () => {
    keep({ ...emptyState(MON), rules: [rule('a'), rule('b')] });
    const app = await open();
    app.act((s, now) => tap(s, 'a', MON, now), 'A');
    app.act((s, now) => tap(s, 'b', MON, now), 'B');
    app.undo();
    expect(app.get().state.log[MON]).toEqual({ a: 1 });
    app.undo();
    expect(app.get().state.log[MON]).toEqual({ a: 1 });
  });
  it('is not offered once something else has changed', async () => {
    keep({ ...emptyState(MON), rules: [rule('a'), rule('b')] });
    const app = await open();
    app.act((s, now) => tap(s, 'a', MON, now), 'A');
    app.act((s, now) => tap(s, 'b', MON, now));
    app.undo();
    expect(app.get().state.log[MON]).toEqual({ a: 1, b: 1 });
  });
  it('works after midnight, and saves', async () => {
    keep({ ...emptyState(MON), rules: [rule('a')] });
    const app = await open();
    vi.setSystemTime(at(MON, '23:59'));
    app.act((s, now) => tap(s, 'a', MON, now), 'A');
    vi.setSystemTime(at('2027-01-05', '00:01'));
    app.undo();
    await flush();
    expect(saved().log).toEqual({});
  });
});

describe('files', () => {
  const now = at(MON, '20:00');
  it('starts an older setup file today, so nobody is charged for the days before', async () => {
    const app = await open();
    const file = { schema: 3, startedOn: '2026-12-01', rules: [rule('gym', {}, '2026-12-01')] };
    const setup = app.readFile(JSON.stringify(file), now);
    expect(app.isSetup(setup)).toBe(true);

    const history: State = { ...emptyState('2026-12-20'), rules: [rule('a', {}, '2026-12-20')], log: { [MON]: { a: 1 } } };
    const merged = app.mergeSetup(history, setup);
    expect(merged.log).toEqual(history.log);
    expect(merged.startedOn).toBe('2026-12-20');
    expect(itemsOn(merged, '2027-01-03').map((i) => i.rule.id)).toEqual(['a']);
    for (const s of [setup, app.mergeSetup(emptyState(MON), setup)]) {
      expect(standing(s, now).integrity).toBe(100);
      expect(itemsOn(s, MON)).toHaveLength(1);
    }
  });
  it('waits for rules that start later, but not to begin at all', async () => {
    const app = await open();
    const setup = app.readFile(JSON.stringify({ schema: 3, startedOn: '2027-02-01', rules: [rule('a'), rule('b', {}, '2027-02-01')] }), now);
    expect(tap(setup, 'a', MON, now).log).toEqual({ [MON]: { a: 1 } });
    expect(itemsOn(setup, MON).map((i) => i.rule.id)).toEqual(['a']);
    expect(itemsOn(setup, '2027-02-01')).toHaveLength(2);
  });
  it('adds one-offs, and changes only the settings the file sets', async () => {
    const app = await open();
    const todo = { id: 't', text: 'Pay rent', day: MON };
    const setup = app.readFile(JSON.stringify({ schema: 3, rules: [rule('a'), rule('b')], todos: [todo], settings: { morning: '06:30' } }), now);
    const mine = { ...emptyState(MON), rules: [rule('a', { name: 'Mine' })], settings: { ...DEFAULT_SETTINGS, review: '17:00' } };
    const merged = app.mergeSetup(mine, setup);
    expect(merged.settings).toEqual({ ...DEFAULT_SETTINGS, morning: '06:30', review: '17:00' });
    expect(merged.rules.map((r) => r.name)).toEqual(['Mine', 'b']);
    expect(merged.todos).toEqual([todo]);
  });
  it('reads a backup back unchanged', async () => {
    const app = await open();
    const s = { ...emptyState('2026-12-20'), rules: [rule('a', {}, '2026-12-20')], log: { [MON]: { a: 1 } } };
    expect(app.readFile(JSON.stringify(s), now)).toEqual(s);
  });
  it('reads a version 2 backup and refuses anything else', async () => {
    const app = await open();
    const old = { version: '2.0.0', data: { protocols: [{ id: 'p', text: 'Sleep', type: 'mind' }] } };
    expect(app.readFile(JSON.stringify(old), now).rules[0].name).toBe('Sleep');
    for (const bad of ['', 'hello', 'null', '[]', '3', '{"a":1}']) {
      expect(() => app.readFile(bad, now), bad).toThrow('not a Vector file');
    }
  });
});
