import { useEffect, useRef, useState } from 'react';

import { makeBackup, readBackup } from '@/lib/backup';
import { dateKey } from '@/lib/days';
import { allowExactAlarms, native, send, setReminder } from '@/lib/device';
import { MAX_HABITS, METALS, ROOMS, progress, type Habit } from '@/lib/model';
import * as sync from '@/lib/sync';
import { Body, animate, fit } from '@/mercury/metal';
import { dataOf, useStore } from '@/store';

const IDEAS = ['Walk', 'Stretch', 'Journal', 'Meditate', 'No phone in bed', 'Skincare'];

function Editor({ habit, first, last }: { habit: Habit; first: boolean; last: boolean }) {
  const { updateHabit, moveHabit, removeHabit } = useStore.getState();
  const taps = Math.round(1 / habit.step);
  const [sure, setSure] = useState(false);
  return (
    <div className="editor">
      <label>
        Name
        <input defaultValue={habit.name} maxLength={18} onBlur={(e) => e.target.value.trim() && updateHabit(habit.id, { name: e.target.value.trim() })} />
      </label>
      <label>
        Taps to finish
        <select value={taps} onChange={(e) => updateHabit(habit.id, { step: 1 / Number(e.target.value) })}>
          {[...new Set([1, 2, 3, 4, 5, 6, 8, 10, taps])].sort((a, b) => a - b).map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        Amount
        <input type="number" min="0" step="any" inputMode="decimal" defaultValue={habit.goal ?? ''} placeholder="None"
          onBlur={(e) => updateHabit(habit.id, { goal: Number(e.target.value) > 0 ? Number(e.target.value) : undefined })} />
      </label>
      <label>
        Unit
        <input defaultValue={habit.unit ?? ''} maxLength={6} placeholder="L, min" onBlur={(e) => updateHabit(habit.id, { unit: e.target.value.trim() })} />
      </label>
      <div className="pills">
        <button className="pill" disabled={first} onClick={() => moveHabit(habit.id, -1)}>Move up</button>
        <button className="pill" disabled={last} onClick={() => moveHabit(habit.id, 1)}>Move down</button>
        <button className="pill" onClick={() => (sure ? removeHabit(habit.id) : setSure(true))}>{sure ? 'Tap again to remove' : 'Remove'}</button>
      </div>
    </div>
  );
}

export function Yours() {
  const { habits, look, reminder } = useStore();
  const { setLook, addHabit } = useStore.getState();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [body] = useState(() => new Body());
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [synced, setSynced] = useState(sync.connected);
  const [note, setNote] = useState('');

  useEffect(
    () =>
      animate((t, dt) => {
        if (!canvas.current) return;
        const { g, w, h } = fit(canvas.current);
        const s = useStore.getState();
        body.hero(g, { x: 0, y: 0, w, h }, t, dt, s.habits.map((x) => Math.max(0.45, progress(s.days[dateKey()], x.id))), s.look);
      }),
    [body],
  );

  const changeReminder = async (patch: { on?: boolean; time?: string }) => {
    const next = { ...reminder, ...patch };
    if (patch.on) await allowExactAlarms();
    const allowed = await setReminder(next);
    useStore.getState().setReminder(allowed ? next : { ...next, on: false });
    setNote(allowed ? '' : 'Allow notifications for Vector in your phone settings first.');
  };

  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = readBackup(await file.text());
      useStore.getState().replace(data);
      if (data.reminder) await setReminder(data.reminder);
      setNote(data.days ? 'Backup restored.' : 'Setup loaded. Your history is unchanged.');
    } catch {
      setNote('That is not a Vector file.');
    }
  };

  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    try {
      await sync.connect(token);
      const remote = await sync.pull();
      const state = useStore.getState();
      if (remote && sync.isNewer(remote, state.changedAt)) state.replace(readBackup(remote));
      else await sync.push(makeBackup(dataOf(state)));
      setToken('');
      setSynced(true);
      setNote('Sync is on.');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Sync failed.');
    }
  };

  return (
    <div className="stage">
      <div className="scroll yours">
        <div className="prev"><canvas ref={canvas} className="fill" aria-hidden="true" /></div>

        <h2>Colour</h2>
        <div className="sw">
          {ROOMS.map((c) => (
            <button key={c} style={{ background: c }} aria-label={`Colour ${c}`} aria-pressed={c === look.room} onClick={() => setLook({ room: c })} />
          ))}
          <label className="any">
            <input type="color" aria-label="Any colour" value={look.room} onChange={(e) => setLook({ room: e.target.value })} />
          </label>
        </div>

        <h2>Metal</h2>
        <div className="pills">
          {METALS.map((m) => (
            <button key={m} className="pill" aria-pressed={m === look.metal} onClick={() => setLook({ metal: m })}>{m}</button>
          ))}
        </div>

        <h2>What you track</h2>
        {habits.map((h, i) => (
          <div key={h.id}>
            <button className="rule" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>
              <span>{h.name}</span>
              <span>{open === h.id ? 'Done' : 'Edit'}</span>
            </button>
            {open === h.id && <Editor habit={h} first={i === 0} last={i === habits.length - 1} />}
          </div>
        ))}
        {habits.length < MAX_HABITS ? (
          <>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addHabit(name);
                setName('');
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={18} placeholder="Add your own" aria-label="Add your own" />
              <button className="pill">Add</button>
            </form>
            <div className="pills">
              {IDEAS.filter((i) => !habits.some((h) => h.name === i)).map((i) => (
                <button key={i} className="pill" onClick={() => addHabit(i)}>+ {i}</button>
              ))}
            </div>
          </>
        ) : (
          <p className="note">{MAX_HABITS} is the most. Remove one to add another.</p>
        )}

        {native && (
          <>
            <h2>Daily reminder</h2>
            <div className="pills">
              <button className="pill" aria-pressed={reminder.on} onClick={() => void changeReminder({ on: !reminder.on })}>
                {reminder.on ? 'On' : 'Off'}
              </button>
              <input className="pill" type="time" aria-label="Reminder time" value={reminder.time}
                onChange={(e) => e.target.value && void changeReminder({ time: e.target.value })} />
            </div>
          </>
        )}

        <h2>Your data</h2>
        <div className="pills">
          <button className="pill" onClick={() => void send(`vector-backup-${dateKey()}.json`, makeBackup(dataOf(useStore.getState())))}>
            Export backup
          </button>
          <label className="pill">
            Import backup or setup
            <input type="file" accept=".json,application/json" onChange={(e) => void importFile(e)} />
          </label>
        </div>

        <h2>Sync</h2>
        {synced ? (
          <div className="pills">
            <button
              className="pill"
              onClick={() => {
                sync.disconnect();
                setSynced(false);
                setNote('Sync is off.');
              }}
            >
              Turn off Gist sync
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void connect(e)}>
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="GitHub token (gist only)" aria-label="GitHub token" autoComplete="off" />
            <button className="pill">Connect</button>
          </form>
        )}
        <p className="note" role="status">{note}</p>
      </div>
    </div>
  );
}
