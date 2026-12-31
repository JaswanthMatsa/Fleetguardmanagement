import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, X } from 'lucide-react';
import { ask, earLang, openAssistant, useAssistant } from '../lib/assistant';
import { useFleetMood } from '../lib/mood';
import { calm, gsap, useGSAP } from '../lib/motion';
import { can3d } from '../three/support';
import type { createBuddy, Mood } from '../three/buddy';
import { Answer } from './Answer';
import { BuddyFace } from './BuddyFace';
import { Heard, MicButton, VoiceBar } from './VoiceBar';
import { getLang, t, useLang } from '../lib/i18n';
import { useSpeech } from '../lib/speech';
import { useSky } from '../lib/weather';
import { startTour, tourTaken, useTour } from '../lib/tour';

type Buddy = ReturnType<typeof createBuddy>;
const FLAT: Record<Mood, string> = { calm: '#8fae7f', watch: '#e0a63f', think: '#e0a63f', alert: '#cf6643', away: '#c9bda9' };

/** What helps on each page: one tip, and questions that work well there. */
const FLEET_QUESTIONS = ['How is my fleet?', 'Which vehicle needs attention first?'];
const TIPS: Record<string, [string, string[]]> = {
  '/': ['The most tired driver is always at the top. Hover over a clay truck to see which one it is.', FLEET_QUESTIONS],
  '/tracking': ['Press Demo to watch one minute of a driver getting tired, warned and recovering.', ['What should I do first after a fatigue alert?', 'Why did the siren wait while the driver was turning?']],
  '/check': ['A low risk never replaces a scheduled inspection.', ['How do I find an air leak?', 'The engine is running hot. What now?']],
  '/incidents': ['Mark an incident as seen, so that others know somebody has it.', ['How many open incidents are there?', 'What should I write when I close an incident?']],
  '/trips/plan': ['Tell me what you need on the way and I will look near your breaks.', ['Find a dhaba nearby', 'Add a petrol pump', 'Find a hotel nearby', 'Recalculate my trip']],
  '/vehicles': ['Vehicle check shows which truck to look at more closely.', ['What is checked before every trip?', 'Which vehicle needs attention first?']],
  '/drivers': ['A fit check advises. It never blocks a trip.', ['Is any driver tired?', 'Will coffee keep a driver awake?']]
};
const GO: [string, string][] = [['/tracking', 'Live map'], ['/incidents', 'Incidents'], ['/check', 'Vehicle check'], ['/copilot', 'Full conversation']];

