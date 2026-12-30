import { dayOf, isDay, isTime, weekday } from './dates';
import type { Day } from './dates';
import { AREAS, DEFAULT_SETTINGS, emptyState } from './model';
import type { Aim, Area, Cadence, Rule, Settings, State, Terms, Todo } from './model';
import { xpForLevel } from './score';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isArea = (v: unknown): v is Area => AREAS.includes(v as Area);

function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function readCadence(v: unknown, where: string): Cadence {
  need(isObj(v), `${where}: how often is missing`);
  if (v.per === 'day') {
    if (v.on === undefined) return { per: 'day' };
    const on = arr(v.on).filter((d): d is number => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6);
    need(on.length, `${where}: no valid weekdays`);
    return { per: 'day', on };
  }
  need(v.per === 'week' || v.per === 'month', `${where}: how often must be day, week or month`);
  need(Number.isInteger(v.times) && (v.times as number) > 0, `${where}: times must be a whole number above 0`);
  return { per: v.per, times: v.times as number };
}

function readRule(v: unknown): Rule {
  need(isObj(v) && typeof v.id === 'string' && v.id && typeof v.name === 'string' && v.name, 'A rule has no id or name');
  const where = `Rule "${v.name}"`;
  need(isArea(v.area), `${where}: unknown area`);
  need(v.kind === 'check' || v.kind === 'count' || v.kind === 'measure', `${where}: unknown kind`);
  const terms = arr(v.terms).map((t): Terms => {
    need(isObj(t) && isDay(t.from), `${where}: a start date is missing`);
    need(num(t.target) && t.target > 0, `${where}: the target must be above 0`);
    return { from: t.from, target: t.target, iron: t.iron === true, cadence: readCadence(t.cadence, where) };
  });
  need(terms.length, `${where}: no terms`);
  terms.sort((a, b) => a.from.localeCompare(b.from));
  const pauses = arr(v.pauses).map((p) => {
    need(isObj(p) && isDay(p.from) && (p.to === undefined || isDay(p.to)), `${where}: bad pause dates`);
    return p.to === undefined ? { from: p.from } : { from: p.from, to: p.to as Day };
  });
  let aim: Aim | undefined;
  if (v.aim !== undefined) {
    const a = v.aim;
    need(isObj(a) && isDay(a.from) && isDay(a.by) && a.by > a.from && num(a.start) && num(a.end), `${where}: bad aim`);
    aim = { from: a.from, by: a.by, start: a.start, end: a.end };
  }
  return {
    id: v.id,
    name: v.name,
    area: v.area,
    kind: v.kind,
    terms,
    ...(typeof v.unit === 'string' && { unit: v.unit }),
    ...(v.quick !== undefined && { quick: arr(v.quick).filter((q): q is number => num(q) && q > 0) }),
    ...(isDay(v.until) && { until: v.until }),
    ...(v.pauses !== undefined && { pauses }),
    ...(isTime(v.remindAt) && { remindAt: v.remindAt }),
    ...(aim && { aim }),
  };
}

function readSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  const time = (k: 'morning' | 'lastCall' | 'review' | 'closesAt') => (isTime(s[k]) ? s[k] : DEFAULT_SETTINGS[k]);
  return {
    notify: typeof s.notify === 'boolean' ? s.notify : DEFAULT_SETTINGS.notify,
    morning: time('morning'),
    lastCall: time('lastCall'),
    review: time('review'),
    closesAt: time('closesAt'),
    offDaysPerMonth: num(s.offDaysPerMonth) && s.offDaysPerMonth >= 0 ? s.offDaysPerMonth : DEFAULT_SETTINGS.offDaysPerMonth,
  };
}

function readTodo(v: unknown): Todo[] {
  if (!isObj(v) || typeof v.id !== 'string' || typeof v.text !== 'string' || !isDay(v.day)) return [];
  return [
    {
      id: v.id,
      text: v.text,
      day: v.day,
      ...(isTime(v.remindAt) && { remindAt: v.remindAt }),
      ...(isDay(v.doneOn) && { doneOn: v.doneOn }),
    },
  ];
}

