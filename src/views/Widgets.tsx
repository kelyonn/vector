import { useEffect, useRef, useState } from 'react';

import { progress, shareOf, WIDGET_STYLES } from '@/lib/model';
import { syncWidgets } from '@/lib/publish';
import { Widgets as Native, hasWidgets } from '@/lib/widgets';
import { Body, animate, fit } from '@/mercury/metal';
import { useStore } from '@/store';
import { useToday } from '@/useToday';

const NAMES = { colour: 'Colour', black: 'Black', clear: 'See-through' };

export function Widgets() {
  const today = useToday();
  const habits = useStore((s) => s.habits);
  const day = useStore((s) => s.days[today]);
  const style = useStore((s) => s.look.widget);
  const wide = useRef<HTMLCanvasElement>(null);
  const square = useRef<HTMLCanvasElement>(null);
  const [bodies] = useState(() => [new Body(), new Body()]);
  const [note, setNote] = useState('');

  const p = Object.fromEntries(habits.map((h) => [h.id, progress(day, h.id)]));
  const open = habits.filter((h) => p[h.id] < 1);
  const shown = [...open, ...habits.filter((h) => p[h.id] >= 1)].slice(0, 3);

  useEffect(
    () =>
      animate((t, dt) => {
        const s = useStore.getState();
        const done = s.habits.map((h) => progress(s.days[today], h.id));
        const paint = { metal: s.look.metal, room: s.look.widget === 'black' ? '#5a5a60' : s.look.room };
        [wide, square].forEach((ref, i) => {
          const { g, w, h } = fit(ref.current!);
          bodies[i].hero(g, { x: 0, y: 0, w, h: i ? h * 0.82 : h }, t, dt, done, paint);
        });
      }),
    [bodies, today],
  );

  const add = async (kind: 'list' | 'count') => {
    await syncWidgets();
    const { asked } = await Native.pin({ kind });
    setNote(asked ? '' : 'Your launcher will not add it from here. Long-press the home screen, then Widgets, then Vector.');
  };

  return (
    <div className="stage">
      <div className="scroll">
        <div className="pills">
          {WIDGET_STYLES.map((s) => (
            <button key={s} className="pill" aria-pressed={style === s} onClick={() => useStore.getState().setLook({ widget: s })}>
              {NAMES[s]}
            </button>
          ))}
        </div>
        <div className="phone">
          <div className={`w wide ${style}`}>
            <canvas ref={wide} />
            <div className="list">
              {shown.map((h) => (
                <button key={h.id} aria-pressed={p[h.id] >= 1} aria-label={`Log ${h.name}`} onClick={() => useStore.getState().tap(h.id, today)}>
                  <span>{h.name}</span>
                  <i style={{ '--p': p[h.id] } as React.CSSProperties} />
                </button>
              ))}
            </div>
          </div>
          <div className={`w square ${style}`}>
            <canvas ref={square} />
            <div className="cap">{open.length ? `${open.length} left` : 'All done'}</div>
            <span className="sr">{Math.round(shareOf(habits, p) * 100)}% of today</span>
          </div>
        </div>
        {hasWidgets ? (
          <>
            <div className="pills">
              <button className="pill solid" onClick={() => void add('list')}>Add the list widget</button>
              <button className="pill solid" onClick={() => void add('count')}>Add the small one</button>
            </div>
            <p className="note" role="status">{note || 'Tap a row on the widget to log it without opening Vector.'}</p>
          </>
        ) : (
          <p className="note">Home screen widgets come with the Android app.</p>
        )}
      </div>
    </div>
  );
}
