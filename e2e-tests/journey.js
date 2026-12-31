/**
 * The trip planner in a real browser. The road, places and weather come from the fixtures below, so the test needs neither
 * a backend nor any public service, and never spends their free allowance. SHOTS=dir keeps pictures.
 */
const { chromium } = require('playwright');
const APP = process.env.APP_URL || 'http://localhost:5173', SHOTS = process.env.SHOTS;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const TOKEN = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', iat: Math.floor(Date.now() / 1000) })}.x`;
const WHO = { id: 'u1', name: 'Test Manager', email: 'manager@fleetguard.ai', role: 'FLEET_MANAGER' };
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPU2z7lPwAGWgLXtBBQsQAAAABJRU5ErkJggg==', 'base64');

const RAD = Math.PI / 180;
const dist = (a, b) => 12742 * Math.asin(Math.sqrt(Math.sin((b[0] - a[0]) * RAD / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin((b[1] - a[1]) * RAD / 2) ** 2));
/** A winding road through the points, 60 km/h. */
const road = (points) => {
  const line = [points[0]], legs = [];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]; let km = 0, last = a;
    for (let k = 1; k <= 60; k++) { const f = k / 60, w = Math.sin(f * Math.PI * 4) * 0.15 * Math.sin(f * Math.PI), p = [a[0] + (b[0] - a[0]) * f + w, a[1] + (b[1] - a[1]) * f - w]; km += dist(last, p); line.push(p); last = p; }
    legs.push({ km, min: km });
  }
  const km = legs.reduce((n, l) => n + l.km, 0);
  return { line, legs, km, min: km, credit: 'osrm' };
};
const rests = ({ driveMin, stops, slept }) => {
  const breaks = stops.map((s, i) => ({ at: s.at, rest: s.rest, kind: 'break', stop: i }));
  for (let at = 100; at < driveMin - 20; at += 100) if (!stops.some((s) => Math.abs(s.at - at) < 45)) breaks.push({ at, rest: 15, kind: 'break' });
  return { advice: slept < 4 ? 'rest' : slept < 6 ? 'care' : 'ready', reasons: slept < 6 ? ['sleep'] : [], breaks: breaks.sort((a, b) => a.at - b.at) };
};
const around = (path, n) => {
  const m = path[Math.floor(path.length / 2)], put = (kind, name, d, more = {}) => ({ id: `n${n}${name}`, kind, name, lat: m[0] + d, lng: m[1] - d, hours: null, has: [], ...more });
  return [put('dhaba', `<b>Dhaba</b> ${n}`, 0.002, { hours: '24/7', has: ['Washroom'] }), put('dhaba', `Second Dhaba ${n}`, 0.004), put('restaurant', `Third Food ${n}`, 0.005), put('restaurant', `Fourth Food ${n}`, 0.006), put('fuel', `Pump ${n}`, 0.003), put('stay', `Hotel ${n}`, 0.004)];
};

