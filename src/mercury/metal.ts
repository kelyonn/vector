import type { Look } from '@/lib/model';
import { rgb } from './colour';
import { FRAGMENT } from './shader';

const BLOBS = 21; // 0-7 beads, 8-15 lobes, 16-18 in the air, 19 finger, 20 core
const LOBES = 8;
const BEAD = 0.115;

// Tint red, green, blue, how strongly to tint, and how much oil-film colour at the edges.
const METAL: Record<Look['metal'], number[]> = {
  Chrome: [1, 1, 1, 0, 0.55],
  Gold: [1.45, 1.0, 0.42, 0.88, 0.25],
  Oil: [0.42, 0.44, 0.55, 0.9, 1],
  Pearl: [1.25, 1.18, 1.2, 0.72, 0.9],
};

export interface Paint {
  room: string;
  metal: Look['metal'];
}

interface Spring {
  x: number;
  v: number;
}

function spring(o: Spring, to: number, dt: number, k = 120, d = 13): number {
  o.v += ((to - o.x) * k - o.v * d) * dt;
  o.x += o.v * dt;
  return o.x;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// One WebGL context for the whole app: render off screen, then stamp onto whichever canvas asked.
const surface = document.createElement('canvas');
surface.width = surface.height = 16;
let gl: WebGLRenderingContext | null = null;
let uniforms: Record<string, WebGLUniformLocation | null> = {};
let quality = Math.min(window.devicePixelRatio || 1, 1.5);
let slow = 0;

function setUp() {
  gl = surface.getContext('webgl', { alpha: true, premultipliedAlpha: true });
  if (!gl) return;
  const program = gl.createProgram()!;
  const vertex = 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }';
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  uniforms = Object.fromEntries(['R', 'T', 'S', 'F', 'M', 'B', 'TN', 'K', 'C'].map((n) => [n, gl!.getUniformLocation(program, n)]));
}
// Android drops the context when the app has been in the background for a while.
surface.addEventListener('webglcontextlost', (e) => e.preventDefault());
surface.addEventListener('webglcontextrestored', setUp);
setUp();

const blobs = new Float32Array(BLOBS * 4);
const put = (k: number, x: number, y: number, z: number, r: number) => blobs.set([x, y, z, Math.max(0, r)], k * 4);
const months = new Float32Array(12);

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function render(g: CanvasRenderingContext2D, mode: number, box: Box, t: number, size: number, paint: Paint) {
  const { x, y, w, h } = box;
  if (!gl || gl.isContextLost()) {
    g.fillStyle = '#888';
    g.beginPath();
    g.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.3, 0, 7);
    g.fill();
    return;
  }
  const W = Math.round(w * quality);
  const H = Math.round(h * quality);
  if (W < 1 || H < 1) return;
  if (surface.width < W) surface.width = W;
  if (surface.height < H) surface.height = H;
  const [r, green, b, tint, film] = METAL[paint.metal];
  gl.viewport(0, 0, W, H);
  gl.uniform2f(uniforms.R, W, H);
  gl.uniform1f(uniforms.T, t);
  gl.uniform1f(uniforms.S, size);
  gl.uniform1f(uniforms.F, film);
  gl.uniform1i(uniforms.M, mode);
  gl.uniform4fv(uniforms.B, blobs);
  gl.uniform4f(uniforms.TN, r, green, b, tint);
  gl.uniform1fv(uniforms.K, months);
  gl.uniform3fv(uniforms.C, rgb(paint.room).map((v) => v / 255));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  g.drawImage(surface, 0, surface.height - H, W, H, x, y, w, h);
}

/** The app mark: a V of metal. */
export function drawMark(g: CanvasRenderingContext2D, box: Box, t: number, paint: Paint) {
  render(g, 2, box, t, 1, paint);
}

/** Twelve beads, each the size of its month. */
export function drawMonths(g: CanvasRenderingContext2D, box: Box, t: number, values: (number | null)[], paint: Paint) {
  values.forEach((v, i) => (months[i] = v ?? 0));
  render(g, 1, box, t, 1, paint);
}

const volume = Math.cbrt;

/** The moving state of one view of the metal: how big each bead and lobe is right now. */
export class Body {
  private beads: Spring[] = [];
  private lobes: Spring[] = [];
  private flights: ({ i: number; back: boolean; t: number; r: number } | null)[] = [null, null, null];
  private next = 0;
  // A finger on the metal pulls a drop out of it.
  private finger = { x: 0, y: 0, on: false, k: 0 };

  press(x: number, y: number) {
    this.finger = { ...this.finger, x, y, on: true };
  }

  drag(x: number, y: number) {
    if (this.finger.on) this.press(x, y);
  }

  release() {
    this.finger.on = false;
  }

  /** A tap moved habit i from `was`: send a drop into the body, or pull one out. */
  logged(i: number, was: number, step: number) {
    const back = was >= 1;
    this.flights[this.next++ % 3] = { i, back, t: 0, r: BEAD * volume(back ? 1 : step) };
  }

  private flying(i: number, back: boolean) {
    return this.flights.some((f) => f && f.i === i && f.t < 0.82 && f.back === back);
  }

