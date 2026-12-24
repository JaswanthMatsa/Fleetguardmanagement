import { Link } from 'react-router-dom';
import { duration, label, place, riskLabel, riskTone, short, TONES } from '../lib/format';
import type { Safety, Telemetry } from '../lib/live';
import { Scene } from './Scene';
import { INK, RouteLine, Trace } from './Trace';
import { Badge, Card, Empty } from './ui';

const COLS = 'lg:grid-cols-[10rem_minmax(12rem,1.3fr)_5rem_minmax(12rem,1fr)_7rem_6rem]';

/** Ordered by level, not by the raw reading, so rows don't jump around several times a second. */
export const byUrgency = (fleet: Telemetry[], safety: Record<string, Safety>) => {
  const rank = (t: Telemetry) => (t.status !== 'RUNNING' ? 9 : ['CRITICAL_STRAIN', 'LOW', 'MODERATE', 'OPTIMAL'].indexOf(safety[t.vehicleId]?.cognitiveHeadroom.headroomLevel ?? 'OPTIMAL'));
  return [...fleet].sort((a, b) => rank(a) - rank(b) || Number(!a.driverName) - Number(!b.driverName) || a.plateNumber.localeCompare(b.plateNumber));
};

/** The one driver to look at now. */
export const Spotlight = ({ t, s }: { t: Telemetry; s?: Safety }) => {
  const ch = s?.cognitiveHeadroom;
  if (!ch) return null;
  const tone = TONES[ch.headroomLevel], ttc = ch.predicted_seconds_to_critical;
  return (
    <section className="dusk relative isolate flex min-w-0 flex-col justify-between gap-6 overflow-hidden rounded-2xl bg-surface p-6 shadow-card">
      <Scene className="absolute inset-0 -z-10 size-full" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-base via-base/70 to-base/10" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-3xl font-semibold leading-none">{short(t.driverName) || t.plateNumber}</h2>
          <p className="mt-2 text-ink-2">{t.plateNumber} · {place(t.originName)} to {place(t.destinationName)}</p>
        </div>
        <Link to={`/tracking?v=${encodeURIComponent(t.plateNumber)}`} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-accent hover:bg-accent/85">Watch live</Link>
      </div>
      <div className="grid items-end gap-x-8 gap-y-4 sm:grid-cols-[auto_1fr]">
        <div>
          <p className="display text-8xl font-semibold leading-[0.8]">{Math.round(ch.cognitiveHeadroomIndex * 100)}<span className="text-4xl text-ink-2">%</span></p>
          <p className="mt-4 text-ink-2">Headroom{ttc != null && <span style={{ color: INK[tone] }}> · {ttc < 1 ? 'at limit' : `limit in ${duration(ttc)}`}</span>}</p>
        </div>
        <div className="rounded-xl bg-base/70 p-3 backdrop-blur-sm"><Trace data={ch} tone={tone} className="h-28" /></div>
      </div>
    </section>
  );
};

/** One row per vehicle; the driver closest to the limit comes first. */
export const FleetBoard = ({ fleet, safety }: { fleet: Telemetry[]; safety: Record<string, Safety> }) => {
  if (fleet.length === 0) return <Card><Empty>Waiting for vehicles</Empty></Card>;
  return (
    <section aria-label="Fleet" className="overflow-hidden rounded-2xl bg-surface shadow-card">
      <div aria-hidden="true" className={`hidden gap-6 border-b border-line px-4 py-2.5 text-xs text-muted lg:grid ${COLS}`}>
        <span>Vehicle</span><span>Route</span><span className="text-right">Speed</span><span>Driver headroom</span><span>Limit in</span><span>Risk</span>
      </div>
      <ul className="divide-y divide-line">
        {fleet.map((t) => {
          const s = safety[t.vehicleId], ch = s?.cognitiveHeadroom;
          const driving = t.status === 'RUNNING';
          const ttc = ch?.predicted_seconds_to_critical;
          return (
            <li key={t.vehicleId}>
              <Link to={`/tracking?v=${encodeURIComponent(t.plateNumber)}`} className={`grid grid-cols-2 items-center gap-x-6 gap-y-3 px-4 py-3 transition-colors hover:bg-ink/[0.03] ${COLS}`}>
                <div className="min-w-0"><p className="font-semibold">{t.plateNumber}</p><p className="truncate text-sm text-muted">{short(t.driverName) || 'No driver'}</p></div>
                <div className="order-last col-span-2 lg:order-none lg:col-span-1"><RouteLine progress={t.tripProgressPct} from={place(t.originName)} to={place(t.destinationName)} /></div>
                <p className="text-right text-lg font-medium">{Math.round(t.speed)}<span className="ml-1 text-xs font-normal text-muted">km/h</span></p>
                {driving && ch ? (
                  <>
                    <div className="col-span-2 flex items-center gap-3 lg:col-span-1">
                      <span className="w-11 text-lg font-medium">{Math.round(ch.cognitiveHeadroomIndex * 100)}%</span>
                      <div className="min-w-0 flex-1"><Trace data={ch} tone={TONES[ch.headroomLevel]} className="h-10" /></div>
                    </div>
                    <p className="text-sm"><span className="text-muted lg:hidden">Limit in </span>{ttc == null ? '—' : ttc < 1 ? 'Now' : duration(ttc)}</p>
                    <div className="justify-self-end lg:justify-self-start"><Badge tone={riskTone(s.mlRisk.riskLevel)}>{riskLabel(s.mlRisk.riskLevel)}</Badge></div>
                  </>
                ) : <div className="col-span-2 lg:col-span-3"><Badge>{label(t.status ?? 'IDLE')}</Badge></div>}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
