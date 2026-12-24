import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useLive } from '../lib/live';
import { place } from '../lib/format';
import { RouteLine, Trace } from '../components/Trace';
import { getLang, LANGS, PHRASES, say, saveLang, speaking, useCanSpeak } from '../lib/voice';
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
  const [lang, setLang] = useState(getLang);
  const canSpeak = useCanSpeak(lang);
  const text = PHRASES[lang];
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
    const speak = () => say(lang, level);
    const beep = () => { if (!speaking()) chime(level === 2 ? 980 : 620, level === 2 ? 0.35 : 0.2); };
    beep();
    speak();
    const beeps = setInterval(beep, level === 2 ? 900 : 15000);
    const words = setInterval(speak, level === 2 ? 7000 : 15000);
    return () => { clearInterval(beeps); clearInterval(words); };
  }, [sound, level, lang]);

  const [word, style] = !t ? [text.none, 'bg-surface']
    : !driving ? [text.stopped, 'bg-surface']
    : [[text.good, 'bg-base'], [text.rest, 'bg-warn text-on-accent'], [text.stop, 'bg-bad text-on-accent']][level];

  return (
    <div className={`dusk flex flex-1 min-h-96 flex-col justify-between p-6 transition-colors duration-500 ${style}`}>
      <div className="flex items-center justify-between gap-4">
        <p className="truncate text-lg font-medium">{t?.destinationName ? place(t.destinationName) : ''}</p>
        <div className="flex items-center gap-2">
        {sound && !canSpeak && <span className="text-sm opacity-70">Beep only</span>}
        <select aria-label="Language" value={lang} onChange={(e) => { saveLang(e.target.value); setLang(getLang()); }} className="h-12 rounded-lg border border-current/20 bg-transparent px-2 [&_option]:text-black">
          {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
        <Button className="!h-12 !w-12 shrink-0 [&_svg]:!size-6 !border-current/20 !bg-transparent !text-inherit" aria-pressed={sound} aria-label="Alert sound" title="Alert sound" icon={sound ? <Volume2 /> : <VolumeX />} onClick={() => { unlock(); setSound(!sound); }} />
        </div>
      </div>
      <div className="text-center">
        <p role="status" lang={lang} className={`text-balance display ${lang === 'en' ? 'text-7xl' : 'text-5xl'} font-semibold leading-tight sm:text-8xl`}>{word}</p>
        {driving && ch && level === 0 && <div className="mx-auto mt-8 max-w-md"><Trace data={ch} tone="good" className="h-28" /></div>}
      </div>
      <div className="space-y-4">
        {t && <p className="display text-center text-7xl font-semibold leading-none">{Math.round(t.speed)} <span className="text-xl font-normal opacity-70">km/h</span></p>}
        {t && level === 0 && <RouteLine progress={t.tripProgressPct} from={place(t.originName)} to={place(t.destinationName)} />}
      </div>
    </div>
  );
};
export default Cab;
