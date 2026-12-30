import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { setAmount } from '../core/actions';
import { isDay } from '../core/dates';
import type { State } from '../core/model';
import { MAX_NOTICES, planNotices } from '../core/notices';
import { isOff, itemsOn } from '../core/score';
import { act, tick, useVector } from './store';

export const isNative = Capacitor.isNativePlatform();
const android = Capacitor.getPlatform() === 'android';
const quiet = () => {};

export const buzz = (kind: 'tick' | 'full' = 'tick') => {
  if (!isNative) return;
  if (kind === 'full') Haptics.notification({ type: NotificationType.Success }).catch(quiet);
  else Haptics.impact({ style: ImpactStyle.Light }).catch(quiet);
};

const CHANNEL = 'rules';
/** Android allows 500 alarms, so a full week of reminders fits there. */
const MAX = android ? 200 : MAX_NOTICES;
const LATER_MS = 60 * 60_000;
/** Snoozed notices use ids above every planned one, so replanning never lands on them. */
const SNOOZE_ID = 1_500_000_000;

const look = { channelId: CHANNEL, smallIcon: 'ic_stat_vector', iconColor: '#eef2f6' };

export type Permission = 'granted' | 'denied' | 'prompt' | 'none';

export async function permission(): Promise<Permission> {
  if (!isNative) return 'none';
  const { display } = await LocalNotifications.checkPermissions();
  return display === 'granted' || display === 'denied' ? display : 'prompt';
}

export async function askPermission(): Promise<Permission> {
  if (!isNative) return 'none';
  await LocalNotifications.requestPermissions();
  void replan();
  return permission();
}

/** Whether Android will fire on the minute rather than when it suits the battery. */
export async function isExact(): Promise<boolean> {
  if (!android) return true;
  return (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
}
export const askExact = () => LocalNotifications.changeExactNotificationSetting();

interface Extra {
  rules?: string[];
  day?: string;
  snoozed?: boolean;
}

const settled = (state: State, { rules = [], day }: Extra): boolean => {
  if (!isDay(day) || !rules.length) return false;
  if (isOff(state, day)) return true;
  const items = itemsOn(state, day);
  return rules.every((id) => items.find((i) => i.rule.id === id)?.done ?? true);
};

/** Throw away what is waiting on the phone and plan it again from the current state. */
async function plan(state: State) {
  if ((await permission()) !== 'granted') return;
  const { notifications: waiting } = await LocalNotifications.getPending();
  const drop = waiting.filter((n) => {
    const extra = (n.extra ?? {}) as Extra;
    return !extra.snoozed || !state.settings.notify || settled(state, extra);
  });
  if (drop.length) await LocalNotifications.cancel({ notifications: drop.map(({ id }) => ({ id })) });

  const kinds = new Map(state.rules.map((r) => [r.id, r.kind]));
  const notifications = planNotices(state, new Date(), MAX).map((n): LocalNotificationSchema => {
    const loggable = n.rules.length === 1 && kinds.get(n.rules[0]) !== 'measure';
    return {
      ...look,
      id: n.id,
      title: n.title,
      body: n.body,
      schedule: { at: n.at, allowWhileIdle: true },
      extra: { rules: n.rules, day: n.day } satisfies Extra,
      ...(n.rules.length && { actionTypeId: loggable ? 'one' : 'many' }),
    };
  });
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}

let planning: Promise<void> = Promise.resolve();
/** One at a time, always from the latest state. */
export function replan(): Promise<void> {
  if (!isNative) return planning;
  planning = planning
    .then(() => {
      const { state, status } = useVector.getState();
      return status === 'ready' ? plan(state) : undefined;
    })
    .catch((e) => console.error('Planning notifications failed', e));
  return planning;
}

export async function testNotice() {
  await LocalNotifications.schedule({
    notifications: [
      { ...look, id: SNOOZE_ID - 1, title: 'Vector', body: 'Notifications work.', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, extra: { snoozed: true } },
    ],
  });
}

/** Run once the data is in. Tapping a notification can start the app, and gets here before it has loaded. */
function whenReady(run: () => void) {
  if (useVector.getState().status === 'ready') return run();
  const stop = useVector.subscribe(({ status }) => {
    if (status !== 'ready') return;
    stop();
    run();
  });
}

/** Set up everything that listens to the phone. Call once. */
export async function start(onBack: () => boolean) {
  setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    tick();
    void replan();
  });
  if (!isNative) return;

  await App.addListener('backButton', () => {
    if (!onBack()) void App.minimizeApp();
  });

  await LocalNotifications.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
    const extra = (notification.extra ?? {}) as Extra;
    const [id] = extra.rules ?? [];
    if (actionId === 'done' && id && isDay(extra.day)) {
      const day = extra.day;
      whenReady(() =>
        act((s, now) => {
          const item = itemsOn(s, day).find((i) => i.rule.id === id);
          return !item || item.done ? s : setAmount(s, id, day, item.rule.kind === 'count' ? item.terms.target : 1, now);
        }, notification.title),
      );
    }
    if (actionId === 'later') {
      void LocalNotifications.schedule({
        notifications: [
          {
            ...look,
            id: SNOOZE_ID + (notification.id % 1_000_000),
            title: notification.title,
            body: notification.body,
            schedule: { at: new Date(Date.now() + LATER_MS), allowWhileIdle: true },
            extra: { ...extra, snoozed: true },
            actionTypeId: notification.actionTypeId ?? 'many',
          },
        ],
        // Planning again drops it if the rule was already done.
      }).then(replan, (e) => console.error('Snoozing failed', e));
    }
  });

  const later = { id: 'later', title: 'In an hour' };
  await LocalNotifications.registerActionTypes({
    types: [
      { id: 'one', actions: [{ id: 'done', title: 'Done' }, later] },
      { id: 'many', actions: [later] },
    ],
  });
  if (android) {
    await LocalNotifications.createChannel({ id: CHANNEL, name: 'Rules', description: 'Reminders for your rules', importance: 4, visibility: 1 });
  }

  let timer: ReturnType<typeof setTimeout>;
  let last = useVector.getState().state;
  useVector.subscribe(({ state }) => {
    if (state === last) return;
    last = state;
    clearTimeout(timer);
    timer = setTimeout(() => void replan(), 400);
  });
  await replan();
}

/** Save text as a file: the share sheet on a phone, a download in a browser. */
export async function saveFile(name: string, text: string) {
  if (isNative) {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    // Closing the share sheet rejects, which is not a failure.
    await Share.share({ title: name, files: [uri] }).catch(quiet);
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
