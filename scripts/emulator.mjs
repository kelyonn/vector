// Drives the debug app on a running emulator and saves a screenshot of each step to ./shots.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { _android } from 'playwright';

const PKG = 'com.vector.app';
mkdirSync('shots', { recursive: true });
const report = [];
const log = (line) => {
  // Also as an annotation, so progress is readable even if the run is cut off.
  console.log(`::notice title=progress::${line.replaceAll('\n', ' ')}`);
  report.push(line);
};
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64e6, timeout: 240_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Nothing may hang: every wait on the device has a limit. */
const within = (seconds, what, promise) =>
  Promise.race([promise, sleep(seconds * 1000).then(() => Promise.reject(new Error(`${what} timed out`)))]);
setTimeout(() => {
  log('FAIL gave up after 16 minutes');
  writeFileSync('shots/report.txt', report.join('\n'));
  process.exit(1);
}, 1_000_000).unref();
let shots = 0;
const shot = async (name) => {
  await sleep(2500);
  writeFileSync(
    `shots/${String(++shots).padStart(2, '0')}-${name}.png`,
    execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64e6, timeout: 180_000 }),
  );
};
const step = async (name, fn) => {
  try {
    await within(200, name, fn());
    log(`ok   ${name}`);
  } catch (e) {
    log(`FAIL ${name}: ${e.message.split('\n')[0]}`);
    await shot(`failed-${name.replaceAll(' ', '-')}`).catch(() => {});
  }
};

for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (e) => {
    log(`FAIL ${(e.spawnargs || []).join(' ')} ${String(e.stderr || '')} ${e.message}`.slice(0, 900));
    writeFileSync('shots/report.txt', report.join('\n'));
    process.exit(1);
  });
}
log('     installing');
// Push then install: a streamed `adb install` can hang for good on a freshly booted emulator.
adb('push', 'android/app/build/outputs/apk/debug/app-debug.apk', '/data/local/tmp/vector.apk');
log('     pushed');
log(`     ${adb('shell', 'pm', 'install', '-r', '/data/local/tmp/vector.apk').trim()}`);
// The metal is drawn by a software GPU here, so keep the screen small enough for it to keep up.
adb('shell', 'wm', 'size', '540x1200');
adb('shell', 'wm', 'density', '210');
log('     granting');
adb('shell', 'pm', 'grant', PKG, 'android.permission.POST_NOTIFICATIONS');
adb('logcat', '-c');
/** The text of the first thing on screen matching, including what widgets draw, or null. */
const locate = (text) =>
  within(20, 'reading the screen', device.info({ text })).then(
    (node) => node,
    () => null,
  );
