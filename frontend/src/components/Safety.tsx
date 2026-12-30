import { useEffect, useRef, useState } from 'react';
import { Vibrate, Watch } from 'lucide-react';
import { duration, label, riskLabel, riskTone, TONES, type Tone } from '../lib/format';
import type { Band, Blinks, Forecast, Headroom, Factor, Safety } from '../lib/live';
import { INK, Trace } from './Trace';
import { Contributions } from './Charts';
import { t } from '../lib/i18n';
import { Badge, Bar, Button, Card, Empty, More } from './ui';

const FACTORS: [RegExp, string][] = [
  [/earlier/i, 'Past alerts'], [/corner/i, 'Cornering'], [/engine/i, 'Engine heat'], [/steer/i, 'Steering'],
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
  if (!data) return <Card title="Alertness"><Empty>No live data</Empty></Card>;
  const pct = Math.round(data.cognitiveHeadroomIndex * 100);
  const limit = data.forecastTargetThreshold ?? 0.3;
  const s = data.safetyVectorBreakdown;
  const ttc = data.predicted_seconds_to_critical;
  const fatigue = Math.round((data.macroMfi ?? 0) * 100);
  // Each strain is weighted by the engine (0.4 / 0.2 / 0.3 / 0.1); shown as a share of its own maximum.
  const strain = s && ([['Eyes', s.ocularStrain / 0.4], ['Mouth', s.oralStrain / 0.2], ['Steering', s.steeringStrain / 0.3], ['Cornering', s.lateralKinematicStrain / 0.1]] as const);
  return (
    <Card title="Alertness" aside={<Badge tone={TONES[data.headroomLevel]}>{label(data.headroomLevel)}</Badge>}>
      <div className="space-y-4">
        <Reading value={pct} tone={TONES[data.headroomLevel]} note={ttc != null && (ttc < 1 ? t('At the limit') : t('Limit in {time}', { time: duration(ttc) }))} />
        <div>
          <Trace data={data} tone={TONES[data.headroomLevel]} />
          <div className="mt-1.5 flex justify-between text-xs text-muted"><span>{t('Limit')} {Math.round(limit * 100)}%</span><span>{t('Forecast')}</span></div>
        </div>
        {strain && (
          <div className="border-t border-line pt-3"><More title="What lowers it"><div className="grid grid-cols-2 gap-x-5 gap-y-3">
            {[...strain, ['Fatigue, 10 min', fatigue / 100] as const].map(([name, v]) => (
              <div key={name} className="space-y-1.5 last:col-span-2">
                <div className="flex justify-between text-xs">
                  <span className="text-muted">{t(name)}</span>
                  <span className="tabular-nums">{Math.round(v * 100)}%</span>
                </div>
                <Bar label={name} value={v * 100} tone={name.startsWith('Fatigue') && v >= 0.65 ? 'warn' : 'info'} />
              </div>
            ))}
          </div></More></div>
        )}
      </div>
    </Card>
  );
};

export const RiskCard = ({ score, level, factors, source, forecast }: { score?: number; level?: string; factors?: Factor[]; source?: string; forecast?: Forecast | null }) => {
  if (score === undefined) return <Card title="Risk"><Empty>No live data</Empty></Card>;
  const tone = riskTone(level);
  const model = source === 'model' || source === 'fastapi_ml';
  // The forecast answers a different question from the score beside it, so it is shown in its own words.
  const ahead = forecast && forecast.probability !== null && !forecast.unsure
    ? t('{n}% chance of eyes closing within a minute', { n: Math.round(forecast.probability * 100) })
    : undefined;
  return (
    <Card title="Risk" aside={<Badge tone={tone}>{riskLabel(level)}</Badge>}>
      <div className="space-y-4">
        <Reading value={score} tone={tone} note={ahead} />
        <Bar label="Risk" value={score} tone={tone} />
        <div className="border-t border-line pt-3">
          <More title="Why this score"><Contributions compact items={(factors ?? []).slice(0, 6).map((f) => ({ label: t(factorName(f.factor)), impact: f.impact }))} unit={model ? '' : t('Simple rule')} /></More>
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
          {data.buzz && <p className={`flex items-center gap-1.5 font-medium ${data.buzz === 'long' ? 'text-bad' : 'text-warn'}`}><Vibrate className="size-5 animate-pulse" /> {t('Vibrating')}</p>}
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div><dt className="text-xs text-muted">{t('Against usual')}</dt><dd className="mt-1 text-lg font-medium">{change === null ? '—' : change === 0 ? t('Same') : `${change > 0 ? '+' : '−'}${Math.abs(change)}`}</dd></div>
          <div><dt className="text-xs text-muted">{t('Wrist')}</dt><dd className="mt-1 text-lg font-medium">{!data.worn ? '—' : t(data.still ? 'Still' : 'Moving')}</dd></div>
        </dl>
        {data.simulated && <div className="flex items-center justify-between border-t border-line pt-3 text-sm text-muted">{t('Simulated')}<Button onClick={() => onSimulate(false)}>Remove</Button></div>}
      </div>
    </Card>
  );
};

