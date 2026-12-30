import { AREAS } from './model';
import { levels } from './score';
import type { Level } from './score';
import type { Day } from './dates';
import type { State } from './model';

/** The colours the light passes through as the overall level rises. */
export const LIGHTS = [
  { level: 1, name: 'White', color: '#eef2f6' },
  { level: 3, name: 'Ice', color: '#a5d8ff' },
  { level: 5, name: 'Mint', color: '#8cf2c4' },
  { level: 8, name: 'Gold', color: '#ffd27a' },
  { level: 11, name: 'Ember', color: '#ff9a6b' },
  { level: 15, name: 'Violet', color: '#c3a6ff' },
] as const;
export type Light = (typeof LIGHTS)[number];

export const lightAt = (level: number): Light => LIGHTS.filter((l) => l.level <= level).at(-1) ?? LIGHTS[0];
export const nextLight = (level: number): Light | undefined => LIGHTS.find((l) => l.level > level);

/** How far a side reaches, 0 to 1. Quick to move early on, and never quite full. */
export const reachOf = ({ level, into }: Level): number => 0.54 + 0.46 * (1 - Math.exp(-(level - 1 + into) / 9));

export interface Form {
  reach: number[];
  areas: Level[];
  overall: Level;
  light: Light;
}

export function formOn(state: State, day: Day): Form {
  const { areas, overall } = levels(state, day);
  const list = AREAS.map((a) => areas[a]);
  return { reach: list.map(reachOf), areas: list, overall, light: lightAt(overall.level) };
}
