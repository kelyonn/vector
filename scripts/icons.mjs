/**
 * Draws every icon and splash screen from one V of lights. Run: node scripts/icons.mjs
 * Needs Playwright with Chromium, which is not a dependency of the app.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NIGHT = '#050607';
const LIGHT = '#eef2f6';

const round = (n) => +n.toFixed(2);
const ROW = Math.sqrt(3) / 2;

/**
 * Lights on a triangular lattice, in a square of `size`. The V is `width` across (a share of the
 * square) and sits a little below its own middle, because the open top makes it look high.
 */
function lights({ size, width, steps = 4, small = 0.3, big = 0.41 }) {
  const gap = (size * width) / (steps + 2 * big);
  const height = steps * ROW * gap;
  const bottom = size / 2 + height * 0.545;
  const at = (x, row, r) => ({ x: round(size / 2 + x * gap), y: round(bottom - row * ROW * gap), r: round(r * gap) });
  const v = [at(0, 0, small)];
  for (let k = 1; k <= steps; k++) {
    const r = small + ((big - small) * k) / steps;
    v.push(at(-k / 2, k, r), at(k / 2, k, r));
  }
  return { v, gap };
}

/** Glow stops: share of the radius, and how strong. */
const GLOW = [
  [0, 0.4],
  [0.3, 0.32],
  [0.42, 0.18],
  [0.56, 0.085],
  [0.72, 0.03],
  [0.86, 0.008],
  [1, 0],
];
const GLOW_SIZE = 3.4;

function svg({ size = 512, width, back = 'square', glow = true, px = size }) {
  const { v } = lights({ size, width });
  const shape = {
    square: `<rect width="${size}" height="${size}" fill="${NIGHT}"/>`,
    soft: `<rect width="${size}" height="${size}" rx="${round(size * 0.225)}" fill="${NIGHT}"/>`,
    round: `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="${NIGHT}"/>`,
  }[back];
  const stops = GLOW.map(([at, a]) => `<stop offset="${at}" stop-color="${LIGHT}" stop-opacity="${a}"/>`).join('');
  const dots = (grow) => v.map(({ x, y, r }) => `<circle cx="${x}" cy="${y}" r="${round(r * grow)}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${px}" height="${px}">${
    glow ? `<defs><radialGradient id="g">${stops}</radialGradient></defs>` : ''
  }${shape}${glow ? `<g fill="url(#g)">${dots(GLOW_SIZE)}</g>` : ''}<g fill="${LIGHT}">${dots(1)}</g></svg>\n`;
}

/** The same lights as an Android vector drawable, which stays sharp at every density. */
function drawable({ dp, size = dp, width, glow = false, color = '#ffffff', ...shape }) {
  const { v } = lights({ size, width, ...shape });
  const ring = (x, y, r) => `M${round(x - r)},${y}a${r},${r} 0 1,0 ${round(2 * r)},0a${r},${r} 0 1,0 ${round(-2 * r)},0z`;
  const alpha = (a) => `#${Math.round(a * 255).toString(16).padStart(2, '0')}${LIGHT.slice(1)}`;
  const halo = ({ x, y, r }) => {
    const reach = round(r * GLOW_SIZE);
    const items = GLOW.map(([at, a]) => `                <item android:offset="${at}" android:color="${alpha(a)}" />`).join('\n');
    return `    <path android:pathData="${ring(x, y, reach)}">
        <aapt:attr name="android:fillColor">
            <gradient android:type="radial" android:centerX="${x}" android:centerY="${y}" android:gradientRadius="${reach}">
${items}
            </gradient>
        </aapt:attr>
    </path>`;
  };
  const dot = ({ x, y, r }) => `    <path android:fillColor="${color}" android:pathData="${ring(x, y, r)}" />`;
  return `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by scripts/icons.mjs -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"${glow ? '\n    xmlns:aapt="http://schemas.android.com/aapt"' : ''}
    android:width="${dp}dp"
    android:height="${dp}dp"
    android:viewportWidth="${size}"
    android:viewportHeight="${size}">
${[...(glow ? v.map(halo) : []), ...v.map(dot)].join('\n')}
</vector>
`;
}

const ICON = 0.66;
const pngs = [];
const save = (path, text) => {
  const file = join(ROOT, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const png = (path, px, options) => pngs.push({ path, px, options });

// Web. A maskable icon may be cut to a circle 80% across; the V stays well inside it.
save('public/icon.svg', svg({ width: 0.72, back: 'soft' }));
png('public/icon-192.png', 192, { width: ICON, back: 'soft' });
png('public/icon-512.png', 512, { width: ICON, back: 'soft' });
png('public/icon-maskable-512.png', 512, { width: 0.52 });
png('public/apple-touch-icon.png', 180, { width: ICON });

// Android. Of the 108dp icon the launcher shows about 72, and promises only the middle 66.
const res = 'android/app/src/main/res';
save(`${res}/drawable/ic_launcher_foreground.xml`, drawable({ dp: 108, width: 0.44, glow: true, color: LIGHT }));
save(`${res}/drawable/ic_launcher_monochrome.xml`, drawable({ dp: 108, width: 0.44 }));
save(`${res}/drawable/ic_splash.xml`, drawable({ dp: 288, width: 0.4, glow: true, color: LIGHT }));
save(`${res}/drawable/ic_stat_vector.xml`, drawable({ dp: 24, width: 0.88, steps: 3, small: 0.33, big: 0.42 }));
for (const [density, px] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
  png(`${res}/mipmap-${density}/ic_launcher.png`, px, { width: ICON, back: 'soft' });
  png(`${res}/mipmap-${density}/ic_launcher_round.png`, px, { width: 0.62, back: 'round' });
}

// iOS. The splash fills the screen and loses its sides on a tall phone, so the V is small.
const ios = 'ios/App/App/Assets.xcassets';
png(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, { width: 0.62 });
for (const n of ['', '-1', '-2']) png(`${ios}/Splash.imageset/splash-2732x2732${n}.png`, 2732, { width: 0.13 });

const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const { path, px, options } of pngs) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg({ ...options, px })}`);
  const seeThrough = options.back === 'soft' || options.back === 'round';
  save(path, await page.screenshot({ omitBackground: seeThrough }));
}
await browser.close();
console.log(`Wrote ${pngs.length} PNGs and 5 vectors.`);
