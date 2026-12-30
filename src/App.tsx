import { useEffect, useState } from 'react';

import { makeBackup, readBackup } from '@/lib/backup';
import { clearReminders, setReminder, statusBar } from '@/lib/device';
import { syncWidgets } from '@/lib/publish';
import { onStorageError } from '@/lib/storage';
import * as sync from '@/lib/sync';
import { Widgets as WidgetPlugin, hasWidgets } from '@/lib/widgets';
import { inks, mix } from '@/mercury/colour';
import { dataOf, start, useStore } from '@/store';
import { useToday } from '@/useToday';
import { Post } from '@/views/Post';
import { Today } from '@/views/Today';
import { Widgets } from '@/views/Widgets';
import { Year } from '@/views/Year';
import { Yours } from '@/views/Yours';

const VIEWS = { Today, Year, Post, Widgets, Yours };
type View = keyof typeof VIEWS;

export default function App() {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('Today');
  const [error, setError] = useState('');
  const room = useStore((s) => s.look.room);
  const today = useToday();

  useEffect(() => {
    onStorageError(setError);
    // Fonts are drawn into canvases, so wait for them too.
    const fonts = Promise.all(['500 16px Unbounded', '800 40px Unbounded', '500 16px Figtree'].map((f) => document.fonts.load(f)));
    void (async () => {
      try {
        if (await start()) await clearReminders();
        await fonts.catch(() => {});
        setReady(true);
      } catch (e) {
        console.error(e);
        setError('Could not load your saved data. Close Vector and open it again.');
        return;
      }
      try {
        const remote = await sync.pull();
        if (remote && sync.isNewer(remote, useStore.getState().changedAt)) useStore.getState().replace(readBackup(remote));
      } catch (e) {
        console.error('Sync:', e); // Offline is normal.
      }
      // Each reminder fires once, so book the next two weeks again on every open.
      await setReminder(useStore.getState().reminder, false).catch((e) => console.error('Reminder:', e));
    })();
  }, []);

  useEffect(() => {
    const k = inks(room);
    const style = document.documentElement.style;
    style.setProperty('--room', room);
    style.setProperty('--out', mix(room, '#000000', 0.16));
    for (const name of ['ink', 'sub', 'line', 'deep'] as const) style.setProperty(`--${name}`, k[name]);
    style.setProperty('--w1', mix(room, '#14101a', 0.42));
    style.setProperty('--w2', mix(room, '#14101a', 0.8));
    statusBar(k.bright);
  }, [room]);

  // Keep widgets and the backup up to date.
  useEffect(() => {
    if (!ready) return;
    let timer: ReturnType<typeof setTimeout>;
    const push = () => void sync.push(makeBackup(dataOf(useStore.getState()))).catch((e) => console.error('Sync:', e));
    const stop = useStore.subscribe((s, was) => {
      if (s.habits !== was.habits || s.days !== was.days || s.look !== was.look) void syncWidgets();
      if (s.changedAt === was.changedAt) return;
      clearTimeout(timer);
      timer = setTimeout(push, 3000);
    });
    const resume = () => void syncWidgets();
    document.addEventListener('visibilitychange', resume);
    const listening = hasWidgets ? WidgetPlugin.addListener('resume', resume) : null;
    // A resume that came before the listener was in place would otherwise be lost.
    void listening?.then(resume);
    resume();
    return () => {
      stop();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      void listening?.then((l) => l.remove());
    };
  }, [ready, today]);

  const Screen = VIEWS[view];

  return (
    <main id="app">
      {error && <p className="error" role="alert">{error}</p>}
      {ready && <Screen />}
      <nav aria-label="Screen">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>
        ))}
      </nav>
    </main>
  );
}
