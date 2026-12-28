import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Bar as ChartBar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../services/api';
import { useLive } from '../lib/live';
import { label, TONES, when } from '../lib/format';
import { useEntrance, useMagnet } from '../lib/motion';
import { useFleetMood } from '../lib/mood';
import { getLang, locale, t as tr } from '../lib/i18n';
import { ask, openAssistant } from '../lib/assistant';
import { byUrgency, FleetBoard, Spotlight } from '../components/FleetBoard';
import { FleetDiorama } from '../components/FleetDiorama';
import { Badge, Card, Count, Empty, Skeleton } from '../components/ui';

interface Kpis { totalVehicles: number; activeMissions: number; openIncidents: number; avgHealthScore: number }
interface Incident { id: string; eventType: string; severity: string; status: string; createdAt: string; vehicle?: { plateNumber: string } }
interface Day { date: string; warning: number; critical: number }

const Kpi = ({ to, name, value, unit, digits, note, alert }: { to: string; name: string; value?: number | null; unit?: string; digits?: number; note: string; alert?: boolean }) => (
  <Link data-enter to={to} className="lift group block rounded-3xl bg-surface p-5 shadow-card">
    <span className="flex items-center justify-between text-sm text-muted">{tr(name)}<ArrowRight className="size-4 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" /></span>
    <span className={`display mt-2 block text-5xl font-semibold leading-none ${alert ? 'text-bad' : ''}`}><Count value={value} digits={digits} />{unit && <span className="ml-1 text-xl text-muted">{unit}</span>}</span>
    <span className="mt-2 block text-sm text-ink-2">{tr(note)}</span>
  </Link>
);