(async () => {
  let failed = 0;
  const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${info}`}`); };
  const browser = await chromium.launch();

  const open = async ({ viewport = { width: 1360, height: 950 }, role, over = {}, tiles = true, path = '/trips/plan' } = {}) => {
    const ctx = await browser.newContext({ viewport, timezoneId: 'Asia/Kolkata', geolocation: { latitude: 28.61, longitude: 77.2 }, permissions: over.noGps ? [] : ['geolocation'] });
    await ctx.addInitScript(({ token, user }) => { localStorage.setItem('token', token); localStorage.setItem('user', JSON.stringify(user)); }, { token: TOKEN, user: { ...WHO, ...(role ? { role } : {}) } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.problems = []; page.calls = [];
    page.on('pageerror', (e) => page.problems.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|socket\.io|ERR_|Failed to load resource/.test(m.text())) page.problems.push(m.text()); });
    let n = 0;
    await page.route('**/*.tile.openstreetmap.org/**', (r) => (tiles ? r.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }) : r.abort()));
    await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /trips$/.test(r.request().url()) ? '[]' : '{}' }));
    await page.route('**/api/journey/**', async (r) => {
      const what = r.request().url().split('/').pop(), body = r.request().postDataJSON();
      page.calls.push([what, body]);
      const json = (data, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) }).catch(() => {});
      if (over[what]) return over[what](json, body);
      if (what === 'places') return json(/zz/.test(body.q) ? [] : [{ name: 'Neemrana', detail: 'Rajasthan', lat: 27.989, lng: 76.388 }]);
      if (what === 'place-at') return json({ name: 'Connaught Place', detail: 'New Delhi' });
      if (what === 'route') return json(road(body.points));
      if (what === 'rests') return json(rests(body));
      if (what === 'facilities') return json(body.paths.map((p) => around(p, ++n)));
      if (what === 'detours') return json(body.stops.map(() => 3.4));
      return json(body.spots.map((s, i) => (i === 1 ? { temp: 12, rainChance: 0, rain: 0, code: 45, visibility: 200, wind: 5, day: false } : { temp: 21, rainChance: 10, rain: 0, code: 0, visibility: 9000, wind: 8, day: true })));
    });
    await page.goto(APP + path, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('h1');
    return page;
  };
  const choose = async (page, label, text, name = text) => { await page.getByRole('combobox', { name: label, exact: true }).fill(text); await page.getByRole('option', { name: new RegExp(`^${name}`) }).first().click(); };
  const plan = async (page, from = 'Delhi', to = 'Jaipur') => { await choose(page, 'From', from); await choose(page, 'To', to); await page.getByRole('button', { name: 'Generate Smart Trip' }).click(); await page.waitForSelector('dl'); await page.waitForSelector('.leaflet-container'); };
  const cell = (page, k) => page.locator('dl > div', { hasText: k }).locator('dd').first().innerText();
  const count = (page, what) => page.calls.filter(([w]) => w === what).length;
  const settled = (page) => page.waitForTimeout(900);
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/journey-${name}.png`, fullPage: false }); };

  {
    const page = await open({ path: '/trips' });
    await page.getByRole('link', { name: 'Plan My Trip' }).click();
    await page.waitForURL('**/trips/plan');
    check('Trips leads to the planner', true);
    check('the map is not loaded before it is needed', await page.locator('.leaflet-container').count() === 0);
    check('nothing is asked of any service on opening', page.calls.length === 0, JSON.stringify(page.calls));
    check('the button waits for both places', await page.getByRole('button', { name: 'Generate Smart Trip' }).isDisabled());
    await shot(page, 'form');

    await page.getByRole('combobox', { name: 'From', exact: true }).fill('Neem');
    await page.getByRole('option', { name: /Neemrana/ }).waitFor();
    await page.keyboard.press('Enter');
    check('a searched place can be taken with the keyboard', await page.getByRole('combobox', { name: 'From', exact: true }).inputValue() === 'Neemrana');
    await choose(page, 'To', 'Jaipur');
    await page.getByRole('button', { name: 'Swap' }).click();
    check('swap exchanges the two', await page.getByRole('combobox', { name: 'From', exact: true }).inputValue() === 'Jaipur' && await page.getByRole('combobox', { name: 'To', exact: true }).inputValue() === 'Neemrana');
    await page.getByRole('button', { name: 'Use Current Location' }).click();
    await page.waitForFunction(() => document.querySelector('input[role=combobox]').value === 'Connaught Place');
    check('current location fills the start', true);
    await page.getByRole('combobox', { name: 'To', exact: true }).fill('zzqq');
    await page.getByText('No place found').waitFor();
    check('an unknown place says so', true);

    await page.getByRole('slider', { name: /Sleep last night/ }).fill('5');
    await page.getByRole('slider', { name: /Already driven/ }).fill('2');
    await page.getByLabel('Departure').fill(`${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}T22:00`);
    await plan(page);
    await settled(page);
    const sent = page.calls.find(([w]) => w === 'rests')[1];
    check('sleep, driving and departure reach the plan', sent.slept === 5 && sent.driven === 2 && sent.departHour === 22, JSON.stringify(sent));
    check('one search covers every break', count(page, 'facilities') === 1, String(count(page, 'facilities')));

    // Totals add up, and the arrival includes the breaks.
    const drive = page.calls.find(([w]) => w === 'rests')[1].driveMin, stops = Number(await cell(page, 'Stops'));
    const expected = new Date(Date.parse(`2026-01-01T22:00:00`) + (drive + stops * 15) * 60000);
    const shown = await cell(page, 'Arrival');
    check('arrival includes the breaks', shown.toLowerCase().includes(`${expected.getHours() % 12 || 12}:${String(expected.getMinutes()).padStart(2, '0')}`), `${shown} vs ${expected}`);
    check('the next day is named', /[A-Z][a-z]{2}/.test(shown), shown);
    check('the road is drawn, not a straight line', (await page.locator('.leaflet-overlay-pane path').last().getAttribute('d')).split('L').length > 10);
    check('start, finish and stops are on the map', await page.locator('.leaflet-marker-icon').count() >= stops + 2);
    check('places near the break are on the map', await page.getByRole('button', { name: 'Pump 1' }).count() + await page.locator('.leaflet-marker-icon[title="Pump 1"]').count() >= 1);
    check('attribution is kept', /OpenStreetMap/.test(await page.locator('.leaflet-control-attribution').innerText()) && /OSRM/.test(await page.locator('.leaflet-control-attribution').innerText()));
    check('fog on the way is mentioned', await page.getByText(/Fog expected near stop 1/).count() === 1);
    check('at most five places are offered', await page.locator('ol ul > li').count() <= 5 && await page.locator('ol ul > li').count() >= 3, String(await page.locator('ol ul > li').count()));
    check('a name from the map data is text, never markup', await page.getByText('<b>Dhaba</b> 1').count() >= 1 && await page.locator('ol ul b').count() === 0);
    check('real extra minutes are shown', await page.getByText(/3 min extra/).count() >= 1);
    check('unknown opening hours are not guessed', await page.locator('ol ul > li', { hasText: 'Second Dhaba' }).getByText(/Open at|Closed at/).count() === 0);
    await shot(page, 'plan');

    // Map controls
    const zoom = () => page.evaluate(() => document.querySelector('.leaflet-proxy')?.style.transform);
    const z = await zoom(); await page.getByRole('button', { name: 'Zoom in' }).click(); await settled(page);
    check('zoom works', await zoom() !== z);
    await page.getByRole('button', { name: 'Show whole route' }).click(); await settled(page);
    await page.getByRole('group', { name: 'Show on map' }).getByRole('button', { name: 'Petrol' }).click();
    check('a category can be hidden', await page.locator('.leaflet-marker-icon[title="Pump 1"]').count() === 0);
    await page.getByRole('group', { name: 'Show on map' }).getByRole('button', { name: 'Petrol' }).click();

    // View, popup, alternative
    await page.locator('ol ul > li', { hasText: '<b>Dhaba</b> 1' }).getByRole('button', { name: 'View on Map' }).click(); await settled(page);
    check('a popup opens with its actions', await page.locator('.leaflet-popup', { hasText: '<b>Dhaba</b> 1' }).getByRole('button', { name: 'Add Stop' }).count() === 1);
    await shot(page, 'popup');
    await page.locator('ol ul > li', { hasText: '<b>Dhaba</b> 1' }).getByRole('button', { name: 'Find Alternative' }).click(); await settled(page);
    check('an alternative replaces it', await page.locator('ol ul > li', { hasText: '<b>Dhaba</b> 1' }).count() === 0 && await page.locator('ol ul > li', { hasText: 'Restaurant' }).count() === 1);

    // Add, change length, replace, remove
    const routes = count(page, 'route'), before = await cell(page, 'Distance');
    await page.locator('ol ul > li', { hasText: 'Second Dhaba 1' }).getByRole('button', { name: 'Add Stop' }).click(); await settled(page);
    check('adding a stop asks for the road through it', count(page, 'route') === routes + 1 && page.calls.filter(([w]) => w === 'route').pop()[1].points.length === 3);
    check('the stop is on the trip', await page.locator('ol > li', { hasText: 'Second Dhaba 1' }).count() === 1);
    check('distance is worked out again', await cell(page, 'Distance') !== '' && before !== '');
    const link = new URL(await page.getByRole('link', { name: 'Open in Google Maps' }).getAttribute('href'));
    check('the Google Maps link carries the real points', link.searchParams.get('origin') && link.searchParams.get('destination') && /^\d+\.\d+,\d+\.\d+$/.test(link.searchParams.get('waypoints')), link.href);
    const total = await cell(page, 'Total time');
    await page.getByLabel(/Break length at stop 1/).selectOption('60'); await settled(page);
    check('a longer break moves the total', await cell(page, 'Total time') !== total);
    check('changing a break does not ask for the road again', count(page, 'route') === routes + 1);
    await page.locator('ol > li', { hasText: 'Second Dhaba 1' }).getByRole('button', { name: 'Replace' }).click(); await settled(page);
    await page.locator('ol ul > li', { hasText: 'Pump 1' }).getByRole('button', { name: 'Add Stop' }).click(); await settled(page);
    check('a stop can be replaced', await page.locator('ol > li > button', { hasText: 'Second Dhaba 1' }).count() === 0 && await page.locator('ol > li > button', { hasText: 'Pump 1' }).count() === 1);
    await shot(page, 'chosen');
    await page.locator('ol > li', { hasText: 'Pump 1' }).getByRole('button', { name: 'Remove' }).first().click(); await settled(page);
    check('a stop can be removed', await page.locator('ol > li > button', { hasText: 'Pump 1' }).count() === 0 && !(await page.getByRole('link', { name: 'Open in Google Maps' }).getAttribute('href')).includes('waypoints'));

    // Buddy, answered here and not by a model
    await page.getByRole('button', { name: /^Guard Buddy\./ }).click();
    const box = page.getByRole('textbox', { name: 'Ask Guard Buddy' });
    await box.fill('add a petrol pump'); await box.press('Enter'); await settled(page);
    await shot(page, 'buddy');
    await page.keyboard.press('Escape');
    check('Buddy adds a petrol pump', await page.locator('ol > li > button', { hasText: 'Pump' }).count() === 1);

    // Leaving at another time: same road, new times.
    const r2 = count(page, 'route'), arrival = await cell(page, 'Arrival');
    await page.getByLabel('Departure').fill(`${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}T06:00`); await settled(page);
    check('a new departure moves the arrival without a new road', await cell(page, 'Arrival') !== arrival && count(page, 'route') === r2);
    const s = await page.getByRole('slider', { name: /Sleep last night/ }), r3 = count(page, 'rests');
    for (const v of ['4', '3.5', '3', '2.5']) await s.fill(v);
    await settled(page);
    check('dragging a slider is one change', count(page, 'rests') === r3 + 1, String(count(page, 'rests') - r3));
    check('too little sleep: rest first or a rested driver', await page.getByText(/ask a rested driver/).count() === 1);
    check('no journey is called safe', !/\bsafe\b/i.test(await page.locator('main').innerText()));
    await choose(page, 'To', 'Mumbai'); await settled(page);
    check('a new destination plans again', /Mumbai/.test(await page.locator('ol').innerText()) && Number((await cell(page, 'Distance')).replace(/\D/g, '')) > 800);
    check('nothing about the trip is stored', !(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).match(/Mumbai|slept|Jaipur/));
    check('no errors in the page', page.problems.length === 0, page.problems.join(' | '));
    await page.evaluate(() => { document.querySelector('[aria-label="Zoom in"]').click(); setTimeout(() => document.querySelector('main a[href="/trips"]').click(), 60); });
    await page.waitForURL('**/trips'); await page.waitForTimeout(600);
    check('leaving in the middle of a zoom is clean', page.problems.length === 0, page.problems.join(' | '));
    await page.context().close();
  }

  // An answer that arrives late must not replace the newer one.
  {
    let first = true;
    const page = await open({ over: { route: async (json, body) => { const slow = first; first = false; if (slow) await new Promise((r) => setTimeout(r, 1500)); return json(road(body.points)); } } });
    await choose(page, 'From', 'Delhi'); await choose(page, 'To', 'Mumbai');
    await page.locator('form').first().evaluate((f) => f.requestSubmit()); await page.waitForTimeout(100);
    await choose(page, 'To', 'Jaipur'); await page.locator('form').first().evaluate((f) => f.requestSubmit());
    await page.waitForSelector('dl'); await page.waitForTimeout(1800);
    check('a late answer is ignored', Number((await cell(page, 'Distance')).replace(/\D/g, '')) < 400, await cell(page, 'Distance'));
    await page.context().close();
  }

  // Changing the destination while the first answer is still on its way counts too.
  {
    let first = true;
    const page = await open({ over: { route: async (json, body) => { const slow = first; first = false; if (slow) await new Promise((r) => setTimeout(r, 1200)); return json(road(body.points)); }, facilities: (json, body) => json(body.paths.map((p) => [...around(p, 1), { ...around(p, 1)[5], id: 'w9' }])) } });
    await choose(page, 'From', 'Delhi'); await choose(page, 'To', 'Mumbai');
    await page.getByRole('button', { name: 'Generate Smart Trip' }).click(); await page.waitForTimeout(100);
    await choose(page, 'To', 'Jaipur');
    await page.waitForSelector('dl'); await page.waitForTimeout(1800);
    check('a change made while loading is planned', Number((await cell(page, 'Distance')).replace(/\D/g, '')) < 400, await cell(page, 'Distance'));
    check('a place mapped twice is offered once', await page.locator('ol ul > li', { hasText: 'Hotel 1' }).count() === 1);
    await page.context().close();
  }

  // Services that are down
  {
    const no = (json) => json({ error: 'x' }, 503);
    const page = await open({ tiles: false, over: { facilities: no, weather: no, detours: no } });
    await plan(page); await settled(page); await page.waitForTimeout(800);
    check('no tiles: the page says so and the itinerary stays', await page.getByText(/map picture is not loading/).count() === 1 && await page.locator('ol > li').count() >= 3);
    check('no places: a plain sentence', await page.getByText(/Nearby places are not available/).count() === 1);
    check('no weather: a plain sentence, no numbers', await page.getByText(/Weather is not available/).count() === 1 && !/\d°/.test(await page.locator('main').innerText()));
    check('still no errors', page.problems.length === 0, page.problems.join(' | '));
    await page.context().close();
  }
  {
    const page = await open({ over: { route: (json) => json({ error: 'No road connects these places' }, 422) } });
    await choose(page, 'From', 'Delhi'); await choose(page, 'To', 'Jaipur'); await page.getByRole('button', { name: 'Generate Smart Trip' }).click();
    await page.getByText('No road connects these places').waitFor();
    check('no road: said plainly, and no line is invented', await page.locator('.leaflet-container').count() === 0);
    await page.context().close();
  }
  {
    const page = await open({ over: { facilities: (json, body) => json(body.paths.map(() => [])), weather: (json, body) => json(body.spots.map(() => null)) } });
    await plan(page); await settled(page);
    check('an empty stretch says so', await page.getByText(/No listed places close to the road/).count() === 1);
    check('beyond the forecast nothing is invented', await page.getByText(/forecast does not reach/).count() === 1);
    await page.context().close();
  }
  {
    const page = await open({ over: { noGps: true } });
    await page.getByRole('button', { name: 'Use Current Location' }).click();
    await page.getByRole('alert').waitFor();
    check('a refused location is explained', /Type a place/.test(await page.getByRole('alert').innerText()));
    await page.context().close();
  }

  // Phone, driver
  {
    const page = await open({ viewport: { width: 390, height: 844 }, role: 'DRIVER' });
    await plan(page); await page.waitForTimeout(1500);
    check('phone: nothing spills sideways', await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; }) <= 0);
    check('phone: the result is brought into view', await page.locator('dl').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; }));
    await shot(page, 'phone');
    await page.locator('ol').scrollIntoViewIfNeeded(); await shot(page, 'phone-list');
    await page.locator('ol ul > li').first().getByRole('button', { name: 'View on Map' }).click(); await page.waitForTimeout(1200);
    check('phone: the map comes back into view', await page.locator('.leaflet-container').evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom > 100 && r.top < innerHeight; }));
    check('phone: no errors', page.problems.length === 0, page.problems.join(' | '));
    await page.context().close();
  }
  // Every language: nothing left in English, nothing spilling over
  for (const lang of ['hi', 'pa', 'bn', 'mr', 'ta', 'te']) {
    const page = await open({ viewport: { width: 390, height: 844 } });
    await page.evaluate((l) => localStorage.setItem('lang', l), lang);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[role=combobox]');
    for (const [i, city] of ['Delhi', 'Jaipur'].entries()) { await page.locator('input[role=combobox]').nth(i).fill(city); await page.locator('[role=option]').first().click(); }
    await page.locator('form button[type=submit]').first().click(); await page.waitForSelector('.leaflet-container'); await settled(page);
    await page.locator('ol ul > li').first().locator('button').first().click(); await settled(page);
    const r = await page.evaluate(() => ({ miss: [...window.__untranslated], over: (() => { const m = document.querySelector('main'); return m.scrollWidth - m.clientWidth; })() }));
    check(`${lang}: everything is translated and fits`, r.miss.length === 0 && r.over <= 0, JSON.stringify(r));
    await shot(page, `lang-${lang}`);
    await page.context().close();
  }
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed');
  process.exit(failed ? 1 : 0);
})();
