import { useEffect, useRef, useState } from 'react';

import { currentRun, bestRun, yearOf } from '@/lib/model';
import { animate, drawMonths, fit } from '@/mercury/metal';
import { useStore } from '@/store';
import { useToday } from '@/useToday';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function Year() {
  const today = useToday();
  const days = useStore((s) => s.days);
  const canvas = useRef<HTMLCanvasElement>(null);
  const thisYear = Number(today.slice(0, 4));
  const first = Object.keys(days).sort()[0];
  const firstYear = first ? Number(first.slice(0, 4)) : thisYear;
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked ?? thisYear;
  const { months, average } = yearOf(days, year, today);

  useEffect(
    () =>
      animate((t) => {
        const { g, w, h } = fit(canvas.current!);
        const s = useStore.getState();
        drawMonths(g, { x: 0, y: 0, w, h }, t, yearOf(s.days, year, today).months, s.look);
      }),
    [year, today],
  );

  return (
    <div className="stage">
      <div className="head">
        <b>
          {year > firstYear && (
            <button aria-label="Earlier year" onClick={() => setPicked(year - 1)}>‹</button>
          )}
          {year}
          {year < thisYear && (
            <button aria-label="Later year" onClick={() => setPicked(year + 1)}>›</button>
          )}
        </b>
        <span>
          {average === null ? 'Nothing cast yet' : `${Math.round(average * 100)}% kept`}
          <br />
          {currentRun(days, today)} in a row, best {bestRun(days)}
        </span>
      </div>
      <div className="months">
        <canvas ref={canvas} className="fill" aria-hidden="true" />
        <div className="cells">
          {MONTHS.map((m, i) => (
            <div key={m}>
              {m} <span>{months[i] === null ? '' : `${Math.round(months[i] * 100)}%`}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
