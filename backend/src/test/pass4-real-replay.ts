/** Replay feature CSVs through the production TypeScript safety engines.
 * Run only with DATABASE_URL pointing at an isolated Pass 4 SQLite file.
 * No image or video data is read or written by this program.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { MacroFatigueService } from '../services/macro-fatigue.service';
import { ForecastEngine } from '../services/forecast.engine';
import { InterventionEngine } from '../services/intervention.engine';

type Row = Record<string, string>;

function csvRecords(file: string): Row[] {
  const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const parse = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"' && quoted && line[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = !quoted;
      else if (c === ',' && !quoted) { cells.push(cell); cell = ''; }
      else cell += c;
    }
    cells.push(cell);
    return cells;
  };
  const headers = parse(lines[0]);
  return lines.slice(1).map(line => Object.fromEntries(parse(line).map((v, i) => [headers[i], v])));
}

const arg = (name: string, fallback?: string): string => {
  const i = process.argv.indexOf(name);
  const value = i >= 0 ? process.argv[i + 1] : fallback;
  if (!value) throw new Error(`Missing required argument ${name}`);
  return value;
};

async function main() {
  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl.startsWith('file:') || !/(pass4|replay)/i.test(dbUrl)) {
    throw new Error('Refusing replay: DATABASE_URL must be an isolated SQLite URL containing "pass4" or "replay".');
  }
  const csvDir = path.resolve(arg('--csv_dir'));
  const outDir = path.resolve(arg('--out_dir'));
  fs.mkdirSync(outDir, { recursive: true });
  const files = fs.readdirSync(csvDir).filter(f => f.toLowerCase().endsWith('.csv')).sort();
  for (const file of files) {
    const vehicleId = randomUUID();
    const timeline: Record<string, unknown>[] = [];
    const rows = csvRecords(path.join(csvDir, file));
    let eyesClosedSinceMs: number | null = null;
    MacroFatigueService.resetMacro(vehicleId);
    ForecastEngine.resetForecast(vehicleId);
    for (const row of rows) {
      const n = (key: string, fallback = 0) => Number.isFinite(Number(row[key])) ? Number(row[key]) : fallback;
      const faceValid = n('faceValid') === 1 && n('quality') >= 0.1;
      const ear = faceValid ? n('ear', 0.3) : 0.3;
      const mar = faceValid ? n('mar', 0.15) : 0.15;
      const ts = n('timestampMs');
      if (faceValid && ear < 0.22) eyesClosedSinceMs ??= ts;
      else eyesClosedSinceMs = null;
      const closedSec = eyesClosedSinceMs === null ? 0 : Math.max(0, (ts - eyesClosedSinceMs) / 1000);
      const rawStage = closedSec >= 2.5 ? 3 : closedSec >= 1.5 ? 2 : closedSec >= 0.5 ? 1 : 0;
      const assessment = await InterventionEngine.processSafetyCycle(
        vehicleId,
        undefined,
        ear,
        mar,
        0,
        0,
        rawStage,
        80,
        undefined,
        ts,
        true,
        faceValid,
      );
      const state = assessment.cognitiveHeadroom;
      const chI = state.cognitiveHeadroomIndex;
      const stage1Active = assessment.cognitiveHeadroom.macroState === 'ADVISORY_ACTIVE';
      const forecastActive = state.forecast_active ?? false;
      timeline.push({
        source: 'REAL_REPLAY', videoId: path.parse(file).name, ts_ms: ts,
        faceValid, quality: n('quality'), ear: n('ear'), mar: n('mar'), pitch: n('pitch'), yaw: n('yaw'),
        ch_i: chI,
        reactive_alert: chI <= 0.30,
        reactive_path_a_threshold_crossed: chI <= 0.30,
        mfi: state.macroMfi ?? 0,
        forecast_active: forecastActive,
        forecast_alert: forecastActive,
        stage1_coupled: forecastActive && stage1Active,
        macro_state: assessment.cognitiveHeadroom.macroState ?? 'INACTIVE',
        forecast_confidence: state.forecast_confidence ?? 0,
        predicted_seconds_to_critical: state.predicted_seconds_to_critical ?? null,
        forecast_tier: state.forecast_tier ?? 'NONE',
        recommended_intervention: state.recommendedIntervention,
        ...Object.fromEntries(Object.entries(row).filter(([k]) => k.startsWith('label_'))),
      });
    }
    const dest = path.join(outDir, `${path.parse(file).name}_timeline.json`);
    fs.writeFileSync(dest, JSON.stringify(timeline, null, 2));
    console.log(`${file}: ${timeline.length} rows -> ${dest}`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
