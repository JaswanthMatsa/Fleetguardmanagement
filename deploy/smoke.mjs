/**
 * Checks a running deployment from the outside.
 *   API=https://x.onrender.com WEB=https://x.pages.dev EMAIL=... PASSWORD=... node deploy/smoke.mjs
 * WEB, EMAIL and PASSWORD are optional. Without a sign-in it looks around as a guest. It changes nothing.
 */
const { API = 'http://localhost:5000', WEB, EMAIL, PASSWORD, COMMIT, WAIT_S = '240', ML_REQUIRED = 'true' } = process.env;
let failed = 0;
const say = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`); };
const skip = (name, why) => console.log(`SKIPPED  ${name}  (${why})`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (path, init = {}) => fetch(API + path, { ...init, signal: AbortSignal.timeout(75_000) });

const t0 = Date.now();
let health;
while (Date.now() - t0 < Number(WAIT_S) * 1000) {
  health = await get('/health').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (health && (!COMMIT || health.commit === COMMIT.slice(0, 7))) break;
  health = null;
  await sleep(5000);
}
say('health', !!health, health ? `${((Date.now() - t0) / 1000).toFixed(1)} s, up ${health.uptimeSeconds} s, ${health.database}, commit ${health.commit ?? '-'}` : COMMIT ? 'new version did not appear' : 'no answer');
if (!health) process.exit(1);

const ready = await get('/ready');
say('database answers', ready.ok);
say('no sign-in, no data', (await get('/api/vehicles')).status === 401);
say('screenshot route is closed', (await get('/api/simulation/demo-state', { method: 'POST' })).status !== 200);
const evil = await get('/health', { headers: { Origin: 'https://evil.example' } });
say('other sites cannot read replies', !evil.headers.get('access-control-allow-origin'));
say('security headers', evil.headers.get('x-content-type-options') === 'nosniff' && !!evil.headers.get('strict-transport-security') && !evil.headers.get('x-powered-by'));
const json = { 'Content-Type': 'application/json' };
say('broken input is refused', (await get('/api/auth/login', { method: 'POST', headers: json, body: '{"email":1}' })).status === 400);
say('wrong password is refused', (await get('/api/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong' }) })).status === 401);

if (WEB) {
  const page = await fetch(WEB);
  say('website opens', page.ok && (await page.text()).includes('<div id="root">'));
  say('a deep link opens after refresh', (await fetch(`${WEB}/tracking`)).ok);
  say('website sends a content policy', !!page.headers.get('content-security-policy'));
  say('website may call the API', (await get('/health', { headers: { Origin: WEB } })).headers.get('access-control-allow-origin') === WEB);
  const allowed = page.headers.get('permissions-policy') ?? '';
  say('website may use its own camera', allowed.includes('camera=(self)') && (page.headers.get('content-security-policy') ?? '').includes("'wasm-unsafe-eval'"));
  for (const [file, size] of [['eye_state.bin', 602628], ['face_landmarker.task', 3758596]]) say(`camera model ${file}`, (await (await fetch(`${WEB}/vision/${file}`)).arrayBuffer()).byteLength === size);
} else skip('website', 'WEB not set');

const guest = await (await get('/api/auth/guest', { method: 'POST' })).json();
say('a visitor may look around', guest.user?.role === 'GUEST');
if (guest.token) {
  const auth = { headers: { ...json, Authorization: `Bearer ${guest.token}` } };
  const drivers = await get('/api/drivers', auth);
  say('a visitor sees drivers, never their email', drivers.ok && !(await drivers.text()).includes('@'));
  say('a visitor cannot see accounts or change a trip', (await get('/api/users', auth)).status === 403 && (await get('/api/simulation/stop', { ...auth, method: 'POST', body: '{}' })).status === 403);
}
say('sign-up refuses a short password', (await get('/api/auth/signup', { method: 'POST', headers: json, body: '{"name":"x","email":"x@example.com","password":"x"}' })).status === 400);

{
  const signedIn = !!(EMAIL && PASSWORD);
  if (!signedIn) skip('manager sign-in', 'EMAIL and PASSWORD not set, so the rest runs as a guest');
  const login = signedIn ? await get('/api/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) }) : { ok: !!guest.token, json: () => guest };
  const { token, user } = await login.json();
  say('session', login.ok, user?.role);
  if (token) {
    const auth = { headers: { ...json, Authorization: `Bearer ${token}` } };
    for (const p of ['vehicles', 'drivers', 'trips', 'safety/events', 'analytics/kpis', 'analytics/trend', 'geofences', 'risk/latest']) say(`GET /api/${p}`, (await get(`/api/${p}`, auth)).ok);
    say('a manager cannot do admin work', user.role !== 'FLEET_MANAGER' || (await get('/api/users/none', { ...auth, method: 'DELETE' })).status === 403);
    const live = await new Promise((done) => {
      const seen = { telemetry: 0, bytes: 0 };
      const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/socket.io/?EIO=4&transport=websocket`);
      const end = setTimeout(() => { ws.close(); done(seen); }, 12_000);
      ws.onmessage = ({ data }) => {
        seen.bytes += data.length;
        if (data[0] === '0') ws.send(`40${JSON.stringify({ token })}`);
        else if (data[0] === '2') ws.send('3');
        else if (data.startsWith('42["telemetry')) seen.telemetry++;
      };
      ws.onerror = () => { clearTimeout(end); done(seen); };
    });
    say('live data arrives', live.telemetry > 0, `${live.telemetry} readings, ${Math.round(live.bytes / 12 / 1024)} KB/s`);
    if (ML_REQUIRED === 'true') {
      let ml; // the Python service starts after the web server
      for (let i = 0; i < 24 && !ml; i++) { const r = await get('/api/ai/status', auth); if (r.ok) ml = await r.json(); else await sleep(5000); }
      say('ML service', !!ml?.model_loaded && !!ml?.maintenance_model_loaded, ml ? `${ml.rag.chunks} passages, ${ml.rag.backend}` : 'offline');
      const vehicles = await (await get('/api/vehicles', auth)).json();
      const d = await (await get(`/api/ai/vehicles/${vehicles[0].id}/diagnostics`, auth)).json();
      say('brake model answers with SHAP', d.maintenance?.available === true && d.maintenance.contributions.length > 0, `score ${d.maintenance?.failure_score?.toExponential?.(2)}`);
      const q = await (await get('/api/ai/copilot', { ...auth, method: 'POST', body: JSON.stringify({ question: 'What does a low air pressure warning mean?' }) })).json();
      say('copilot answers with sources', q.citations?.length > 0, q.generator?.mode);
    }
  }
}
console.log(failed ? `\n${failed} failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
