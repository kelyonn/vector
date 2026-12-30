import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tap, toggleOff } from '../core/actions';
import { addDays, at } from '../core/dates';
import { emptyState } from '../core/model';
import type { Rule, State } from '../core/model';

const MON = '2027-01-04';

type Sent = Pick<LocalNotificationSchema, 'id' | 'title' | 'body' | 'extra' | 'actionTypeId'>;
type Listener = (e: { actionId: string; notification: Sent }) => void;

/** Just enough of a phone: what is waiting, and what it was told. */
const phone = vi.hoisted(() => ({
  platform: 'android',
  allowed: 'granted',
  waiting: new Map<number, { id: number; title: string; extra?: unknown; schedule?: { at?: Date } }>(),
  listener: undefined as unknown,
  disk: undefined as string | undefined,
  /** Holds the first read of the disk back, to stand for a slow start. */
  slow: 0,
}));
vi.mock('idb-keyval', () => ({
  get: async (k: string) => {
    if (phone.slow) await new Promise((r) => setTimeout(r, phone.slow));
    return k === 'vector-3' ? phone.disk : undefined;
  },
  set: async (_: string, v: string) => void (phone.disk = v),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => phone.platform !== 'web', getPlatform: () => phone.platform },
}));
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn(async () => {}), minimizeApp: vi.fn() } }));
vi.mock('@capacitor/haptics', () => ({ Haptics: {}, ImpactStyle: {}, NotificationType: {} }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: {}, Directory: {}, Encoding: {} }));
vi.mock('@capacitor/share', () => ({ Share: {} }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: phone.allowed }),
    requestPermissions: async () => ({ display: phone.allowed }),
    getPending: async () => ({ notifications: [...phone.waiting.values()] }),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => notifications.forEach((n) => phone.waiting.delete(n.id)),
    schedule: async ({ notifications }: { notifications: LocalNotificationSchema[] }) =>
      notifications.forEach((n) => phone.waiting.set(n.id, n)),
    addListener: async (_: string, l: unknown) => void (phone.listener = l),
    registerActionTypes: async () => {},
    createChannel: async () => {},
  },
}));

const rule = (id: string, extra: Partial<Rule> = {}): Rule => ({
  id, name: id, area: 'mind', kind: 'check', remindAt: '21:00', terms: [{ from: MON, cadence: { per: 'day' }, target: 1, iron: true }], ...extra,
});
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const press = (actionId: string, notification: Sent) => (phone.listener as Listener)({ actionId, notification });
const waiting = () => [...phone.waiting.values()];
const named = (title: string) => waiting().filter((n) => n.title === title) as LocalNotificationSchema[];

async function open(state: State) {
  phone.disk = JSON.stringify(state);
  vi.resetModules();
  const store = await import('./store');
  const native = await import('./native');
  return { ...store, ...native, get: store.useVector.getState };
}
async function running(rules: Rule[]) {
  const app = await open({ ...emptyState(MON), rules });
  await app.load();
  await app.start(() => false);
  return app;
}

beforeEach(() => {
  vi.useFakeTimers({ now: at(MON, '20:00') });
  Object.assign(phone, { platform: 'android', allowed: 'granted', listener: undefined, slow: 0 });
  phone.waiting.clear();
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' });
  vi.stubGlobal('localStorage', { getItem: () => null });
});
afterEach(() => void vi.clearAllTimers());

