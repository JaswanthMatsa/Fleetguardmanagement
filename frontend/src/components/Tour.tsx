import { useEffect, useLayoutEffect, useState } from 'react';
import { backStop, endTour, nextStop, STOPS, targetOf, useTour } from '../lib/tour';
import { calm } from '../lib/motion';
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
  const stop = active ? STOPS[index] : null;
  const [box, setBox] = useState<Box | null>(null);

  // Follow the target: it moves when the window is resized, when the page scrolls, and when the
  // thing itself changes size.
  useLayoutEffect(() => {
    if (!stop) return;
    let alive = true;
    const measure = () => {
      if (!alive) return;
      const el = targetOf(stop);
      if (!el) { endTour(); return; }
      const r = el.getBoundingClientRect();
      setBox({ id: stop.id, x: r.x, y: r.y, w: r.width, h: r.height });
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
  }, [stop]);

  useEffect(() => {
    if (!active) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') endTour(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [active]);

  // A box left over from the previous stop is ignored, so nothing flashes in the old place.
  if (!stop || box?.id !== stop.id) return null;

  // The bubble sits to the right of the target, and flips to the left when it would not fit.
  const right = box.x + box.w + GAP + BUBBLE < window.innerWidth;
  const left = right ? box.x + box.w + GAP : Math.max(GAP, box.x - GAP - BUBBLE);
  const top = Math.min(Math.max(GAP, box.y - 8), Math.max(GAP, window.innerHeight - 260));

  return (
    <div className="pointer-events-none fixed inset-0 z-[600]" aria-live="polite">
      <div
        data-tour-ring
        className="absolute rounded-xl ring-2 ring-accent ring-offset-2 ring-offset-base transition-all duration-300"
        style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      />
      <div
        data-tour-bubble
        role="dialog"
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
