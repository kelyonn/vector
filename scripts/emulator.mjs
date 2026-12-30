// Drives the debug app on a running emulator and saves a screenshot of each step to ./shots.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright';

const PKG = 'com.vector.app';
mkdirSync('shots', { recursive: true });
const report = [];
const log = (line) => {
  console.log(line);
  report.push(line);
};
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64e6 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const [device] = await _android.devices();
device.setDefaultTimeout(30_000);
let shots = 0;
const shot = async (name) => {
  await sleep(2500);
  writeFileSync(`shots/${String(++shots).padStart(2, '0')}-${name}.png`, await device.screenshot());
};
const step = async (name, fn) => {
  try {
    await fn();
    log(`ok   ${name}`);
  } catch (e) {
    log(`FAIL ${name}: ${e.message.split('\n')[0]}`);
    await shot(`failed-${name.replaceAll(' ', '-')}`).catch(() => {});
  }
};

adb('install', '-r', 'android/app/build/outputs/apk/debug/app-debug.apk');
adb('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
adb('logcat', '-c');
const launch = () => adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
const home = () => adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
launch();
await sleep(8000);
const page = await (await device.webView({ pkg: PKG })).page();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const nav = (name) => page.locator('nav button', { hasText: name }).click();
const pressed = () => page.locator('.row[aria-pressed=true]').count();

await step('today', async () => {
  await page.locator('.row').first().waitFor();
  await shot('today');
  await page.locator('.row', { hasText: 'Sleep' }).click();
  await page.locator('.row', { hasText: 'Water' }).click();
  await shot('today-logged');
  const fps = await page.evaluate(
    () =>
      new Promise((done) => {
        let n = 0;
        const from = performance.now();
        const tick = (at) => {
          n++;
          if (at - from < 3000) requestAnimationFrame(tick);
          else done(Math.round((n * 1000) / (at - from)));
        };
        requestAnimationFrame(tick);
      }),
  );
  log(`     frames per second (software GPU): ${fps}`);
});
await step('year', async () => {
  await nav('Year');
  await shot('year');
});
await step('post and share sheet', async () => {
  await nav('Post');
  await shot('post');
  await page.getByRole('button', { name: 'Share' }).click();
  await shot('share-sheet');
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
});
await step('reminder', async () => {
  await nav('Yours');
  await shot('yours');
  await page.getByRole('button', { name: 'Off', exact: true }).click();
  await sleep(1500);
  const alarms = adb('shell', 'dumpsys', 'alarm');
  if (!alarms.includes(PKG)) throw new Error('no alarm registered');
});

for (const [button, name] of [['Add the list widget', 'list'], ['Add the small one', 'count']]) {
  await step(`pin ${name} widget`, async () => {
    launch();
    await sleep(2000);
    await nav('Widgets');
    await page.getByRole('button', { name: button }).click();
    await shot(`pin-${name}-dialog`);
    await device.tap({ text: /^Add( automatically| to home screen)?$/i });
    await sleep(1500);
  });
}
await step('widgets on the home screen', async () => {
  home();
  await shot('home-widgets');
});
await step('tap a widget row', async () => {
  home();
  await sleep(1500);
  await device.tap({ text: 'Move' });
  await shot('home-after-tap');
  launch();
  await sleep(3000);
  await nav('Today');
  const count = await pressed();
  await shot('app-after-widget-tap');
  if (count !== 2) throw new Error(`expected 2 finished habits, saw ${count}`);
});
await step('data survives a restart', async () => {
  const before = await pressed();
  adb('shell', 'am', 'force-stop', PKG);
  launch();
  await sleep(6000);
  const again = await (await device.webView({ pkg: PKG })).page();
  await again.locator('.row').first().waitFor();
  const after = await again.locator('.row[aria-pressed=true]').count();
  await shot('after-restart');
  if (after !== before) throw new Error(`${before} before, ${after} after`);
});

const crashes = adb('logcat', '-d', '-b', 'crash');
log(crashes.includes(PKG) ? `FAIL crash log:\n${crashes.slice(0, 3000)}` : 'ok   no crashes');
log(errors.length ? `FAIL page errors: ${errors.slice(0, 5).join(' | ')}` : 'ok   no page errors');
writeFileSync('shots/report.txt', report.join('\n'));
await device.close();
if (report.some((l) => l.startsWith('FAIL'))) process.exitCode = 1;
