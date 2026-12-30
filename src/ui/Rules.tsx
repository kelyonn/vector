import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { askExact, askPermission, isExact, isNative, permission, saveFile, testNotice } from '../app/native';
import type { Permission } from '../app/native';
import { act, setError, useVector } from '../app/store';
import { addRule, changeTerms, describeRule, pauseRule, resumeRule, retireRule } from '../core/actions';
import { dayOf } from '../core/dates';
import { formOn } from '../core/form';
import { AREAS } from '../core/model';
import type { Area, Cadence, Kind, Rule, Settings, State } from '../core/model';
import { PRESETS, fromPreset } from '../core/presets';
import { itemsOn } from '../core/score';
import { ImportButton } from './Import';
import { Sheet } from './Sheet';
import { DAY_NAMES, ruleText, title } from './text';

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="line">
      <span>{name}</span>
      {children}
    </label>
  );
}

function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice" role="group" aria-label={name}>
      {options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const positive = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

function RuleSheet({ rule, isNew, onClose }: { rule: Rule; isNew: boolean; onClose: () => void }) {
  const { state, now } = useVector();
  const today = dayOf(now);
  const terms = rule.terms.at(-1)!;
  const [name, setName] = useState(rule.name);
  const [area, setArea] = useState<Area>(rule.area);
  const [kind, setKind] = useState<Kind>(rule.kind);
  const [unit, setUnit] = useState(rule.unit ?? '');
  const [target, setTarget] = useState(String(terms.target));
  const [step, setStep] = useState(String(rule.quick?.[0] ?? terms.target));
  const [per, setPer] = useState<Cadence['per']>(terms.cadence.per);
  const [on, setOn] = useState(terms.cadence.per === 'day' ? (terms.cadence.on ?? [0, 1, 2, 3, 4, 5, 6]) : [0, 1, 2, 3, 4, 5, 6]);
  const [times, setTimes] = useState(terms.cadence.per === 'day' ? 3 : terms.cadence.times);
  const [iron, setIron] = useState(terms.iron);
  const [remindAt, setRemindAt] = useState(rule.remindAt ?? '');
  const [stopping, setStopping] = useState(false);

  const paused = rule.pauses?.some((p) => !p.to);
  const amountOk = kind !== 'count' || (positive(target) && positive(step));
  const ok = name.trim() && amountOk && (per !== 'day' || on.length > 0);
  const most = per === 'week' ? 7 : 28;

  const save = () => {
    const cadence: Cadence = per !== 'day' ? { per, times: Math.min(times, most) } : on.length === 7 ? { per } : { per, on: [...on].sort() };
    const first = positive(step);
    const about = {
      name: name.trim(),
      area,
      unit: kind === 'check' ? undefined : unit.trim() || undefined,
      quick: kind === 'count' && first ? [first, ...(rule.quick ?? []).slice(1).filter((q) => q !== first)] : undefined,
      remindAt: remindAt || undefined,
    };
    const what = { cadence, iron, target: kind === 'count' ? positive(target)! : 1 };
    if (isNew) {
      const added: Rule = { ...rule, ...about, kind, terms: [{ from: today, ...what }] };
      // Too little of the week or month may be left to owe any of it.
      const waits = per !== 'day' && !itemsOn({ ...state, rules: [added] }, today).length;
      act((s) => addRule(s, added), waits ? `${added.name} starts next ${per}` : `${added.name} added`);
      return onClose();
    }
    act((s, at) => {
      const described = describeRule(s, rule.id, about);
      const same = JSON.stringify({ cadence: terms.cadence, iron: terms.iron, target: terms.target }) === JSON.stringify(what);
      return same ? described : changeTerms(described, rule.id, what, at);
    });
    onClose();
  };

  return (
    <Sheet title={isNew ? 'New rule' : rule.name} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok) save();
        }}
      >
        <Field name="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="What will you do?" />
        </Field>
        {isNew && (
          <Choice
            name="What a tap records"
            value={kind}
            options={[
              ['check', 'Tick'],
              ['count', 'Amount'],
              ['measure', 'Reading'],
            ]}
            onChange={setKind}
          />
        )}
        {kind === 'count' && (
          <>
            <Field name="Target">
              <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
            </Field>
            <Field name="Each tap adds">
              <input inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} />
            </Field>
          </>
        )}
        {kind !== 'check' && (
          <Field name="Unit">
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="kg, min, pages" />
          </Field>
        )}
        <Choice
          name="How often"
          value={per}
          options={[
            ['day', 'Daily'],
            ['week', 'Weekly'],
            ['month', 'Monthly'],
          ]}
          onChange={setPer}
        />
        {per === 'day' ? (
          <div className="week" role="group" aria-label="Which days">
            {DAY_NAMES.map((d, i) => (
              <button type="button" key={d} aria-label={d} aria-pressed={on.includes(i)} onClick={() => setOn((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))}>
                {d[0]}
              </button>
            ))}
          </div>
        ) : (
          <div className="line">
            <span>Times a {per}</span>
            <span className="step">
              <button type="button" aria-label="Fewer" disabled={times <= 1} onClick={() => setTimes(times - 1)}>
                −
              </button>
              <b className="dots">{Math.min(times, most)}</b>
              <button type="button" aria-label="More" disabled={times >= most} onClick={() => setTimes(times + 1)}>
                +
              </button>
            </span>
          </div>
        )}
        <Field name="Helps">
          <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {title(a)}
              </option>
            ))}
          </select>
        </Field>
        <Field name="Remind me at">
          <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
        </Field>
        <Field name="Iron rule">
          <input type="checkbox" className="switch" checked={iron} onChange={(e) => setIron(e.target.checked)} />
        </Field>
        <p className="hint">Missing an iron rule breaks your run and costs integrity. The rest only dim the day.</p>
        <button className="main" disabled={!ok}>
          {isNew ? 'Add rule' : 'Save'}
        </button>
      </form>
      {!isNew && (
        <div className="pair">
          <button
            type="button"
            className="quiet"
            onClick={() => {
              act((s, at) => (paused ? resumeRule : pauseRule)(s, rule.id, at), paused ? `${rule.name} is back` : `${rule.name} paused`);
              onClose();
            }}
          >
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            className="quiet"
            onClick={() => {
              if (!stopping) return setStopping(true);
              act((s, at) => retireRule(s, rule.id, at), `${rule.name} removed`);
              onClose();
            }}
          >
            {stopping ? (rule.terms[0].from >= today ? 'Tap again to remove' : 'Tap again, history stays') : 'Remove'}
          </button>
        </div>
      )}
    </Sheet>
  );
}

