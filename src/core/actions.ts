import { addDays, dayOf } from './dates';
import type { Day } from './dates';
import type { Rule, State, Terms, Todo } from './model';
import { canLog, isOff, itemsOn, termsOn } from './score';

/** Every change to the state. Each returns a new state, or the same one when the change is not allowed. */

/** Record an amount for a day, replacing what was there. Undefined clears it. */
export function setAmount(state: State, ruleId: string, day: Day, amount: number | undefined, now: Date): State {
  const rule = state.rules.find((r) => r.id === ruleId);
  if (!rule || !canLog(state, day, now) || !termsOn(rule, day)) return state;
  if (amount !== undefined && !Number.isFinite(amount)) return state;
  const entries = { ...state.log[day] };
  if (amount === undefined || (rule.kind !== 'measure' && amount <= 0)) delete entries[ruleId];
  else entries[ruleId] = Math.round(amount * 100) / 100;
  const log = { ...state.log };
  if (Object.keys(entries).length) log[day] = entries;
  else delete log[day];
  return { ...state, log };
}

/**
 * The one-tap action. A check flips. A count adds its step, and a tap once it is full clears it.
 * A measure needs a number, so a tap does nothing.
 */
export function tap(state: State, ruleId: string, day: Day, now: Date): State {
  const item = itemsOn(state, day).find((i) => i.rule.id === ruleId);
  if (!item || item.rule.kind === 'measure') return state;
  if (item.done) return setAmount(state, ruleId, day, undefined, now);
  const add = item.rule.kind === 'check' ? 1 : (item.rule.quick?.[0] ?? item.terms.target);
  return setAmount(state, ruleId, day, (item.amount ?? 0) + add, now);
}

/** Days off taken in a day's month. */
export const offDaysUsed = (state: State, day: Day): number =>
  state.offDays.filter((d) => d.startsWith(day.slice(0, 7))).length;

export function toggleOff(state: State, day: Day, now: Date): State {
  if (!canLog(state, day, now)) return state;
  if (isOff(state, day)) return { ...state, offDays: state.offDays.filter((d) => d !== day) };
  if (offDaysUsed(state, day) >= state.settings.offDaysPerMonth) return state;
  return { ...state, offDays: [...state.offDays, day].sort() };
}

/** Add a rule. One that was retired can be taken up again, under a new id so its old history stays apart. */
export function addRule(state: State, rule: Rule): State {
  const taken = new Map(state.rules.map((r) => [r.id, r]));
  if (taken.has(rule.id) && !taken.get(rule.id)?.until) return state;
  let { id } = rule;
  for (let n = 2; taken.has(id); n++) id = `${rule.id}-${n}`;
  return { ...state, rules: [...state.rules, { ...rule, id }] };
}

const editRule = (state: State, id: string, edit: (r: Rule) => Rule): State => ({
  ...state,
  rules: state.rules.map((r) => (r.id === id ? edit(r) : r)),
});

/** Change how a rule reads or reminds. This has no effect on scores. */
export const describeRule = (
  state: State,
  id: string,
  changes: Partial<Pick<Rule, 'name' | 'area' | 'unit' | 'quick' | 'remindAt' | 'aim'>>,
): State => editRule(state, id, (r) => ({ ...r, ...changes }));

/** Change what a rule asks for, from today on. Earlier days keep the terms they were lived under. */
export function changeTerms(state: State, id: string, changes: Partial<Omit<Terms, 'from'>>, now: Date): State {
  const today = dayOf(now);
  return editRule(state, id, (r) => {
    const current = r.terms.at(-1)!;
    if (current.from >= today) return { ...r, terms: [...r.terms.slice(0, -1), { ...current, ...changes }] };
    return { ...r, terms: [...r.terms, { ...current, ...changes, from: today }] };
  });
}

export function pauseRule(state: State, id: string, now: Date): State {
  return editRule(state, id, (r) =>
    r.pauses?.some((p) => !p.to) ? r : { ...r, pauses: [...(r.pauses ?? []), { from: dayOf(now) }] },
  );
}

export function resumeRule(state: State, id: string, now: Date): State {
  const last = addDays(dayOf(now), -1);
  return editRule(state, id, (r) => ({
    ...r,
    pauses: r.pauses?.flatMap((p) => (p.to ? [p] : p.from > last ? [] : [{ ...p, to: last }])),
  }));
}

/** Stop a rule after yesterday and keep its history. One that never ran is removed. */
export function retireRule(state: State, id: string, now: Date): State {
  const rule = state.rules.find((r) => r.id === id);
  if (!rule || rule.until) return state;
  const today = dayOf(now);
  if (rule.terms[0].from >= today) {
    const log = Object.fromEntries(
      Object.entries(state.log)
        .map(([d, e]) => [d, Object.fromEntries(Object.entries(e).filter(([k]) => k !== id))] as const)
        .filter(([, e]) => Object.keys(e).length),
    );
    return { ...state, log, rules: state.rules.filter((r) => r.id !== id) };
  }
  return editRule(state, id, (r) => ({ ...r, until: addDays(today, -1) }));
}

export const addTodo = (state: State, todo: Todo): State => ({ ...state, todos: [...state.todos, todo] });

export const toggleTodo = (state: State, id: string, now: Date): State => ({
  ...state,
  todos: state.todos.map((t) => (t.id === id ? { ...t, doneOn: t.doneOn ? undefined : dayOf(now) } : t)),
});
