import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';

import type { Reminder } from './model';

export const native = Capacitor.isNativePlatform();

export function buzz(finished: boolean) {
  if (!native) return;
  void (finished ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: ImpactStyle.Light }));
}

/** Status bar icons that read on the room colour. */
export function statusBar(bright: boolean) {
  if (native) void SystemBars.setStyle({ style: bright ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {});
}

/** Hand a file to the share sheet, or download it in a browser. */
export async function send(name: string, content: Blob | string) {
  if (native) {
    const data =
      typeof content === 'string'
        ? content
        : await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(content);
          });
    const { uri } = await Filesystem.writeFile({
      path: name,
      data,
      directory: Directory.Cache,
      ...(typeof content === 'string' ? { encoding: Encoding.UTF8 } : {}),
    });
    // Closing the share sheet without picking anything rejects; that is not a failure.
    await Share.share({ files: [uri] }).catch(() => {});
    return;
  }
  const blob = typeof content === 'string' ? new Blob([content], { type: 'application/json' }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const REMINDER_ID = 1;

/** One daily nudge. Returns false if notifications are not allowed. */
export async function setReminder(reminder: Reminder): Promise<boolean> {
  if (!native) return true;
  await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
  if (!reminder.on) return true;
  if ((await LocalNotifications.requestPermissions()).display !== 'granted') return false;
  const [hour, minute] = reminder.time.split(':').map(Number);
  await LocalNotifications.schedule({
    notifications: [
      { id: REMINDER_ID, title: 'Vector', body: "Cast today's metal.", schedule: { on: { hour, minute }, repeats: true, allowWhileIdle: true } },
    ],
  });
  return true;
}

/** Vector 2 left task and check-in reminders behind. */
export async function clearReminders() {
  if (!native) return;
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications });
}
