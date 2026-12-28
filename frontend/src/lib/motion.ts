import { useEffect, useRef, type RefObject } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(ScrollTrigger, useGSAP);
gsap.defaults({ ease: 'power3.out', duration: 0.7 });

export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const scroller = () => document.getElementById('main') ?? undefined;

/**
 * Elements marked data-enter rise in on load, one after another. Elements marked data-reveal wait until they are
 * scrolled to. Without JavaScript motion, or with reduced motion, everything is simply visible.
 */
export const useEntrance = (scope: RefObject<HTMLElement | null>, ready: unknown = true) =>
  useGSAP(() => {
    if (!ready || calm() || !scope.current) return;
    gsap.from(scope.current.querySelectorAll('[data-enter]'), { y: 26, autoAlpha: 0, stagger: 0.07, clearProps: 'all' });
    const later = [...scope.current.querySelectorAll('[data-reveal]')];
    if (!later.length) return;
    gsap.set(later, { y: 30, autoAlpha: 0 });
    ScrollTrigger.batch(later, { scroller: scroller(), start: 'top 94%', once: true, onEnter: (els) => gsap.to(els, { y: 0, autoAlpha: 1, stagger: 0.09, clearProps: 'all' }) });
    // Data arrives after the first paint and moves things, so measure again whenever the page changes height.
    const grow = new ResizeObserver(() => ScrollTrigger.refresh());
    grow.observe(scope.current);
    return () => grow.disconnect();
  }, { scope, dependencies: [Boolean(ready)] });

/** Counts to each new value. The final number is always the real one. */
export const useCount = (value: number | null | undefined, digits = 0) => {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value === null || value === undefined) { el.textContent = '—'; return; }
    const put = () => { el.textContent = shown.current.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }); };
    if (calm()) { shown.current = value; put(); return; }
    const o = { v: shown.current };
    const t = gsap.to(o, { v: value, duration: 1.1, onUpdate: () => { shown.current = o.v; put(); }, onComplete: () => { shown.current = value; put(); } });
    put();
    return () => { t.kill(); };
  }, [value, digits]);
  return ref;
};

/** A main button leans a few pixels towards the pointer. */
export const useMagnet = <T extends HTMLElement>(strength = 0.22) => {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || calm() || !window.matchMedia('(hover: hover)').matches) return;
    const x = gsap.quickTo(el, 'x', { duration: 0.4 }), y = gsap.quickTo(el, 'y', { duration: 0.4 });
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); x((e.clientX - r.left - r.width / 2) * strength); y((e.clientY - r.top - r.height / 2) * strength); };
    const leave = () => { x(0); y(0); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); gsap.killTweensOf(el); };
  }, [strength]);
  return ref;
};

export { gsap, useGSAP };
