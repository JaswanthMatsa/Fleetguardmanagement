import { useEffect, useRef, useState } from 'react';
import { duration, label, riskLabel, riskTone, TONES, type Tone } from '../lib/format';
import type { Headroom, Factor, Safety } from '../lib/live';
import { Badge, Bar, Card, Empty } from './ui';

const FACTORS: [RegExp, string][] = [
  [/yawn/i, 'Yawning'], [/fatigue|ear/i, 'Fatigue'], [/speed/i, 'Speed'], [/maneuver|steer|kinematic/i, 'Handling'], [/shift|session|duration/i, 'Shift length'], [/hour|night|circadian/i, 'Time of day']
];
const factorName = (f: string) => FACTORS.find(([re]) => re.test(f))?.[1] ?? f;

const Sparkline = ({ data, limit }: { data: number[]; limit: number }) => {
  if (data.length < 2) return null;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${(1 - v) * 40}`).join(' ');
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-14 w-full" role="img" aria-label={`Headroom trend, from ${Math.round(data[0] * 100)}% to ${Math.round(data[data.length - 1] * 100)}%`}>
      <line x1="0" x2="100" y1={(1 - limit) * 40} y2={(1 - limit) * 40} stroke="var(--color-slate-500)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      <polyline points={pts} fill="none" stroke="var(--color-accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

export const HeadroomCard = ({ data }: { data?: Headroom }) => {
  if (!data) return <Card title="Driver headroom"><Empty>No live data</Empty></Card>;
  const pct = Math.round(data.cognitiveHeadroomIndex * 100);
  const limit = data.forecastTargetThreshold ?? 0.3;
  const s = data.safetyVectorBreakdown;
  const ttc = data.predicted_seconds_to_critical;
  const fatigue = Math.round((data.macroMfi ?? 0) * 100);
  // Each strain is weighted by the engine (0.4 / 0.2 / 0.3 / 0.1); shown as a share of its own maximum.
  const strain = s && ([['Eyes', s.ocularStrain / 0.4], ['Mouth', s.oralStrain / 0.2], ['Steering', s.steeringStrain / 0.3], ['Cornering', s.lateralKinematicStrain / 0.1]] as const);
  return (
    <Card title="Driver headroom" aside={<Badge tone={TONES[data.headroomLevel]}>{label(data.headroomLevel)}</Badge>}>
      <div className="space-y-4">
        <div className="flex items-end justify-between">
          <span className="text-4xl font-semibold tabular-nums">{pct}<span className="text-lg text-slate-400">%</span></span>
          {ttc != null && <span className="text-sm text-amber-300">{ttc < 1 ? 'Critical now' : `Critical in ${duration(ttc)}`}</span>}
        </div>
        <Bar label="Headroom" value={pct} tone={TONES[data.headroomLevel]} marker={Math.round(limit * 100)} />
        <Sparkline data={(data.recent_ch_i_history ?? []).map((h) => h.chI)} limit={limit} />
        {strain && (
          <div className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line pt-3">
            {[...strain, ['Fatigue, 10 min', fatigue / 100] as const].map(([name, v]) => (
              <div key={name} className="space-y-1.5 last:col-span-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-400">{name}</span>
                  <span className="tabular-nums">{Math.round(v * 100)}%</span>
                </div>
                <Bar label={name} value={v * 100} tone={name.startsWith('Fatigue') && v >= 0.65 ? 'warn' : 'info'} />
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
};

export const RiskCard = ({ score, level, factors }: { score?: number; level?: string; factors?: Factor[] }) => {
  if (score === undefined) return <Card title="Risk"><Empty>No live data</Empty></Card>;
  const tone = riskTone(level);
  const rows = [...(factors ?? [])].sort((a, b) => b.impact - a.impact).slice(0, 5);
  return (
    <Card title="Risk" aside={<Badge tone={tone}>{riskLabel(level)}</Badge>}>
      <div className="space-y-4">
        <p className="text-4xl font-semibold tabular-nums">{Math.round(score)}<span className="text-lg text-slate-400">%</span></p>
        <Bar label="Risk" value={score} tone={tone} />
        <div className="space-y-3 border-t border-line pt-3">
          {rows.map((f) => (
            <div key={f.factor} className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">{factorName(f.factor)}</span>
                <span className="tabular-nums">{f.impact >= 0 ? '+' : '−'}{Math.abs(Math.round(f.impact * 100))}</span>
              </div>
              <Bar label={factorName(f.factor)} value={Math.abs(f.impact) * 100} />
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
};

const ACTIONS: Record<string, string> = { NONE: 'None', LEVEL_1_VISUAL: 'Visual', LEVEL_2_HAPTIC: 'Vibration', LEVEL_3_ACOUSTIC_EMERGENCY: 'Siren' };

/** What the system is doing about it, plus a log of each change. */
export const ResponseCard = ({ data }: { data?: Safety }) => {
  const [log, setLog] = useState<{ id: number; time: string; text: string; tone: Tone }[]>([]);
  const prev = useRef<{ vehicle?: string; action?: string; delayed?: boolean; declining?: boolean }>({});
  const ch = data?.cognitiveHeadroom;

  useEffect(() => {
    if (!data || !ch) return;
    const now = { vehicle: data.vehicleId, action: ch.recommendedIntervention, delayed: !!ch.forecast_delayed, declining: !!ch.forecast_active };
    const was = prev.current;
    prev.current = now;
    if (was.vehicle !== now.vehicle) return setLog([]);
    const added: { text: string; tone: Tone }[] = [];
    if (now.declining && !was.declining) added.push({ text: 'Headroom falling', tone: 'warn' });
    if (now.delayed !== was.delayed) added.push(now.delayed ? { text: 'Alert held, driver steering', tone: 'info' } : { text: 'Hold lifted', tone: 'info' });
    if (now.action !== was.action) added.push(now.action === 'NONE' ? { text: 'Alert cleared', tone: 'good' } : { text: `${ACTIONS[now.action]} alert`, tone: now.action === 'LEVEL_3_ACOUSTIC_EMERGENCY' ? 'bad' : 'warn' });
    if (added.length) {
      const time = new Date().toLocaleTimeString();
      setLog((l) => [...added.map((a, i) => ({ ...a, time, id: Date.now() + i })), ...l].slice(0, 6));
    }
  }, [data, ch]);

  if (!data || !ch) return <Card title="Response"><Empty>No live data</Empty></Card>;
  const { observedAttentiveSec: seen, requiredRecoveryWindowSec: need, isRecovered } = data.recoveryState;
  const held = ch.forecast_delayed || ch.isSuppressed;
  return (
    <Card title="Response" aside={held && <Badge tone="info">Held</Badge>}>
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3">
          <div><dt className="text-xs text-slate-400">Alert</dt><dd className="mt-1 text-lg font-semibold">{ACTIONS[ch.recommendedIntervention] ?? '—'}</dd></div>
          <div><dt className="text-xs text-slate-400">Recovery</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{isRecovered ? 'Attentive' : `${seen.toFixed(1)} / ${need.toFixed(1)}s`}</dd></div>
        </dl>
        <ol className="space-y-2.5 border-t border-line pt-3 text-sm" aria-live="polite">
          {log.length === 0 && <li className="text-slate-500">No changes yet</li>}
          {log.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3">
              <Badge tone={e.tone}>{e.text}</Badge>
              <time className="text-xs tabular-nums text-slate-500">{e.time}</time>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
};
