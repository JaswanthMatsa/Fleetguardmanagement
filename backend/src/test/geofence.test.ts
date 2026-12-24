/** Geometry and enter/leave rules. No server or database needed. */
import { GeofenceService, inPolygon, metersFromRoute, Point } from '../services/geofence.service';

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

const L: Point[] = [[0, 0], [0, 10], [5, 10], [5, 5], [10, 5], [10, 0]]; // concave
check('inside lower arm', inPolygon([2, 8], L));
check('inside upper arm', inPolygon([8, 2], L));
check('notch is outside', !inPolygon([8, 8], L));
check('far away is outside', !inPolygon([20, 20], L));

const zones = [{ id: 'z', name: 'Z', polygon: L }];
check('first sighting inside is silent', GeofenceService.entered('a', [2, 2], zones).length === 0);
check('staying inside is silent', GeofenceService.entered('a', [2, 3], zones).length === 0);
check('leaving is silent', GeofenceService.entered('a', [20, 2], zones).length === 0);
check('re-entering fires', GeofenceService.entered('a', [2, 2], zones).length === 1);
check('new zone around a known vehicle fires', GeofenceService.entered('a', [2, 2], [...zones, { id: 'y', name: 'Y', polygon: L }]).length === 1);

const route: Point[] = Array.from({ length: 200 }, (_, i) => [12 + i * 0.001, 77]);
check('distance to route', Math.abs(metersFromRoute([12.1, 77.01], route) - 1088) < 15);
check('on route is silent', !GeofenceService.leftRoute('b', [12.1, 77], route));
check('leaving fires once', GeofenceService.leftRoute('b', [12.1, 77.02], route) && !GeofenceService.leftRoute('b', [12.1, 77.03], route));
check('800 m away does not reset', !GeofenceService.leftRoute('b', [12.1, 77.0073], route) && !GeofenceService.leftRoute('b', [12.1, 77.02], route));
check('fires again after returning', !GeofenceService.leftRoute('b', [12.1, 77], route) && GeofenceService.leftRoute('b', [12.1, 77.02], route));

console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
