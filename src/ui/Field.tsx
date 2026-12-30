import { useEffect, useRef } from 'react';

/** Rings of lights around the centre: 1 + 6 + 12 + … = 397 of them. */
const RINGS = 11;
const TILT = 0.92;
const TURN = Math.PI / 6;

interface Spot {
  x: number;
  y: number;
  /** Distance from the centre in rings, 0 to 1, so an even form is a hexagon. */
  d: number;
  /** Direction in sixths of a turn, clockwise from the back. */
  way: number;
}

const SPOTS: Spot[] = [];
for (let q = -RINGS; q <= RINGS; q++) {
  for (let r = -RINGS; r <= RINGS; r++) {
    if (Math.abs(q + r) > RINGS) continue;
    const u = (q + r / 2) / RINGS;
    const v = (r * Math.sqrt(0.75)) / RINGS;
    const x = u * Math.cos(TURN) - v * Math.sin(TURN);
    const y = u * Math.sin(TURN) + v * Math.cos(TURN);
    const way = ((Math.atan2(y, x) + Math.PI / 2) / (Math.PI / 3) + 6) % 6;
    SPOTS.push({ x, y, d: Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) / RINGS, way });
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function glow(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fill.addColorStop(0, `${color}ff`);
  fill.addColorStop(0.16, `${color}90`);
  fill.addColorStop(0.45, `${color}22`);
  fill.addColorStop(1, `${color}00`);
  g.fillStyle = fill;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export interface Wave {
  /** Goes up by one for every wave. */
  n: number;
  /** The side it starts from. */
  side: number;
}

interface Props {
  /** How far each of the six sides reaches, 0 to 1. */
  reach: number[];
  /** Share of the form that is lit, 0 to 1. */
  lit: number;
  color: string;
  wave?: Wave;
  names?: string[];
  height: number;
  label: string;
}

/**
 * The one picture in the app: a field of lights seen at an angle. Its shape is the six areas, and
 * how much of it glows is the day.
 */
export function Field({ reach, lit, color, wave, names, height, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const want = useRef({ reach, lit, color, names });
  const waves = useRef<{ side: number; at: number }[]>([]);
  const wake = useRef(() => {});

  useEffect(() => {
    want.current = { reach, lit, color, names };
    wake.current();
  }, [reach, lit, color, names]);

  useEffect(() => {
    if (!wave?.n) return;
    waves.current = [...waves.current.slice(-3), { side: wave.side, at: performance.now() }];
    wake.current();
  }, [wave]);

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const now = { reach: want.current.reach.map(() => 0.2), lit: 0, spin: 0 };
    let sprite = glow(want.current.color);
    let tint = want.current.color;
    let frame = 0;
    let drawn = 0;
    let width = 0;
    let drag: { x: number; spin: number } | null = null;

    const draw = (t: number) => {
      const w = want.current;
      if (w.color !== tint) sprite = glow((tint = w.color));
      const calm = still.matches;
      const ease = calm ? 1 : 0.09;
      now.reach = now.reach.map((v, i) => v + (w.reach[i] - v) * ease);
      now.lit += (w.lit - now.lit) * ease;
      if (!drag) now.spin += -now.spin * (calm ? 1 : 0.05);
      waves.current = calm ? [] : waves.current.filter((v) => t - v.at < 2200);

      const spin = now.spin + (calm ? 0 : Math.sin(t / 7000) * 0.3);
      const mean = now.reach.reduce((a, b) => a + b, 0) / 6;
      const size = Math.min(width * 0.43, height * 0.53);
      const cx = width / 2;
      const cy = height * 0.54;
      const [cs, sn] = [Math.cos(spin), Math.sin(spin)];
      const [ct, st] = [Math.cos(TILT), Math.sin(TILT)];
      const project = (x0: number, y0: number, z: number) => {
        const x = x0 * cs - y0 * sn;
        const y = x0 * sn + y0 * cs;
        const p = 1 / (1 - (y * ct + z * st) * 0.24);
        return { x: cx + x * size * p, y: cy + (y * st - z * ct) * size * p, p };
      };

      g.clearRect(0, 0, width, height);
      g.globalCompositeOperation = 'lighter';
      for (const s of SPOTS) {
        const i = Math.floor(s.way) % 6;
        const side = now.reach[i] + (now.reach[(i + 1) % 6] - now.reach[i]) * (s.way - Math.floor(s.way));
        const edge = mean + (side - mean) * smooth(0, 0.35, s.d);
        const u = s.d / edge;
        const inside = smooth(1.08, 0.98, u);
        let swell = 0;
        for (const v of waves.current) {
          const a = (v.side * Math.PI) / 3 - Math.PI / 2;
          const age = (t - v.at) / 1000;
          const off = Math.hypot(s.x - Math.cos(a) * 0.8, s.y - Math.sin(a) * 0.8) - age * 1.15;
          swell += Math.exp(-((off * 6.5) ** 2)) * Math.max(0, 1 - age / 2.2);
        }
        const z = inside * edge * 0.56 * Math.max(0, 1 - u * u) + swell * 0.13;
        const on = inside * smooth(now.lit * 1.1 + 0.04, now.lit * 1.1 - 0.1, u);
        const breathe = calm ? 1 : 0.9 + 0.1 * Math.sin(t / 900 + s.x * 5 + s.y * 3);
        const bright = Math.min(1, Math.max(on * breathe, swell * 0.9));
        const p = project(s.x, s.y, z);

        g.globalAlpha = Math.min(1, 0.15 + 0.42 * inside + 0.6 * bright);
        g.fillStyle = bright > 0.05 ? tint : '#aeb6bf';
        g.beginPath();
        g.arc(p.x, p.y, (0.75 + 0.6 * inside + 0.75 * bright) * p.p * (size / 165), 0, 7);
        g.fill();
        if (bright > 0.05) {
          const r = size * (0.045 + 0.05 * bright) * p.p;
          g.globalAlpha = 0.6 * bright;
          g.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
        }
      }
      g.globalCompositeOperation = 'source-over';
      if (w.names) {
        g.globalAlpha = 1;
        g.fillStyle = '#a4abb3';
        g.font = '500 13px "Geist Variable", system-ui, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        w.names.forEach((name, i) => {
          const a = (i * Math.PI) / 3 - Math.PI / 2;
          const p = project(Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0);
          const half = g.measureText(name).width / 2 + 6;
          g.fillText(name, Math.min(width - half, Math.max(half, p.x)), p.y);
        });
      }
    };

    // Thirty frames a second is plenty for something this slow, and half the battery.
    const loop = (t: number) => {
      frame = 0;
      if (t - drawn > 30) {
        drawn = t;
        draw(t);
      }
      if (!still.matches && document.visibilityState === 'visible') frame = requestAnimationFrame(loop);
    };
    wake.current = () => {
      if (!frame) frame = requestAnimationFrame(loop);
    };

    const fit = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio || 1, 3);
      width = el.clientWidth;
      el.width = Math.round(width * scale);
      el.height = Math.round(height * scale);
      g.setTransform(scale, 0, 0, scale, 0, 0);
      draw(performance.now());
      wake.current();
    });
    fit.observe(el);

    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, spin: now.spin };
    };
    const move = (e: PointerEvent) => {
      if (drag) now.spin = drag.spin - (e.clientX - drag.x) / 130;
    };
    const up = () => {
      drag = null;
    };
    const seen = () => wake.current();
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    document.addEventListener('visibilitychange', seen);
    return () => {
      cancelAnimationFrame(frame);
      wake.current = () => {};
      fit.disconnect();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [height]);

  return <canvas ref={canvas} className="field" style={{ height }} role="img" aria-label={label} />;
}
