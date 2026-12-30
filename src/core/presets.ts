import type { Day } from './dates';
import type { Rule, Terms } from './model';

type Preset = Omit<Rule, 'terms'> & Omit<Terms, 'from'>;

/** Starting points for the add-rule screen. Everything about one can be changed when it is added. */
export const PRESETS: Preset[] = [
  { id: 'sleep', name: 'Sleep', area: 'mind', kind: 'count', unit: 'h', quick: [6, 7, 8], target: 6, iron: true, cadence: { per: 'day' }, remindAt: '08:30' },
  { id: 'water', name: 'Water', area: 'strength', kind: 'count', unit: 'L', quick: [0.5, 1], target: 3, iron: true, cadence: { per: 'day' }, remindAt: '16:00' },
  { id: 'shower', name: 'Shower', area: 'strength', kind: 'check', target: 1, iron: true, cadence: { per: 'day' } },
  { id: 'room', name: 'Clean room', area: 'mind', kind: 'check', target: 1, iron: true, cadence: { per: 'day' }, remindAt: '20:00' },
  { id: 'gym', name: 'Gym', area: 'strength', kind: 'check', target: 1, iron: true, cadence: { per: 'week', times: 3 }, remindAt: '18:30' },
  { id: 'protein', name: 'Protein', area: 'strength', kind: 'count', unit: 'g', quick: [25, 40], target: 100, iron: false, cadence: { per: 'day' } },
  { id: 'run', name: 'Run', area: 'strength', kind: 'measure', unit: 'km', target: 1, iron: false, cadence: { per: 'week', times: 1 } },
  { id: 'weight', name: 'Weight', area: 'strength', kind: 'measure', unit: 'kg', target: 1, iron: false, cadence: { per: 'week', times: 1 } },
  { id: 'study', name: 'Study', area: 'intellect', kind: 'check', target: 1, iron: false, cadence: { per: 'week', times: 3 }, remindAt: '19:30' },
  { id: 'read', name: 'Read', area: 'intellect', kind: 'check', target: 1, iron: false, cadence: { per: 'day' }, remindAt: '22:00' },
  { id: 'make', name: 'Make something', area: 'create', kind: 'check', target: 1, iron: false, cadence: { per: 'week', times: 1 } },
  { id: 'deep-work', name: 'Deep work', area: 'work', kind: 'count', unit: 'min', quick: [25, 50], target: 100, iron: false, cadence: { per: 'day', on: [0, 1, 2, 3, 4] } },
  { id: 'reach-out', name: 'Call someone', area: 'others', kind: 'check', target: 1, iron: false, cadence: { per: 'week', times: 1 } },
];

export function fromPreset({ target, iron, cadence, ...rule }: Preset, today: Day): Rule {
  return { ...rule, terms: [{ from: today, target, iron, cadence }] };
}
