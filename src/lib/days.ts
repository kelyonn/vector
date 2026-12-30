/** The local calendar date as YYYY-MM-DD. Never via toISOString(), which is UTC. */
export function dateKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Noon, so that adding days never trips over a daylight-saving change. */
export function fromKey(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export function shift(key: string, days: number): string {
  const d = fromKey(key);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

export function dayOfYear(key: string): number {
  const d = fromKey(key);
  return Math.round((d.getTime() - new Date(d.getFullYear(), 0, 1, 12).getTime()) / 86_400_000) + 1;
}

export const weekday = (key: string) => fromKey(key).toLocaleDateString('en', { weekday: 'long' });
