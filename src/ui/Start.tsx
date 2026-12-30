import { useState } from 'react';
import { askPermission } from '../app/native';
import { act } from '../app/store';
import { dayOf } from '../core/dates';
import { PRESETS, fromPreset } from '../core/presets';
import { LIGHTS } from '../core/form';
import { Field } from './Field';
import { ImportButton } from './Import';

const EVEN = [0.6, 0.6, 0.6, 0.6, 0.6, 0.6];

/** Shown until there is a rule. */
export function Start() {
  const [picked, setPicked] = useState<string[]>([]);
  const flip = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <main style={{ ['--light' as string]: LIGHTS[0].color }}>
      <header className="top">
        <h1>What will you keep?</h1>
      </header>
      <Field reach={EVEN} lit={picked.length ? Math.min(1, 0.15 + picked.length / 8) : 0} color={LIGHTS[0].color} wave={{ n: picked.length, side: picked.length % 6 }} height={250} label="Your form, waiting to be lit" />
      <p className="lead">Pick a few to begin. You can change any of them later.</p>
      <div className="chips pick">
        {PRESETS.map((p) => (
          <button type="button" key={p.id} aria-pressed={picked.includes(p.id)} onClick={() => flip(p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="main"
        disabled={!picked.length}
        onClick={() => {
          act((s, now) => ({ ...s, rules: PRESETS.filter((p) => picked.includes(p.id)).map((p) => fromPreset(p, dayOf(now))) }));
          void askPermission();
        }}
      >
        {picked.length ? `Start with ${picked.length}` : 'Start'}
      </button>
      <ImportButton className="quiet wide">I have a setup file</ImportButton>
    </main>
  );
}
