import { describe, expect, it } from 'vitest';
import { formOn, lightAt, nextLight, reachOf } from './form';
import { emptyState } from './model';
import type { Rule } from './model';
import { levelOf } from './score';

describe('the form', () => {
  it('starts even and white', () => {
    const f = formOn(emptyState('2027-01-01'), '2027-01-01');
    expect(new Set(f.reach).size).toBe(1);
    expect(f.light.name).toBe('White');
  });

  it('grows only on the side that was worked, and shows the past as it was', () => {
    const rule: Rule = { id: 'gym', name: 'Gym', area: 'strength', kind: 'check', terms: [{ from: '2027-01-01', cadence: { per: 'day' }, target: 1, iron: true }] };
    const s = { ...emptyState('2027-01-01'), rules: [rule], log: { '2027-01-01': { gym: 1 }, '2027-01-02': { gym: 1 } } };
    const [first, second] = [formOn(s, '2027-01-01'), formOn(s, '2027-01-02')];
    expect(second.reach[0]).toBeGreaterThan(first.reach[0]);
    expect(second.reach[1]).toBe(first.reach[1]);
  });

  it('always rises with xp and stays inside the field', () => {
    const r = [0, 40, 60, 500, 5000, 500000].map((xp) => reachOf(levelOf(xp)));
    expect([...r].sort((a, b) => a - b)).toEqual(r);
    expect(r.at(-1)).toBeLessThanOrEqual(1);
  });

  it('changes light at set levels', () => {
    expect(lightAt(2).name).toBe('White');
    expect(lightAt(3).name).toBe('Ice');
    expect(nextLight(3)?.name).toBe('Mint');
    expect(nextLight(99)).toBeUndefined();
  });
});
