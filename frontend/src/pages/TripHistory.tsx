import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Navigation } from 'lucide-react';
import api, { download, errorText } from '../services/api';
import { label, place, plural, short, TONES, when } from '../lib/format';
import { t } from '../lib/i18n';
import { Badge, Button, Card, Empty, Page, SearchBox, useMore, useToast } from '../components/ui';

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

  const [page, more] = useMore(shown);
  const [toast, notify] = useToast();

  return (
    <Page title="Trips" actions={<><SearchBox value={q} onChange={setQ} /><Link to="/trips/plan" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-3.5 text-sm font-semibold text-on-accent transition-colors hover:bg-accent/85"><Navigation className="size-4" />{t('Plan My Trip')}</Link></>}>
      <Card className="!p-0">
        {shown.length === 0 ? <Empty>{error || (trips ? 'No trips' : 'Loading')}</Empty> : (
          <ul className="divide-y divide-line">
            {page.map((t) => (
              <li key={t.id} className="grid gap-x-6 gap-y-2 px-4 py-3.5 md:grid-cols-[1fr_auto] md:items-center">
                <div className="min-w-0">
                  <p className="flex min-w-0 items-center gap-2 font-medium">
                    <span className="truncate" title={t.origin}>{place(t.origin)}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-muted" />
                    <span className="truncate" title={t.destination}>{place(t.destination)}</span>
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">{t.vehicle?.plateNumber} · {short(t.driver?.user?.name)} · {when(t.startedAt)}</p>
                </div>
                <div className="flex items-center gap-5 text-sm tabular-nums">
                  <span className="md:w-20 md:text-right">{Math.round(t.distance)} km</span>
                  <span className={`md:w-20 md:text-right ${t._count?.driverSafetyEvents ? 'text-warn' : 'text-muted'}`}>{t._count?.driverSafetyEvents ? plural(t._count.driverSafetyEvents, 'alert') : ''}</span>
                  <span className="md:w-28">{t.status !== 'COMPLETED' && <Badge tone={TONES[t.status]}>{label(t.status)}</Badge>}</span>
                  <Button icon={<FileText />} aria-label="PDF report" title="PDF report" onClick={() => download(`/trips/${t.id}/report`, `trip-${t.vehicle?.plateNumber ?? t.id}.pdf`).catch(() => notify('Report failed', 'bad'))} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {more}
      </Card>
      {toast}
    </Page>
  );
};
export default TripHistory;
