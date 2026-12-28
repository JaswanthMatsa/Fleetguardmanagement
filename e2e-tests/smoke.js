/** End-to-end smoke test. Start the backend and frontend first, against a disposable database: it adds and deletes a vehicle and a zone. */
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
  for (const [path, title] of [['/tracking', 'Live'], ['/check', 'Vehicle check'], ['/copilot', 'Ask Buddy'], ['/research', 'Research'], ['/simulator', 'Simulator'], ['/vehicles', 'Vehicles'], ['/trips', 'Trips'], ['/drivers', 'Drivers'], ['/incidents', 'Incidents'], ['/settings', 'Settings']]) {
    await visit(admin, path);
    check(`${title} opens`, (await admin.textContent('h1')) === title);
    await shot(admin, title.toLowerCase());
  }

  await visit(admin, '/');
  check('home shows the state of the fleet in words', /steady|tired|need|driving/i.test(await admin.textContent('h1')));
  await shot(admin, 'home');
  await visit(admin, '/risk');
  check('old risk address still works', admin.url().includes('/check'));
  check('the verdict is in plain words', /Safe to keep driving|getting tired|not driving|Stop this vehicle/.test(await admin.textContent('h2[role=status]')));
  check('no research jargon on everyday pages', !/SHAP|LightGBM|AUC|log-odds|RAG|BM25/.test(await admin.textContent('main')));
  await visit(admin, '/research');
  await admin.waitForSelector('text=Who keeps the budget?');
  for (const [tab, sign] of [['Other models', 'Against the baselines'], ['Search quality', 'Search methods']]) {
    await admin.click(`button:text-is("${tab}")`);
    await admin.waitForSelector(`text=${sign}`);
    check(`${tab} shows results`, true);
  }
  await visit(admin, '/copilot');
  await admin.fill('#ask', 'How do I find an air leak in the brakes?');
  await admin.keyboard.press('Enter');
  await admin.waitForSelector('[aria-label=Sources] article');
  check('copilot answers with a cited source', (await admin.locator('main [aria-label^="Source "]').count()) > 0 && /air leak/i.test(await admin.textContent('[aria-label=Sources]')));
  await admin.fill('#ask', 'Who won the cricket world cup in 2011?');
  await admin.keyboard.press('Enter');
  await admin.waitForSelector('text=I could not find this');
  check('copilot refuses what it cannot know', true);
  await visit(admin, '/vehicles');
  await admin.click('[aria-label^="Guard Buddy."]');
  await admin.click('nav[aria-label="Go to"] button:has-text("Vehicle check")');
  await admin.waitForURL('**/check');
  check('Guard Buddy guides to a page', true);
  await admin.keyboard.press('Escape');
  const [report] = await Promise.all([admin.waitForEvent('download'), admin.click('button:has-text("PDF report")')]);
  check('diagnostic report downloads', require('fs').readFileSync(await report.path()).subarray(0, 5).toString() === '%PDF-');

  await visit(admin, '/tracking?v=KA-01-EQ-9821');
  await admin.click('button:has-text("New trip")');
  await admin.click('dialog button[type=submit]');
  await admin.waitForSelector('dialog', { state: 'detached', timeout: 30000 });
  await admin.waitForSelector('main >> text=Driving');
  await admin.click('summary:has-text("Demo controls")');
  await admin.click('button:has-text("50×")');
  const read = () => admin.textContent('section:has(h2:text-is("Alertness"))');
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

  await visit(admin, '/settings');
  await admin.click('[role=radio]:has-text("Quiet")');
  await admin.waitForSelector('[role=radio][aria-checked=true]:has-text("Quiet")');
  await admin.reload(); await admin.waitForSelector('[role=radio][aria-checked=true]:has-text("Quiet")');
  check('alarm budget is saved', true);
  await admin.click('[role=radio]:has-text("Balanced")');

  await visit(admin, '/incidents');
  if (await admin.locator('[aria-label="Mark seen"]').count()) {
    await admin.click('[aria-label="Mark seen"] >> nth=0');
    await admin.waitForSelector('text=Marked seen');
    check('incident marked seen', true);
  }
  const saves = async (selector, file) => {
    const [d] = await Promise.all([admin.waitForEvent('download'), admin.click(selector)]);
    const head = require('fs').readFileSync(await d.path()).subarray(0, 5).toString();
    check(`${file} downloads`, d.suggestedFilename() === file && (!file.endsWith('.pdf') || head === '%PDF-'), `${d.suggestedFilename()} ${head}`);
  };
  await saves('button:text-is("CSV")', 'incidents.csv');
  await saves('button:text-is("PDF")', 'safety-report-30d.pdf');
  await visit(admin, '/trips');
  await saves('[aria-label="PDF report"] >> nth=0', 'trip-KA-01-EQ-9821.pdf');

  // Draw a zone around the vehicle: it is already known, so this counts as entering.
  await visit(admin, '/tracking?v=KA-01-EQ-9821');
  const zone = `Zone ${Date.now().toString().slice(-5)}`;
  await admin.click('[aria-label=Zones]');
  await admin.click('button:has-text("Draw zone")');
  const box = await admin.locator('.leaflet-container').boundingBox();
  for (const [x, y] of [[0.3, 0.3], [0.7, 0.3], [0.7, 0.8], [0.3, 0.8]]) await admin.mouse.click(box.x + box.width * x, box.y + box.height * y);
  await admin.fill('main form input', zone);
  await shot(admin, 'zone-draw');
  await admin.click('main form button:text-is("Save")');
  await admin.waitForSelector('[role=alert]:has-text("Entered zone")');
  check('zone entry raises an alert', true);
  await shot(admin, 'zone-alert');
  await admin.click('[aria-label=Zones]');
  await admin.click(`[aria-label="Delete ${zone}"]`);
  await admin.waitForSelector(`text=${zone}`, { state: 'detached' });
  check('zone deleted', true);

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
  for (const path of ['/', '/check', '/research', '/copilot', '/tracking', '/incidents', '/vehicles', '/trips', '/simulator', '/settings']) {
    await visit(mobile, path);
    const over = await mobile.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; });
    check(`${path} fits a phone`, over <= 0, `overflows ${over}px`);
    await shot(mobile, `m-${path.slice(1).replace(/\W+/g, '-') || 'home'}`);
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
