import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Headroom } from '../lib/live';
import { chime } from '../lib/chime';
import { t } from '../lib/i18n';
import { getLang, LANGS, say, saveLang } from '../lib/voice';

const STEPS = ['Driving', 'Getting tired', 'Warned', 'Alarm', 'Recovered'];

/** Follows a one-minute demo. A step lights up only when the live safety data shows it, never on a timer. */
export const DemoStory = ({ data, onClose }: { data?: Headroom; onClose: () => void }) => {
  const [began] = useState(Date.now);
  const [times, setTimes] = useState<number[]>([0]);
  const [lang, setLang] = useState(getLang);
  const base = useRef<number | null>(null);
  const step = times.length;

  useEffect(() => {
    if (!data || step >= STEPS.length) return;
    const sec = (Date.now() - began) / 1000;
    if (sec < 2) return;
    base.current ??= data.cognitiveHeadroomIndex;
    const act = data.recommendedIntervention;
    const reached = [true, data.cognitiveHeadroomIndex <= base.current - 0.025, act !== 'NONE', act === 'LEVEL_3_ACOUSTIC_EMERGENCY', act === 'NONE'][step];
    if (!reached) return;
    setTimes((x) => [...x, sec]);
    if (step === 2) { chime(620); say(getLang(), 1); }
    if (step === 3) { chime(980, 0.5); say(getLang(), 2); }
  }, [data, step, began]);

  return (
    <section aria-label="Demo" className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-surface px-5 py-4 shadow-card">
      <ol className="flex flex-1 flex-wrap gap-x-6 gap-y-2" aria-live="polite">
        {STEPS.map((name, i) => {
          const done = i < step;
          const now = i === step - 1;
          const tone = i === 2 ? 'bg-warn' : i === 3 ? 'bg-bad' : 'bg-good';
          return (
            <li key={name} aria-current={now ? 'step' : undefined} className={`flex items-center gap-2.5 ${done ? '' : 'text-muted'}`}>
              <span className={`grid size-6 place-items-center rounded-full text-on-accent ${done ? tone : 'border border-line'}`}>{done && <Check className="size-4" />}</span>
              <span className={now ? 'font-semibold' : ''}>{t(name)}</span>
              {done && i > 0 && <span className="text-sm text-muted">{Math.round(times[i])}s</span>}
            </li>
          );
        })}
      </ol>
      <select aria-label={t('Voice')} value={lang} onChange={(e) => { saveLang(e.target.value); setLang(getLang()); }} className="h-9 rounded-lg border border-line bg-surface px-2 text-sm">
        {LANGS.map(([code, n]) => <option key={code} value={code}>{n}</option>)}
      </select>
      <button type="button" aria-label={t('Close')} onClick={onClose} className="rounded-lg p-1.5 text-muted hover:text-ink"><X className="size-5" /></button>
    </section>
  );
};
