/**
 * Guard Buddy's tour: he travels to each destination, rings it and says what it is for.
 * Runs against the frontend alone - the session lives in localStorage, so no backend is needed.
 */
const { chromium } = require('playwright');
const APP = process.env.APP_URL || 'http://localhost:5173', SHOTS = process.env.SHOTS;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', iat: Math.floor(Date.now() / 1000) })}.x`;
const WHO = { id: 'u1', name: 'Test Manager', email: 'manager@fleetguard.ai', role: 'FLEET_MANAGER' };

(async () => {
  let failed = 0;
  const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${info}`}`); };
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

  const open = async (viewport = { width: 1360, height: 900 }, who = WHO) => {
    const ctx = await browser.newContext({ viewport });
    await ctx.addInitScript(({ token, user }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 8 });
    }, { token: TOKEN, user: who });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20000);
    page.problems = [];
    page.on('pageerror', (e) => page.problems.push(e.message));
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.goto(APP, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('a[href="/tracking"]', { state: 'attached' });
    await page.waitForTimeout(2200); // the mascot loads after the page
    return page;
  };
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/tour-${name}.png` }); };

  // ---- Task 1: the stop list is data ----------------------------------------------------------
  {
    const page = await open();
    // Vite serves source modules in dev, so the stop list can be read without wiring it into a page yet.
    const routes = await page.evaluate(() => import('/src/lib/tour.ts').then((m) => m.STOPS.map((s) => s.route)).catch(() => []));
    check('every stop has a route', routes.length > 0 && routes.every((r) => r.startsWith('/')), routes.join(','));
    check('stops are unique', new Set(routes).size === routes.length, routes.join(','));
    check('there are between 5 and 8 stops', routes.length >= 5 && routes.length <= 8, String(routes.length));
    await shot(page, 'stops');
    await page.context().close();
  }

  // ---- Task 2: a stop whose target is not on screen is skipped, not pointed at ---------------
  {
    const page = await open({ width: 390, height: 844 }); // the sidebar is hidden at this width
    const r = await page.evaluate(async () => {
      const m = await import('/src/lib/tour.ts');
      m.startTour();
      return { active: m.tourActive(), reachable: m.resolveStop(0, 1) };
    });
    check('no target is reachable on a phone-width sidebar', r.reachable === -1, String(r.reachable));
    check('a tour with nothing to point at ends instead of pointing at nothing', r.active === false);
    check('no ring is drawn', await page.locator('[data-tour-ring]').count() === 0);
    await page.context().close();
  }

  {
    const page = await open();
    const r = await page.evaluate(async () => {
      const m = await import('/src/lib/tour.ts');
      return { first: m.resolveStop(0, 1), past: m.resolveStop(m.STOPS.length, 1), backFromNone: m.resolveStop(-1, -1) };
    });
    check('the first reachable stop is found', r.first === 0, String(r.first));
    check('walking off the end gives -1', r.past === -1 && r.backFromNone === -1, `${r.past},${r.backFromNone}`);
    await page.context().close();
  }

  await browser.close();
  console.log(`\n${failed ? `${failed} failed` : 'All passed'}`);
  process.exit(failed ? 1 : 0);
})();
