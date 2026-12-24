import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar as ChartBar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useLive } from '../lib/live';
import { label, riskLabel, riskTone, short, TONES } from '../lib/format';
import { Badge, Bar, Card, Empty, Page, Stat } from '../components/ui';

interface Kpis { totalVehicles: number; activeMissions: number; openIncidents: number; avgHealthScore: number }
interface Day { date: string; warning: number; critical: number }

const Dashboard = () => {
  const { telemetry, safety } = useLive();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [days, setDays] = useState<Day[]>([]);

  useEffect(() => {
    const load = () => {
      api.get('/analytics/kpis').then((r) => setKpis(r.data)).catch(() => {});
      api.get('/analytics/trend').then((r) => setDays(r.data)).catch(() => {});
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const fleet = Object.values(telemetry).sort((a, b) => a.plateNumber.localeCompare(b.plateNumber));
  const moving = fleet.filter((t) => t.status === 'RUNNING').length;
  const total = days.reduce((n, d) => n + d.warning + d.critical, 0);

  return (
    <Page title="Overview">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Driving now" value={moving} unit={kpis ? `of ${kpis.totalVehicles}` : undefined} />
        <Stat label="Active trips" value={kpis?.activeMissions ?? '—'} />
        <Stat label="Open incidents" value={kpis?.openIncidents ?? '—'} tone={kpis?.openIncidents ? 'bad' : undefined} />
        <Stat label="Fleet health" value={kpis?.avgHealthScore ?? '—'} unit="%" />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Fleet" className="xl:col-span-3">
          {fleet.length === 0 ? <Empty>Waiting for vehicles</Empty> : (
            <ul className="-mx-2 divide-y divide-line">
              {fleet.map((t) => {
                const s = safety[t.vehicleId];
                const pct = s && Math.round(s.cognitiveHeadroom.cognitiveHeadroomIndex * 100);
                return (
                  <li key={t.vehicleId}>
                    <Link to={`/tracking?v=${encodeURIComponent(t.plateNumber)}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 rounded-lg px-2 py-3 hover:bg-white/[0.03] sm:grid-cols-[1.3fr_5rem_1fr_6.5rem]">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{t.plateNumber}</p>
                        <p className="truncate text-xs text-slate-400">{short(t.driverName) || 'No driver'}</p>
                      </div>
                      <p className="text-right text-sm tabular-nums">{Math.round(t.speed)} <span className="text-xs text-slate-400">km/h</span></p>
                      <div className="space-y-1.5">
                        <p className="flex justify-between text-xs"><span className="text-slate-400">Headroom</span><span className="tabular-nums">{pct ?? '—'}{pct !== undefined && '%'}</span></p>
                        <Bar label="Headroom" value={pct ?? 0} tone={TONES[s?.cognitiveHeadroom.headroomLevel ?? ''] ?? 'mute'} />
                      </div>
                      <div className="text-right">
                        {t.status === 'RUNNING'
                          ? <Badge tone={riskTone(s?.mlRisk.riskLevel)}>{s ? `${riskLabel(s.mlRisk.riskLevel)} risk` : '—'}</Badge>
                          : <Badge>{label(t.status)}</Badge>}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Incidents, 7 days"
          className="xl:col-span-2"
          aside={
            <div className="flex gap-3 text-xs text-slate-300">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-bad" />Critical</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-warn" />Warning</span>
            </div>
          }
        >
          {total === 0 ? <Empty>None this week</Empty> : (
            <div className="h-60" role="img" aria-label={`${total} incidents in 7 days`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days} barCategoryGap="45%" margin={{ left: -28, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="rgb(255 255 255 / 0.07)" />
                  <XAxis dataKey="date" tickFormatter={(d) => new Date(d).toLocaleDateString(undefined, { weekday: 'short' })} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgb(255 255 255 / 0.04)' }}
                    labelFormatter={(d) => new Date(String(d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    contentStyle={{ background: 'var(--color-raised)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 13 }}
                    itemStyle={{ color: '#f1f5f9' }}
                  />
                  <ChartBar dataKey="warning" name="Warning" stackId="a" fill="var(--color-warn)" stroke="var(--color-surface)" strokeWidth={2} barSize={22} />
                  <ChartBar dataKey="critical" name="Critical" stackId="a" fill="var(--color-bad)" stroke="var(--color-surface)" strokeWidth={2} radius={[4, 4, 0, 0]} barSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
};
export default Dashboard;
