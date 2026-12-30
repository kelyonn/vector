import { useMemo, useState } from 'react';
import { useVector } from '../app/store';
import { addDays, at, dayOf, daysBetween } from '../core/dates';
import { formOn, nextLight } from '../core/form';
import { AREAS } from '../core/model';
import type { Rule, State } from '../core/model';
import { aimStatus, standing, yearOf } from '../core/score';
import { Field } from './Field';
import { MONTHS, amount, dateText, title } from './text';

const NAMES = AREAS.map(title);

/** The readings so far against the straight line to the target. */
function Aim({ state, rule, today }: { state: State; rule: Rule; today: string }) {
  const status = aimStatus(state, rule, today);
  if (!status) return null;
  const { aim, value, expected, onPace } = status;
  const total = daysBetween(aim.from, aim.by);
  const low = Math.min(aim.start, aim.end, value);
  const high = Math.max(aim.start, aim.end, value);
  const px = (day: string) => 5 + (Math.min(total, Math.max(0, daysBetween(aim.from, day))) / total) * 310;
  const py = (v: number) => 72 - ((v - low) / (high - low || 1)) * 64;
  const days = Object.keys(state.log)
    .filter((d) => d >= aim.from && d <= today && state.log[d][rule.id] !== undefined)
    .sort();
  const valueAt = (i: number) =>
    rule.kind === 'measure' ? state.log[days[i]][rule.id] : days.slice(0, i + 1).reduce((n, d) => n + state.log[d][rule.id], aim.start);
  const points = days.map((d, i) => [px(d), py(valueAt(i))]);
  const path = [[px(aim.from), py(aim.start)], ...points];
  const last = path.at(-1)!;
  return (
    <div className="aim">
      <div>
        <h3>{rule.name}</h3>
        <strong className="dots">{amount(value, rule.unit)}</strong>
      </div>
      <svg viewBox="0 0 320 80" role="img" aria-label={`${rule.name}: ${amount(value, rule.unit)} now, ${amount(aim.end, rule.unit)} by ${aim.by}`}>
        <path className="plan" d={`M${px(aim.from)} ${py(aim.start)} L${px(aim.by)} ${py(aim.end)}`} />
        <path d={`M${path.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join(' L')}`} />
        <circle cx={last[0]} cy={last[1]} r="4.5" />
      </svg>
      <p>
        {onPace ? 'On pace' : `${amount(Math.round(expected * 10) / 10, rule.unit)} would be on pace`} for {amount(aim.end, rule.unit)} by {dateText(aim.by, { month: 'short', year: 'numeric' })}
      </p>
    </div>
  );
}

export function Year() {
  const { state, now } = useVector();
  const today = dayOf(now);
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [ago, setAgo] = useState(0);

  const span = Math.max(0, daysBetween(state.startedOn, today));
  const day = addDays(today, -Math.min(ago, span));
  const form = useMemo(() => formOn(state, day), [state, day]);
  const data = useMemo(() => yearOf(state, year, at(today, '12:00')), [state, year, today]);
  const { streak, best, integrity } = useMemo(() => standing(state, now), [state, now]);
  const next = nextLight(form.overall.level);
  const firstYear = Number(Object.keys(state.legacy?.days ?? {}).concat(state.startedOn).sort()[0].slice(0, 4));
  const aims = state.rules.filter((r) => r.aim && r.aim.from <= today && !r.until);

  return (
    <main style={{ ['--light' as string]: form.light.color }}>
      <header className="top">
        <h1>{ago ? dateText(day, { day: 'numeric', month: 'long' }) : 'You, so far'}</h1>
        <span className="level">
          Level <b className="dots">{form.overall.level}</b>
        </span>
      </header>
      <Field reach={form.reach} lit={1} color={form.light.color} names={NAMES} height={320} label={`Your form on ${day}: ${AREAS.map((a, i) => `${a} level ${form.areas[i].level}`).join(', ')}`} />
      {span > 0 && (
        <label className="scrub">
          <span>{dateText(state.startedOn, { day: 'numeric', month: 'short' })}</span>
          <input type="range" min={0} max={span} value={span - Math.min(ago, span)} onChange={(e) => setAgo(span - Number(e.target.value))} aria-label="Go back through your days" aria-valuetext={day} />
          <span>Now</span>
        </label>
      )}
      <ul className="areas">
        {NAMES.map((n, i) => (
          <li key={n}>
            <span>{n}</span>
            <b className="dots">{form.areas[i].level}</b>
            <i style={{ width: `${form.areas[i].into * 100}%` }} />
          </li>
        ))}
      </ul>
      {next && (
        <p className="lead">
          Your light turns <span style={{ color: next.color }}>{next.name.toLowerCase()}</span> at level {next.level}.
        </p>
      )}

      <section>
        <div className="bar">
          <h2>{year}</h2>
          {firstYear < thisYear && (
            <span>
              <button type="button" className="quiet" disabled={year <= firstYear} onClick={() => setYear(year - 1)}>
                Earlier
              </button>
              <button type="button" className="quiet" disabled={year >= thisYear} onClick={() => setYear(year + 1)}>
                Later
              </button>
            </span>
          )}
        </div>
        <div className="figures">
          <div>
            <b className="dots">{data.average === null ? '0' : Math.round(data.average * 100)}%</b>
            <span>kept</span>
          </div>
          <div>
            <b className="dots">{streak}</b>
            <span>{streak === 1 ? 'day' : 'days'} in a row, best {best}</span>
          </div>
          <div>
            <b className="dots">{integrity}</b>
            <span>integrity</span>
          </div>
        </div>
        <svg className="days" viewBox="0 0 342 134" role="img" aria-label={`One light for every day of ${year}, brighter the more was kept`}>
          {MONTHS.map((m, i) => (
            <text key={m} x="0" y={i * 11 + 10}>
              {m}
            </text>
          ))}
          {data.days.map((d) => {
            const m = Number(d.day.slice(5, 7)) - 1;
            const x = 34 + (Number(d.day.slice(8)) - 1) * 10.1;
            const on = d.score !== null && !d.future;
            return <circle key={d.day} cx={x} cy={m * 11 + 6.5} r={on ? 1.8 + 1.9 * d.score! : d.off ? 2 : 1.3} className={d.day === today ? 'now' : on ? 'on' : d.off ? 'off' : ''} opacity={on ? 0.25 + 0.75 * d.score! : 1} />;
          })}
        </svg>
      </section>

      {aims.length > 0 && (
        <section>
          <h2>Where it is going</h2>
          {aims.map((r) => (
            <Aim key={r.id} state={state} rule={r} today={today} />
          ))}
        </section>
      )}
    </main>
  );
}