const Dashboard = () => {
  const { telemetry, safety, connected } = useLive();
  const { bad, warn, driving } = useFleetMood();
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [open, setOpen] = useState<Incident[] | null>(null);
  const page = useRef<HTMLDivElement>(null);
  useEntrance(page);
  const magnet = useMagnet<HTMLAnchorElement>();

  useEffect(() => {
    const load = () => {
      api.get('/analytics/kpis').then((r) => setKpis(r.data)).catch(() => {});
      api.get('/safety/events?limit=100').then((r) => setOpen((r.data as Incident[]).filter((i) => i.status === 'OPEN').slice(0, 4))).catch(() => setOpen((o) => o ?? []));
      api.get('/analytics/trend').then((r) => setDays(r.data)).catch(() => {});
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);

  const fleet = byUrgency(Object.values(telemetry), safety);
  const total = days.reduce((n, d) => n + d.warning + d.critical, 0);
  const lowest = fleet.map((t) => (t.status === 'RUNNING' ? safety[t.vehicleId]?.cognitiveHeadroom.cognitiveHeadroomIndex : undefined)).filter((v): v is number => v !== undefined).sort((a, b) => a - b)[0];
  const headline = !connected && !fleet.length ? tr('Connecting to your fleet') : bad.length ? (bad.length === 1 ? tr('One driver needs you now') : tr('{n} drivers need you now', { n: bad.length })) : warn.length ? (warn.length === 1 ? tr('One driver is getting tired') : tr('{n} drivers are getting tired', { n: warn.length })) : tr(driving ? 'Everyone on the road is steady' : 'Nobody is driving right now');

  return (
    <div ref={page} className="mx-auto w-full max-w-[1480px] space-y-5 p-4 pb-32 md:space-y-6 md:p-8 lg:pb-12">
      <section className="grid items-center gap-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="relative z-10 py-4 lg:py-10">
          <h1 data-enter aria-live="polite" className="max-w-xl text-5xl font-semibold leading-[1.02] md:text-6xl xl:text-7xl">{headline}</h1>
          <p data-enter className="mt-5 max-w-md text-lg text-ink-2">{driving > 0 ? <>{tr('{n} of {all} vehicles are driving.', { n: driving, all: fleet.length })}{lowest !== undefined && ` ${tr('Lowest driver alertness: {n}%.', { n: Math.round(lowest * 100) })}`}</> : tr('Start a trip on the Live page to see it here.')}</p>
          <div data-enter className="mt-7 flex flex-wrap gap-3">
            <Link ref={magnet} to="/tracking" className="inline-flex h-12 items-center gap-2 rounded-2xl bg-accent px-6 font-semibold text-on-accent">{tr('Watch the road')} <ArrowRight className="size-4" /></Link>
            <button type="button" onClick={() => { openAssistant(true); void ask(getLang() === 'hi' ? 'सबसे पहले किस गाड़ी पर ध्यान दूँ?' : 'Which vehicle needs attention first?', ''); }} className="h-12 rounded-2xl bg-sand px-6 font-semibold text-ink hover:bg-[#e8ddca]">{tr('Ask what needs attention')}</button>
          </div>
        </div>
        <FleetDiorama fleet={fleet} safety={safety} className="h-72 sm:h-96 lg:h-[30rem]" />
      </section>

      <section aria-label={tr('Key figures')} className="grid grid-cols-2 gap-4 md:gap-5 xl:grid-cols-4">
        <Kpi to="/tracking" name="Driving now" value={fleet.filter((t) => t.status === 'RUNNING').length} note={tr('{n} vehicles in the fleet', { n: kpis?.totalVehicles ?? '—' })} />
        <Kpi to="/trips" name="Active trips" value={kpis?.activeMissions} note="On the road or paused" />
        <Kpi to="/incidents" name="Open incidents" value={kpis?.openIncidents} alert={!!kpis?.openIncidents} note={kpis?.openIncidents ? 'Waiting for someone' : 'All handled'} />
        <Kpi to="/vehicles" name="Fleet health" value={kpis?.avgHealthScore} digits={0} unit="%" note="Average of all vehicles" />
      </section>

      {/* Two uneven columns: cards keep their own height, like pins on a board. */}
      <div className="grid items-start gap-5 md:gap-6 lg:grid-cols-2">
        <div className="space-y-5 md:space-y-6">
          <div data-reveal>{fleet[0] && safety[fleet[0].vehicleId] ? <Spotlight t={fleet[0]} s={safety[fleet[0].vehicleId]} /> : <Card><Skeleton className="h-64" /></Card>}</div>
        </div>
        <div className="space-y-5 md:space-y-6">
        <div data-reveal><Card title="Open incidents" aside={<Link to="/incidents" className="text-sm text-muted hover:text-ink">{tr('View all')}</Link>}>
          {!open ? <div className="space-y-3"><Skeleton className="h-10" /><Skeleton className="h-10" /></div> : open.length === 0 ? <Empty>No open incidents</Empty> : (
            <ul className="divide-y divide-line">{open.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate font-medium">{label(i.eventType)}</p><p className="text-sm text-muted">{i.vehicle?.plateNumber}, {when(i.createdAt)}</p></div><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge></li>
            ))}</ul>
          )}
        </Card></div>
        <div data-reveal><Card title="Incidents, 7 days" aside={<div className="flex gap-3 text-xs text-ink-2"><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-bad" />{tr('Critical')}</span><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-marigold" />{tr('Warning')}</span></div>}>
          {total === 0 ? <Empty>None this week</Empty> : (
            <div className="h-56" role="img" aria-label={tr('Incidents, 7 days')}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={days} barCategoryGap="45%" margin={{ left: -28, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" />
                  <XAxis dataKey="date" tickFormatter={(d) => new Date(d).toLocaleDateString(locale(), { weekday: 'short' })} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: 'var(--color-sand)' }} labelFormatter={(d) => new Date(String(d)).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} contentStyle={{ background: 'var(--color-raised)', border: '1px solid var(--color-line)', borderRadius: 12, fontSize: 13 }} itemStyle={{ color: 'var(--color-ink)' }} />
                  <ChartBar dataKey="warning" name={tr('Warning')} stackId="a" fill="var(--color-marigold)" stroke="var(--color-surface)" strokeWidth={2} barSize={22} />
                  <ChartBar dataKey="critical" name={tr('Critical')} stackId="a" fill="var(--color-bad)" stroke="var(--color-surface)" strokeWidth={2} radius={[4, 4, 0, 0]} barSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card></div>
        </div>
      </div>

      <div data-reveal><FleetBoard fleet={fleet} safety={safety} /></div>
    </div>
  );
};
export default Dashboard;
