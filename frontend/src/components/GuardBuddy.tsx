import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, X } from 'lucide-react';
import { ask, openAssistant, useAssistant } from '../lib/assistant';
import { useFleetMood } from '../lib/mood';
import { calm, gsap, useGSAP } from '../lib/motion';
import { can3d } from '../three/support';
import type { createBuddy, Mood } from '../three/buddy';
import { Answer } from './Answer';
import { BuddyFace } from './BuddyFace';

type Buddy = ReturnType<typeof createBuddy>;
const FLAT: Record<Mood, string> = { calm: '#8fae7f', watch: '#e0a63f', think: '#e0a63f', alert: '#cf6643', away: '#c9bda9' };

/** What helps on each page: one tip, two questions. */
const TIPS: Record<string, [string, string[]]> = {
  '/': ['The most tired driver is always at the top. Hover over a clay truck to see which one it is.', ['Which vehicle needs attention first?', 'What does driver headroom mean?']],
  '/tracking': ['Press Demo to watch one minute of a driver getting tired, warned and recovering.', ['Why did the siren wait while the driver was turning?', 'What should I do first after a fatigue alert?']],
  '/diagnostics': ['Bars to the right push the score up, bars to the left pull it down.', ['Does a predicted failure mean the truck is broken?', 'How do I find an air leak?']],
  '/incidents': ['Mark an incident as seen, so that others know somebody has it.', ['What should I write when I close an incident?', 'Has a driver fallen asleep on a night run before?']],
  '/simulator': ['Close the eyes slowly and watch which factor takes over.', ['How long must eyes stay open to clear a warning?', 'What are the alert levels?']],
  '/vehicles': ['Health is the recorded score. Diagnostics shows the prediction.', ['What is checked before every trip?', 'Engine is running hot, what now?']],
  '/drivers': ['A fit check advises. It never blocks a trip.', ['What reaction time marks a driver as tired?', 'Will coffee keep a driver awake?']]
};
const GO: [string, string][] = [['/tracking', 'Live map'], ['/diagnostics', 'Diagnostics'], ['/incidents', 'Incidents'], ['/copilot', 'Full copilot']];

