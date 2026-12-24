import { Link } from 'react-router-dom';
import { duration, label, place, riskLabel, riskTone, short, TONES } from '../lib/format';
import type { Safety, Telemetry } from '../lib/live';
import { RouteLine, Trace } from './Trace';
import { Badge, Card, Empty } from './ui';

const COLS = 'lg:grid-cols-[10rem_minmax(12rem,1.3fr)_5rem_minmax(12rem,1fr)_7rem_6rem]';

/** One row per vehicle; the driver closest to the limit comes first. */
export const FleetBoard = ({ fleet, safety }: { fleet: Telemetry[]; safety: Record<string, Safety> }) => {
  if (fleet.length === 0) return <Card><Empty>Waiting for vehicles</Empty></Card>;
  // Ranked by level, not by the raw reading, so rows don't jump around several times a second.
  const rank = (t: Telemetry) => (t.status !== 'RUNNING' ? 9 : ['CRITICAL_STRAIN', 'LOW', 'MODERATE', 'OPTIMAL'].indexOf(safety[t.vehicleId]?.cognitiveHeadroom.headroomLevel ?? 'OPTIMAL'));
  return (
    <section aria-label="Fleet" className="overflow-hidden rounded-lg border border-line bg-surface">
      <div aria-hidden="true" className={`hidden gap-6 border-b border-line px-4 py-2.5 text-xs text-slate-400 lg:grid ${COLS}`}>
        <span>Vehicle</span><span>Route</span><span className="text-right">Speed</span><span>Driver headroom</span><span>Limit in</span><span>Risk</span>
      </div>
      <ul className="divide-y divide-line">
        {[...fleet].sort((a, b) => rank(a) - rank(b)).map((t) => {
          const s = safety[t.vehicleId], ch = s?.cognitiveHeadroom;
          const driving = t.status === 'RUNNING';
          const ttc = ch?.predicted_seconds_to_critical;
          return (
            <li key={t.vehicleId}>
              <Link to={`/tracking?v=${encodeURIComponent(t.plateNumber)}`} className={`grid grid-cols-2 items-center gap-x-6 gap-y-3 px-4 py-3 transition-colors hover:bg-white/[0.03] ${COLS}`}>
                <div className="min-w-0"><p className="font-semibold">{t.plateNumber}</p><p className="truncate text-sm text-slate-400">{short(t.driverName) || 'No driver'}</p></div>
                <div className="order-last col-span-2 lg:order-none lg:col-span-1"><RouteLine progress={t.tripProgressPct} from={place(t.originName)} to={place(t.destinationName)} /></div>
                <p className="text-right text-lg font-medium">{Math.round(t.speed)}<span className="ml-1 text-xs font-normal text-slate-400">km/h</span></p>
                {driving && ch ? (
                  <>
                    <div className="col-span-2 flex items-center gap-3 lg:col-span-1">
                      <span className="w-11 text-lg font-medium">{Math.round(ch.cognitiveHeadroomIndex * 100)}%</span>
                      <div className="min-w-0 flex-1"><Trace data={ch} tone={TONES[ch.headroomLevel]} className="h-10" /></div>
                    </div>
                    <p className="text-sm"><span className="text-slate-400 lg:hidden">Limit in </span>{ttc == null ? '—' : ttc < 1 ? 'Now' : duration(ttc)}</p>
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
