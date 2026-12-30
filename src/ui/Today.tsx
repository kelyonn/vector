import { useMemo, useState } from 'react';
import { buzz } from '../app/native';
import { act, useVector } from '../app/store';
import { addTodo, offDaysUsed, setAmount, tap, toggleOff, toggleTodo } from '../core/actions';
import { addDays, dayOf } from '../core/dates';
import type { Day } from '../core/dates';
import { formOn } from '../core/form';
import { AREAS } from '../core/model';
import { canLog, ironOn, isOff, itemsOn, scoreOn, standing } from '../core/score';
import type { Item } from '../core/score';
import { Field } from './Field';
import type { Wave } from './Field';
import { Sheet } from './Sheet';
import { Start } from './Start';
import { amount, dateText, noteText, plural } from './text';

const ROUND = 2 * Math.PI * 17;

function Ring({ progress, step }: { progress: number; step?: string }) {
  const done = progress >= 1;
  return (
    <span className={done ? 'ring done' : 'ring'} aria-hidden="true">
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="17" />
        <circle className="fill" cx="20" cy="20" r="17" strokeDasharray={`${Math.max(progress, 0) * ROUND} ${ROUND}`} opacity={progress > 0 ? 1 : 0} />
        <path d="M13.5 20.5 L18 25 L27 15.5" />
      </svg>
      {!done && step && <b>{step}</b>}
    </span>
  );
}

const stepOf = ({ rule, terms }: Item) => rule.quick?.[0] ?? terms.target;

function Row({ item, onTap, onAmount }: { item: Item; onTap: () => void; onAmount: () => void }) {
  const { rule, done, progress } = item;
  const note = noteText(item);
  const count = rule.kind === 'count';
  const does = rule.kind === 'measure' ? `Log ${rule.name}` : done ? `Undo ${rule.name}` : count ? `Add ${amount(stepOf(item), rule.unit)} to ${rule.name}` : `Mark ${rule.name} done`;
  return (
    <li className={done ? 'row done' : 'row'}>
      <button type="button" className="hit" onClick={onTap} aria-label={does}>
        <span className="name">{rule.name}</span>
        {!count && note && <span className="note">{note}</span>}
        {/* A share already met this week shows a closed ring without a tick. */}
        <Ring progress={!done && item.owed === 'met' ? 0.999 : progress} step={count ? `+${amount(stepOf(item))}` : undefined} />
      </button>
      {count && (
        <button type="button" className="note edit" onClick={onAmount} aria-label={`${rule.name}: ${note}. Enter an amount`}>
          {note}
        </button>
      )}
    </li>
  );
}

function AmountSheet({ item, day, onClose, onSaved }: { item: Item; day: Day; onClose: () => void; onSaved: (n: number | undefined) => void }) {
  const { rule, terms } = item;
  const [text, setText] = useState(item.amount === undefined ? '' : String(item.amount));
  const value = Number(text.replace(',', '.'));
  const ok = text.trim() !== '' && Number.isFinite(value) && value >= 0;
  const quick = rule.kind === 'count' ? (rule.quick ?? [terms.target]) : [];
  return (
    <Sheet title={rule.name} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) onSaved(value);
        }}
      >
        <label className="big">
          <input inputMode="decimal" data-focus value={text} onChange={(e) => setText(e.target.value)} style={{ width: `${Math.max(2, text.length)}ch` }} aria-label={`${rule.name} on ${day}`} placeholder="0" />
          <span>{rule.kind === 'count' ? `of ${amount(terms.target, rule.unit)}` : rule.unit}</span>
        </label>
        {quick.length > 0 && (
          <div className="chips">
            {quick.map((q) => (
              <button type="button" key={q} onClick={() => setText(amount((ok ? value : 0) + q))}>
                +{amount(q, rule.unit)}
              </button>
            ))}
          </div>
        )}
        <button className="main" disabled={!ok}>
          Save
        </button>
        {item.amount !== undefined && (
          <button type="button" className="quiet wide" onClick={() => onSaved(undefined)}>
            Clear
          </button>
        )}
      </form>
    </Sheet>
  );
}