describe('planning', () => {
  it('replaces what was waiting, version 2 leftovers included', async () => {
    phone.waiting.set(2, { id: 2, title: 'Evening check-in' });
    await running([rule('Stretch')]);
    expect(named('Evening check-in')).toHaveLength(0);
    expect(named('Stretch')).toHaveLength(7);
  });
  it('drops a reminder once its rule is done, and brings it back when undone', async () => {
    const app = await running([rule('Stretch')]);
    app.act((s, now) => tap(s, 'Stretch', MON, now), 'Stretch');
    await settle(500);
    expect(named('Stretch')).toHaveLength(6);
    app.undo();
    await settle(500);
    expect(named('Stretch')).toHaveLength(7);
  });
  it('ends up with the latest state however many plans overlap', async () => {
    const app = await running([rule('a'), rule('b')]);
    const first = app.replan();
    app.act((s) => ({ ...s, rules: [rule('b')] }));
    await Promise.all([first, app.replan()]);
    expect(named('b')).toHaveLength(7);
    expect(named('a and b')).toHaveLength(0);
  });
  it('touches nothing without permission, then plans once it is given', async () => {
    phone.allowed = 'denied';
    const app = await running([rule('Stretch')]);
    expect(waiting()).toHaveLength(0);
    expect(await app.askPermission()).toBe('denied');
    phone.allowed = 'granted';
    expect(await app.askPermission()).toBe('granted');
    await settle();
    expect(named('Stretch')).toHaveLength(7);
  });
  it('plans the whole week on Android and stays under the limit on iOS', async () => {
    const many = Array.from({ length: 15 }, (_, i) => rule(`r${i}`, { remindAt: `21:${10 + i}` }));
    await running(many);
    expect(waiting().filter((n) => n.title.startsWith('r'))).toHaveLength(15 * 7);
    phone.waiting.clear();
    phone.platform = 'ios';
    await running(many);
    expect(waiting()).toHaveLength(60);
  });
  it('does nothing in a browser', async () => {
    phone.platform = 'web';
    const app = await running([rule('Stretch')]);
    await app.replan();
    expect(await app.askPermission()).toBe('none');
    expect(waiting()).toHaveLength(0);
  });
});

describe('buttons on a notification', () => {
  it('logs a rule, filling a count to its target', async () => {
    const app = await running([rule('Water', { kind: 'count', terms: [{ ...rule('x').terms[0], target: 3 }] })]);
    press('done', named('Water')[0]);
    expect(app.get().state.log[MON]).toEqual({ Water: 3 });
    expect(app.get().undo?.label).toBe('Water');
    press('done', { id: 1, title: 'Water', body: '', extra: { rules: ['Water'], day: MON } });
    expect(app.get().state.log[MON]).toEqual({ Water: 3 });
  });
  it('is not lost when it starts the app before the data has loaded', async () => {
    phone.slow = 1000;
    const app = await open({ ...emptyState(MON), rules: [rule('Stretch')], log: {} });
    const loading = app.load();
    const starting = app.start(() => false);
    await settle();
    press('done', { id: 1, title: 'Stretch', body: '', extra: { rules: ['Stretch'], day: MON } });
    expect(app.get().state.log).toEqual({});
    await settle(2000);
    await Promise.all([loading, starting]);
    expect(app.get().state.log).toEqual({ [MON]: { Stretch: 1 } });
    expect(JSON.parse(phone.disk!).log).toEqual({ [MON]: { Stretch: 1 } });
    expect(named('Stretch')).toHaveLength(6);
  });
  it('logs the day it was about, even after midnight', async () => {
    const app = await running([rule('Stretch')]);
    const [sent] = named('Stretch');
    vi.setSystemTime(at(addDays(MON, 1), '00:20'));
    press('done', sent);
    expect(app.get().state.log).toEqual({ [MON]: { Stretch: 1 } });
  });
});

describe('snoozing', () => {
  const snoozed = () => waiting().filter((n) => (n.extra as { snoozed?: boolean }).snoozed) as LocalNotificationSchema[];
  it('comes back in an hour, survives planning, and can be snoozed again', async () => {
    const app = await running([rule('Stretch')]);
    const [sent] = named('Stretch');
    press('later', sent);
    await settle();
    await app.replan();
    expect(snoozed()).toHaveLength(1);
    expect(snoozed()[0].schedule?.at).toEqual(at(MON, '21:00'));
    press('later', snoozed()[0]);
    await settle();
    expect(snoozed()).toHaveLength(1);
    expect(waiting().every((n) => n.id > 0 && n.id < 2 ** 31)).toBe(true);
  });
  it('goes away once the rule is done or removed, on a day off, or with notifications off', async () => {
    const ways: ((s: State, now: Date) => State)[] = [
      (s, now) => tap(s, 'Stretch', MON, now),
      (s) => ({ ...s, rules: [] }),
      (s, now) => toggleOff(s, MON, now),
      (s) => ({ ...s, settings: { ...s.settings, notify: false } }),
    ];
    for (const change of ways) {
      phone.waiting.clear();
      const app = await running([rule('Stretch')]);
      press('later', named('Stretch')[0]);
      await settle();
      expect(snoozed()).toHaveLength(1);
      app.act(change);
      await settle(500);
      expect(snoozed(), String(change)).toHaveLength(0);
    }
  });
});