export const GuardBuddy = () => {
  const { open, turns, thinking } = useAssistant();
  const { mood, bad, warn, driving } = useFleetMood();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const box = useRef<HTMLDivElement>(null), buddy = useRef<Buddy | null>(null), drawer = useRef<HTMLDivElement>(null), log = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const [solid, setSolid] = useState(false);
  const [q, setQ] = useState('');
  const full = pathname === '/copilot';

  useEffect(() => {
    let gone = false;
    if (!can3d()) return;
    const load = () => import('../three/buddy').then(({ createBuddy }) => {
      if (gone || !box.current) return;
      buddy.current = createBuddy(box.current, calm(), () => { buddy.current?.dispose(); buddy.current = null; setSolid(false); });
      setSolid(true);
    }).catch(() => {});
    const t = window.setTimeout(load, 300); // the page first, then the mascot
    return () => { gone = true; clearTimeout(t); buddy.current?.dispose(); buddy.current = null; };
  }, []);
  useEffect(() => { buddy.current?.setMood(mood); }, [mood, solid]);

  const show = open && !full;
  useGSAP(() => { if (show && !calm()) gsap.from(drawer.current, { y: 24, scale: 0.94, autoAlpha: 0, transformOrigin: window.innerWidth >= 1024 ? '0% 100%' : '100% 100%', duration: 0.42, clearProps: 'all' }); }, [show]);
  useEffect(() => { if (show) { const all = log.current?.querySelectorAll<HTMLElement>('[data-turn]'); const last = all?.[all.length - 1]; if (last) log.current!.scrollTo({ top: last.offsetTop - log.current!.offsetTop - 4, behavior: calm() ? 'auto' : 'smooth' }); } }, [show, turns]);
  useEffect(() => {
    if (!show) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { openAssistant(false); button.current?.focus(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [show]);

  const [tip, questions] = TIPS[pathname] ?? ['Ask about a vehicle, a warning or a rule. Every answer shows where it came from.', ['Which vehicle needs attention first?', 'What should I do after a fatigue alert?']];
  const names = (list: typeof bad) => list.map((t) => t.plateNumber).join(', ');
  const status = mood === 'think' ? 'Looking that up' : mood === 'away' ? 'Reconnecting to the fleet' : bad.length ? `${names(bad)} needs you now` : warn.length ? `Keeping an eye on ${names(warn)}` : driving ? 'Everyone on the road is steady' : 'Nobody is driving';
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(q); setQ(''); };

  return (
    <div className={`${full ? 'max-lg:hidden' : ''} pointer-events-none fixed bottom-2 right-2 z-[500] flex flex-col items-end lg:bottom-[4.6rem] lg:left-0 lg:right-auto lg:w-60 lg:items-center`}>
      {show && (
        <section ref={drawer} aria-label="Guard Buddy" className="pointer-events-auto mb-1 flex max-h-[min(40rem,calc(100dvh-8rem))] w-[min(26rem,calc(100vw-1rem))] lg:fixed lg:bottom-5 lg:left-[15.75rem] lg:mb-0 lg:max-h-[min(42rem,calc(100dvh-2.5rem))] flex-col overflow-hidden rounded-3xl border border-line bg-base shadow-lift">
          <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
            <div><h2 className="text-xl font-semibold leading-tight">Guard Buddy</h2><p className="text-sm text-muted" aria-live="polite">{status}</p></div>
            <button type="button" aria-label="Close" onClick={() => openAssistant(false)} className="rounded-lg p-2 text-muted hover:bg-sand hover:text-ink"><X className="size-5" /></button>
          </header>
          <div ref={log} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
            {turns.length === 0 && (
              <div className="space-y-4 px-1">
                <p className="text-ink-2">{tip}</p>
                <div className="space-y-2">{questions.map((x) => <button key={x} type="button" onClick={() => void ask(x)} className="lift block w-full rounded-2xl bg-surface px-4 py-3 text-left font-medium shadow-card">{x}</button>)}</div>
              </div>
            )}
            {turns.slice(-4).map((t) => <Answer key={t.id} turn={t} compact onCite={(turn, n) => { const all = log.current?.querySelectorAll<HTMLElement>('[data-turn]'); const d = all?.[turns.slice(-4).indexOf(turn)]?.querySelector('details'); if (!d) return; d.open = true; d.querySelectorAll('article')[n - 1]?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }} />)}
          </div>
          <nav aria-label="Go to" className="flex shrink-0 gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none]">{GO.filter(([to]) => to !== pathname).map(([to, text]) => <button key={to} type="button" onClick={() => { navigate(to); if (to === '/copilot') openAssistant(false); }} className="flex shrink-0 items-center gap-1 rounded-full bg-sand px-3 py-1.5 text-xs font-semibold text-ink-2 hover:text-ink">{text}<ArrowUpRight className="size-3" /></button>)}</nav>
          <form onSubmit={submit} className="flex gap-2 border-t border-line bg-surface p-3">
            <input autoFocus aria-label="Ask Guard Buddy" placeholder="Ask about your fleet" value={q} maxLength={600} onChange={(e) => setQ(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl bg-sand/70 px-4 placeholder:text-muted" />
            <button type="submit" aria-label="Ask" disabled={thinking || q.trim().length < 3} className="grid size-11 place-items-center rounded-xl bg-accent text-on-accent disabled:opacity-40"><ArrowUp className="size-5" /></button>
          </form>
        </section>
      )}
      <button ref={button} type="button" aria-expanded={full ? undefined : show} aria-label={`Guard Buddy. ${status}`} title={status}
        onClick={() => { buddy.current?.greet(); if (full) document.getElementById('ask')?.focus(); else openAssistant(!open); }}
        className="pointer-events-auto relative h-22 w-19 rounded-3xl lg:h-40 lg:w-36 [@media(max-height:820px)]:lg:h-28 [@media(max-height:820px)]:lg:w-26">
        {!solid && <BuddyFace color={FLAT[mood]} className="absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)]" />}
        <div ref={box} className="absolute inset-0" />
      </button>
    </div>
  );
};
