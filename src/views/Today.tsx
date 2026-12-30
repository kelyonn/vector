import { useEffect, useRef, useState } from 'react';

import { buzz } from '@/lib/device';
import { amount, progress, type Habit } from '@/lib/model';
import { Body, animate, fit } from '@/mercury/metal';
import { useStore } from '@/store';
import { useToday } from '@/useToday';

export function Today() {
  const today = useToday();
  const habits = useStore((s) => s.habits);
  const day = useStore((s) => s.days[today]);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [body] = useState(() => new Body());
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [undo, setUndo] = useState<{ id: string; was: number; date: string } | null>(null);

  const n = habits.length;
  const row = Math.max(44, Math.min(54, (size.h * 0.5) / Math.max(1, n)));
  const zone = size.h - row * n - 6;
  const left = habits.filter((h) => progress(day, h.id) < 1).length;
  const bigSize = Math.min(zone * 1.12, size.w * 0.88);

  useEffect(() => {
    const el = stage.current!;
    const watch = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (!size.h) return;
    return animate((t, dt) => {
      const { g, w, h } = fit(canvas.current!);
      const s = useStore.getState();
      const done = s.habits.map((x) => progress(s.days[today], x.id));
      const spots = s.habits.map((_, i): [number, number] => [w - 42, zone + row * (i + 0.5)]);
      body.today(g, w, h, zone, spots, t, dt, done, s.habits.map((x) => x.step), s.look);
    });
  }, [body, today, size, zone, row]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 3200);
    return () => clearTimeout(timer);
  }, [undo]);

  const tap = (habit: Habit, i: number) => {
    const was = progress(day, habit.id);
    useStore.getState().tap(habit.id, today);
    body.logged(i, was, habit.step);
    buzz(progress(useStore.getState().days[today], habit.id) >= 1);
    setUndo({ id: habit.id, was, date: today });
  };

  const takeBack = () => {
    if (!undo) return;
    const i = habits.findIndex((h) => h.id === undo.id);
    const now = progress(day, undo.id);
    useStore.getState().setProgress(undo.id, undo.was, undo.date);
    if (undo.was > now) body.logged(i, 1, 1);
    setUndo(null);
  };

  const at = (e: React.PointerEvent): [number, number] => {
    const box = e.currentTarget.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };

  return (
    <div className="stage" ref={stage}>
      {n > 0 && left > 0 && (
        <div className="big" aria-hidden="true" style={{ fontSize: bigSize, top: zone * 0.53 - bigSize * 0.5 }}>
          {left}
        </div>
      )}
      <canvas
        ref={canvas}
        className="fill"
        aria-label={n ? `${left} of ${n} left today` : 'Nothing to track yet'}
        role="img"
        onPointerDown={(e) => {
          body.press(...at(e));
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => body.drag(...at(e))}
        onPointerUp={() => body.release()}
        onPointerCancel={() => body.release()}
      />
      {n === 0 && <p className="empty">Nothing to track yet. Add something in Yours.</p>}
      <div className="rows">
        {habits.map((h, i) => {
          const p = progress(day, h.id);
          return (
            <button key={h.id} className="row" style={{ height: row }} aria-pressed={p >= 1} onClick={() => tap(h, i)}>
              <em>{h.name}</em>
              <span>{amount(h, p)}</span>
              <i style={{ '--p': p } as React.CSSProperties} />
            </button>
          );
        })}
      </div>
      {undo && (
        <button className="undo" onClick={takeBack}>
          Undo
        </button>
      )}
    </div>
  );
}