export const GuardBuddy = () => {
  const { open, turns, thinking } = useAssistant();
  const { mood, bad, warn, driving } = useFleetMood();
  const { pathname } = useLocation();
  const { speaking, listening } = useSpeech();
  const sky = useSky();
  const { buddyAt } = useTour();
  useLang();
  const navigate = useNavigate();
  const shell = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), buddy = useRef<Buddy | null>(null), drawer = useRef<HTMLDivElement>(null), log = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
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
  useEffect(() => { buddy.current?.talk(speaking); }, [speaking, solid]);
  useEffect(() => { buddy.current?.setWeather(sky); }, [sky, solid]);
  useEffect(() => { if (pathname === '/') buddy.current?.act('wave'); }, [pathname, solid]);
  useEffect(() => { if (thinking) buddy.current?.act('notebook', 1.6); }, [thinking, solid]);
  useEffect(() => { if (driving) buddy.current?.act('steer', 2.4); }, [driving, solid]);

  // While a tour is running he leaves his corner and stands by whatever he is describing.
  useEffect(() => {
    const el = shell.current;
    if (!el) return;
    gsap.killTweensOf(el);
    gsap.set(el, { x: 0, y: 0 });  // measure from his own corner, so the move never accumulates
    if (!buddyAt) return;
    const home = el.getBoundingClientRect();
    const to = { x: buddyAt.x - home.x, y: buddyAt.y - (home.y + home.height / 2) };
    if (calm()) gsap.set(el, to); else gsap.to(el, { ...to, duration: 0.65, ease: 'power3.inOut' });
  }, [buddyAt]);

  const show = open && !full;
  useGSAP(() => { if (show && !calm()) gsap.from(drawer.current, { y: 24, scale: 0.94, autoAlpha: 0, transformOrigin: window.innerWidth >= 1024 ? '0% 100%' : '100% 100%', duration: 0.42, clearProps: 'all' }); }, [show]);
  useEffect(() => { if (show) { const all = log.current?.querySelectorAll<HTMLElement>('[data-turn]'); const last = all?.[all.length - 1]; if (last) log.current!.scrollTo({ top: last.offsetTop - log.current!.offsetTop - 4, behavior: calm() ? 'auto' : 'smooth' }); } }, [show, turns]);
  useEffect(() => {
    if (!show) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { openAssistant(false); button.current?.focus(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [show]);

  const [tip, questions] = TIPS[pathname] ?? ['Ask me by voice or text, in Hindi or English.', FLEET_QUESTIONS];
  const offerTour = !tourTaken();
  const names = (list: typeof bad) => list.map((t) => t.plateNumber).join(', ');
  const status = listening ? t('Listening') : mood === 'think' ? t('Looking it up') : mood === 'away' ? t('Reconnecting') : bad.length ? t('{name} needs you now', { name: names(bad) }) : warn.length ? t('Keeping an eye on {name}', { name: names(warn) }) : t(driving ? 'Everyone on the road is steady' : 'Nobody is driving right now');
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(q); setQ(''); };

  return (
    <div data-buddy ref={shell} className={`${full ? 'max-lg:hidden' : ''} pointer-events-none fixed bottom-2 right-2 z-[500] flex flex-col items-end lg:bottom-[7.9rem] lg:left-0 lg:right-auto lg:w-60 lg:items-center`}>
      {show && (
        <section ref={drawer} aria-label="Guard Buddy" className="pointer-events-auto mb-1 flex max-h-[min(40rem,calc(100dvh-8rem))] w-[min(26rem,calc(100vw-1rem))] lg:fixed lg:bottom-5 lg:left-[15.75rem] lg:mb-0 lg:max-h-[min(42rem,calc(100dvh-2.5rem))] flex-col overflow-hidden rounded-3xl border border-line bg-base shadow-lift">
          <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
            <div><h2 className="text-xl font-semibold leading-tight">{t('Guard Buddy')}</h2><p className="text-sm text-muted" aria-live="polite">{status}</p></div>
            <button type="button" aria-label={t('Close')} onClick={() => openAssistant(false)} className="rounded-lg p-2 text-muted hover:bg-sand hover:text-ink"><X className="size-5" /></button>
          </header>
          <div className="flex items-center justify-between gap-2 px-5 pb-3"><VoiceBar /></div>
          <div ref={log} className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
            {turns.length === 0 && (
              <div className="space-y-4 px-1">
                <p className="text-ink-2">{t(tip)}</p>
                <div className="space-y-2">{offerTour && <button type="button" onClick={() => { startTour(); openAssistant(false); }} className="lift block w-full rounded-2xl bg-sand px-4 py-3 text-left font-medium shadow-card">{t('Show me around')}</button>}{questions.map((x) => <button key={x} type="button" onClick={() => void ask(earLang() === 'hi' && getLang() === 'hi' ? t(x) : x)} className="lift block w-full rounded-2xl bg-surface px-4 py-3 text-left font-medium shadow-card">{t(x)}</button>)}</div>
              </div>
            )}
            {turns.slice(-4).map((t) => <Answer key={t.id} turn={t} compact onCite={(turn, n) => { const all = log.current?.querySelectorAll<HTMLElement>('[data-turn]'); const d = all?.[turns.slice(-4).indexOf(turn)]?.querySelector('details'); if (!d) return; d.open = true; d.querySelectorAll('article')[n - 1]?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }} />)}
          </div>
          <nav aria-label={t('Go to')} className="flex shrink-0 gap-1.5 overflow-x-auto px-4 py-2 [scrollbar-width:none]">{GO.filter(([to]) => to !== pathname).map(([to, text]) => <button key={to} type="button" onClick={() => { navigate(to); if (to === '/copilot') openAssistant(false); }} className="flex shrink-0 items-center gap-1 rounded-full bg-sand px-3 py-1.5 text-xs font-semibold text-ink-2 hover:text-ink">{t(text)}<ArrowUpRight className="size-3" /></button>)}</nav>
          <Heard />
          <form onSubmit={submit} className="flex gap-2 border-t border-line bg-surface p-3">
            <MicButton className="size-11 rounded-xl" />
            <input autoFocus aria-label={t('Ask Guard Buddy')} placeholder={t('Ask in Hindi or English')} value={q} maxLength={600} onChange={(e) => setQ(e.target.value)} className="h-11 min-w-0 flex-1 rounded-xl bg-sand/70 px-4 placeholder:text-muted" />
            <button type="submit" aria-label={t('Ask')} disabled={thinking || q.trim().length < 3} className="grid size-11 place-items-center rounded-xl bg-accent text-on-accent disabled:opacity-40"><ArrowUp className="size-5" /></button>
          </form>
        </section>
      )}
      <button ref={button} type="button" aria-expanded={full ? undefined : show} aria-label={`Guard Buddy. ${status}`} title={status}
        onClick={() => { buddy.current?.act('poke', 1.4); buddy.current?.greet(); if (full) document.getElementById('ask')?.focus(); else openAssistant(!open); }}
        className="pointer-events-auto relative h-22 w-19 rounded-3xl lg:h-40 lg:w-36 [@media(max-height:820px)]:lg:h-28 [@media(max-height:820px)]:lg:w-26">
        {!solid && <BuddyFace color={FLAT[mood]} className="absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)]" />}
        <div ref={box} className="absolute inset-0" />
      </button>
    </div>
  );
};