function OneOffs({ day }: { day: Day }) {
  const todos = useVector((s) => s.state.todos);
  const [text, setText] = useState('');
  // One that was not done carries over until it is.
  const shown = todos.filter((t) => (t.doneOn ? t.doneOn === day : t.day <= day));
  return (
    <section>
      <h2>Just today</h2>
      <ul>
        {shown.map((t) => (
          <li key={t.id} className={t.doneOn ? 'row done' : 'row'}>
            <button
              type="button"
              className="hit"
              onClick={() => {
                act((s, now) => toggleTodo(s, t.id, now));
                buzz();
              }}
            >
              <span className="name">{t.text}</span>
              <Ring progress={t.doneOn ? 1 : 0} />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          const clean = text.trim();
          if (!clean) return;
          act((s) => addTodo(s, { id: crypto.randomUUID(), text: clean, day }));
          setText('');
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a one-off" aria-label="Add a one-off" enterKeyHint="done" />
        {text.trim() && <button className="quiet">Add</button>}
      </form>
    </section>
  );
}

export function Today() {
  const { state, now } = useVector();
  const today = dayOf(now);
  const [back, setBack] = useState(false);
  const [open, setOpen] = useState<string>();
  const [wave, setWave] = useState<Wave>({ n: 0, side: 0 });

  const yesterday = addDays(today, -1);
  const canGoBack = canLog(state, yesterday, now);
  const day = back && canGoBack ? yesterday : today;

  const items = useMemo(() => itemsOn(state, day), [state, day]);
  const form = useMemo(() => formOn(state, today), [state, today]);
  const { streak } = useMemo(() => standing(state, now), [state, now]);
  const missed = useMemo(() => (canGoBack ? ironOn(state, yesterday).missed : []), [state, yesterday, canGoBack]);
  const score = scoreOn(state, day);
  const off = isOff(state, day);

  if (!state.rules.length) return <Start />;

  const left = score.of - score.done;
  const lit = off ? 1 : (score.score ?? 0);
  const said = off ? 'Day off' : !score.of ? 'Nothing due' : left ? `${left} left` : 'All lit';

  const log = (item: Item, change: typeof tap, label: string) => {
    if (!act((s, at) => change(s, item.rule.id, day, at), label)) return;
    const after = scoreOn(useVector.getState().state, day);
    buzz(after.of > 0 && after.done === after.of && left > 0 ? 'full' : 'tick');
    setWave((w) => ({ n: w.n + 1, side: AREAS.indexOf(item.rule.area) }));
  };
  const onTap = (item: Item) => {
    if (item.rule.kind === 'measure') return setOpen(item.rule.id);
    const { rule } = item;
    log(item, tap, item.done ? `${rule.name} cleared` : rule.kind === 'count' ? `${rule.name} +${amount(stepOf(item), rule.unit)}` : `${rule.name} done`);
  };

  const groups = (
    [
      [day === today ? 'Today' : 'Yesterday', 'day'],
      ['This week', 'week'],
      ['This month', 'month'],
    ] as const
  ).map(([name, per]) => ({ name, items: items.filter((i) => i.terms.cadence.per === per) }));
  const opened = items.find((i) => i.rule.id === open);
  const spare = state.settings.offDaysPerMonth - offDaysUsed(state, day);

  return (
    <main style={{ ['--light' as string]: form.light.color }}>
      <header className="top">
        <h1>{dateText(day, { weekday: 'long' })}</h1>
        <span className="level">
          Level <b className="dots">{form.overall.level}</b>
        </span>
      </header>

      <Field reach={form.reach} lit={lit} color={form.light.color} wave={wave} height={300} label={`${said}. Level ${form.overall.level}.`} />

      <div className="status">
        <strong className="dots">{said}</strong>
        <span>{streak > 0 ? `${plural(streak, 'day')} in a row` : 'A new run starts today'}</span>
      </div>

      {day !== today ? (
        <button type="button" className="notice" onClick={() => setBack(false)}>
          Logging yesterday<b>Back to today</b>
        </button>
      ) : (
        missed.length > 0 && (
          <button type="button" className="notice" onClick={() => setBack(true)}>
            Yesterday is open until {state.settings.closesAt}
            <b>Log it</b>
          </button>
        )
      )}

      {!off &&
        groups.map(
          (g) =>
            g.items.length > 0 && (
              <section key={g.name}>
                <h2>{g.name}</h2>
                <ul>
                  {g.items.map((i) => (
                    <Row key={i.rule.id} item={i} onTap={() => onTap(i)} onAmount={() => setOpen(i.rule.id)} />
                  ))}
                </ul>
              </section>
            ),
        )}
      {day === today && <OneOffs day={today} />}

      {(off || spare > 0) && (
        <button type="button" className="quiet wide" onClick={() => act((s, at) => toggleOff(s, day, at), off ? 'Back on' : 'Day off')}>
          {off ? 'Cancel the day off' : `Take ${day === today ? 'today' : 'yesterday'} off (${spare} left this month)`}
        </button>
      )}

      {opened && (
        <AmountSheet
          key={opened.rule.id}
          item={opened}
          day={day}
          onClose={() => setOpen(undefined)}
          onSaved={(n) => {
            log(opened, (s, id, d, at) => setAmount(s, id, d, n, at), n === undefined ? `${opened.rule.name} cleared` : `${opened.rule.name} ${amount(n, opened.rule.unit)}`);
            setOpen(undefined);
          }}
        />
      )}
    </main>
  );
}
