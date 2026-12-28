import { BlinkService as B, NEED } from '../services/blink.service';
let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
let now = 1_000_000, total = 500;
const blink = (id: string, n: number, ms: number, spread = 40) => { let s = null; for (let i = 0; i < n; i++) s = B.update(id, { total: ++total, recent: [9999, ms + (i % 2 ? spread : -spread)] }, (now += 3000)); return s!; };
const fresh = (id: string) => { B.seed(id, { n: 0, mean: 0, m2: 0 }); return B.update(id, { total, recent: [900, 900] }, now)!; };

check('no driver or no camera: nothing', B.update(undefined, { total: 1, recent: [] }) === null && B.update('a', undefined) === null);
check("someone else's earlier blinks are not learned", fresh('a').learned === 0);
check('learning takes its time', blink('a', NEED - 1, 180).state === 'learning');
check('then knows the usual', Math.abs(blink('a', 1, 180).usualMs! - 180) <= 2);
check('same blinks: usual', blink('a', 40, 180).state === 'usual');
check('a few long blinks are not enough', blink('a', 3, 260).state === 'usual');
check('steadily longer blinks: slow', blink('a', 30, 230).state === 'slow');
check('back to usual', blink('a', 30, 185).state === 'usual');
now += 6 * 60_000;
check('an old window is forgotten', blink('a', 1, 400).ms === null);
total = 0;
check('camera restart does not break it', B.update('a', { total: 0, recent: [] }, now)!.state === 'usual');
fresh('t'); B.checked('t', true);
check('never learns from a tired driver', blink('t', 30, 300).learned === 0);
// The promise itself, on simulated alert drivers: independent blinks, so far easier than real life. It checks the wiring, not the science.
import config from '../config/alarm-budget.json';
let warnings = 0, blocks = 0;
for (let d = 0; d < 40; d++) {
  const id = `alert-${d}`;
  B.seed(id, { n: NEED, mean: 180, m2: 1600 * (NEED - 1) });
  total = 0; B.update(id, { total: 0, recent: [] }, now);
  let was = false;
  for (let i = 0; i < 1030; i++) {
    const s = B.update(id, { total: ++total, recent: [180 + (Math.random() + Math.random() + Math.random() - 1.5) * 80] }, (now += 3000))!;
    if (s.state === 'slow' && !was) warnings++;
    was = s.state === 'slow';
  }
  blocks += 50;
}
check('alert drivers stay inside the budget', warnings / blocks <= config.levels.balanced.budget);
B.seed('w', { n: NEED, mean: 180, m2: 1600 * (NEED - 1) }); total = 0; B.update('w', { total: 0, recent: [] }, now);
check('closeness grows before the warning', blink('w', 32, 200).closeness > 0.4 && blink('w', 1, 200).state === 'usual');
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
