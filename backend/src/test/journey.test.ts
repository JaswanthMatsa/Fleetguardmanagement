import http from 'http';
import type { AddressInfo } from 'net';
import { ENV } from '../config/env';
import { detours, facilities, Gate, places, plainRests, route, simplify, toFacility, weather, type Point } from '../services/journey.service';

let failed = 0;
const check = (name: string, ok: boolean, info: unknown = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} ${ok ? '' : JSON.stringify(info)}`); };
const fails = async (p: Promise<unknown>) => p.then(() => null, (e) => e);

// Stand-ins for the outside services, answering in their real formats.
const asked: string[] = [];
let down = false, noRoad = false, moved = 0;
const road = Array.from({ length: 300 }, (_, i) => [77 + i * 0.01, 28 - i * 0.005 + (i % 2) * 1e-6]);
const HOUR = 3_600_000, soon = Math.ceil(Date.now() / HOUR) * HOUR + 3 * HOUR;
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', (d) => (body += d)).on('end', () => {
    const url = decodeURIComponent(req.url ?? ''); asked.push(`${url} ${decodeURIComponent(body.replace(/\+/g, ' '))}`);
    const send = (o: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (down) return send({}, 504);
    if (url.startsWith('/api')) return send({ features: [{ geometry: { coordinates: [75.8, 26.9] }, properties: { name: 'Jaipur', state: 'Rajasthan', countrycode: 'IN' } }, { geometry: { coordinates: [75.8, 26.9] }, properties: { name: 'Jaipur', state: 'Rajasthan', countrycode: 'IN' } }, { geometry: { coordinates: [70, 30] }, properties: { name: 'Elsewhere', countrycode: 'PK' } }] });
    if (url.startsWith('/route')) return noRoad ? send({ code: 'NoRoute' }, 400) : send({ waypoints: [{ distance: 12 }, { distance: moved }], routes: [{ geometry: { coordinates: road }, legs: [{ distance: 100_000, duration: 5400 }, { distance: 150_000, duration: 9000 }] }] });
    if (url.startsWith('/table')) return send({ durations: [[0, 600, 300, null], [600, 0, 1, 1], [300, 660, 0, 1], [1, 1, 1, 0]] });
    if (url.startsWith('/overpass')) return send({ elements: [
      { type: 'group', id: 1, tags: { n: '0' } }, { type: 'node', id: 1, lat: 28, lon: 77, tags: { amenity: 'restaurant', name: 'Old Rao Dhaba', toilets: 'yes', opening_hours: '24/7' } }, { type: 'node', id: 2, lat: 28, lon: 77, tags: { amenity: 'restaurant' } },
      { type: 'group', id: 2, tags: { n: '1' } }, { type: 'way', id: 3, center: { lat: 27, lon: 76 }, tags: { tourism: 'hotel', name: 'Highway Inn' } }] });
    if (url.startsWith('/v1/forecast')) { const time = Array.from({ length: 48 }, (_, i) => soon / 1000 + (i - 4) * 3600), n = (v: number) => time.map(() => v); return send(url.includes(',') && /latitude=[\d.]+,/.test(url) ? [28, 41].map((t) => ({ hourly: { time, temperature_2m: n(t), precipitation_probability: n(70), precipitation: n(1), weather_code: n(61), visibility: n(4000), wind_speed_10m: n(12), is_day: n(1) } })) : { hourly: { time, temperature_2m: n(28), weather_code: n(0) } }); }
    return send({}, 404);
  });
});
server.listen(0, async () => {
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(ENV, { PHOTON_URL: base, OSRM_BASE_URL: base, OVERPASS_URL: `${base}/overpass`, WEATHER_URL: base, ORS_API_KEY: '' });
  const count = (s: string) => asked.filter((x) => x.startsWith(s)).length;

  const found = await places('jaipur');
  check('suggests places in India, each once', found.length === 1 && found[0].name === 'Jaipur' && found[0].detail === 'Rajasthan', found);
  await Promise.all([places('delhi'), places('Delhi'), places('delhi')]);
  check('the same question at the same time is asked once', count('/api') === 2, count('/api'));

  const pts: Point[] = [[28, 77], [27.5, 78], [26.5, 80]];
  const r = await route(pts);
  check('adds up the legs', Math.round(r.km) === 250 && Math.round(r.min) === 240 && r.legs.length === 2, r.legs);
  check('keeps the ends of the road and drops points nobody can see', r.line.length < 20 && r.line[0][1] === 77 && r.line[r.line.length - 1][1] === 79.99, r.line.length);
  await route(pts);
  check('remembers a route', count('/route') === 1);
  const bend: Point[] = [[0, 0], [0, 0.5], [0.5, 0.5]];
  check('a real corner survives', simplify(bend, 50).length === 3);

  const f = await facilities([[[28, 77], [27.9, 77.1]], [[27, 76], [26.9, 76.1]]]);
  check('sorts facilities by break, in one request', f[0].length === 1 && f[0][0].kind === 'dhaba' && f[1][0].name === 'Highway Inn' && count('/overpass') === 1, f);
  check('says only what the map says', JSON.stringify(f[0][0].has) === '["Washroom"]' && f[0][0].hours === '24/7' && f[1][0].hours === null && f[1][0].has.length === 0, f);
  check('asks about roads, never about people', !/sleep|driver|name=/i.test(asked.find((x) => x.startsWith('/overpass'))!));
  check('closed to the public is left out', toFacility({ type: 'node', id: 1, lat: 1, lon: 1, tags: { amenity: 'toilets', access: 'private' } }) === null);

  const extra = await detours([28, 77], [27, 78], [[27.5, 77.5], [27.4, 77.6]]);
  check('extra time is there and back against straight on', extra[0] === 6 && extra[1] === null, extra);

  const sky = await weather([{ lat: 28, lng: 77, at: soon }, { lat: 26.9, lng: 75.8, at: soon + HOUR }, { lat: 26.9, lng: 75.8, at: soon + 30 * 24 * HOUR }]);
  check('weather for each place at its own hour', sky[0]?.temp === 28 && sky[1]?.temp === 41 && sky[1]?.rainChance === 70, sky);
  check('no forecast is made up beyond the range', sky[2] === null);

  noRoad = true;
  const none = await fails(route([[8, 77], [11, 92]]));
  check('no road is said plainly, not drawn', none?.status === 422, none);
  noRoad = false; moved = 480_000;
  const island = await fails(route([[11.66, 92.74], [13.08, 80.27]]));
  check('an island is not moved to the mainland', island?.status === 422, island);
  moved = 0;
  noRoad = false; down = true;
  const gone = await fails(route([[20, 77], [21, 78]]));
  check('routing down: an error, never a straight line', gone?.status === 503, gone);
  check('facilities down: an error the page can show', (await fails(facilities([[[20, 77], [21, 78]]])))?.status === 503);

  const gate = new Gate(0, () => 2);
  await gate.run(async () => 1); await gate.run(async () => 1);
  check('stops at its ceiling for the day', (await fails(gate.run(async () => 1)))?.status === 503);

  const plain = plainRests({ departHour: 9, slept: 5, driven: 2, driveMin: 300, stops: [{ at: 100, rest: 40 }] });
  check('without the simulation: the two-hour rule, around chosen stops', plain.breaks[0].stop === 0 && plain.breaks.length === 2 && plain.reasons[0] === 'sleep', plain);
  server.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
});
