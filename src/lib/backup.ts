import { dateKey } from './days';
import { DEFAULT_LOOK, MAX_HABITS, METALS, WIDGET_STYLES, shareOf, type Data, type Days, type Habit, type Look, type Reminder } from './model';

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const unit = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.min(1, v) : 0);

function readHabits(raw: unknown): Habit[] {
  if (!Array.isArray(raw)) return [];
  const habits: Habit[] = [];
  for (const h of raw) {
    if (!isObject(h) || typeof h.name !== 'string' || !h.name.trim()) continue;
    const goal = typeof h.goal === 'number' && h.goal > 0 ? h.goal : undefined;
    let id = typeof h.id === 'string' && h.id ? h.id : h.name.trim().toLowerCase();
    while (habits.some((x) => x.id === id)) id += '+';
    habits.push({
      id,
      name: h.name.trim().slice(0, 18),
      step: unit(h.step) || 1,
      ...(goal ? { goal, unit: typeof h.unit === 'string' ? h.unit.slice(0, 6) : '' } : {}),
    });
    if (habits.length === MAX_HABITS) break;
  }
  return habits;
}

function readDays(raw: unknown): Days {
  const days: Days = {};
  if (!isObject(raw)) return days;
  for (const [key, day] of Object.entries(raw)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !isObject(day)) continue;
    const p = isObject(day.p) ? Object.fromEntries(Object.entries(day.p).map(([id, v]) => [id, unit(v)])) : {};
    days[key] = { p, share: unit(day.share) };
  }
  return days;
}

function readLook(raw: unknown): Partial<Look> {
  if (!isObject(raw)) return {};
  const look: Partial<Look> = {};
  if (typeof raw.room === 'string' && /^#[0-9a-f]{6}$/i.test(raw.room)) look.room = raw.room;
  if (METALS.includes(raw.metal as Look['metal'])) look.metal = raw.metal as Look['metal'];
  if (WIDGET_STYLES.includes(raw.widget as Look['widget'])) look.widget = raw.widget as Look['widget'];
  if (raw.card === 'poster' || raw.card === 'photo') look.card = raw.card;
  if (typeof raw.nums === 'boolean') look.nums = raw.nums;
  return look;
}

function readReminder(raw: unknown): Reminder | undefined {
  if (!isObject(raw) || typeof raw.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) return undefined;
  return { on: raw.on === true, time: raw.time };
}

/**
 * Vector 2 kept tasks, attributes and midnight snapshots. Bring across what Mercury has a place for:
 * the daily rules become habits, and each day's completion becomes a day.
 */
export function fromVersion2(state: Record<string, unknown>, today = dateKey()): Pick<Data, 'habits' | 'days'> {
  const rules = (Array.isArray(state.protocols) ? state.protocols : []).filter(isObject);
  const habits = readHabits(rules.map((r) => ({ name: r.text })));
  const days: Days = {};
  for (const s of Array.isArray(state.snapshots) ? state.snapshots : []) {
    if (!isObject(s) || s.synthetic || typeof s.date !== 'string') continue;
    const total = Number(s.tasksTotal);
    if (total > 0) days[s.date] = { p: {}, share: unit(Number(s.tasksCompleted) / total) };
  }
  // Rules already ticked today stay ticked.
  if (state.lastResetDate === new Date(`${today}T12:00:00`).toDateString()) {
    const p: Record<string, number> = {};
    for (const t of Array.isArray(state.tasks) ? state.tasks : []) {
      if (!isObject(t) || !t.isSystem || !t.completed) continue;
      const habit = habits.find((h) => h.name === String(t.text).trim().slice(0, 18));
      if (habit) p[habit.id] = 1;
    }
    if (Object.keys(p).length) days[today] = { p, share: shareOf(habits, p) };
  }
  return { habits, days };
}

export function makeBackup(data: Data): string {
  return JSON.stringify({ app: 'vector', format: 3, exportedAt: new Date().toISOString(), ...data }, null, 2);
}

/**
 * Reads a backup, a Vector 2 export, or a setup file (habits and look, no history).
 * Only what the file holds is returned, so a setup file leaves your history alone.
 */
export function readBackup(json: string): Partial<Data> {
  const raw: unknown = JSON.parse(json);
  if (!isObject(raw)) throw new Error('Not a Vector file');

  if (isObject(raw.data) && isObject(raw.data.attributes)) {
    const old = fromVersion2(raw.data);
    return { days: old.days, ...(old.habits.length ? { habits: old.habits } : {}) };
  }

  const habits = readHabits(raw.habits);
  if (!habits.length) throw new Error('Not a Vector file');
  const look = readLook(raw.look);
  const reminder = readReminder(raw.reminder);
  return {
    habits,
    ...(isObject(raw.days) ? { days: readDays(raw.days) } : {}),
    ...(Object.keys(look).length ? { look: { ...DEFAULT_LOOK, ...look } } : {}),
    ...(reminder ? { reminder } : {}),
  };
}
