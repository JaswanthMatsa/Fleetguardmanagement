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

  // ---- Task 3: the ring, the bubble and the controls ------------------------------------------
  {
    const page = await open();
    await page.evaluate(() => window.__startTour());
    await page.waitForTimeout(1200);
    check('the ring marks the first target', await page.locator('[data-tour-ring]').isVisible());
    check('the bubble says what it is', (await page.locator('[data-tour-bubble]').innerText()).length > 20);
    check('progress is shown', /1\D+7/.test(await page.locator('[data-tour-progress]').innerText()), await page.locator('[data-tour-progress]').innerText().catch(() => ''));
    check('the dashboard is not dimmed', await page.locator('[data-tour-scrim]').count() === 0);
    await shot(page, 'stop-1');

    // The ring follows its target when the window changes size.
    const before = await page.locator('[data-tour-ring]').boundingBox();
    await page.setViewportSize({ width: 1100, height: 700 });
    await page.waitForTimeout(700);
    const after = await page.locator('[data-tour-ring]').boundingBox();
    // Measured straight from the DOM: a dynamic import of the module would be a second instance
    // of it (Vite gives the app's copy a ?t= query), with state of its own.
    const target = await page.evaluate(() => {
      for (const el of document.querySelectorAll('a[href="/"]')) {
        const r = el.getBoundingClientRect();
        const middle = r.x + r.width / 2;
        if (r.width > 0 && r.height > 0 && middle >= 0 && middle <= window.innerWidth) return { x: r.x, y: r.y };
      }
      return { x: -1, y: -1 };
    });
    check('the ring follows a resize', Math.abs(after.x - target.x) < 16 && Math.abs(after.y - target.y) < 16,
      `ring ${Math.round(after.x)},${Math.round(after.y)} target ${Math.round(target.x)},${Math.round(target.y)} (was ${Math.round(before.x)},${Math.round(before.y)})`);

    // Nothing survives the teardown.
    page.problems = [];
    await page.evaluate(() => window.__endTour());
    await page.waitForTimeout(300);
    check('the ring goes when the tour ends', await page.locator('[data-tour-ring]').count() === 0);
    await page.goto(`${APP}/incidents`);
    await page.waitForTimeout(1200);
    check('no errors after the tour is torn down', page.problems.length === 0, page.problems.join(' | '));
    await page.context().close();
  }

  // ---- Task 4: he travels, he navigates, and he leaves when asked ----------------------------
  {
    const page = await open();
    const corner = await page.locator('[data-buddy]').boundingBox();
    await page.evaluate(() => window.__startTour());
    await page.waitForTimeout(1400);
    const moved = await page.locator('[data-buddy]').boundingBox();
    check('Buddy travels to the stop', Math.abs(moved.y - corner.y) > 24 || Math.abs(moved.x - corner.x) > 24,
      `corner ${Math.round(corner.x)},${Math.round(corner.y)} now ${Math.round(moved.x)},${Math.round(moved.y)}`);

    await page.locator('[data-tour-next]').click();
    await page.waitForTimeout(1600);
    check('the tour navigates to the stop', page.url().replace(APP, '') === '/tracking', page.url());
    check('the ring is on the new target', await page.locator('[data-tour-ring]').isVisible());
    await shot(page, 'stop-2');

    await page.locator('[data-tour-back]').click();
    await page.waitForTimeout(1400);
    check('Back goes to the stop before', /1\D+7/.test(await page.locator('[data-tour-progress]').innerText()));

    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check('Escape ends the tour', await page.evaluate(() => !window.__tourActive()));
    check('Buddy returns to his corner', Math.abs((await page.locator('[data-buddy]').boundingBox()).y - corner.y) < 6);
    await page.context().close();
  }

  {
    // Deciding to explore alone ends it, without a confirmation.
    const page = await open();
    await page.evaluate(() => window.__startTour());
    await page.waitForTimeout(1200);
    await page.locator('a[href="/incidents"]').last().click();
    await page.waitForTimeout(900);
    check('clicking a nav link ends the tour', await page.evaluate(() => !window.__tourActive()));
    check('no ring is left behind', await page.locator('[data-tour-ring]').count() === 0);
    await page.context().close();
  }

  // ---- Task 5: asking for it, offering it, and dropping it for a real alert -------------------
  {
    const page = await open();
    let calls = 0;
    page.on('request', (r) => { if (r.url().includes('/ai/copilot')) calls++; });
    await page.evaluate(() => localStorage.removeItem('fleetguard.tour.taken'));
    await page.getByRole('button', { name: /Guard Buddy/i }).first().click();
    await page.waitForTimeout(600);
    check('a "Show me around" chip is offered', await page.getByRole('button', { name: /Show me around/i }).count() > 0);

    await page.getByPlaceholder(/Ask in/i).fill('give me a tour');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1800);
    check('asking for a tour starts it', await page.evaluate(() => window.__tourActive()));
    check('no model call was made', calls === 0, String(calls));
    check('the drawer gets out of the way', await page.locator('[data-tour-bubble]').isVisible());
    await page.context().close();
  }

  {
    // A real warning outranks the tour.
    const page = await open();
    await page.evaluate(() => window.__startTour());
    await page.waitForTimeout(1000);
    check('the tour is running', await page.evaluate(() => window.__tourActive()));
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('fleetguard:test-alert')));
    await page.waitForTimeout(600);
    check('a critical alert ends the tour', await page.evaluate(() => !window.__tourActive()));
    check('nothing of the tour is left on screen', await page.locator('[data-tour-ring], [data-tour-bubble]').count() === 0);
    await page.context().close();
  }

  // ---- Task 6: it stays out of the way until it is asked for ---------------------------------
  {
    const page = await open();
    await page.waitForTimeout(2500);
    check('no tour chrome before it is asked for', await page.locator('[data-tour-ring], [data-tour-bubble]').count() === 0);
    check('Buddy is not moved', await page.locator('[data-buddy]').evaluate((e) => !e.style.transform || e.style.transform === 'translate(0px, 0px)'));
    check('no page errors', page.problems.length === 0, page.problems.join(' | '));
    await page.context().close();
  }

  // ---- Final review: the tour must not fight navigation it did not start ---------------------
  {
    const page = await open();
    await page.evaluate(() => window.__startTour());
    await page.waitForTimeout(1200);
    await page.locator('[data-tour-next]').click();   // go to stop 2 (/tracking)
    await page.waitForTimeout(1600);
    check('the tour arrived at its stop', page.url().replace(APP, '') === '/tracking', page.url());

    // Something else moves the user, the way a session redirect would.
    await page.evaluate(() => window.history.pushState({}, '', '/incidents') || window.dispatchEvent(new PopStateEvent('popstate')));
    await page.waitForTimeout(1200);
    check('the tour does not drag the user back', page.url().replace(APP, '') === '/incidents', page.url());
    check('the tour ends when the user is moved elsewhere', await page.evaluate(() => !window.__tourActive()));
    await page.context().close();
  }

  await browser.close();
  console.log(`\n${failed ? `${failed} failed` : 'All passed'}`);
  process.exit(failed ? 1 : 0);
})();
