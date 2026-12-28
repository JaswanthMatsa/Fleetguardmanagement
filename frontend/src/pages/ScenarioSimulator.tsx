import { useCallback, useEffect, useState } from 'react';
import api, { errorText } from '../services/api';
import type { Factor, Headroom } from '../lib/live';
import { HeadroomCard, RiskCard } from '../components/Safety';
import { t } from '../lib/i18n';
import { Card, Page, Segmented, Slider, Stat, useToast } from '../components/ui';

const PRESETS = {
  Normal: { speed: 85, ear: 0.28, mar: 0.15, steerRate: 2.5, latAccel: 0.05, sessionHours: 3.5 },
  'Micro-sleep': { speed: 95, ear: 0.12, mar: 0.15, steerRate: 1, latAccel: 0.03, sessionHours: 4.5 },
  Swerve: { speed: 80, ear: 0.18, mar: 0.2, steerRate: 35, latAccel: 0.45, sessionHours: 6 },
  'Late night': { speed: 72, ear: 0.16, mar: 0.65, steerRate: 8, latAccel: 0.12, sessionHours: 8.5 }
};
type Preset = keyof typeof PRESETS;
type Params = (typeof PRESETS)['Normal'];

const SLIDERS: { key: keyof Params; label: string; min: number; max: number; step: number; show: (v: number) => string }[] = [
  { key: 'speed', label: 'Speed', min: 0, max: 120, step: 1, show: (v) => `${v} km/h` },
  { key: 'ear', label: 'Eye openness', min: 0.05, max: 0.4, step: 0.01, show: (v) => `${v.toFixed(2)}${v < 0.22 ? ` · ${t('closed')}` : ''}` },
  { key: 'mar', label: 'Mouth openness', min: 0.1, max: 0.8, step: 0.01, show: (v) => v.toFixed(2) },
  { key: 'steerRate', label: 'Steering', min: 0, max: 50, step: 0.5, show: (v) => `${v.toFixed(1)} °/s` },
  { key: 'latAccel', label: 'Cornering', min: 0, max: 0.6, step: 0.01, show: (v) => `${v.toFixed(2)} g` },
  { key: 'sessionHours', label: 'Hours driven', min: 0.5, max: 12, step: 0.5, show: (v) => `${v} h` }
];

interface Result {
  cognitiveHeadroom: Headroom;
  recoveryWindowSec: number;
  riskScore: number;
  riskLevel: string;
  featureContributions: Factor[];
  mlSource: string;
}

const ScenarioSimulator = () => {
  const [preset, setPreset] = useState<Preset | ''>('Normal');
  const [params, setParams] = useState<Params>(PRESETS.Normal);
  const [result, setResult] = useState<Result | null>(null);
  const [toast, notify] = useToast();

  const run = useCallback(
    (p: Params, name: string, signal: AbortSignal) =>
      api.post('/simulation/run', { name, ...p }, { signal }).then((r) => setResult(r.data)).catch((e) => signal.aborted || notify(errorText(e), 'bad')),
    [notify]
  );
  // Runs by itself shortly after the last change.
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => run(params, preset || 'Custom', ctl.signal), 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [params, preset, run]);

  return (
    <Page
      title="Simulator"
      actions={
        <Segmented<Preset | '' >
          label="Preset"
          value={preset}
          options={(Object.keys(PRESETS) as Preset[]).map((p) => ({ value: p, label: p }))}
          onChange={(p) => { if (p) { setPreset(p); setParams(PRESETS[p]); } }}
        />
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Conditions">
          <div className="space-y-5">
            {SLIDERS.map((s) => (
              <Slider key={s.key} label={s.label} min={s.min} max={s.max} step={s.step} value={params[s.key]} display={s.show(params[s.key])}
                onChange={(v) => { setPreset(''); setParams((p) => ({ ...p, [s.key]: v })); }} />
            ))}
          </div>
        </Card>
        <HeadroomCard data={result?.cognitiveHeadroom} />
        <div className="space-y-4">
          <RiskCard score={result?.riskScore} level={result?.riskLevel} factors={result?.featureContributions} source={result?.mlSource} />
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Recovery time" value={result ? result.recoveryWindowSec.toFixed(1) : '—'} unit="s" />
            <Stat label="Scored by" value={!result ? '—' : result.mlSource === 'fastapi_ml' ? 'ML model' : 'Formula'} />
          </div>
        </div>
      </div>
      {toast}
    </Page>
  );
};
export default ScenarioSimulator;