/** Read a version 3 backup, or a setup file that only has rules and settings. Throws a readable error. */
export function readState(raw: unknown, today: Day): State {
  need(isObj(raw) && raw.schema === 3, 'This is not a Vector 3 file');
  const rules = arr(raw.rules).map(readRule);
  const ids = new Set(rules.map((r) => r.id));
  need(ids.size === rules.length, 'Two rules share an id');
  const log: State['log'] = {};
  for (const [day, entries] of Object.entries(isObj(raw.log) ? raw.log : {})) {
    if (!isDay(day) || !isObj(entries)) continue;
    const kept = Object.entries(entries).filter((e): e is [string, number] => ids.has(e[0]) && num(e[1]));
    if (kept.length) log[day] = Object.fromEntries(kept);
  }
  const state: State = {
    schema: 3,
    // A start date still to come would refuse every tap until then.
    startedOn: isDay(raw.startedOn) && raw.startedOn < today ? raw.startedOn : today,
    rules,
    log,
    offDays: [...new Set(arr(raw.offDays).filter(isDay))],
    todos: arr(raw.todos).flatMap(readTodo),
    settings: readSettings(raw.settings),
  };
  if (isObj(raw.legacy)) {
    const days: Record<Day, { done: number; total: number }> = {};
    for (const [day, d] of Object.entries(isObj(raw.legacy.days) ? raw.legacy.days : {})) {
      if (isDay(day) && isObj(d) && num(d.done) && num(d.total)) days[day] = { done: d.done, total: d.total };
    }
    const xp = isObj(raw.legacy.xp) ? raw.legacy.xp : {};
    state.legacy = { days, xp: Object.fromEntries(Object.entries(xp).filter(([a, n]) => isArea(a) && num(n) && n >= 0)) };
  }
  return state;
}

const OLD_CADENCE: Record<string, (day: Day) => Cadence> = {
  daily: () => ({ per: 'day' }),
  weekdays: () => ({ per: 'day', on: [0, 1, 2, 3, 4] }),
  weekends: () => ({ per: 'day', on: [5, 6] }),
  weekly: (day) => ({ per: 'day', on: [weekday(day)] }),
  monthly: () => ({ per: 'month', times: 1 }),
};

const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * Bring over what version 2 saved: Iron Rules, repeating tasks, open tasks, levels, and the daily totals.
 * Its goals, templates, wallet and energy have no counterpart here.
 */
export function fromV2(raw: unknown, now: Date): State {
  const today = dayOf(now);
  const state = emptyState(today);
  const old = isObj(raw) && isObj(raw.data) ? raw.data : raw;
  need(isObj(old), 'This is not a Vector backup');

  // Anything without a name, or listed twice, would make the saved result unreadable next time.
  const seen = new Set<string>();
  const usable = (o: Obj) => {
    const id = String(o.id);
    if (!o.id || !o.text || seen.has(id)) return false;
    seen.add(id);
    return true;
  };
  const protocols = arr(old.protocols).filter(isObj).filter(usable);
  const tasks = arr(old.tasks).filter(isObj);
  const rule = (o: Obj, cadence: Cadence, iron: boolean, remindAt?: string): Rule => ({
    id: String(o.id),
    name: String(o.text),
    area: isArea(o.type) ? o.type : 'others',
    kind: 'check',
    terms: [{ from: today, cadence, target: 1, iron }],
    ...(remindAt && { remindAt }),
  });

  state.rules = protocols.map((p) => rule(p, { per: 'day' }, true));
  for (const t of tasks) {
    const when = typeof t.scheduledFor === 'string' ? new Date(t.scheduledFor) : null;
    const planned = when && !Number.isNaN(when.getTime()) ? when : null;
    const doneToday = t.completed === true && typeof t.completedAt === 'string' && dayOf(new Date(t.completedAt)) === today;
    if (t.isSystem === true) {
      if (doneToday && state.rules.some((r) => r.id === String(t.id))) state.log[today] = { ...state.log[today], [String(t.id)]: 1 };
      continue;
    }
    if (t.completed === true || !usable(t)) continue;
    const cadence = OLD_CADENCE[String(t.recurrence)];
    if (cadence) {
      state.rules.push(rule(t, cadence(planned ? dayOf(planned) : today), false, planned ? clock(planned) : undefined));
      continue;
    }
    const due = typeof t.dueDate === 'string' ? t.dueDate.slice(0, 10) : undefined;
    const day = planned ? dayOf(planned) : isDay(due) ? due : today;
    state.todos.push({
      id: String(t.id),
      text: String(t.text),
      day: day < today ? today : day,
      ...(planned && { remindAt: clock(planned) }),
    });
  }

  const legacy: NonNullable<State['legacy']> = { days: {}, xp: {} };
  for (const s of arr(old.snapshots).filter(isObj)) {
    if (s.synthetic === true || !isDay(s.date) || s.date >= today) continue;
    if (num(s.tasksCompleted) && num(s.tasksTotal)) legacy.days[s.date] = { done: s.tasksCompleted, total: s.tasksTotal };
  }
  for (const [area, a] of Object.entries(isObj(old.attributes) ? old.attributes : {})) {
    if (!isArea(area) || !isObj(a) || !num(a.level) || !num(a.currentXP) || !num(a.xpToNextLevel)) continue;
    // Levels cost different amounts now, so keep the level reached and the share of the way to the next.
    const into = a.xpToNextLevel > 0 ? Math.min(0.99, a.currentXP / a.xpToNextLevel) : 0;
    legacy.xp[area] = Math.round(xpForLevel(a.level) + into * (xpForLevel(a.level + 1) - xpForLevel(a.level)));
  }
  state.legacy = legacy;
  return state;
}
