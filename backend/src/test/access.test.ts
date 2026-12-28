/** Access control, ingest validation and alert dispatch. Uses its own port; no simulator. Its one new account is deleted again. */
import http from 'http';
import { AddressInfo } from 'net';

const received: string[] = [];
const hook = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => { received.push(body); res.end('ok'); });
});

const main = async () => {
  await new Promise<void>((r) => hook.listen(0, r));
  // Set before the app loads its config, and blank real channels so a test never texts anyone.
  Object.assign(process.env, {
    ADAS_EDGE_TOKEN: 'test-edge',
    ALERT_WEBHOOK_URL: `http://127.0.0.1:${(hook.address() as AddressInfo).port}`,
    TWILIO_ACCOUNT_SID: '', SENDGRID_API_KEY: '', NODE_ENV: 'test'
  });
  const jwt = (await import('jsonwebtoken')).default;
  const { ENV } = await import('../config/env');
  const { createApp } = await import('../app');
  const { AlertDispatchService } = await import('../services/alert-dispatch.service');

  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const as = (role: string) => jwt.sign({ id: 'nobody', role }, ENV.JWT_SECRET, { expiresIn: '1m' });
  let failed = 0;
  const check = (name: string, got: unknown, want: unknown) => {
    const ok = got === want;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` (got ${got}, want ${want})`}`);
  };
  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
  const cases: [string, string, string | undefined, number, unknown?][] = [
    ['GET', '/health', undefined, 200],
    ['GET', '/vehicles', undefined, 401],
    ['GET', '/vehicles', 'garbage', 401],
    ['GET', '/vehicles', as('FLEET_MANAGER'), 200],
    ['GET', '/vehicles', as('MAINTENANCE_MANAGER'), 200],
    ['GET', '/vehicles', as('DRIVER'), 403],
    ['GET', '/trips', as('DRIVER'), 200],
    ['GET', '/trips', as('MAINTENANCE_MANAGER'), 403],
    ['GET', '/safety/events', as('DRIVER'), 403],
    ['GET', '/safety/events', 'test-edge', 403],
    ['GET', '/safety/export', as('FLEET_MANAGER'), 200],
    ['GET', '/analytics/kpis', as('FLEET_MANAGER'), 200],
    ['GET', '/safety/report', as('FLEET_MANAGER'), 200],
    ['GET', '/safety/report', as('DRIVER'), 403],
    ['GET', '/trips/none/report', as('DRIVER'), 404],
    ['GET', '/geofences', as('DRIVER'), 403],
    ['POST', '/geofences', as('FLEET_MANAGER'), 400, { name: 'x', polygon: [[1, 1], [2, 2]] }],
    ['DELETE', '/geofences/none', as('FLEET_MANAGER'), 404],
    ['DELETE', '/vehicles/none', as('FLEET_MANAGER'), 403],
    ['DELETE', '/vehicles/none', as('ADMIN'), 404],
    ['DELETE', '/drivers/none', as('FLEET_MANAGER'), 403],
    ['POST', '/simulation/time-scale', as('DRIVER'), 403],
    ['POST', '/auth/register', undefined, 401, { email: 'x@x.x', password: 'x', name: 'x', role: 'ADMIN' }],
    ['POST', '/auth/register', as('FLEET_MANAGER'), 403, { email: 'x@x.x', password: 'x', name: 'x' }],
    ['POST', '/adas/config', as('FLEET_MANAGER'), 403, { ear_threshold: 0.2, closure_warning_sec: 1 }],
    ['POST', '/adas/config', as('ADMIN'), 400, { ear_threshold: 9, closure_warning_sec: 1 }],
    ['GET', '/users', as('DRIVER'), 403],
    ['GET', '/users', as('FLEET_MANAGER'), 200],
    ['POST', '/users', as('FLEET_MANAGER'), 403, { name: 'x', email: 'x@x.xx', role: 'ADMIN' }],
    ['POST', '/users', as('ADMIN'), 400, { name: 'x', email: 'x@x.xx', role: 'DRIVER' }],
    ['DELETE', '/users/none', as('FLEET_MANAGER'), 403],
    ['DELETE', '/users/none', as('ADMIN'), 404],
    ['POST', '/users/none/password', as('FLEET_MANAGER'), 403],
    ['POST', '/auth/refresh', undefined, 401],
    ['POST', '/auth/refresh', as('ADMIN'), 401],
    ['DELETE', '/drivers/none/blinks', as('DRIVER'), 403],
    ['POST', '/drivers/me/fitness', undefined, 401, {}],
    ['POST', '/drivers/me/fitness', as('ADMIN'), 403, {}],
    ['POST', '/drivers/me/fitness', as('DRIVER'), 400, { times: [300], falseStarts: 0 }],
    ['POST', '/drivers/me/fitness', as('DRIVER'), 404, { times: Array(20).fill(300), falseStarts: 0 }],
    ['POST', '/band/ingest', undefined, 401, {}],
    ['POST', '/band/ingest', as('DRIVER'), 403, {}],
    ['POST', '/band/ingest', 'test-edge', 400, { vehicleId: 'none', heartRate: 900 }],
    ['POST', '/band/ingest', 'test-edge', 404, { vehicleId: 'none', heartRate: 70 }],
    ['POST', '/simulation/band', as('DRIVER'), 403, {}],
    ['POST', '/telemetry/ingest', undefined, 401, {}],
    ['POST', '/telemetry/ingest', as('DRIVER'), 403, {}],
    ['POST', '/telemetry/ingest', 'test-edge', 400, { vehicleId: 'none', lat: 200, lng: 77 }],
    ['POST', '/telemetry/ingest', 'test-edge', 404, { vehicleId: 'none', lat: 12, lng: 77 }],
    // Visitors look, members also drive, and neither manages.
    ...['GUEST', 'MEMBER'].flatMap((who): typeof cases => [
      ['GET', '/vehicles', as(who), 200], ['GET', '/drivers', as(who), 200], ['GET', '/trips', as(who), 200], ['GET', '/safety/events', as(who), 200],
      ['GET', '/analytics/kpis', as(who), 200], ['GET', '/geofences', as(who), 200], ['GET', '/simulation/corridors', as(who), 200],
      ['GET', '/users', as(who), 403], ['GET', '/USERS', as(who), 403], ['GET', '/adas/stream', as(who), 403], ['GET', '/ADAS/status', as(who), 403], ['GET', '/notifications/status', as(who), 403],
      ['POST', '/vehicles', as(who), 403, {}], ['PATCH', '/vehicles/none', as(who), 403, {}], ['DELETE', '/vehicles/none', as(who), 403], ['POST', '/drivers', as(who), 403, {}], ['DELETE', '/drivers/none/blinks', as(who), 403],
      ['POST', '/geofences', as(who), 403, {}], ['DELETE', '/geofences/none', as(who), 403], ['PUT', '/settings/alarm', as(who), 403, { level: 'early' }], ['POST', '/simulation/time-scale', as(who), 403, { timeScale: 50 }],
      ['PATCH', '/safety/events/none', as(who), 403, {}], ['POST', '/safety/events', as(who), 403, {}], ['POST', '/telemetry/ingest', as(who), 403, {}], ['POST', '/band/ingest', as(who), 403, {}],
      ['POST', '/trips', as(who), 403, {}], ['POST', '/auth/register', as(who), 403, {}], ['PATCH', '/users/none/role', as(who), 403, { role: 'ADMIN' }], ['POST', '/simulation/ingest-gps', as(who), 403, {}]
    ]),
    ['GET', '/auth/me', as('GUEST'), 200],
    ['POST', '/auth/refresh', as('GUEST'), 200],
    ['POST', '/simulation/start', as('GUEST'), 403, {}],
    ['POST', '/simulation/trigger-scenario', as('GUEST'), 403, {}],
    ['POST', '/simulation/time-scale?/simulation/start', as('MEMBER'), 403, {}],
    ['POST', '/simulation/start', as('MEMBER'), 400, { vehicleId: 'none', originLat: 1, originLng: 1, originName: 'rude words', destLat: 1, destLng: 1, destinationName: 'x' }],
    ['POST', '/simulation/trigger-scenario', as('MEMBER'), 404, { scenario: 'SCENARIO_A' }],
    ['PATCH', '/users/none/role', as('FLEET_MANAGER'), 403, { role: 'ADMIN' }],
    ['PATCH', '/users/none/role', as('ADMIN'), 404, { role: 'FLEET_MANAGER' }],
    ['POST', '/auth/signup', undefined, 400, { email: 'not an email', password: 'long enough', name: 'x' }],
    ['POST', '/auth/signup', undefined, 400, { email: 'x@x.xx', password: 'short', name: 'x' }]
  ];
  for (const [method, path, token, want, body] of cases) {
    const who = !token ? 'anonymous' : token.includes('.') ? (jwt.decode(token) as any).role : token;
    check(`${method} ${path} as ${who} → ${want}`, (await call(method, path, token, body)).status, want);
  }
  const ownTrips = await (await call('GET', '/trips', as('DRIVER'))).json();
  check('unknown driver sees no trips', (ownTrips as unknown[]).length, 0);

  for (const who of ['GUEST', 'MEMBER']) {
    const seen = (await Promise.all(['/drivers', '/vehicles', '/trips', '/safety/events'].map(async (p) => (await call('GET', p, as(who))).text()))).join('');
    check(`${who} sees no email, licence or eye reading`, /"(email|licenseNumber|earValue|closureDuration|assignee)"|@/.test(seen), false);
  }
  const guest = await (await call('POST', '/auth/guest')).json() as any;
  check('a guest gets the GUEST role', (jwt.verify(guest.token, ENV.JWT_SECRET) as any).role, 'GUEST');

  const { prisma } = await import('../lib/prisma');
  const email = `signup-${Date.now()}@test.example`;
  const joined = await call('POST', '/auth/signup', undefined, { email: email.toUpperCase(), password: 'a long password', name: 'New Person', role: 'ADMIN' });
  check('sign-up works', joined.status, 201);
  check('sign-up cannot choose a role', ((await joined.json()) as any).user.role, 'MEMBER');
  check('the same email again', (await call('POST', '/auth/signup', undefined, { email, password: 'a long password', name: 'x' })).status, 409);
  check('the new account signs in', (await call('POST', '/auth/login', undefined, { email, password: 'a long password' })).status, 200);
  const tries = await Promise.all(Array.from({ length: 30 }, () => call('POST', '/auth/signup', undefined, { email, password: 'x', name: 'x' })));
  check('sign-up is limited', tries.some((t) => t.status === 429), true);
  const person = await prisma.user.findUniqueOrThrow({ where: { email } });
  check('managers do not see who signed up', (await (await call('GET', '/users', as('FLEET_MANAGER'))).text()).includes(person.id), false);
  check('the admin does, and can promote', (await call('PATCH', `/users/${person.id}/role`, as('ADMIN'), { role: 'FLEET_MANAGER' })).status, 200);
  await prisma.user.delete({ where: { email } });

  const { WebCameraService } = await import('../services/web-camera.service');
  const r = { vehicleId: 'v', face: true, ear: 0.3, mar: 0.1, stage: 0, closure: 0, blinks: { total: 0, recent: [] } };
  const a = { userId: 'a', socketId: 'sa', practice: true }, b = { userId: 'b', socketId: 'sb', practice: true };
  check('first camera gets the truck', WebCameraService.put('v', a, r, 1000), true);
  check('second camera waits', WebCameraService.put('v', b, r, 2000), false);
  check('old readings are dropped', WebCameraService.get('v', 4000), null);
  check('then the second camera gets it', WebCameraService.put('v', b, r, 4000), true);
  WebCameraService.stop('sb');
  check('stopping frees the truck', WebCameraService.get('v', 4001), null);

  const alert = { vehicleId: 'v1', eventType: 'MICRO_SLEEP', severity: 'CRITICAL' as const, stage: 3, timestamp: 'now' };
  AlertDispatchService.fromAlert({ ...alert, severity: 'WARNING', stage: 2 });
  AlertDispatchService.fromAlert(alert);
  AlertDispatchService.fromAlert(alert);
  await new Promise((r) => setTimeout(r, 300));
  check('stage 3 dispatched once, stage 2 not at all', received.length, 1);

  server.close();
  hook.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
};

main();
