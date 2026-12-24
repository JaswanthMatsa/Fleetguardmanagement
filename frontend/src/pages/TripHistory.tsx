import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import api, { errorText } from '../services/api';
import { label, plural, short, TONES, when } from '../lib/format';
import { Badge, Card, Empty, Page, SearchBox } from '../components/ui';

interface Trip {
  id: string; origin: string; destination: string; distance: number; estimatedDuration: number; status: string; startedAt?: string;
  vehicle?: { plateNumber: string }; driver?: { user?: { name: string } }; _count?: { driverSafetyEvents: number };
}

const TripHistory = () => {
  const [trips, setTrips] = useState<Trip[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    api.get('/trips').then((r) => setTrips(r.data)).catch((e) => setError(errorText(e)));
  }, []);
  const shown = (trips ?? []).filter((t) => [t.origin, t.destination, t.vehicle?.plateNumber, t.driver?.user?.name].join(' ').toLowerCase().includes(q.toLowerCase()));

  return (
    <Page title="Trips" actions={<SearchBox value={q} onChange={setQ} />}>
      <Card className="!p-0">
        {shown.length === 0 ? <Empty>{error || (trips ? 'No trips' : 'Loading')}</Empty> : (
          <ul className="divide-y divide-line">
            {shown.map((t) => (
              <li key={t.id} className="grid gap-x-6 gap-y-2 px-4 py-3.5 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <span className="truncate" title={t.origin}>{short(t.origin)}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-slate-500" />
                    <span className="truncate" title={t.destination}>{short(t.destination)}</span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-400">{t.vehicle?.plateNumber} · {short(t.driver?.user?.name)} · {when(t.startedAt)}</p>
                </div>
                <div className="flex items-center gap-5 text-sm tabular-nums">
                  <span className="md:w-20 md:text-right">{Math.round(t.distance)} km</span>
                  <span className="md:w-14 md:text-right">{t.estimatedDuration.toFixed(1)} h</span>
                  <span className={`md:w-20 md:text-right ${t._count?.driverSafetyEvents ? 'text-amber-300' : 'text-slate-500'}`}>{plural(t._count?.driverSafetyEvents ?? 0, 'alert')}</span>
                  <span className="md:w-28"><Badge tone={TONES[t.status]}>{label(t.status)}</Badge></span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </Page>
  );
};
export default TripHistory;
