import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import api, { errorText } from '../services/api';
import { label, TONES } from '../lib/format';
import { PHRASES } from '../lib/voice';
import { Badge, Button } from './ui';

export interface Fitness { result: 'READY' | 'TIRED' | 'REDO'; medianMs: number; usualMs: number | null; createdAt: string }

/** A check only says something about the next few hours. */
export const isToday = (c?: Fitness) => !!c && Date.now() - new Date(c.createdAt).getTime() < 12 * 3_600_000;
export const FitBadge = ({ check }: { check?: Fitness }) =>
  check && isToday(check) ? <Badge tone={TONES[check.result]}>{label(check.result)} · {check.medianMs} ms</Badge> : <Badge>Not done</Badge>;

const TOTAL_MS = 60_000, MISS_MS = 3000;
type Step = 'intro' | 'wait' | 'go' | 'saving' | { result: Fitness['result']; medianMs: number; usualMs: number | null } | { error: string };

/** One minute: the screen turns yellow at random moments and the driver taps. The server decides the result. */
export const FitCheck = ({ lang, onClose }: { lang: keyof typeof PHRASES; onClose: () => void }) => {
  const text = PHRASES[lang];
  const [step, setStep] = useState<Step>('intro');
  const run = useRef({ ends: 0, shownAt: 0, live: false, times: [] as number[], falseStarts: 0, timer: 0 });

  const next = useCallback(() => {
    const r = run.current;
    r.live = false;
    clearTimeout(r.timer);
    if (performance.now() >= r.ends) {
      setStep('saving');
      api.post('/drivers/me/fitness', { times: r.times, falseStarts: r.falseStarts }).then((x) => setStep(x.data)).catch((e) => setStep({ error: errorText(e) }));
      return;
    }
    setStep('wait');
    r.timer = window.setTimeout(() => {
      setStep('go');
      // Start the clock once the yellow has actually been painted.
      requestAnimationFrame(() => requestAnimationFrame((at) => {
        r.shownAt = at;
        r.live = true;
        r.timer = window.setTimeout(() => { r.times.push(MISS_MS); next(); }, MISS_MS);
      }));
    }, 1000 + Math.random() * 3000);
  }, []);

  const begin = () => { run.current = { ends: performance.now() + TOTAL_MS, shownAt: 0, live: false, times: [], falseStarts: 0, timer: 0 }; next(); };
  const tap = (at: number) => {
    const r = run.current;
    if (step !== 'wait' && step !== 'go') return;
    const ms = at - r.shownAt;
    if (!r.live || ms < 100) { r.falseStarts++; return; }
    r.times.push(Math.min(MISS_MS, Math.round(ms)));
    next();
  };
  useEffect(() => { const r = run.current; return () => clearTimeout(r.timer); }, []);
  // Switching away would count as slow answers, so start over instead.
  useEffect(() => {
    const hide = () => { if (document.hidden) { clearTimeout(run.current.timer); run.current.live = false; setStep((s) => (s === 'wait' || s === 'go' ? 'intro' : s)); } };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);

  const playing = step === 'wait' || step === 'go';
  const done = typeof step === 'object' && 'result' in step ? step : null;
  return (
    <div role="dialog" aria-label="Fit check" lang={lang} onPointerDown={(e) => tap(e.timeStamp)}
      className={`dusk fixed inset-0 z-50 flex touch-none select-none flex-col items-center justify-center gap-8 p-6 text-center ${step === 'go' ? 'bg-warn' : done ? (done.result === 'READY' ? 'bg-good text-on-accent' : done.result === 'TIRED' ? 'bg-bad text-on-accent' : 'bg-base') : 'bg-base'}`}>
      <button type="button" aria-label="Close" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} className="absolute right-4 top-4 rounded-lg p-3"><X className="size-6" /></button>
      {step === 'intro' && <><p className="display text-balance text-5xl font-semibold leading-tight">{text.how}</p><Button kind="primary" className="!h-16 !px-10 !text-xl" onClick={begin}>1 min</Button></>}
      {step === 'wait' && <span className="size-5 rounded-full bg-muted" />}
      {step === 'saving' && <p className="text-muted">…</p>}
      {done && <><p role="status" className="display text-balance text-6xl font-semibold leading-tight">{text[done.result]}</p><p className="text-2xl tabular-nums">{done.medianMs} ms{done.usualMs ? ` / ${done.usualMs} ms` : ''}</p></>}
      {typeof step === 'object' && 'error' in step && <p role="alert" className="text-2xl">{step.error}</p>}
      {!playing && step !== 'intro' && step !== 'saving' && <Button className="!h-14 !border-current/30 !bg-transparent !px-8 !text-inherit" onClick={done?.result === 'REDO' ? () => setStep('intro') : onClose}>{done?.result === 'REDO' ? text.REDO : 'OK'}</Button>}
    </div>
  );
};
