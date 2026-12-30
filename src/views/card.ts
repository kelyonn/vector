import { dayOfYear, weekday } from '@/lib/days';
import { currentRun, progress, type Data } from '@/lib/model';
import { inks } from '@/mercury/colour';
import type { Body } from '@/mercury/metal';

const title = (px: number, weight = 800) => `${weight} ${px}px Unbounded, system-ui, sans-serif`;
const plain = (px: number) => `500 ${px}px Figtree, system-ui, sans-serif`;

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, colour: string, align: CanvasTextAlign = 'left') {
  g.font = font;
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(s, x, y);
}

/** The story card: either the day's metal huge on the room colour, or a cut-out on your own photo. */
export function drawCard(
  g: CanvasRenderingContext2D, w: number, h: number, t: number, dt: number,
  body: Body, data: Data, today: string, photo: HTMLImageElement | null,
) {
  const { habits, days, look } = data;
  const done = habits.map((x) => progress(days[today], x.id));
  const finished = habits.filter((_, i) => done[i] >= 1);
  const run = currentRun(days, today);
  const u = w / 300;
  const name = weekday(today);
  const number = `No. ${dayOfYear(today)}`;
  const score = `${finished.length} of ${habits.length}`;

  if (look.card === 'photo' && photo) {
    const s = Math.max(w / photo.width, h / photo.height);
    g.drawImage(photo, (w - photo.width * s) / 2, (h - photo.height * s) / 2, photo.width * s, photo.height * s);
    const shade = g.createLinearGradient(0, h * 0.55, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = shade;
    g.fillRect(0, h * 0.5, w, h * 0.5);
    body.hero(g, { x: w * 0.02, y: h * 0.62, w: w * 0.54, h: h * 0.32 }, t, dt, done, look);
    const x = w * 0.57;
    g.font = title(20 * u);
    const size = Math.min(20, (20 * (w * 0.4)) / g.measureText(name).width) * u;
    text(g, name, x, h * 0.755, title(size), '#fff');
    if (look.nums) {
      text(g, `${score} done`, x, h * 0.755 + 22 * u, plain(13.5 * u), '#fff');
      text(g, `${run} ${run === 1 ? 'day' : 'days'} in a row`, x, h * 0.755 + 40 * u, plain(13.5 * u), '#fff');
    } else {
      text(g, number, x, h * 0.755 + 22 * u, plain(13.5 * u), '#fff');
    }
    return;
  }

  const k = inks(look.room);
  g.fillStyle = look.room;
  g.fillRect(0, 0, w, h);
  g.font = title(47 * u);
  const size = Math.min(88 * u, (47 * u * (w - 40 * u)) / g.measureText(name).width);
  text(g, name, w / 2, 34 * u + size * 0.86, title(size), k.ink, 'center');
  body.hero(g, { x: 0, y: h * 0.2, w, h: h * 0.58 }, t, dt, done, look);
  text(g, number, 20 * u, h - 24 * u, title(13 * u, 500), k.ink);
  text(g, look.nums ? score : 'Vector', w - 20 * u, h - 24 * u, title(13 * u, 500), k.ink, 'right');
  if (look.nums) text(g, finished.slice(0, 4).map((x) => x.name).join(', '), w / 2, h - 58 * u, plain(13 * u), k.sub, 'center');
}
