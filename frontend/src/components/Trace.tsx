import type { Tone } from '../lib/format';
import type { Headroom } from '../lib/live';
import { t } from '../lib/i18n';

export const INK: Record<Tone, string> = { good: 'var(--color-good)', warn: 'var(--color-warn)', bad: 'var(--color-bad)', info: 'var(--color-accent)', mute: 'var(--color-faint)' };

/** Headroom so far, the limit, and where it is heading. Past and future share one time scale. */
export const Trace = ({ data, tone, className = 'h-32' }: { data?: Headroom; tone: Tone; className?: string }) => {
  const past = data?.recent_ch_i_history ?? [];
  if (!data || past.length < 2) return <div className={className} />;
  const start = past[0].timestamp, now = past[past.length - 1].timestamp;
  const span = Math.max(1, now - start), end = now + span * 0.5;
  const limit = data.forecastTargetThreshold ?? 0.3;
  const x = (t: number) => ((t - start) / (end - start)) * 100;
  const y = (v: number) => 98 - v * 96;
  const line = past.map((p) => `${x(p.timestamp)},${y(p.chI)}`).join(' ');
  const value = past[past.length - 1].chI, ttc = data.predicted_seconds_to_critical;
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={`block w-full overflow-hidden ${className}`} role="img" aria-label={`Headroom ${Math.round(value * 100)}%, limit ${Math.round(limit * 100)}%`}>
      <rect x={x(now)} width={100 - x(now)} height="100" fill="currentColor" opacity=".05" />
      <polygon points={`0,${y(0)} ${line} ${x(now)},${y(0)}`} fill={INK[tone]} opacity=".14" />
      <line x1="0" x2="100" y1={y(limit)} y2={y(limit)} stroke="var(--color-bad)" strokeOpacity=".7" vectorEffect="non-scaling-stroke" />
      <polyline points={line} fill="none" stroke={INK[tone]} strokeWidth="2.25" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {ttc != null && value > limit && <line x1={x(now)} y1={y(value)} x2={x(now + Math.max(ttc, 0.5) * 1000)} y2={y(limit)} stroke={INK[tone]} strokeWidth="2.25" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
};

export const RouteLine = ({ progress, from, to }: { progress: number; from: string; to: string }) => (
  <div className="min-w-0">
    <div className="flex justify-between gap-3 text-sm"><span className="truncate">{from || t('No trip')}</span><span className="truncate text-muted">{to}</span></div>
    <div className="relative mt-2 h-0.5 bg-ink/15" role="meter" aria-label="Trip progress" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-ink" style={{ width: `${progress}%` }} />
      <span className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-surface" style={{ left: `clamp(4px, ${progress}%, calc(100% - 4px))` }} />
    </div>
  </div>
);
