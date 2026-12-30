import { Body } from '@/mercury/metal';
import { useStore } from '@/store';
import { dateKey } from './days';
import { progress } from './model';
import { saved } from './storage';
import { Widgets, hasWidgets, type WidgetState } from './widgets';

const FRAMES = 9;
let frames = { key: '', images: [] as string[] };

/** The metal at nine levels of done, so a widget can change it on a tap without the app. */
function framesFor(count: number) {
  const { look } = useStore.getState();
  const key = `${look.room}|${look.metal}|${look.widget}|${count}`;
  if (frames.key === key) return frames.images;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 320;
  const g = canvas.getContext('2d')!;
  const paint = { metal: look.metal, room: look.widget === 'black' ? '#5a5a60' : look.room };
  const images = Array.from({ length: FRAMES }, (_, i) => {
    g.clearRect(0, 0, 320, 320);
    new Body().hero(g, { x: 0, y: 0, w: 320, h: 320 }, 2, 0, Array<number>(count).fill(i / (FRAMES - 1)), paint);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  frames = { key, images };
  return images;
}

let queue: Promise<void> = Promise.resolve();

/** Apply anything tapped on a widget, then tell the widgets where things stand. Runs one at a time. */
export function syncWidgets(): Promise<void> {
  if (!hasWidgets) return queue;
  queue = queue
    .then(async () => {
      const { taps } = await Widgets.pendingTaps();
      if (taps.length) {
        useStore.getState().applyTaps(taps);
        await saved(); // If this fails the taps stay queued for next time.
        await Widgets.clearTaps({ upTo: taps[taps.length - 1].n });
      }
      const { habits, days, look } = useStore.getState();
      const date = dateKey();
      const state: WidgetState = {
        date,
        room: look.room,
        style: look.widget,
        habits: habits.map((h) => ({ id: h.id, name: h.name, step: h.step, p: progress(days[date], h.id) })),
        frames: framesFor(habits.length),
      };
      await Widgets.update({ state: JSON.stringify(state) });
    })
    .catch((e) => console.error('Widgets:', e));
  return queue;
}
