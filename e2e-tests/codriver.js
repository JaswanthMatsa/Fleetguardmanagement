/** The driver's phone and the manager's screen together: answer a question, miss one, take the fit check. Needs both servers: npm run test:codriver. PART=answer, fit or miss runs one part. */
const { chromium, devices } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:5173';
const PLATE = process.env.PLATE || 'KA-01-EQ-9821', EMAIL = process.env.DRIVER || 'rajesh.kumar@fleetguard.ai', PASSWORD = process.env.DRIVER_PASSWORD || 'driver123';
const parts = (process.env.PART || 'answer,fit,miss').split(',');
let failed = 0;
const check = (n, ok) => { if (!ok) failed++; console.log(ok ? 'PASS ' : 'FAIL ', n); };
(async () => {
  const browser = await chromium.launch();
  const signIn = async (email, password, opts) => {
    const page = await (await browser.newContext(opts)).newPage();
    page.on('pageerror', (e) => check(`page error ${e.message}`, false));
    await page.goto(`${URL}/login`);
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await page.click('button[type=submit]');
    await page.waitForURL((u) => !u.pathname.endsWith('/login'));
    return page;
  };
  const shot = (p, n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${n}.png` });
  const admin = await signIn('admin@fleetguard.ai', 'admin123', { viewport: { width: 1440, height: 900 } });
  const cab = await signIn(EMAIL, PASSWORD, { ...devices['Pixel 5'] });
  const token = await admin.evaluate(() => localStorage.getItem('token'));
  const post = (path, data) => admin.request.post(`${URL}/api${path}`, { headers: { Authorization: `Bearer ${token}` }, data });
  const story = () => post('/simulation/trigger-scenario', { vehicleId: PLATE, scenario: 'STORY' });
  const question = cab.locator('text=Are you awake?');
  const drive = async () => {
    await post('/simulation/start', { vehicleId: PLATE, originLat: 17.4, originLng: 78.4, destLat: 13, destLng: 77.6, speed: 70 });
    await admin.goto(`${URL}/tracking?v=${PLATE}`);
    await cab.reload();
    await cab.click('button[aria-label="Alert sound"]');
    await cab.waitForTimeout(12000); // the forecast needs history
    await story();
  };

  if (parts.includes('answer')) {
    await drive();
    await question.waitFor({ timeout: 40000 });
    await cab.waitForTimeout(600); await shot(cab, 'ask');
    await cab.locator('main p[role=status]').tap();
    await question.waitFor({ state: 'hidden', timeout: 3000 });
    check('tap answers the question', true);
    await admin.waitForSelector('section:has(h2:text-is("Response")) >> text=/Answered in/', { timeout: 5000 });
    check('manager sees the answer', true);
    await cab.waitForSelector('text=Pull over', { timeout: 30000 });
    check('answer does not stop the real alarm', true);
  }
  if (parts.includes('fit')) {
    await post('/simulation/stop', { vehicleId: PLATE });
    await cab.reload();
    await cab.click('button:text-is("Fit check")');
    await shot(cab, 'fit-intro');
    await cab.click('button:text-is("1 min")');
    // Taps about 250 ms after the screen turns yellow.
    await cab.evaluate(() => {
      const d = document.querySelector('[role=dialog]'); let was = false;
      const i = setInterval(() => {
        if (!d.isConnected) return clearInterval(i);
        const on = d.classList.contains('bg-warn');
        if (on && !was) setTimeout(() => d.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), 250);
        was = on;
      }, 10);
    });
    await cab.waitForSelector('text=Ready to drive', { timeout: 75000 });
    await shot(cab, 'fit-result');
    check(`fit check: ready, ${await cab.locator('text=/\\d+ ms/').first().innerText()}`, true);
    await admin.goto(`${URL}/drivers`);
    await admin.waitForSelector('text=/Ready · \\d+ ms/');
    check('manager sees the fit check', true); await shot(admin, 'drivers');
  }
  if (parts.includes('miss')) {
    await drive();
    await question.waitFor({ timeout: 60000 });
    await admin.waitForSelector('[role=alert]:has-text("No answer")', { timeout: 14000 });
    check('manager is told when nobody answers', true);
    await cab.waitForTimeout(400); await shot(cab, 'noanswer'); await shot(admin, 'manager-noanswer');
  }
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL ', e.message.split('\n').slice(0, 4).join(' | ')); process.exit(1); });
