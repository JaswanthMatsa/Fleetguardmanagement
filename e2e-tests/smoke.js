/** End-to-end smoke test. Start the backend and frontend first, against a disposable database: it adds and deletes a vehicle. */
const { chromium } = require('playwright');

const URL = process.env.APP_URL || 'http://localhost:5173';
const SHOTS = process.env.SHOTS; // optional folder for screenshots
let failed = 0;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : info}`); };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (email, password, viewport = { width: 1440, height: 900 }) => {
    const page = await (await browser.newContext({ viewport })).newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${URL}/login`);
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await page.click('button[type=submit]');
    await page.waitForURL((u) => !u.pathname.includes('login'));
    return page;
  };
  const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
  const visit = async (page, path) => { await page.goto(URL + path); await page.waitForTimeout(1500); };

  const admin = await open('admin@fleetguard.ai', 'admin123');
  for (const [path, title] of [['/', 'Overview'], ['/tracking', 'Live'], ['/risk', 'Risk'], ['/simulator', 'Simulator'], ['/vehicles', 'Vehicles'], ['/trips', 'Trips'], ['/drivers', 'Drivers'], ['/incidents', 'Incidents'], ['/settings', 'Settings']]) {
    await visit(admin, path);
    check(`${title} opens`, (await admin.textContent('h1')) === title);
    await shot(admin, title.toLowerCase());
  }

  await visit(admin, '/tracking');
  await admin.click('button:has-text("New trip")');
  await admin.click('dialog button[type=submit]');
  await admin.waitForSelector('dialog', { state: 'detached', timeout: 30000 });
  await admin.waitForSelector('main >> text=Driving');
  await admin.click('button:has-text("50×")');
  const read = () => admin.textContent('section:has(h2:text-is("Driver headroom"))');
  const before = await read();
  await admin.click('button:text-is("Swerve")');
  await admin.waitForTimeout(4000);
  check('live headroom moves', before !== (await read()));
  await shot(admin, 'live-demo');
  await admin.click('button:text-is("Normal")');
  await admin.click('button:text-is("1×")');
  await admin.click('[aria-label=Pause]');
  await admin.waitForSelector('main >> text=Paused');
  await admin.click('[aria-label=Resume]');
  await admin.waitForSelector('main >> text=Driving');
  check('trip starts, pauses, resumes', true);

  await visit(admin, '/simulator');
  await admin.click('button:text-is("Micro-sleep")');
  await admin.waitForTimeout(1500);
  check('micro-sleep scores high or critical', /High|Critical/.test(await admin.textContent('section:has(h2:text-is("Risk"))')));
  await shot(admin, 'simulator-microsleep');

  const plate = `ZZ-${Date.now().toString().slice(-6)}`;
  await visit(admin, '/vehicles');
  await admin.click('button:has-text("Add vehicle")');
  await admin.fill('dialog input >> nth=0', plate);
  await admin.fill('dialog input >> nth=1', 'Test');
  await admin.fill('dialog input >> nth=2', 'Test');
  await shot(admin, 'modal');
  await admin.click('dialog button[type=submit]');
  await admin.click(`[aria-label="Delete ${plate}"]`);
  await admin.click('dialog button:text-is("Delete")');
  await admin.waitForSelector(`h2:text-is("${plate}")`, { state: 'detached' });
  check('vehicle added and deleted', true);

  await visit(admin, '/incidents');
  if (await admin.locator('[aria-label="Mark seen"]').count()) {
    await admin.click('[aria-label="Mark seen"] >> nth=0');
    await admin.waitForSelector('text=Marked seen');
    check('incident marked seen', true);
  }
  const [download] = await Promise.all([admin.waitForEvent('download'), admin.click('button:has-text("Export CSV")')]);
  check('CSV exports', download.suggestedFilename() === 'incidents.csv');

  const manager = await open('manager@fleetguard.ai', 'manager123');
  await visit(manager, '/vehicles');
  check('manager cannot delete vehicles', (await manager.locator('[aria-label^=Delete]').count()) === 0);

  const phone = { width: 390, height: 844 };
  const driver = await open('rajesh.kumar@fleetguard.ai', 'driver123', phone);
  await driver.waitForTimeout(2500);
  check('driver lands in the cab with live data', driver.url().endsWith('/cab') && /km\/h/.test(await driver.textContent('main')));
  await shot(driver, 'cab');
  await visit(driver, '/settings');
  check('driver is kept out of settings', driver.url().endsWith('/cab'));

  const mobile = await open('admin@fleetguard.ai', 'admin123', phone);
  for (const path of ['/', '/tracking', '/incidents', '/vehicles', '/trips', '/simulator', '/settings']) {
    await visit(mobile, path);
    const over = await mobile.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; });
    check(`${path} fits a phone`, over <= 0, `overflows ${over}px`);
    await shot(mobile, `m-${path.slice(1) || 'overview'}`);
  }
  await mobile.click('[aria-label=Menu]');
  await mobile.click('nav >> text=Drivers');
  await mobile.waitForSelector('h1:text-is("Drivers")');
  check('phone menu works', true);

  check('no page errors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
