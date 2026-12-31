import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { short } from '../lib/format';
import { t as tr } from '../lib/i18n';
import { calm } from '../lib/motion';
import { toneOf } from '../lib/mood';
import type { Safety, Telemetry } from '../lib/live';
import type { createDiorama, Rig } from '../three/diorama';
import { useSky } from '../lib/weather';
import { can3d } from '../three/support';

const FLAT = { good: '#8fae7f', warn: '#e0a63f', bad: '#cf6643', mute: '#c9bda9' };
const WORDS = { good: 'Steady', warn: 'Getting tired', bad: 'Act now', mute: 'Not driving' };
/** Shown on the sign-in page, where no live data is available. */
const SAMPLE: Rig[] = ['good', 'good', 'warn', 'good'].map((tone, i) => ({ id: String(i), label: '', tone: tone as Rig['tone'], speed: 60 + i * 9 }));

export const FleetDiorama = ({ fleet, safety, className = '' }: { fleet?: Telemetry[]; safety?: Record<string, Safety>; className?: string }) => {
  const box = useRef<HTMLDivElement>(null), art = useRef<ReturnType<typeof createDiorama> | null>(null);
  const [state, setState] = useState<'loading' | 'on' | 'flat'>('loading');
  const [tip, setTip] = useState<{ rig: Rig; x: number; y: number } | null>(null);
  const navigate = useNavigate();
  const sky = useSky();
  const go = useRef(navigate);
  useEffect(() => { go.current = navigate; });

  const rigs = useMemo<Rig[]>(() => (fleet ? [...fleet].sort((a, b) => a.plateNumber.localeCompare(b.plateNumber)).map((t) => ({ id: t.vehicleId, label: `${t.plateNumber}${t.driverName ? `, ${short(t.driverName)}` : ''}`, tone: toneOf(t, safety?.[t.vehicleId]), speed: t.speed })) : SAMPLE), [fleet, safety]);
  const live = useRef(rigs);
  useEffect(() => { live.current = rigs; art.current?.update(rigs); }, [rigs]);

  const interactive = !!fleet;
  useEffect(() => {
    let gone = false;
    if (!can3d()) { setState('flat'); return; }
    import('../three/diorama').then(({ createDiorama }) => {
      if (gone || !box.current) return;
      art.current = createDiorama(box.current, calm(), {
        hover: (rig, x, y) => { if (interactive) setTip(rig && { rig, x, y }); },
        pick: (rig) => { if (interactive) go.current(`/tracking?v=${encodeURIComponent(rig.label.split(',')[0])}`); },
        lost: () => { art.current?.dispose(); art.current = null; setState('flat'); }
      });
      art.current.update(live.current);
      setState('on');
    }).catch(() => { if (!gone) setState('flat'); });
    return () => { gone = true; art.current?.dispose(); art.current = null; };
  }, [interactive]);
  useEffect(() => { art.current?.setWeather(sky); }, [sky, state]);

  return (
    <div className={`relative ${className}`} role="img" aria-label={interactive ? rigs.map((r) => `${r.label}: ${tr(WORDS[r.tone])}`).join('; ') || tr('No vehicles') : 'Clay model of trucks on a road'}>
      <div ref={box} className={`absolute inset-0 transition-opacity duration-700 ${state === 'on' ? '' : 'opacity-0'}`} />
      {state === 'flat' && (
        <svg viewBox="0 0 400 260" className="absolute inset-0 size-full">
          <ellipse cx="200" cy="150" rx="180" ry="84" fill="#d9a184" /><ellipse cx="200" cy="140" rx="180" ry="84" fill="#efe3cc" /><ellipse cx="200" cy="140" rx="138" ry="58" fill="none" stroke="#b9b3a6" strokeWidth="18" />
          <rect x="172" y="112" width="56" height="30" rx="4" fill="#fff5e2" /><rect x="168" y="106" width="64" height="9" rx="4" fill="#cf7550" />
          {rigs.slice(0, 8).map((r, i, a) => { const t = (i / a.length) * Math.PI * 2 + 0.5; return <g key={r.id} transform={`translate(${200 + Math.cos(t) * 138} ${140 + Math.sin(t) * 58})`}><rect x="-15" y="-16" width="21" height="15" rx="3" fill="#fff5e2" /><rect x="7" y="-12" width="9" height="11" rx="3" fill={FLAT[r.tone]} /><circle cx="-8" cy="0" r="3.5" fill="#4a5258" /><circle cx="10" cy="0" r="3.5" fill="#4a5258" /></g>; })}
        </svg>
      )}
      {tip && <div className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+14px)] whitespace-nowrap rounded-xl bg-surface px-3 py-2 text-sm shadow-lift" style={{ left: Math.max(90, Math.min(tip.x, (box.current?.clientWidth ?? 400) - 90)), top: Math.max(60, tip.y) }}><b className="font-semibold">{tip.rig.label}</b><span className="flex items-center gap-1.5 text-xs text-muted"><i className="size-2 rounded-full" style={{ background: FLAT[tip.rig.tone] }} />{tr(WORDS[tip.rig.tone])} · {Math.round(tip.rig.speed)} km/h</span></div>}
    </div>
  );
};
