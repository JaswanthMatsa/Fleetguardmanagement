import { useEffect, useRef, useState } from 'react';
import { Vibrate, Watch } from 'lucide-react';
import { duration, label, riskLabel, riskTone, TONES, type Tone } from '../lib/format';
import type { Band, Headroom, Factor, Safety } from '../lib/live';
import { INK, Trace } from './Trace';
import { Badge, Bar, Button, Card, Empty } from './ui';

const FACTORS: [RegExp, string][] = [
  [/yawn/i, 'Yawning'], [/fatigue|ear/i, 'Fatigue'], [/speed/i, 'Speed'], [/maneuver|steer|kinematic/i, 'Handling'], [/shift|session|duration/i, 'Shift length'], [/hour|night|circadian/i, 'Time of day']
];
const factorName = (f: string) => FACTORS.find(([re]) => re.test(f))?.[1] ?? f;

/** Big reading with its context on the right. */
const Reading = ({ value, note, tone }: { value: number; note?: string | false; tone: Tone }) => (
  <div className="flex items-end justify-between gap-3">
    <p className="display text-6xl font-semibold leading-none">{Math.round(value)}<span className="ml-1 text-xl text-muted">%</span></p>
    {note && <p className="text-right text-sm font-medium" style={{ color: INK[tone] }}>{note}</p>}
  </div>
);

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
        <Reading value={pct} tone={TONES[data.headroomLevel]} note={ttc != null && (ttc < 1 ? 'At limit' : `Limit in ${duration(ttc)}`)} />
        <div>
          <Trace data={data} tone={TONES[data.headroomLevel]} />
          <div className="mt-1.5 flex justify-between text-xs text-muted"><span>Limit {Math.round(limit * 100)}%</span><span>Forecast</span></div>
        </div>
        {strain && (
          <div className="grid grid-cols-2 gap-x-5 gap-y-3 border-t border-line pt-3">
            {[...strain, ['Fatigue, 10 min', fatigue / 100] as const].map(([name, v]) => (
              <div key={name} className="space-y-1.5 last:col-span-2">
                <div className="flex justify-between text-xs">
                  <span className="text-muted">{name}</span>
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
        <Reading value={score} tone={tone} />
        <Bar label="Risk" value={score} tone={tone} />
        <div className="space-y-3 border-t border-line pt-3">
          {rows.map((f) => (
            <div key={f.factor} className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted">{factorName(f.factor)}</span>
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

/** Wrist band. It backs the camera up, so it says whether it agrees rather than giving a verdict of its own. */
export const BandCard = ({ data, disabled, onSimulate }: { data?: Band | null; disabled?: boolean; onSimulate: (on: boolean) => void }) => {
  if (!data) return <Card title="Wrist band"><Empty>No band</Empty><Button className="w-full" icon={<Watch />} disabled={disabled} onClick={() => onSimulate(true)}>Simulate band</Button></Card>;
  const change = data.heartRate !== null && data.usual !== null ? data.heartRate - data.usual : null;
  const [text, tone]: [string, Tone] = !data.worn ? ['Off wrist', 'mute'] : data.agrees ? ['Slow and still', 'warn'] : data.usual === null ? ['Learning', 'mute'] : ['Normal', 'good'];
  return (
    <Card title="Wrist band" aside={<Badge tone={tone}>{text}</Badge>}>
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <p className="display text-6xl font-semibold leading-none">{data.heartRate ?? '—'}<span className="ml-1.5 font-sans text-[1rem] font-normal text-muted">bpm</span></p>
          {data.buzz && <p className={`flex items-center gap-1.5 font-medium ${data.buzz === 'long' ? 'text-bad' : 'text-warn'}`}><Vibrate className="size-5 animate-pulse" /> Vibrating</p>}
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div><dt className="text-xs text-muted">Against usual</dt><dd className="mt-1 text-lg font-medium">{change === null ? '—' : change === 0 ? 'Same' : `${change > 0 ? '+' : '−'}${Math.abs(change)}`}</dd></div>
          <div><dt className="text-xs text-muted">Wrist</dt><dd className="mt-1 text-lg font-medium">{!data.worn ? '—' : data.still ? 'Still' : 'Moving'}</dd></div>
        </dl>
        {data.simulated && <div className="flex items-center justify-between border-t border-line pt-3 text-sm text-muted">Simulated<Button onClick={() => onSimulate(false)}>Remove</Button></div>}
      </div>
    </Card>
  );
};

const ACTIONS: Record<string, string> = { NONE: 'None', LEVEL_1_VISUAL: 'Visual', LEVEL_2_HAPTIC: 'Vibration', LEVEL_3_ACOUSTIC_EMERGENCY: 'Siren' };

/** What the system is doing about it, plus a log of each change. */
export const ResponseCard = ({ data }: { data?: Safety }) => {
  const [log, setLog] = useState<{ id: number; time: string; text: string; tone: Tone }[]>([]);
  const prev = useRef<{ talk?: string; vehicle?: string; action?: string; delayed?: boolean; declining?: boolean }>({});
  const ch = data?.cognitiveHeadroom;

  useEffect(() => {
    if (!data || !ch) return;
    const cd = data.coDriver;
    const now = { talk: cd ? `${cd.id}${cd.state}` : undefined, vehicle: data.vehicleId, action: ch.recommendedIntervention, delayed: !!ch.forecast_delayed, declining: !!ch.forecast_active };
    const was = prev.current;
    prev.current = now;
    if (was.vehicle !== now.vehicle) return setLog([]);
    const added: { text: string; tone: Tone }[] = [];
    if (now.declining && !was.declining) added.push({ text: 'Headroom falling', tone: 'warn' });
    if (now.delayed !== was.delayed) added.push(now.delayed ? { text: 'Alert held, driver steering', tone: 'info' } : { text: 'Hold lifted', tone: 'info' });
    if (now.action !== was.action) added.push(now.action === 'NONE' ? { text: 'Alert cleared', tone: 'good' } : { text: `${ACTIONS[now.action]} alert`, tone: now.action === 'LEVEL_3_ACOUSTIC_EMERGENCY' ? 'bad' : 'warn' });
    if (cd && now.talk !== was.talk) added.push(cd.state === 'asking' ? { text: 'Asked: are you awake?', tone: 'info' } : cd.state === 'answered' ? { text: `Answered in ${cd.answeredSec}s`, tone: 'good' } : { text: 'No answer', tone: 'bad' });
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
          <div><dt className="text-xs text-muted">Alert</dt><dd className="mt-1 text-lg font-medium">{ACTIONS[ch.recommendedIntervention] ?? '—'}</dd></div>
          <div><dt className="text-xs text-muted">Recovery</dt><dd className="mt-1 text-lg font-medium">{isRecovered ? 'Attentive' : `${seen.toFixed(1)} / ${need.toFixed(1)}s`}</dd></div>
        </dl>
        <ol className="space-y-2.5 border-t border-line pt-3 text-sm" aria-live="polite">
          {log.length === 0 && <li className="text-muted">No changes yet</li>}
          {log.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3">
              <Badge tone={e.tone}>{e.text}</Badge>
              <time className="text-xs tabular-nums text-muted">{e.time}</time>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
};
