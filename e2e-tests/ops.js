/** Incident ownership, staff accounts and the installable app. Needs both servers: npm run test:ops */
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:5173';
let failed = 0;
const check = (n, ok) => { if (!ok) failed++; console.log(ok ? 'PASS ' : 'FAIL ', n); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  page.on('pageerror', (e) => check(`page error ${e.message}`, false));
  const call = (token, method, path, data) => page.request.fetch(`${URL}/api${path}`, { method, headers: { Authorization: `Bearer ${token}` }, data });
  const login = async (email, password) => (await page.request.post(`${URL}/api/auth/login`, { data: { email, password } })).json();
  await page.goto(`${URL}/login`);
  await page.fill('input[type=email]', 'admin@fleetguard.ai');
  await page.fill('input[type=password]', 'admin123');
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.includes('login'));
  const admin = await page.evaluate(() => localStorage.getItem('token'));

  // Incidents: assign, resolve, archive
  const event = await (await call(admin, 'POST', '/safety/events', { eventType: 'TEST_ALERT', severity: 'WARNING', stage: 1 })).json();
  await page.goto(`${URL}/incidents`);
  const row = page.locator('li', { hasText: 'Test alert' }).first();
  await row.locator('[aria-label=Assign]').click();
  const person = page.locator('dialog li button').first();
  const name = (await person.innerText()).trim();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/assign.png` });
  await person.click();
  await row.locator(`text=${name}`).waitFor({ timeout: 5000 });
  check(`incident assigned to ${name}`, true);
  await row.locator('[aria-label=Resolve]').click();
  await page.fill('dialog input', 'Checked');
  await page.click('dialog button[type=submit]');
  await page.click('button:has-text("Resolved ")');
  await row.locator('[aria-label=Archive]').click();
  await page.click('button:text-is("Archived")');
  await row.waitFor({ timeout: 5000 });
  const saved = (await (await call(admin, 'GET', '/safety/events?limit=200')).json()).find((e) => e.id === event.id);
  check('incident archived, resolve date kept', saved.status === 'ARCHIVED' && !!saved.resolvedAt);

  // Team: add, sign in, replace the password, delete
  await page.goto(`${URL}/settings`);
  await page.click('section:has(h2:text-is("Team")) button:text-is("Add")');
  const email = `ops.${Date.now()}@example.com`;
  await page.fill('dialog input >> nth=0', 'Ops Tester');
  await page.fill('dialog input[type=email]', email);
  await page.click('dialog button[type=submit]');
  const password = await page.locator('dialog .font-mono').innerText();
  const first = await login(email, password);
  check('new manager can sign in', first.user?.role === 'FLEET_MANAGER');
  const renewed = await (await call(first.token, 'POST', '/auth/refresh')).json();
  check('session renews', renewed.user?.id === first.user.id && !!renewed.token);
  await page.keyboard.press('Escape');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/team.png` });
  await page.waitForTimeout(1100); // sessions are dated to the second
  await page.click('[aria-label="New password for Ops Tester"]');
  await page.click('dialog button:text-is("Create password")');
  await page.locator('dialog .font-mono').waitFor();
  check('new password ends old sessions', (await call(first.token, 'GET', '/users')).status() === 401 && !(await login(email, password)).token);
  await page.keyboard.press('Escape');
  await page.click('[aria-label="Delete Ops Tester"]');
  await page.click('dialog button:text-is("Delete")');
  await page.waitForSelector('text=Ops Tester', { state: 'detached' });
  check('account deleted', true);

  const manifest = await (await page.request.get(`${URL}/manifest.webmanifest`)).json();
  const icons = await Promise.all(manifest.icons.map((i) => page.request.get(URL + i.src)));
  check('phone app has a name and icons', manifest.display === 'standalone' && icons.every((r) => r.ok() && r.headers()['content-type'] === 'image/png'));
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log('FAIL ', e.message.split('\n').slice(0, 4).join(' | ')); process.exit(1); });