function AddSheet({ onPick, onClose }: { onPick: (r: Rule) => void; onClose: () => void }) {
  const { state, now } = useVector();
  const today = dayOf(now);
  const live = new Set(state.rules.filter((r) => !r.until).map((r) => r.id));
  const used = new Set(state.rules.map((r) => r.id));
  const blank: Rule = { id: crypto.randomUUID(), name: '', area: 'mind', kind: 'check', terms: [{ from: today, cadence: { per: 'day' }, target: 1, iron: false }] };
  return (
    <Sheet title="Add a rule" onClose={onClose}>
      <button type="button" className="main" onClick={() => onPick(blank)}>
        Make my own
      </button>
      <div className="chips pick">
        {PRESETS.filter((p) => !live.has(p.id)).map((p) => (
          <button
            type="button"
            key={p.id}
            onClick={() => {
              const rule = fromPreset(p, today);
              onPick(used.has(rule.id) ? { ...rule, id: crypto.randomUUID() } : rule);
            }}
          >
            {p.name}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function Reminders({ settings }: { settings: Settings }) {
  const [allowed, setAllowed] = useState<Permission>('none');
  const [exact, setExact] = useState(true);
  const [sent, setSent] = useState(false);
  const now = useVector((s) => s.now);
  useEffect(() => {
    let live = true;
    void Promise.all([permission(), isExact()])
      .then(([p, e]) => {
        if (!live) return;
        setAllowed(p);
        setExact(e);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // The clock also ticks on coming back to the app, such as from the phone's settings.
  }, [now]);
  const set = (change: Partial<Settings>) => act((s) => ({ ...s, settings: { ...s.settings, ...change } }));
  const time = (key: 'morning' | 'lastCall' | 'review' | 'closesAt', name: string) => (
    <Field name={name}>
      <input type="time" value={settings[key]} onChange={(e) => e.target.value && set({ [key]: e.target.value })} />
    </Field>
  );
  return (
    <section className="form">
      <h2>Reminders</h2>
      <Field name="Notifications">
        <input
          type="checkbox"
          className="switch"
          checked={settings.notify}
          onChange={(e) => {
            set({ notify: e.target.checked });
            if (e.target.checked) void askPermission().then(setAllowed);
          }}
        />
      </Field>
      {settings.notify && (
        <>
          {!isNative && <p className="hint">These only arrive in the phone app, not in a browser.</p>}
          {allowed === 'prompt' && (
            <button type="button" className="notice" onClick={() => void askPermission().then(setAllowed)}>
              Your phone has not allowed these yet<b>Allow</b>
            </button>
          )}
          {allowed === 'denied' && <p className="hint warn">Blocked by your phone. Turn them on in Settings, Apps, Vector, Notifications.</p>}
          {allowed === 'granted' && !exact && (
            <button type="button" className="notice" onClick={() => void askExact()}>
              Reminders may run late<b>Fix</b>
            </button>
          )}
          {time('morning', 'Morning list')}
          {time('lastCall', 'Last call')}
          {time('review', 'Sunday review')}
          {allowed === 'granted' && (
            <button
              type="button"
              className="quiet wide"
              onClick={() =>
                void testNotice()
                  .then(() => setSent(true))
                  .catch(() => setError('The test could not be sent'))
              }
            >
              {sent ? 'Coming in 5 seconds' : 'Send a test'}
            </button>
          )}
        </>
      )}
      <h2>The day</h2>
      {time('closesAt', 'Yesterday closes at')}
      <div className="line">
        <span>Days off a month</span>
        <span className="step">
          <button type="button" aria-label="Fewer days off" disabled={settings.offDaysPerMonth <= 0} onClick={() => set({ offDaysPerMonth: settings.offDaysPerMonth - 1 })}>
            −
          </button>
          <b className="dots">{settings.offDaysPerMonth}</b>
          <button type="button" aria-label="More days off" disabled={settings.offDaysPerMonth >= 10} onClick={() => set({ offDaysPerMonth: settings.offDaysPerMonth + 1 })}>
            +
          </button>
        </span>
      </div>
    </section>
  );
}

const backup = (state: State, today: string) =>
  void saveFile(`vector-${today}.json`, JSON.stringify(state, null, 1)).catch(() => setError('The backup could not be saved'));

export function Rules() {
  const { state, now } = useVector();
  const today = dayOf(now);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ rule: Rule; isNew: boolean }>();
  const live = state.rules.filter((r) => !r.until);
  const waiting = (r: Rule) => r.pauses?.some((p) => !p.to) || r.terms[0].from > today;
  const row = (r: Rule) => (
    <li key={r.id} className="row plain">
      <button type="button" className="hit" onClick={() => setEditing({ rule: r, isNew: false })}>
        <span className="name">{r.name}</span>
        <span className="note">{ruleText(r, today)}</span>
      </button>
    </li>
  );
  return (
    <main style={{ ['--light' as string]: formOn(state, today).light.color }}>
      <header className="top">
        <h1>Rules</h1>
        <button type="button" className="quiet" onClick={() => setAdding(true)}>
          Add
        </button>
      </header>
      {(
        [
          ['Iron', live.filter((r) => !waiting(r) && r.terms.at(-1)!.iron)],
          ['The rest', live.filter((r) => !waiting(r) && !r.terms.at(-1)!.iron)],
          ['Later', live.filter(waiting)],
        ] as const
      ).map(
        ([name, rules]) =>
          rules.length > 0 && (
            <section key={name}>
              <h2>{name}</h2>
              <ul>{rules.map(row)}</ul>
            </section>
          ),
      )}
      <Reminders settings={state.settings} />
      <section>
        <h2>Your data</h2>
        <p className="lead">Everything stays on this phone. Save a backup now and then.</p>
        <div className="pair">
          <button type="button" className="quiet" onClick={() => backup(state, today)}>
            Save a backup
          </button>
          <ImportButton className="quiet">Open a file</ImportButton>
        </div>
      </section>
      {adding && (
        <AddSheet
          onClose={() => setAdding(false)}
          onPick={(rule) => {
            setAdding(false);
            setEditing({ rule, isNew: true });
          }}
        />
      )}
      {editing && <RuleSheet key={editing.rule.id} {...editing} onClose={() => setEditing(undefined)} />}
    </main>
  );
}
