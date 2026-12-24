import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { place, short, TONES, type Tone } from '../lib/format';
import type { Safety, Telemetry } from '../lib/live';

export const INK: Record<Tone, string> = { good: 'var(--color-good)', warn: 'var(--color-warn)', bad: 'var(--color-bad)', info: 'var(--color-accent)', mute: 'var(--color-slate-500)' };

/** Number plate. */
export const Plate = ({ children, big }: { children: string; big?: boolean }) => <span className={`plate ${big ? 'text-2xl' : 'text-base'}`}>{children}</span>;

const Truck = ({ color }: { color: string }) => (
  <svg width="68" height="30" viewBox="0 0 68 30" aria-hidden="true">
    <path d="M66 21 L92 15 V27 Z" fill="#fff" opacity=".12" />
    <rect x="1" y="2" width="43" height="20" rx="2" fill={color} />
    <path d="M9 2v20M18 2v20M27 2v20M36 2v20" stroke="#0c0d0c" strokeOpacity=".22" />
    <path d="M46 6h11l8 8v8H46z" fill="#f4f5ef" />
    <path d="M50 9h6l5 5H50z" fill="#0c0d0c" />
    {[10, 20, 38, 57].map((x) => <g key={x}><circle cx={x} cy="24" r="5" fill="#0c0d0c" /><circle cx={x} cy="24" r="2.2" fill="#8b8d84" /></g>)}
  </svg>
);

/** The lane markings slide past at a rate set by the truck's real speed. */
const flow = (speed: number): CSSProperties => (speed > 1 ? { animationDuration: `${(60 / speed).toFixed(1)}s` } : { animationPlayState: 'paused' });

export const Lane = ({ progress, speed, color }: { progress: number; speed: number; color: string }) => (
  <div className="relative h-full min-h-14 overflow-hidden">
    <div className="lane-dash absolute inset-x-0 bottom-3.5 h-[3px]" style={flow(Math.round(speed / 10) * 10)} />
    <div className="absolute bottom-[13px] left-0 h-[5px] rounded-r-full" style={{ width: `calc((100% - 68px) * ${progress / 100} + 6px)`, background: color }} />
    <div className="absolute bottom-3.5 transition-[left] duration-500" style={{ left: `calc((100% - 68px) * ${progress / 100})` }}><Truck color={color} /></div>
  </div>
);

/** Every vehicle on its own lane. Position is trip progress, colour is the driver's state. */
export const FleetRoad = ({ fleet, safety }: { fleet: Telemetry[]; safety: Record<string, Safety> }) => (
  <ul className="road">
    {fleet.map((t) => {
      const ch = safety[t.vehicleId]?.cognitiveHeadroom;
      const driving = t.status === 'RUNNING';
      const color = INK[driving && ch ? TONES[ch.headroomLevel] : 'mute'];
      return (
        <li key={t.vehicleId}>
          <Link to={`/tracking?v=${encodeURIComponent(t.plateNumber)}`} className="grid grid-cols-[1fr_auto] items-center gap-x-6 px-5 py-3 transition-colors hover:bg-white/[0.04] md:grid-cols-[11rem_1fr_12rem]">
            <div className="min-w-0">
              <Plate>{t.plateNumber}</Plate>
              <p className="mt-1.5 truncate text-sm text-slate-400">{short(t.driverName) || 'No driver'}</p>
            </div>
            <div className="order-3 col-span-2 md:order-none md:col-span-1">
              <Lane progress={t.tripProgressPct} speed={driving ? t.speed : 0} color={color} />
              <p className="flex justify-between text-xs text-slate-500"><span>{place(t.originName)}</span><span>{place(t.destinationName)}</span></p>
            </div>
            <div className="flex items-end justify-end gap-6 text-right">
              <p><span className="num text-4xl">{Math.round(t.speed)}</span><span className="block text-xs text-slate-400">km/h</span></p>
              <p><span className="num text-4xl" style={{ color }}>{ch ? Math.round(ch.cognitiveHeadroomIndex * 100) : '—'}</span><span className="block text-xs text-slate-400">headroom</span></p>
            </div>
          </Link>
        </li>
      );
    })}
  </ul>
);

const TICKS = 44, START = 150, SWEEP = 240;
/** Speedometer-style dial, 0 to 100, with an optional limit mark. */
export const Dial = ({ value, tone, limit, label, className = 'max-w-60' }: { value: number; tone: Tone; limit?: number; label: string; className?: string }) => {
  const at = (pct: number, r: number) => {
    const a = ((START + (SWEEP * pct) / 100) * Math.PI) / 180;
    return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  };
  const tick = (pct: number, r1: number, r2: number) => { const [x1, y1] = at(pct, r1), [x2, y2] = at(pct, r2); return { x1, y1, x2, y2 }; };
  return (
    <svg viewBox="0 0 200 158" className={`mx-auto block w-full ${className}`} role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      {Array.from({ length: TICKS }, (_, i) => {
        const pct = (i / (TICKS - 1)) * 100;
        const on = pct <= value;
        return <line key={i} {...tick(pct, on ? 76 : 80, 94)} stroke={on ? INK[tone] : 'rgb(255 255 255 / 0.13)'} strokeWidth="4.5" strokeLinecap="round" />;
      })}
      {limit !== undefined && <line {...tick(limit, 66, 99)} stroke="#f4f5ef" strokeWidth="2.5" strokeLinecap="round" />}
      <text x="100" y="117" textAnchor="middle" className="num" fontSize="68" fill="currentColor">{Math.round(value)}</text>
    </svg>
  );
};
