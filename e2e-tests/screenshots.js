/**
 * Captures the screenshots used in README.md.      APP_URL=http://localhost:4173 node screenshots.js
 *
 * It only drives the app the way a user would: sign in, start a trip, wait for live data, photograph the page.
 * Nothing in the interface is changed for the camera.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const URL = process.env.APP_URL || 'http://localhost:5173';
const OUT = process.env.OUT || path.join(__dirname, '..', 'docs', 'images');
const SIZE = { width: 1440, height: 900 };

const SHOTS = [
  { file: 'dashboard', path: '/', wait: 'text=km/h', settle: 6000 },
  { file: 'live', path: '/tracking', wait: 'text=Alertness', settle: 9000 },
  { file: 'vehicle-check', path: '/check', wait: 'h1', settle: 7000 },
  { file: 'incidents', path: '/incidents', wait: 'h1', settle: 3000 },
  { file: 'simulator', path: '/simulator', wait: 'text=Conditions', settle: 4000 },
  { file: 'copilot', path: '/copilot', wait: 'h1', settle: 4000 }
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: SIZE, deviceScaleFactor: 2 })).newPage();
  page.setDefaultTimeout(40000);
  await page.goto(`${URL}/login`);
  await page.fill('input[type=email]', process.env.EMAIL || 'manager@fleetguard.ai');
  await page.fill('input[type=password]', process.env.PASSWORD || 'manager123');
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.endsWith('/login'));

  // A trip has to be running, or every live page is empty.
  await page.goto(`${URL}/tracking`);
  if (!(await page.getByRole('button', { name: 'End trip' }).isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'New trip' }).click();
    await page.locator('dialog button[type=submit]').click();
    await page.waitForSelector('text=Trip started', { timeout: 60000 });
  }
  await page.waitForTimeout(Number(process.env.WARMUP || 150000)); // let the forecast fill its two-minute window

  for (const s of SHOTS) {
    await page.goto(URL + s.path);
    await page.waitForSelector(s.wait).catch(() => {});
    await page.waitForTimeout(s.settle);
    await page.screenshot({ path: path.join(OUT, `${s.file}.png`) });
    console.log('captured', s.file);
  }
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
