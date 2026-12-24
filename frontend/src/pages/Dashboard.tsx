import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar as ChartBar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useLive } from '../lib/live';
import { label, TONES } from '../lib/format';
import { FleetBoard } from '../components/FleetBoard';
import { Badge, Card, Empty, Page, Stat } from '../components/ui';

interface Kpis { totalVehicles: number; activeMissions: number; openIncidents: number; avgHealthScore: number }
interface Incident { id: string; eventType: string; severity: string; status: string; createdAt: string; vehicle?: { plateNumber: string } }
interface Day { date: string; warning: number; critical: number }

const Dashboard = () => {
  const { telemetry, safety } = useLive();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [days, setDays] = useState<Day[]>([]);

  const [open, setOpen] = useState<Incident[]>([]);

  useEffect(() => {
    const load = () => {
      api.get('/analytics/kpis').then((r) => setKpis(r.data)).catch(() => {});
      api.get('/safety/events?limit=100').then((r) => setOpen((r.data as Incident[]).filter((i) => i.status === 'OPEN').slice(0, 4))).catch(() => {});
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
      <div className="stats grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-white/10 lg:grid-cols-4">
        <Stat label="Driving now" value={moving} unit={kpis ? `of ${kpis.totalVehicles}` : undefined} />
        <Stat label="Active trips" value={kpis?.activeMissions ?? '—'} />
        <Stat label="Open incidents" value={kpis?.openIncidents ?? '—'} tone={kpis?.openIncidents ? 'bad' : undefined} />
        <Stat label="Fleet health" value={kpis?.avgHealthScore ?? '—'} unit="%" />
      </div>
      <FleetBoard fleet={fleet} safety={safety} />
      <div className="grid gap-4 xl:grid-cols-5">
        <Card title="Latest open" className="xl:col-span-2" aside={<Link to="/incidents" className="text-sm text-slate-400 hover:text-white">View all</Link>}>
          {open.length === 0 ? <Empty>None open</Empty> : (
            <ul className="divide-y divide-line">
              {open.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0"><p className="truncate font-medium">{label(i.eventType)}</p><p className="text-sm text-slate-400">{i.vehicle?.plateNumber}</p></div>
                  <div className="text-right"><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge><p className="mt-1 text-xs text-slate-400">{new Date(i.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Incidents, 7 days"
          className="xl:col-span-3"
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
                  <XAxis dataKey="date" tickFormatter={(d) => new Date(d).toLocaleDateString(undefined, { weekday: 'short' })} tick={{ fill: '#a0a398', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#a0a398', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgb(255 255 255 / 0.04)' }}
                    labelFormatter={(d) => new Date(String(d)).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    contentStyle={{ background: 'var(--color-raised)', border: '1px solid var(--color-line)', borderRadius: 8, fontSize: 13 }}
                    itemStyle={{ color: '#f4f5ef' }}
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
