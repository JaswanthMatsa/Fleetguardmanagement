import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { cabAnswer, cabReady, useLive } from '../lib/live';
import api from '../services/api';
import { StopHint } from '../components/StopHint';
import { FitCheck } from '../components/FitCheck';
import { place } from '../lib/format';
import { RouteLine, Trace } from '../components/Trace';
import { getLang, LANGS, PHRASES, say, saveLang, speak as speakWords, speaking, useCanSpeak } from '../lib/voice';
import { chime, unlock } from '../lib/chime';
import { Button } from '../components/ui';

/** In-cab screen: one word, one colour, readable at a glance. */
const Cab = () => {
  const { connected, telemetry, safety, alerts, stops } = useLive();
  const all = Object.values(telemetry);
  const t = all.find((x) => x.status === 'RUNNING') ?? all[0];
  const ch = t && safety[t.vehicleId]?.cognitiveHeadroom;
  const talk = t && safety[t.vehicleId]?.coDriver;
  const alert = t && alerts[t.vehicleId];
  const [sound, setSound] = useState(false);
  const [lang, setLang] = useState(getLang);
  const canSpeak = useCanSpeak(lang);
  const text = PHRASES[lang];
  const [checking, setChecking] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);
  const [answered, setAnswered] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  const driving = t?.status === 'RUNNING';
  const recent = driving && alert && alert.eventType !== 'NO_RESPONSE' && now - new Date(alert.timestamp).getTime() < 10000 ? alert.stage : 0;
  // Never flash a new warning while the driver is mid-manoeuvre: the workload gate holds it.
  const held = ch?.forecast_delayed || ch?.isSuppressed;
  const asking = driving && !!talk && talk.state !== 'answered' && talk.id !== answered;
  // The moment between the tap and the server's next message. After that, only the server decides what is hidden.
  const justAnswered = !!talk && talk.state !== 'answered' && talk.id === answered;
  const quiet = !!talk && (talk.quiet || justAnswered);
  const level = !driving || !ch ? 0
    : recent >= 3 || ch.cognitiveHeadroomIndex <= 0.3 || (!held && ch.recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY' && !justAnswered) ? 2
    : !held && (recent >= 2 || (!quiet && ch.recommendedIntervention !== 'NONE' || ch.macroState === 'ADVISORY_ACTIVE')) ? 1 : 0;

  // A sleeping phone could neither warn nor ask, so keep the screen on while driving.
  useEffect(() => {
    if (!driving || !visible || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined, over = false;
    navigator.wakeLock.request('screen').then((l) => { if (over) void l.release(); else lock = l; }).catch(() => {});
    return () => { over = true; void lock?.release(); };
  }, [driving, visible]);
  const [score, setScore] = useState<number | null>(null);
  useEffect(() => { if (!driving) api.get('/auth/me').then((r) => setScore(r.data.driver?.safetyRating ?? null)).catch(() => {}); }, [driving]);
  const stop = t && stops[t.vehicleId];

  // Only ask when the driver can see and hear it.
  const id = t?.vehicleId;
  useEffect(() => { const on = () => setVisible(!document.hidden); document.addEventListener('visibilitychange', on); return () => document.removeEventListener('visibilitychange', on); }, []);
  useEffect(() => {
    if (!id || !connected) return;
    cabReady(id, sound && visible);
    return () => cabReady(id, false);
  }, [id, connected, sound, visible]);

  // Tap anywhere, or press any key: Bluetooth wheel buttons act as keys. The server decides if it counts.
  const qid = asking ? talk.id : 0;
  const answer = () => { if (id && qid) cabAnswer(id, qid, (ok) => { if (ok) { setAnswered(qid); chime(520, 0.15); } }); };
  useEffect(() => {
    if (!qid) return;
    const key = (e: KeyboardEvent) => { if (!e.repeat) { e.preventDefault(); answer(); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });


  useEffect(() => {
    if (!sound || (level === 0 && !qid)) return;
    const speak = () => (qid ? speakWords(lang, text.ask) : say(lang, level));
    const beep = () => { if (!speaking()) chime(level === 2 ? 980 : 620, level === 2 ? 0.35 : 0.2); };
    beep();
    speak();
    const beeps = setInterval(beep, level === 2 ? 900 : qid ? 3000 : 15000);
    const words = setInterval(speak, qid ? 5000 : level === 2 ? 7000 : 15000);
    return () => { clearInterval(beeps); clearInterval(words); };
  }, [sound, level, lang, qid, text]);

  const [word, style] = !t ? [text.none, 'bg-surface']
    : !driving ? [text.stopped, 'bg-surface']
    : [[text.good, 'bg-base'], [text.rest, 'bg-warn text-on-accent'], [text.stop, 'bg-bad text-on-accent']][level];

  if (checking && !driving) return <FitCheck lang={lang} onClose={() => setChecking(false)} />;

  return (
    <div onPointerDown={qid ? answer : undefined} className={`dusk flex flex-1 min-h-96 flex-col justify-between p-6 transition-colors duration-500 ${style}`}>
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
        <p role="status" lang={lang} className={`text-balance display ${lang === 'en' ? 'text-7xl' : 'text-5xl'} font-semibold leading-tight sm:text-8xl`}>{asking ? text.awake : word}</p>
        {asking && <p lang={lang} className="mt-6 text-3xl font-medium">{text.tap}</p>}
        {asking && talk.state === 'asking' && <div className="mx-auto mt-6 h-2 max-w-sm overflow-hidden rounded-full bg-current/20"><div className="h-full rounded-full bg-current transition-[width] duration-500 ease-linear" style={{ width: `${(talk.secondsLeft / 7) * 100}%` }} /></div>}
        {level > 0 && !asking && stop && <StopHint stop={stop} className="mx-auto mt-6 max-w-full justify-center text-3xl" />}
        {!driving && score !== null && <p className="mt-6 text-2xl tabular-nums"><span aria-hidden>★ </span><span className="sr-only">Safety score </span>{Math.round(score)}</p>}
        {!driving && <Button kind="primary" className="mt-10 !h-16 !px-10 !text-xl" onClick={() => setChecking(true)}>{text.check}</Button>}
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
