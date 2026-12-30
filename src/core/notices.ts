import { addDays, at, dayOf, daysBetween, weekday, weekStart, dayRange } from './dates';
import type { Day } from './dates';
import type { State } from './model';
import { canLog, ironOn, isOff, itemsOn, scoreOn } from './score';
import type { Item } from './score';

export interface Notice {
  id: number;
  at: Date;
  title: string;
  body: string;
  day: Day;
  /** Rules the notice is about. With exactly one, its button can log it straight away. */
  rules: string[];
}

/** iOS drops anything past 64 pending notifications, so stay under it on both platforms. */
export const MAX_NOTICES = 60;
const HORIZON_DAYS = 7;

const list = (names: string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function left(item: Item): string {
  const { rule, terms, amount = 0, quota } = item;
  if (rule.kind === 'count') {
    const rest = Math.round((terms.target - amount) * 100) / 100;
    return `${rule.name}, ${rest}${rule.unit ? ` ${rule.unit}` : ''} to go`;
  }
  return quota ? `${rule.name}, ${quota.done} of ${quota.of} done` : rule.name;
}

/** A rule due once a month would nag daily, so until it is pressing it only speaks up on Mondays. */
function worthReminding(item: Item, day: Day): boolean {
  if (item.done || item.owed === 'met') return false;
  return item.owed === 'due' || item.terms.cadence.per === 'week' || weekday(day) === 0;
}

/**
 * Every notification to have waiting on the phone, soonest first. It is planned again from scratch after
 * each change, so a rule already done never reminds. A week is planned ahead, so reminders keep coming
 * even if the app is not opened.
 */
export function planNotices(state: State, now: Date): Notice[] {
  if (!state.settings.notify) return [];
  const { morning, lastCall, review, closesAt } = state.settings;
  const today = dayOf(now);
  const out: Notice[] = [];

  for (let n = 0; n < HORIZON_DAYS; n++) {
    const day = addDays(today, n);
    const base = daysBetween('2020-01-01', day) * 100;
    const add = (slot: number, time: string, title: string, body: string, rules: string[] = []) =>
      out.push({ id: base + slot, at: at(day, time), title, body, day, rules });

    state.todos
      .filter((t) => t.day === day && t.remindAt && !t.doneOn)
      .slice(0, 40)
      .forEach((t, i) => add(50 + i, t.remindAt!, t.text, 'One-off for today'));

    if (isOff(state, day)) continue;
    const items = itemsOn(state, day);
    const due = items.filter((i) => i.owed === 'due' && !i.done);

    const yesterday = addDays(day, -1);
    const owedFromYesterday =
      n === 0 && canLog(state, yesterday, at(day, morning)) ? ironOn(state, yesterday).missed.map((r) => r.name) : [];
    if (owedFromYesterday.length) {
      add(1, morning, 'Yesterday is still open', `Log ${list(owedFromYesterday)} before ${closesAt}, or it counts as missed.`);
    } else if (due.length) {
      add(1, morning, `${due.length} due today`, list(due.map((i) => i.rule.name)));
    }

    const byTime = new Map<string, Item[]>();
    for (const i of items) {
      const time = i.rule.remindAt;
      if (time && worthReminding(i, day)) byTime.set(time, [...(byTime.get(time) ?? []), i]);
    }
    [...byTime].forEach(([time, group], i) => {
      const title = list(group.map((g) => g.rule.name));
      const body = group.length === 1 ? left(group[0]) : group.map(left).join('. ');
      add(10 + i, time, title, body === title ? 'Tap when it is done.' : `${body}.`, group.map((g) => g.rule.id));
    });

    const iron = due.filter((i) => i.terms.iron);
    if (iron.length) {
      add(
        2,
        lastCall,
        `${iron.length} iron ${iron.length === 1 ? 'rule' : 'rules'} left tonight`,
        `${iron.map(left).join('. ')}.`,
        iron.map((i) => i.rule.id),
      );
    }

    if (weekday(day) === 6) {
      const scores = n === 0 ? dayRange(weekStart(day), addDays(day, -1)).flatMap((d) => scoreOn(state, d).score ?? []) : [];
      const average = scores.length ? Math.round((100 * scores.reduce((a, b) => a + b, 0)) / scores.length) : null;
      add(3, review, 'Your week', average === null ? 'See how it went.' : `${average}% kept so far. See how it went.`);
    }
  }
  return out
    .filter((x) => x.at > now)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id - b.id)
    .slice(0, MAX_NOTICES);
}
