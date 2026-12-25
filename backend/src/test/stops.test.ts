import http from 'http';
import type { AddressInfo } from 'net';
import { ENV } from '../config/env';
import { findStop, kmAlong, nearestIndex, pick } from '../services/safe-stop.service';
let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
// Due north from near Hyderabad, a point every ~1.1 km.
const route = Array.from({ length: 400 }, (_, i) => [17.4 + i * 0.01, 78.5] as [number, number]);
let status = 200, asked = '';
const el = (lat: number, lon: number, tags: object) => ({ type: 'node', lat, lon, tags });
const server = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d)).on('end', () => {
    asked = decodeURIComponent(b);
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ elements: [
      el(17.3, 78.5, { amenity: 'fuel', name: 'Behind' }), el(17.404, 78.5, { amenity: 'fuel', name: 'Too close' }),
      el(17.6, 78.512, { amenity: 'fuel', name: 'Off the road' }), { type: 'way', center: { lat: 17.7, lon: 78.503 }, tags: { highway: 'rest_area', name: 'Plaza' } },
      el(17.8, 78.5, { amenity: 'fuel', name: 'Further' }) ] }));
  });
});
server.listen(0, async () => {
  ENV.OVERPASS_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const s = await findStop(route, 0);
  check('picks the first real stop ahead', s?.name === 'Plaza' && s.kind === 'REST');
  check('distance follows the road', Math.abs(kmAlong(route, 0, s!.index) - 33.4) < 0.5);
  check('asks only about places, never the vehicle', /around:1300/.test(asked) && !/vehicle|driver|plate/i.test(asked));
  check('after that stop, picks the next', (await findStop(route, s!.index))?.name === 'Further');
  status = 504;
  const to = [[17.385, 78.4867], [17.9689, 79.5941]].flatMap(([a, b], i, all) => i ? Array.from({ length: 200 }, (_, k) => [all[0][0] + (a - all[0][0]) * k / 199, all[0][1] + (b - all[0][1]) * k / 199] as [number, number]) : []);
  const town = await findStop(to, 0);
  check(`map service down: next town (${town?.name})`, town?.kind === 'TOWN');
  check('nothing ahead: no suggestion', pick([], route, 0, 50, 800) === null);
  check('finds the truck on its route', nearestIndex([17.9, 78.51], route) === 50);
  server.close();
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
});
