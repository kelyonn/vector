export const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (v: number[]) => '#' + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');

export function mix(a: string, b: string, k: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex(x.map((v, i) => v + (y[i] - v) * k));
}

function luminance(h: string): number {
  const [r, g, b] = rgb(h).map((v) => (v / 255) ** 2.2);
  return 0.21 * r + 0.72 * g + 0.07 * b;
}

/** Ink that reads on a colour. */
export function inks(c: string) {
  const bright = luminance(c) > 0.17;
  const toward = bright ? '#000000' : '#ffffff';
  return {
    bright,
    ink: mix(c, toward, bright ? 0.9 : 0.94),
    sub: mix(c, toward, bright ? 0.72 : 0.74),
    line: mix(c, toward, 0.3),
    deep: mix(c, '#000000', 0.12),
  };
}