  private lobesAt(cy: number, s: number, t: number, dt: number, done: number[], steps: number[]) {
    const n = Math.max(1, done.length);
    const fat = Math.pow(6 / n, 0.33);
    put(20, 0, cy, 0, 0.13 * s);
    for (let i = 0; i < LOBES; i++) {
      const p = done[i] ?? 0;
      const to = volume(this.flying(i, false) ? Math.max(0, p - (steps[i] ?? 1)) : p);
      const lobe = (this.lobes[i] ??= { x: to, v: 0 });
      if (dt) spring(lobe, to, dt);
      const a = (i / n) * 6.283 + t * 0.32;
      const q = 0.31 + 0.05 * Math.sin(t * 0.9 + i * 1.7);
      put(8 + i, Math.cos(a) * q * s, cy + Math.sin(a) * q * s, 0.12 * s * Math.sin(a * 2 + t * 0.6), 0.29 * fat * lobe.x * s);
    }
  }

  /** Just the body, centred in the box. */
  hero(g: CanvasRenderingContext2D, box: Box, t: number, dt: number, done: number[], paint: Paint) {
    blobs.fill(0);
    const s = Math.min(1, box.h / box.w) * 1.24;
    this.lobesAt(0, s, t, dt, done, []);
    render(g, 0, box, t, s, paint);
  }

  /**
   * The today screen. spots: where each habit's bead sits, in pixels.
   * zone: the height free above the list for the body.
   */
  today(
    g: CanvasRenderingContext2D, w: number, h: number, zone: number, spots: [number, number][],
    t: number, dt: number, done: number[], steps: number[], paint: Paint,
  ) {
    blobs.fill(0);
    const half = h / w;
    const ux = (x: number) => (x / w) * 2 - 1;
    const uy = (y: number) => half - (y / w) * 2;
    const s = Math.min(1.08, (zone / w) * 1.5);
    const cy = uy(zone * 0.53);
    this.lobesAt(cy, s, t, dt, done, steps);

    const touch = this.finger;
    touch.k += ((touch.on ? 1 : 0) - touch.k) * Math.min(1, dt * 7);
    if (touch.k > 0.02) {
      const a = Math.atan2(uy(touch.y) - cy, ux(touch.x));
      const q = Math.min(0.55, Math.hypot(ux(touch.x), uy(touch.y) - cy)) * touch.k;
      put(19, Math.cos(a) * q, cy + Math.sin(a) * q, 0.05, 0.17 * touch.k);
    }
    done.forEach((p, i) => {
      const spot = spots[i];
      if (!spot) return;
      const to = this.flying(i, true) ? 0 : BEAD * volume(1 - p);
      const bead = (this.beads[i] ??= { x: BEAD * volume(1 - p), v: 0 });
      put(i, ux(spot[0]), uy(spot[1]), 0, spring(bead, to, dt));
    });
    this.flights.forEach((f, k) => {
      if (!f || f.t >= 1 || !spots[f.i]) return;
      f.t += dt / 0.6;
      const e = Math.min(1, f.t);
      const q = e * e * (3 - 2 * e);
      const u = f.back ? 1 - q : q;
      const hx = ux(spots[f.i][0]);
      const hy = uy(spots[f.i][1]);
      put(16 + k, hx * (1 - u) + Math.sin(u * 3.14) * 0.1, hy + (cy - hy) * u, 0.1, f.r * (1 + 0.25 * Math.sin(u * 3.14)));
    });
    render(g, 0, { x: 0, y: 0, w, h }, t, s, paint);
  }
}

/** Size a canvas to the screen and return a cleared context in CSS pixels. */
export function fit(c: HTMLCanvasElement, w = c.clientWidth, h = c.clientHeight) {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  const W = Math.round(w * d);
  const H = Math.round(h * d);
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  const g = c.getContext('2d')!;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

/** A frame this far behind (ms) means the GPU is drowning, not just busy. */
const STRUGGLING = 100;

/**
 * Draw every frame until stopped, dropping resolution if the phone cannot keep up. If it is far
 * behind, also rest between frames so taps and the rest of the phone still get a turn.
 */
export function animate(draw: (t: number, dt: number) => void): () => void {
  let frame = 0;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let last = performance.now();
  let t = 0;
  let rested = 0;
  let behind = 0;
  const speed = calm() ? 0.12 : 1;
  const tick = (at: number) => {
    const gap = at - last - rested;
    const dt = Math.min(0.033, Math.max(0.001, (at - last) / 1000));
    last = at;
    t += dt * speed;
    slow = slow * 0.95 + (dt > 0.026 ? 0.05 : 0);
    // One long gap is what coming back from the background looks like; it takes two to mean trouble.
    behind = gap > STRUGGLING ? behind + 1 : 0;
    if (behind > 1) {
      quality = Math.max(0.3, quality * 0.6);
      slow = 0;
    } else if (slow > 0.6 && quality > 0.75) {
      quality *= 0.82;
      slow = 0;
    }
    draw(t, dt);
    rested = behind > 1 ? Math.min(1000, gap) : 0;
    if (rested) rest = setTimeout(() => (frame = requestAnimationFrame(tick)), rested);
    else frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => {
    clearTimeout(rest);
    cancelAnimationFrame(frame);
  };
}
