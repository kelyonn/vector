import { addDays, daysBetween } from '../core/dates';
import type { Day } from '../core/dates';
import type { Cadence, Rule } from '../core/model';
import type { Item } from '../core/score';

export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const amount = (n: number, unit?: string) => `${Math.round(n * 100) / 100}${unit ? ` ${unit}` : ''}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function dateText(day: Day, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', options);
}

export function cadenceText(c: Cadence): string {
  if (c.per !== 'day') return c.times === 1 ? `Once a ${c.per}` : `${c.times} times a ${c.per}`;
  if (!c.on || c.on.length === 7) return 'Every day';
  const on = [...c.on].sort();
  if (on.join() === '0,1,2,3,4') return 'Weekdays';
  if (on.join() === '5,6') return 'Weekends';
  return on.map((d) => DAY_NAMES[d]).join(', ');
}

export function ruleText(rule: Rule, today: Day): string {
  const pause = rule.pauses?.find((p) => !p.to);
  if (pause) return 'Paused';
  const first = rule.terms[0].from;
  if (first > today) return `Starts ${dateText(first, { day: 'numeric', month: 'short' })}`;
  const terms = rule.terms.at(-1)!;
  const parts = [cadenceText(terms.cadence)];
  if (rule.kind === 'count') parts.unshift(amount(terms.target, rule.unit));
  return parts.join(', ');
}

/** The small line beside a rule on Today. */
export function noteText(item: Item): string {
  const { rule, terms, amount: n, quota, done, owed } = item;
  const parts: string[] = [];
  if (rule.kind === 'count') parts.push(done ? amount(n!, rule.unit) : `${amount(n ?? 0)} of ${amount(terms.target, rule.unit)}`);
  if (rule.kind === 'measure' && n !== undefined) parts.push(amount(n, rule.unit));
  if (quota) {
    if (quota.done >= quota.of) parts.push(terms.cadence.per === 'week' ? 'Done this week' : 'Done this month');
    else if (owed === 'due' && !done) parts.push('Has to be today');
    else if (quota.of > 1) parts.push(`${quota.done} of ${quota.of}`);
  }
  return parts.join(', ');
}

export const relativeDay = (day: Day, today: Day): string =>
  day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : `${daysBetween(day, today)} days ago`;
