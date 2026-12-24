import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useLive } from '../lib/live';
import { place } from '../lib/format';
import { Dial, Lane } from '../components/Road';
import { chime, unlock } from '../lib/chime';
import { Button } from '../components/ui';

/** In-cab screen: one word, one colour, readable at a glance. */
const Cab = () => {
  const { telemetry, safety, alerts } = useLive();
  const all = Object.values(telemetry);
  const t = all.find((x) => x.status === 'RUNNING') ?? all[0];
  const ch = t && safety[t.vehicleId]?.cognitiveHeadroom;
  const alert = t && alerts[t.vehicleId];
  const [sound, setSound] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  const driving = t?.status === 'RUNNING';
  const recent = driving && alert && now - new Date(alert.timestamp).getTime() < 10000 ? alert.stage : 0;
  // Never flash a new warning while the driver is mid-manoeuvre: the workload gate holds it.
  const held = ch?.forecast_delayed || ch?.isSuppressed;
  const level = !driving || !ch ? 0
    : recent >= 3 || ch.cognitiveHeadroomIndex <= 0.3 || (!held && ch.recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY') ? 2
    : !held && (recent >= 2 || ch.recommendedIntervention !== 'NONE' || ch.macroState === 'ADVISORY_ACTIVE') ? 1 : 0;

  useEffect(() => {
    if (!sound || level === 0) return;
    const play = () => chime(level === 2 ? 980 : 620, level === 2 ? 0.35 : 0.2);
    play();
    const i = setInterval(play, level === 2 ? 900 : 15000);
    return () => clearInterval(i);
  }, [sound, level]);

  const [word, style] = !t ? ['No trip', 'bg-surface']
    : !driving ? ['Stopped', 'bg-surface']
    : [['Good', 'bg-base'], ['Take a break', 'bg-warn text-slate-950'], ['Pull over', 'bg-bad text-slate-950']][level];

  return (
    <div className={`flex h-full min-h-96 flex-col justify-between p-6 transition-colors duration-500 ${style}`}>
      <div className="flex items-center justify-between gap-4">
        <p className="truncate font-display text-2xl font-semibold">{t?.destinationName ? place(t.destinationName) : ''}</p>
        <Button className="!h-12 !w-12 shrink-0 [&_svg]:!size-6 !text-inherit" aria-pressed={sound} aria-label="Alert sound" title="Alert sound" icon={sound ? <Volume2 /> : <VolumeX />} onClick={() => { unlock(); setSound(!sound); }} />
      </div>
      <div className="text-center">
        <p role="status" className="num text-7xl sm:text-9xl">{word}</p>
        {driving && ch && level === 0 && <Dial label="Headroom" className="mt-6 max-w-72" value={ch.cognitiveHeadroomIndex * 100} tone="good" />}
      </div>
      <div className="space-y-4">
        {t && <p className="num text-center text-6xl">{Math.round(t.speed)} <span className="font-sans text-xl font-normal opacity-70">km/h</span></p>}
        {t && <Lane progress={t.tripProgressPct} speed={driving ? t.speed : 0} color={level ? '#0c0d0c' : 'var(--color-good)'} />}
      </div>
    </div>
  );
};
export default Cab;
