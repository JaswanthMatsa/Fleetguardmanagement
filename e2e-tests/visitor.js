/**
 * A visitor's way in: look around, meet the limits, sign up, and use the camera.
 * The camera part needs a video of a face whose eyes close for 3 seconds or more: FAKE_CAMERA=face.mjpeg
 */
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:5173', API = process.env.API_URL || `${URL}/api`, FACE = process.env.FAKE_CAMERA, SHOTS = process.env.SHOTS;

(async () => {
  let failed = 0;
  const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${info}`}`); };
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', ...(FACE ? [`--use-file-for-fake-video-capture=${FACE}`] : [])] });
  const open = async (permissions = ['camera'], viewport = { width: 1360, height: 900 }) => {
    const page = await (await browser.newContext({ viewport, permissions })).newPage();
    page.setDefaultTimeout(20000);
    page.problems = []; page.sent = [];
    page.on('pageerror', (e) => page.problems.push(e.message));
    page.on('console', (m) => { if (/Content Security Policy|Permissions policy/i.test(m.text())) page.problems.push(m.text()); });
    page.on('websocket', (ws) => ws.on('framesent', (f) => { if (String(f.payload).includes('camera:')) page.sent.push(String(f.payload)); }));
    page.on('request', (r) => { if (r.method() !== 'GET' && !r.url().startsWith(API) && !r.url().includes('/socket.io/')) page.problems.push(`sent something to ${r.url()}`); });
    return page;
  };
  const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/visitor-${name}.png` }); };

  // Look around
  const guest = await open();
  await guest.goto(`${URL}/tracking`);
  await guest.waitForURL('**/welcome');
  check('a new visitor lands on the welcome page', await guest.getByRole('button', { name: 'Explore the app' }).isVisible());
  await guest.waitForTimeout(1500); await shot(guest, 'welcome');
  await guest.getByRole('button', { name: 'Explore the app' }).click();
  await guest.waitForURL('**/tracking');
  check('exploring opens the page that was asked for', true);
  check('the visitor is told this is a made-up fleet', await guest.getByText('This fleet is made up').waitFor().then(() => true));
  for (const [path, heading] of [['/', ''], ['/incidents', 'Incidents'], ['/trips', 'Trips'], ['/check', 'Vehicle check'], ['/vehicles', 'Vehicles'], ['/drivers', 'Drivers'], ['/copilot', ''], ['/simulator', ''], ['/research', '']]) {
    await guest.goto(URL + path);
    await guest.waitForSelector('h1');
    check(`visitor sees ${path}`, new globalThis.URL(guest.url()).pathname === path && (!heading || (await guest.locator('h1').first().textContent()).includes(heading)), guest.url());
  }
  await guest.goto(`${URL}/settings`); await guest.waitForSelector('h1');
  check('settings stay closed to visitors', !guest.url().includes('/settings'));
  await guest.goto(`${URL}/tracking`);
  await guest.waitForSelector('text=km/h');
  const trip = guest.getByRole('button', { name: 'End trip' });
  await trip.click();
  await guest.waitForSelector('dialog >> text=Create a free account to do this');
  check('changing something offers an account', true);
  await shot(guest, 'needs-account');
  await guest.getByRole('button', { name: 'Not now' }).click();
  check('and the trip goes on', await trip.isVisible());

  const cam = async (page) => {
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'Cab camera' }) });
    await card.getByRole('button', { name: 'Turn on camera' }).click();
    await card.getByRole('button', { name: 'Turn off' }).waitFor({ timeout: 60000 });
    return card;
  };
  let card = await cam(guest);
  check('the camera starts without an account', true);
  check('the video plays', await guest.locator('video').evaluate((v) => v.videoWidth > 0 && !v.paused));
  if (FACE) {
    await card.getByText('Attentive').waitFor(); check('an awake face reads as attentive', true); await shot(guest, 'camera');
    await card.getByText('Wake up').waitFor({ timeout: 30000 }); check('closed eyes raise the alarm', true);
    await card.getByText('Asleep').waitFor({ timeout: 10000 }); check('and then the strongest one', true); await shot(guest, 'asleep');
    await card.getByText('Attentive').waitFor({ timeout: 20000 }); check('open eyes end it', true);
    const n = Number((await card.getByText(/^Blinks/).textContent()).replace(/\D/g, ''));
    check('blinks are counted', n >= 2 && n <= 8, `got ${n}`);
  }
  await card.getByRole('button', { name: 'Test drowsiness alert' }).click();
  await card.getByText('Wake up').waitFor(); check('the drowsiness test works', true);
  check('a visitor sends no readings', guest.sent.filter((f) => f.includes('camera:reading')).length === 0);
  await card.getByRole('button', { name: 'Turn off' }).click();
  check('turning off releases the camera', await guest.locator('video').evaluate((v) => v.srcObject === null));
  check('no page or security-policy errors as a visitor', guest.problems.length === 0, guest.problems.join(' | '));

  // A camera that is refused
  const refused = await open([]);
  await refused.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
  await refused.goto(`${URL}/welcome`); await refused.getByRole('button', { name: 'Explore the app' }).click(); await refused.waitForURL((u) => u.pathname === '/');
  await refused.goto(`${URL}/tracking`); await refused.getByRole('button', { name: 'Turn on camera' }).click();
  await refused.getByText('Camera blocked').waitFor(); check('a blocked camera is explained', true);

  // Sign up
  const member = await open(['camera'], { width: 390, height: 844 });
  await member.goto(`${URL}/signup`);
  const email = `e2e-${Date.now()}@test.example`;
  await member.getByLabel('Name').fill('New Person'); await member.getByLabel('Email').fill(email); await member.getByLabel('Password').fill('a long password');
  await shot(member, 'signup');
  await member.locator('form button[type=submit]').click();
  await member.waitForURL((u) => u.pathname === '/');
  check('signing up goes straight in', true);
  await member.setViewportSize({ width: 1360, height: 900 });
  await member.goto(`${URL}/tracking`); await member.waitForSelector('text=km/h');
  check('no visitor banner with an account', !(await member.getByText('This fleet is made up').isVisible()));
  if (await member.getByRole('button', { name: 'End trip' }).isVisible()) { await member.getByRole('button', { name: 'End trip' }).click(); await member.waitForTimeout(1500); }
  await member.getByRole('button', { name: 'New trip' }).click();
  await member.locator('dialog button[type=submit]').click();
  await member.waitForSelector('text=Trip started', { timeout: 40000 }); check('a member can start a trip', true);
  await member.getByRole('button', { name: 'End trip' }).waitFor();
  card = await cam(member);
  await member.waitForTimeout(3000);
  const reading = member.sent.find((f) => f.includes('camera:reading')) ?? '';
  check('eye readings reach the truck', !!reading);
  check('only small numbers are sent, never a picture', member.sent.every((f) => f.length < 600) && !/data:|base64|image/.test(member.sent.join('')), String(Math.max(...member.sent.map((f) => f.length))));
  await card.getByText(/Learning \d+\/60/).waitFor(); check('the server learns this person\'s blinks', true);
  await shot(member, 'member-camera');
  if (FACE) {
    const last = () => member.evaluate(async (api) => (await (await fetch(`${api}/safety/events?limit=1`, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })).json())[0]?.id ?? null, API);
    const before = await last();
    await card.getByText('Asleep').waitFor({ timeout: 30000 }); await member.waitForTimeout(2500);
    check('someone trying the camera is never put on record', (await last()) === before);
  }
  const seen = await member.evaluate(async (api) => { const t = localStorage.getItem('token'); const r = await fetch(`${api}/users`, { headers: { Authorization: `Bearer ${t}` } }); return r.status; }, API);
  check('a member cannot list accounts', seen === 403, seen);
  check('no page or security-policy errors as a member', member.problems.length === 0, member.problems.join(' | '));
  await member.goto(`${URL}/signup`);
  await member.getByLabel('Name').fill('Again'); await member.getByLabel('Email').fill(email); await member.getByLabel('Password').fill('a long password');
  await member.locator('form button[type=submit]').click();
  await member.getByText('This email already has an account').waitFor(); check('the same email twice is explained', true);
  await browser.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