/** Look for something on each home screen page in turn, and stay on the page that has it. */
const onHome = async (text) => {
  home();
  await sleep(1500);
  for (let page = 1; page <= 5; page++) {
    const node = await locate(text);
    if (node) return { ...node, page };
    adb('shell', 'input', 'swipe', '460', '600', '80', '600', '250');
    await sleep(1500);
  }
  return null;
};
const find = async (text) => (await onHome(text))?.text ?? null;
/** What the system and the launcher say about our widgets, for when one is missing. */
const describeWidgets = async () => {
  const bound = adb('shell', 'dumpsys', 'appwidget').split('\n').filter((l) => /provider=.*com\.vector\.app/.test(l));
  log(`     widgets the system holds: ${bound.length} ${bound.map((l) => l.match(/\.(\w+Widget)/)?.[1]).join(', ')}`);
};
const launch = () => adb('shell', 'am', 'start', '-n', `${PKG}/.MainActivity`);
const home = () => adb('shell', 'input', 'keyevent', 'KEYCODE_HOME');
log('     launching');
launch();
await sleep(20000);
log('     taking the first screenshot');
await shot('launch');
log('     connecting to the app');
const [device] = await within(60, 'finding the device', _android.devices());
device.setDefaultTimeout(30_000);
const webView = async () => within(60, 'the app web view', (await device.webView({ pkg: PKG })).page());
const page = await webView().catch((e) => {
  log(`FAIL ${e.message.split('\n')[0]}`);
  writeFileSync('shots/report.txt', report.join('\n'));
  process.exit(1);
});
log('     connected');
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
// Closing the share sheet is reported by Capacitor as an error, and is expected here.
page.on('console', (m) => m.type() === 'error' && !m.text().includes('Share canceled') && errors.push(m.text()));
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
  const front = adb('shell', 'dumpsys', 'activity', 'activities').split('\n').find((l) => l.includes('ResumedActivity'));
  if (!/Chooser|Resolver|intentresolver/i.test(front ?? '')) throw new Error(`no share sheet, in front: ${front?.trim()}`);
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
  await describeWidgets();
  for (const [widget, text] of [['list', /^Water$/], ['count', /^(\d+ left|All done)$/]]) {
    const node = await onHome(text);
    if (!node) throw new Error(`the ${widget} widget is not on any page`);
    log(`     ${widget} widget: "${node.text}" on page ${node.page}`);
    await shot(`home-${widget}-widget`);
  }
});
await step('tap a widget row', async () => {
  await page.evaluate(() => {
    window.seen = [];
    document.addEventListener('visibilitychange', () => window.seen.push(document.visibilityState));
  });
  const water = await onHome(/^Water$/);
  if (!water) throw new Error('no Water row on the widget');
  const { x, y, width, height } = water.bounds;
  adb('shell', 'input', 'tap', String(Math.round(x + width / 2)), String(Math.round(y + height / 2)));
  await shot('home-after-tap');
  log(`     tapped the Water row at ${JSON.stringify(water.bounds)}`);
  const front = adb('shell', 'dumpsys', 'activity', 'activities').split('\n').find((l) => l.includes('ResumedActivity'));
  log(`     in front after the tap: ${front?.trim()}`);
  const saved = adb('shell', 'run-as', PKG, 'cat', 'shared_prefs/vector-widgets.xml');
  const waiting = saved.match(/<string name="taps">(.*?)<\/string>/)?.[1];
  log(`     taps the widget saved for the app: ${waiting?.replaceAll('&quot;', '"') ?? 'none'}`);
  launch();
  await sleep(3000);
  await nav('Today');
  const amount = await page.locator('.row', { hasText: 'Water' }).locator('span').textContent();
  await shot('app-after-widget-tap');
  log(`     visibility changes the web view heard: ${await page.evaluate(() => window.seen.join(', ') || 'none')}`);
  log(`     Water in the app after one tap in the app and one on the widget: ${amount}`);
  if (amount !== '1 of 2 L') throw new Error(`expected 1 of 2 L, saw ${amount}`);
  await sleep(2000);
  const left_over = adb('shell', 'run-as', PKG, 'cat', 'shared_prefs/vector-widgets.xml').match(/<string name="taps">(.*?)<\/string>/)?.[1];
  if (left_over && left_over !== '[]') throw new Error(`taps still queued: ${left_over}`);
});
await step('data survives a restart', async () => {
  launch();
  await sleep(2000);
  await nav('Today');
  // Every row's text and ticked state, so a half-finished habit that lost progress shows too.
  const rows = (view) => view.locator('.row').evaluateAll((all) => all.map((r) => `${r.textContent} ${r.ariaPressed}`).join('; '));
  const before = await rows(page);
  adb('shell', 'am', 'force-stop', PKG);
  launch();
  await sleep(6000);
  const again = await webView();
  await again.locator('.row').first().waitFor();
  const after = await rows(again);
  await shot('after-restart');
  if (after !== before) throw new Error(`before: ${before} / after: ${after}`);
});

const crashes = adb('logcat', '-d', '-b', 'crash');
log(crashes.includes(PKG) ? `FAIL crash log:\n${crashes.slice(0, 3000)}` : 'ok   no crashes');
log(errors.length ? `FAIL page errors: ${errors.slice(0, 5).join(' | ')}` : 'ok   no page errors');
writeFileSync('shots/report.txt', report.join('\n'));
await within(20, 'closing', device.close()).catch(() => {});
process.exit(report.some((l) => l.startsWith('FAIL')) ? 1 : 0);
