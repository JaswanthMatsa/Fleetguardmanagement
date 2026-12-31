/** Walks through every page in every language: nothing untranslated, nothing overflowing. LANGS=hi,ta to choose. */
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:5173', SHOTS = process.env.SHOTS;
const LANGS = (process.env.LANGS || 'hi,pa,bn,mr,ta,te').split(',');
const SCRIPT = { hi: /[\u0900-\u097F]/, mr: /[\u0900-\u097F]/, pa: /[\u0A00-\u0A7F]/, bn: /[\u0980-\u09FF]/, ta: /[\u0B80-\u0BFF]/, te: /[\u0C00-\u0C7F]/ };
/** Names, places, plates and units stay as they are. */
const KEEP = /^(FleetGuard|MQTT|SMS|Email|SQLite|PostgreSQL|Dr\. .*|PDF|CSV|Webhook)$/;
const PAGES = ['/', '/tracking', '/incidents', '/trips', '/trips/plan', '/check', '/vehicles', '/drivers', '/copilot', '/settings', '/simulator'];
(async () => {
  const browser = await chromium.launch();
  let failed = 0; const all = new Set();
  const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : info}`); };
  await Promise.all(LANGS.map(async (lang) => {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.setDefaultTimeout(15000);
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${URL}/login`);
    await page.selectOption('select', lang); // the switcher itself, not a stored setting
    await page.waitForFunction((l) => document.documentElement.lang === l, lang);
    await page.fill('input[type=email]', 'admin@fleetguard.ai'); await page.fill('input[type=password]', 'admin123'); await page.click('button[type=submit]');
    await page.waitForURL((u) => !u.pathname.includes('login'));
    const missing = new Set(), wide = [];
    // The front pages are read without the session, then it is put back.
    const session = await page.evaluate(() => ({ ...localStorage }));
    for (const path of ['/welcome', '/signup', '/login']) {
      await page.goto(URL + path); await page.waitForSelector('h2'); await page.waitForTimeout(300);
      const r = await page.evaluate(() => ({ miss: [...window.__untranslated], over: document.documentElement.scrollWidth - innerWidth }));
      r.miss.filter((x) => !KEEP.test(x)).forEach((x) => { missing.add(x); all.add(x); });
      if (r.over > 0) wide.push(`${path} +${r.over}px`);
    }
    await page.evaluate((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), session);
    for (const path of PAGES) {
      await page.goto(URL + path); await page.waitForTimeout(1800);
      for (const d of await page.locator('main details:not([open]) > summary').all()) await d.click().catch(() => {});
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => ({ miss: [...window.__untranslated], over: (() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; })(), h1: document.querySelector('h1')?.textContent }));
      r.miss.filter((x) => !KEEP.test(x) && !/[A-Z]{2}-\d{2}-/.test(x)).forEach((x) => { missing.add(x); all.add(x); });
      if (r.over > 0) wide.push(`${path} +${r.over}px`);
      if (SCRIPT[lang] && !SCRIPT[lang].test(r.h1 || '')) wide.push(`${path} heading is not in ${lang}: ${r.h1}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${lang}${path.replace(/\W+/g, '-')}.png` });
    }
    check(`${lang}: every phrase is translated`, missing.size === 0, [...missing].join(' ¦ '));
    check(`${lang}: headings translated, pages fit a phone`, wide.length === 0, wide.join(', '));
    check(`${lang}: no page errors`, errors.length === 0, errors.join(' | '));
  }));
  if (process.env.DUMP) require('fs').writeFileSync(process.env.DUMP, [...all].join('\n'));
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed'); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
