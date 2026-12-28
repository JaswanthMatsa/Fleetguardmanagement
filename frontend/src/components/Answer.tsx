import { useState } from 'react';
import { AlertTriangle, BookOpen, ClipboardList, FileWarning, Radio, RotateCcw, ScrollText, Square, Volume2, Wrench } from 'lucide-react';
import { retry, sayReply, type Citation, type Reply, type Turn } from '../lib/assistant';
import { t } from '../lib/i18n';
import { canSpeak, hush, setMuted, useSpeech } from '../lib/speech';
import { BuddyFace } from './BuddyFace';
import { Button } from './ui';

const KINDS: Record<string, [typeof Wrench, string]> = {
  manual: [Wrench, 'Workshop guide'], policy: [ScrollText, 'FleetGuard rule'], procedure: [ClipboardList, 'Procedure'], incident: [FileWarning, 'Incident'], anomaly: [BookOpen, 'Anomaly log'], telemetry: [Radio, 'Telemetry'], prediction: [Radio, 'Live assessment']
};

/** Turns [2] into a button that shows source 2. */
const Cited = ({ text, onCite }: { text: string; onCite: (n: number) => void }) => (
  <>{text.split(/(\[\d+\])/).map((p, i) => {
    const n = p.match(/^\[(\d+)\]$/)?.[1];
    return n ? <button key={i} type="button" onClick={() => onCite(Number(n))} aria-label={t('Source {n}', { n })} className="mx-0.5 inline-grid h-5 min-w-5 place-items-center rounded-md bg-sand px-1 align-[1px] text-xs font-semibold text-accent hover:bg-accent hover:text-on-accent">{n}</button> : <span key={i}>{p}</span>;
  })}</>
);

export const Source = ({ c, active, id }: { c: Citation; active?: boolean; id?: string }) => {
  const [Icon, kind] = KINDS[c.type] ?? KINDS.manual;
  const [open, setOpen] = useState(false);
  return (
    <article id={id} className={`rounded-2xl border bg-surface p-4 transition-colors ${active ? 'border-accent' : 'border-line'}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sand text-xs font-semibold">{c.n}</span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[0.95rem] font-semibold leading-snug">{c.section || c.title}</h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted"><Icon className="size-3.5 shrink-0" /><span className="truncate">{t(kind)} · {c.title}</span></p>
        </div>
      </div>
      <p className={`mt-3 text-sm text-ink-2 ${open ? '' : 'line-clamp-3'}`}>{c.snippet}</p>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-1 text-xs font-semibold text-accent underline-offset-2 hover:underline">{t(open ? 'Show less' : 'Read it all')}</button>
      {open && <p className="mt-2 text-xs text-muted">{c.provenance}{c.doc_id !== 'LIVE' && ` ${c.doc_id}, ${t('match {n} of 100', { n: Math.round(c.similarity * 100) })}.`}</p>}
    </article>
  );
};

const author = (g: Reply['generator']) => t(g.mode === 'live' ? 'From live fleet data' : g.mode === 'llm' ? 'Written by AI from the sources below' : g.mode === 'abstain' ? 'No matching source' : 'Quoted from the guides');

export const Answer = ({ turn, onCite, compact }: { turn: Turn; onCite: (t: Turn, n: number) => void; compact?: boolean }) => {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const { reply: r, error } = turn;
  const cite = (n: number) => onCite(turn, n);
  const { speaking } = useSpeech();
  return (
    <div data-turn className="space-y-3">
      <div className="flex justify-end"><p className="max-w-[85%] rounded-3xl rounded-br-lg bg-accent px-4 py-2.5 text-on-accent">{turn.question}{turn.vehicle && <span className="mt-0.5 block text-xs opacity-75">{turn.vehicle}</span>}</p></div>
      <div className="flex gap-3">
        {!compact && <BuddyFace className="mt-1 size-10 shrink-0" color={error ? '#cf6643' : r ? '#8fae7f' : '#e0a63f'} />}
        <div className="min-w-0 flex-1 rounded-3xl rounded-tl-lg bg-surface p-4 shadow-card" aria-live="polite" aria-busy={!r && !error}>
          {!r && !error && <div className="space-y-2.5"><p className="text-sm text-muted">{t('Looking it up')}</p><div className="skeleton h-3.5" /><div className="skeleton h-3.5 w-4/5" /><div className="skeleton h-3.5 w-3/5" /></div>}
          {error && <div className="flex flex-wrap items-center justify-between gap-3"><p role="alert">{t(error)}</p><Button icon={<RotateCcw />} onClick={() => retry(turn)}>Try again</Button></div>}
          {r && (
            <div className="space-y-4" lang={r.lang}>
              <p className="leading-relaxed"><Cited text={r.answer.summary} onCite={cite} /></p>
              {r.answer.root_cause && <div><h3 className="text-sm font-semibold">{r.lang === 'hi' ? 'संभावित कारण' : 'Likely cause'}</h3><p className="mt-1 text-ink-2"><Cited text={r.answer.root_cause} onCite={cite} /></p></div>}
              {r.answer.risk_alert && <p className="flex gap-2.5 rounded-2xl bg-bad/10 p-3 text-bad"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span><Cited text={r.answer.risk_alert} onCite={cite} /></span></p>}
              {r.answer.actions.length > 0 && (
                <div><h3 className="text-sm font-semibold">{r.lang === 'hi' ? 'क्या करें' : 'What to do'}</h3>
                  <ul className="mt-2 space-y-2">{r.answer.actions.map((a, i) => (
                    <li key={i} className="flex gap-2.5"><input type="checkbox" id={`a${turn.id}-${i}${compact ? 'c' : ''}`} checked={!!done[i]} onChange={() => setDone({ ...done, [i]: !done[i] })} className="mt-1 size-4 shrink-0" /><label htmlFor={`a${turn.id}-${i}${compact ? 'c' : ''}`} className={done[i] ? 'text-muted line-through' : ''}><Cited text={a} onCite={cite} /></label></li>
                  ))}</ul>
                </div>
              )}
              <div className="flex items-center justify-between gap-3 border-t border-line pt-2 text-xs text-muted"><span title={r.generator.model ?? r.generator.reason}>{author(r.generator)}</span>
                {canSpeak && <button type="button" onClick={() => { if (speaking) return hush(); setMuted(false); sayReply(r); }} aria-label={t(speaking ? 'Stop speaking' : 'Say it aloud')} title={t(speaking ? 'Stop speaking' : 'Say it aloud')} className="rounded-lg p-1.5 hover:bg-sand hover:text-ink">{speaking ? <Square className="size-4" /> : <Volume2 className="size-4" />}</button>}</div>
              {compact && r.citations.length > 0 && <details className="group border-t border-line pt-3"><summary className="text-sm font-semibold text-accent">{t('Show {n} sources', { n: r.citations.length })}</summary><div className="mt-3 space-y-3">{r.citations.map((c) => <Source key={c.n} c={c} />)}</div></details>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
