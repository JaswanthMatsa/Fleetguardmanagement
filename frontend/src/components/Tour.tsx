import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { backStop, endTour, markTourTaken, nextStop, setBuddyAt, STOPS, targetOf, useTour } from '../lib/tour';
import { calm } from '../lib/motion';
import { useFleetMood } from '../lib/mood';
import { t } from '../lib/i18n';
import { Button } from './ui';

interface Box { id: string; x: number; y: number; w: number; h: number }

const GAP = 12;        // breathing room between the ring and the bubble
const BUBBLE = 320;    // the bubble's width, so it can be flipped before it is painted

/**
 * Guard Buddy's tour, drawn over the app. Nothing is dimmed and nothing is covered: a ring marks
 * what he is talking about and a small bubble says what it is for.
 */
export const Tour = () => {
  const { active, index } = useTour();
  const { mood } = useFleetMood();
  const stop = active ? STOPS[index] : null;
  const [box, setBox] = useState<Box | null>(null);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const onRoute = !stop || pathname === stop.route;
  const layer = useRef<HTMLDivElement>(null);

  // Take the user to the page first, so they see the real screen with their own data in it.
  // Once he has arrived, any further move is somebody else's - the user, or a redirect - and the
  // tour gets out of the way rather than dragging them back.
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    if (!stop) { arrived.current = null; return; }
    if (pathname === stop.route) { arrived.current = stop.id; return; }
    if (arrived.current === stop.id) { endTour(); return; }
    navigate(stop.route);
  }, [stop, pathname, navigate]);

  // Buddy stands on the far side of the bubble from the ring, so he presents the card rather
  // than hiding behind it. His container is 240px wide and centres him, hence the half-width.
  useEffect(() => {
    if (!stop || box?.id !== stop.id || !onRoute) { setBuddyAt(null); return; }
    const toRight = box.x + box.w + GAP + BUBBLE < window.innerWidth;
    const card = toRight ? box.x + box.w + GAP : Math.max(GAP, box.x - GAP - BUBBLE);
    const middle = toRight ? card + BUBBLE + 96 : card - 96;
    const clamped = Math.min(Math.max(120, middle), window.innerWidth - 120);
    setBuddyAt({ x: clamped - 120, y: Math.max(90, box.y + box.h / 2) });
  }, [stop, box, onRoute]);

  // A real warning outranks everything. Buddy drops the tour and goes back to his job.
  useEffect(() => { if (active && mood === 'alert') endTour(); }, [active, mood]);
  useEffect(() => {
    if (!active || !import.meta.env.DEV) return;
    const fake = () => endTour();
    window.addEventListener('fleetguard:test-alert', fake);
    return () => window.removeEventListener('fleetguard:test-alert', fake);
  }, [active]);

  // Leaving: the tour is over the moment the user decides to explore on their own.
  useEffect(() => {
    if (!active) return;
    markTourTaken();
    let armed = false;
    const arm = window.setTimeout(() => { armed = true; }, 350); // not the click that started it
    const away = (e: Event) => { if (armed && !layer.current?.contains(e.target as Node)) endTour(); };
    document.addEventListener('pointerdown', away, true);
    return () => { clearTimeout(arm); document.removeEventListener('pointerdown', away, true); };
  }, [active]);

  // Follow the target: it moves when the window is resized, when the page scrolls, and when the
  // thing itself changes size.
  useLayoutEffect(() => {
    if (!stop || !onRoute) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const el = targetOf(stop);
      if (!el) { endTour(); return; }
      const r = el.getBoundingClientRect();
      // Only publish a real move. Re-measuring on a timer would otherwise hand out a new object
      // every tick, and restart Buddy's walk before he had finished it.
      setBox((was) => {
        const next = { id: stop.id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        return was && was.id === next.id && was.x === next.x && was.y === next.y && was.w === next.w && was.h === next.h ? was : next;
      });
    };
    measure();
    const el = targetOf(stop);
    el?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
    const observer = new ResizeObserver(measure);
    if (el) observer.observe(el);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, { capture: true, passive: true });
    const settle = window.setInterval(measure, 250); // the page is still moving while it scrolls
    return () => {
      alive = false;
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, { capture: true });
      clearInterval(settle);
    };
  }, [stop, onRoute]);

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') endTour(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active]);

  // A box left over from the previous stop is ignored, so nothing flashes in the old place.
  if (!stop || !onRoute || box?.id !== stop.id) return null;

  // The bubble sits to the right of the target, and flips to the left when it would not fit.
  const right = box.x + box.w + GAP + BUBBLE < window.innerWidth;
  const left = right ? box.x + box.w + GAP : Math.max(GAP, box.x - GAP - BUBBLE);
  const top = Math.min(Math.max(GAP, box.y - 8), Math.max(GAP, window.innerHeight - 260));

  return (
    <div ref={layer} className="pointer-events-none fixed inset-0 z-[600]" aria-live="polite">
      <div
        data-tour-ring
        className="absolute rounded-xl ring-2 ring-accent ring-offset-2 ring-offset-base transition-all duration-300"
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      />
      <div
        data-tour-bubble
        role="group"
        aria-label={t('Guard Buddy')}
        className="pointer-events-auto absolute flex flex-col gap-3 rounded-3xl border border-line bg-base p-5 shadow-lift"
        style={{ left, top, width: BUBBLE }}
      >
        <div>
          <h2 className="text-lg font-semibold leading-tight">{t(stop.title)}</h2>
          <p className="mt-1.5 text-sm text-ink-2">{t(stop.text)}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span data-tour-progress className="text-xs font-semibold text-muted">
            {t('{n} of {total}', { n: index + 1, total: STOPS.length })}
          </span>
          <div className="flex gap-1.5">
            <Button data-tour-back onClick={backStop} disabled={index === 0}>{t('Back')}</Button>
            <Button data-tour-next kind="primary" onClick={nextStop}>
              {t(index === STOPS.length - 1 ? 'Done' : 'Next')}
            </Button>
          </div>
        </div>
        <button
          data-tour-skip
          type="button"
          onClick={endTour}
          className="self-start text-xs font-semibold text-muted underline-offset-2 hover:text-ink hover:underline"
        >
          {t('Skip the tour')}
        </button>
      </div>
    </div>
  );
};
