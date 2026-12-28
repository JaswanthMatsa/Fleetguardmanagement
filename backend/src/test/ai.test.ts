/** AI routes against a stand-in ML service: grounding context, privacy, outages, and that alerts never wait. Needs a seeded, disposable database. */
import http from 'http';
import { AddressInfo } from 'net';

let mode: 'ok' | 'slow' | 'down' = 'ok';
const asked: any[] = [];
const ml = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (mode === 'down') return void req.socket.destroy();
    const send = (o: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.url === '/predict') return void setTimeout(() => send({ source: 'model', risk_probability: 0.42, risk_score_pct: 42, risk_level: 'MODERATE', recommended_action: 'x', feature_contributions: [], explanation: { base_value: -1 } }), mode === 'slow' ? 1500 : 0);
    if (req.url === '/copilot') { asked.push(JSON.parse(body)); return send({ answer: { summary: 'Ok [1]', root_cause: '', actions: ['Check [1]'], risk_alert: '' }, citations: [{ n: 1, title: 'T', section: 'S', provenance: 'P' }], generator: { mode: 'template' }, retrieval: {} }); }
    if (req.url?.startsWith('/maintenance')) return send({ available: false, reason: 'not trained' });
    send({ status: 'online' });
  });
});

const main = async () => {
  await new Promise<void>((r) => ml.listen(0, r));
  Object.assign(process.env, { NODE_ENV: 'test', ML_SERVICE_URL: `http://127.0.0.1:${(ml.address() as AddressInfo).port}`, FRONTEND_URL: 'https://fleet.pages.dev/, https://*.fleet.pages.dev', FLEET_TIMEZONE: 'Asia/Kolkata' });
  const { createApp } = await import('../app');
  const { prisma } = await import('../lib/prisma');
  const { signToken } = await import('../middleware/auth.middleware');
  const { InterventionEngine } = await import('../services/intervention.engine');
  const { ForecastEngine } = await import('../services/forecast.engine');
  const { formulaRisk } = await import('../services/ml.client');
  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let failed = 0;
  const check = (name: string, ok: boolean, info: unknown = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : JSON.stringify(info)}`); };
  const token = (role: string, id = role) => signToken({ id, email: '', name: '', role });
  const call = (path: string, t?: string, body?: unknown, headers = {}) =>
    fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const staff = token('FLEET_MANAGER');

  check('health is public on both paths', (await call('/health')).status === 200 && (await call('/api/health')).status === 200);
  const cors = async (o: string) => (await call('/health', undefined, undefined, { Origin: o })).headers.get('access-control-allow-origin');
  check('CORS: site and previews, nobody else', (await cors('https://fleet.pages.dev')) !== null && (await cors('https://a1b2.fleet.pages.dev')) !== null && (await cors('https://evil.dev')) === null && (await cors('https://a.b.fleet.pages.dev.evil.dev')) === null);
  check('drivers and strangers cannot use the copilot', (await call('/api/ai/status')).status === 401 && (await call('/api/ai/status', token('DRIVER'))).status === 403);

  const v = (await prisma.vehicle.findFirst({ include: { driver: { include: { user: true } } }, where: { driverId: { not: null } } }))!;
  const driver = v.driver!.user.name.replace(/\s*\(.*/, '');
  const ev = await prisma.driverSafetyEvent.create({ data: { vehicleId: v.id, driverId: v.driverId, eventType: 'DRIVER_DROWSINESS', severity: 'WARNING', stage: 2, notes: `${driver} said they slept badly` } });
  mode = 'slow';
  let t = Date.now();
  const first = await InterventionEngine.processSafetyCycle(v.id, v.driverId!, 0.12, 0.15, 1, 0.03, 3, 95);
  check('an alert does not wait for a slow ML service', Date.now() - t < 700 && first.cognitiveHeadroom.recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY', Date.now() - t);
  check('until the model answers, the formula is used and labelled', first.mlRisk.source === 'formula' && first.mlRisk.riskLevel !== 'LOW');
  await new Promise((r) => setTimeout(r, 1700));
  const second = await InterventionEngine.processSafetyCycle(v.id, v.driverId!, 0.12, 0.15, 1, 0.03, 3, 95);
  check('then the model score is used', second.mlRisk.source === 'model' && second.mlRisk.riskScorePct === 42);
  mode = 'ok';

  const spy = ForecastEngine.updateAndForecast;
  let cycles = 0;
  (ForecastEngine as any).updateAndForecast = (...a: any[]) => { cycles++; return (spy as any).apply(ForecastEngine, a); };
  const latest: any = await (await call(`/api/risk/latest?vehicleId=${v.plateNumber}`, staff)).json();
  (ForecastEngine as any).updateAndForecast = spy;
  check('reading risk adds nothing to the forecast', cycles === 0 && latest[0]?.vehicleId === v.id, { cycles, latest });

  const ans: any = await (await call('/api/ai/copilot', staff, { question: `Why would ${v.plateNumber} lose brake pressure?` })).json();
  const sent = asked[asked.length - 1];
  check('a plate in the question picks the vehicle', ans.vehicle === v.plateNumber && sent.focus === v.plateNumber && sent.context.length > 1);
  const text = JSON.stringify(sent);
  check('no personal data leaves for the LLM', !driver.split(' ').some((n) => text.includes(n)) && !text.includes('@') && text.includes('the driver said they slept badly'), text.slice(0, 900));
  check('bad input is refused', (await call('/api/ai/copilot', staff, { question: 'x' })).status === 400 && (await call('/api/ai/copilot', staff, { question: 'hello there', vehicleId: 'nope' })).status === 404);
  check('bad stage filter is a 400, odd limit is fine', (await call('/api/safety/events?stage=abc', staff)).status === 400 && (await call('/api/safety/events?limit=abc', staff)).status === 200);
  const pdf = await call(`/api/ai/vehicles/${v.plateNumber}/report`, staff);
  check('diagnostic PDF', pdf.status === 200 && Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString() === '%PDF-');

  const { detectLang, intentOf } = await import('../services/buddy.service');
  const langs: [string, string][] = [['gaadi ka haal kya hai', 'hi'], ['सब ठीक है?', 'hi'], ['kaun sa driver thaka hai', 'hi'], ['How is my fleet?', 'en'], ['What do I do about the main brake?', 'en'], ['Is the truck so hot?', 'en']];
  check('Hindi, Hinglish and English are told apart', langs.every(([q, l]) => detectLang(q) === l), langs.map(([q]) => detectLang(q)));
  const intents: [string, string | null][] = [['How is my fleet?', 'status'], ['meri gaadiyon ka haal batao', 'status'], ['सब ठीक है क्या?', 'status'], ['Which vehicle needs attention first?', 'attention'], ['सबसे पहले किस गाड़ी पर ध्यान दूँ?', 'attention'], ['How many open incidents are there?', 'alerts'], ['aaj kitne alert aaye', 'alerts'], ['कौन सा ड्राइवर थका है?', 'tired'], ['Koi driver so raha hai? neend mein kaun hai', 'tired'], ['कोई सलाह दो', 'advice'],
    ['How do I find an air leak?', null], ['What should I do first after a fatigue alert?', null], ['टायर फट जाए तो क्या करें?', null], ['Will coffee keep a driver awake?', null], ['Has a driver fallen asleep on a night run before?', null]];
  check('fleet questions go to live data, others to the guides', intents.every(([q, i]) => intentOf(q) === i), intents.filter(([q, i]) => intentOf(q) !== i).map(([q]) => [q, intentOf(q)]));
  const before = asked.length;
  const hi: any = await (await call('/api/ai/copilot', staff, { question: 'meri gaadiyon ka haal kya hai?' })).json();
  const en: any = await (await call('/api/ai/copilot', staff, { question: 'How is my fleet?' })).json();
  check('live answers in the language of the question, without the ML service', asked.length === before && hi.lang === 'hi' && /[\u0900-\u097F]/.test(hi.answer.summary) && en.lang === 'en' && /incident/.test(en.answer.summary) && hi.generator.mode === 'live', { hi, en });
  const set = (level: string, t: string) => fetch(`${base}/api/settings/alarm`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }, body: JSON.stringify({ level }) });
  check('alarm budget: saved, checked, staff only', (await set('quiet', staff)).status === 200 && (await set('loud', staff)).status === 400 && (await set('early', token('DRIVER'))).status === 403 && ((await (await call('/api/settings/alarm', staff)).json()) as any).level === 'quiet');

  const codes = await Promise.all(Array.from({ length: 24 }, () => call('/api/ai/copilot', token('ADMIN', 'busy'), { question: 'hello there' }).then((r) => r.status)));
  check('one user cannot use up the free LLM quota', codes.filter((c) => c === 429).length === 4, codes);
  const tries = await Promise.all(Array.from({ length: 12 }, () => call('/api/auth/login', undefined, { email: 'a@b.c', password: 'x' }).then((r) => r.status)));
  check('password guessing is slowed', tries.filter((c) => c === 429).length === 2, tries);

  mode = 'down';
  check('ML offline: clear 503', (await call('/api/ai/status', staff)).status === 503 && (await call('/api/ai/copilot', staff, { question: 'hello there' })).status === 503);
  const sim: any = await (await call('/api/simulation/run', staff, { speed: 95, ear: 0.12, mar: 0.15, steerRate: 1, latAccel: 0.03, sessionHours: 4.5 })).json();
  check('simulator still scores without ML', sim.mlSource === 'heuristic_fallback' && sim.riskScore > 50, sim);
  const x = { speed: 95, ear: 0.12, mar: 0.15, steer_rate: 1, lat_accel: 0.03, session_hours: 4.5, engine_temp: 90, hour_of_day: 14, cumulative_strain: 2 };
  check('formula matches the Python one', Math.abs(formulaRisk(x).riskProbability - 0.7256) < 0.001, formulaRisk(x).riskProbability);
  check('clock follows the fleet', new Date('2026-01-01T20:00:00Z').getHours() === 1);

  await prisma.driverSafetyEvent.delete({ where: { id: ev.id } });
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
};
main().catch((e) => { console.error(e); process.exit(1); });
