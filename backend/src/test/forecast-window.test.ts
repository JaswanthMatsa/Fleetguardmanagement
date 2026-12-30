/** The two-minute window the forecast is built from: bucketing, the driver's own baseline, and never blocking. */
import { FatigueForecastService, Sample } from '../services/fatigue-forecast.service';

let failed = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` (got ${JSON.stringify(got)}, want ${JSON.stringify(want)})`}`);
};
const sample = (over: Partial<Sample> = {}): Sample => ({ ear: 0.3, mar: 0.14, blinkMs: 180, blinkRate: 15, perclos: 0.05, steerRate: 2, speed: 80, rpm: 1500, engineTemp: 88, faceValid: true, ...over });
const lanes = () => (FatigueForecastService as unknown as { lanes: Map<string, { seconds: unknown[]; baseline?: unknown; driverId?: string }> }).lanes;

const feed = (vehicle: string, seconds: number, at = 0, over: (i: number) => Partial<Sample> = () => ({})) => {
  for (let i = 0; i < seconds; i++) for (let tick = 0; tick < 10; tick++) FatigueForecastService.add(vehicle, sample(over(i)), (at + i) * 1000 + tick * 100);
  FatigueForecastService.add(vehicle, sample(over(seconds)), (at + seconds) * 1000); // closes the last second
};

// Ten ticks a second become one row, and only the last two minutes are kept.
feed('v1', 30);
check('one row per second', lanes().get('v1')!.seconds.length, 30);
feed('v1', 400, 100);
check('the window never grows past two minutes', lanes().get('v1')!.seconds.length, 120);

// Nothing is sent until there is a full window, and the call never waits for an answer.
FatigueForecastService.forget('v2');
feed('v2', 50);
check('no forecast from half a window', FatigueForecastService.live('v2', 1), null);
const started = Date.now();
FatigueForecastService.live('v1', 1);
check('asking never blocks the safety loop', Date.now() - started < 50, true);

// A driver's own usual needs half an hour of their driving.
FatigueForecastService.forget('v3');
FatigueForecastService.reset('v3', 'driver-a');
feed('v3', 600);
check('no baseline after ten minutes', lanes().get('v3')!.baseline, undefined);
feed('v3', 1300, 700);
FatigueForecastService.live('v3', 1);
const base = lanes().get('v3')!.baseline as { middle: Record<string, number>; spread: Record<string, number> } | undefined;
check('a baseline after half an hour', !!base, true);
check('the baseline holds every channel', Object.keys(base?.middle ?? {}).length, 12);
check('a steady 0.3 gives a middle of 0.3', Math.round((base?.middle.ear ?? 0) * 100) / 100, 0.3);
check('and a spread that is never zero', (base?.spread.ear ?? 0) > 0, true);

// A new driver in the same cab starts again: the old window says nothing about the new person.
FatigueForecastService.reset('v3', 'driver-b');
check('a new driver clears the window', lanes().get('v3')!.seconds.length, 0);
check('and their baseline', lanes().get('v3')!.baseline, undefined);
FatigueForecastService.reset('v3', 'driver-b');
check('the same driver again keeps it', lanes().get('v3')!.driverId, 'driver-b');

// A camera that sees nothing must say so, not report a made-up face.
FatigueForecastService.forget('v4');
feed('v4', 5, 0, () => ({ faceValid: false }));
const row = (lanes().get('v4')!.seconds[0] ?? {}) as Record<string, number | null>;
check('a blind camera reports nothing for the face', [row.ear, row.mar, row.perclos], [null, null, null]);
check('but the engine readings still arrive', row.rpm, 1500);

console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