const ACTIONS: Record<string, string> = { NONE: 'None', LEVEL_1_VISUAL: 'On screen', LEVEL_2_HAPTIC: 'Vibration', LEVEL_3_ACOUSTIC_EMERGENCY: 'Siren' };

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
    if (now.declining && !was.declining) added.push({ text: 'Alertness falling', tone: 'warn' });
    if (now.delayed !== was.delayed) added.push(now.delayed ? { text: 'Alert held, driver steering', tone: 'info' } : { text: 'Hold lifted', tone: 'info' });
    if (now.action !== was.action) added.push(now.action === 'NONE' ? { text: 'Alert cleared', tone: 'good' } : { text: { LEVEL_1_VISUAL: 'Screen warning', LEVEL_2_HAPTIC: 'Vibration warning', LEVEL_3_ACOUSTIC_EMERGENCY: 'Siren' }[now.action] ?? 'Warning', tone: now.action === 'LEVEL_3_ACOUSTIC_EMERGENCY' ? 'bad' : 'warn' });
    if (cd && now.talk !== was.talk) added.push(cd.state === 'asking' ? { text: 'Asked: are you awake?', tone: 'info' } : cd.state === 'answered' ? { text: 'Driver answered', tone: 'good' } : { text: 'No answer', tone: 'bad' });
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
          <div><dt className="text-xs text-muted">{t('Alert')}</dt><dd className="mt-1 text-lg font-medium">{t(ACTIONS[ch.recommendedIntervention] ?? '—')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Recovery')}</dt><dd className="mt-1 text-lg font-medium">{isRecovered ? t('Attentive') : `${seen.toFixed(1)} / ${need.toFixed(1)}s`}</dd></div>
        </dl>
        <ol className="space-y-2.5 border-t border-line pt-3 text-sm" aria-live="polite">
          {log.length === 0 && <li className="text-muted">{t('No changes yet')}</li>}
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

/** The fatigue watch: this driver's blinks against their own usual, and how often it may be wrong. */
export const BlinkCard = ({ data, perHour, className }: { data?: Blinks | null; perHour?: number; className?: string }) => {
  if (!data) return <Card title="Fatigue watch" className={className}><Empty>Needs the cab camera</Empty></Card>;
  const learning = data.state === 'learning', slow = data.state === 'slow';
  return (
    <Card title="Fatigue watch" className={className} aside={<Badge tone={learning ? 'mute' : slow ? 'warn' : 'good'}>{learning ? 'Learning' : slow ? 'Getting tired' : 'Steady'}</Badge>}>
      <p className="text-lg">{t(learning ? 'Learning how this driver usually blinks.' : slow ? 'Blinks are slower than usual for this driver.' : 'Blinks are as usual for this driver.')}</p>
      <div className="mt-4 space-y-1.5"><Bar label="How close to a warning" value={learning ? (data.learned / data.need) * 100 : slow ? 100 : (data.closeness ?? 0) * 100} tone={slow ? 'warn' : 'info'} /><p className="text-xs text-muted">{t(learning ? 'Learning' : 'How close to a warning')}</p></div>
      <p className="mt-4 border-t border-line pt-3 text-sm text-ink-2">{perHour !== undefined && t('Set to disturb an alert driver at most {n} times an hour, on average.', { n: perHour })}{data.simulated && <span className="block text-muted">{t('Simulated blinks, because this truck has no camera.')}</span>}</p>
    </Card>
  );
};
