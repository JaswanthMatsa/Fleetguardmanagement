import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Download, Eye, FileText } from 'lucide-react';
import api, { download, errorText } from '../services/api';
import { useLive } from '../lib/live';
import { label, short, TONES, when } from '../lib/format';
import { Badge, Button, Card, Empty, Field, Modal, Page, Segmented, useMore, useToast } from '../components/ui';

type Status = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
interface Incident {
  id: string; eventType: string; severity: string; earValue?: number | null; closureDuration?: number | null; status: Status; notes?: string | null; createdAt: string;
  vehicle?: { plateNumber: string }; driver?: { user?: { name: string } };
}

const Incidents = () => {
  const { alert } = useLive();
  const [items, setItems] = useState<Incident[] | null>(null);
  const [status, setStatus] = useState<Status | 'ALL'>('OPEN');
  const [severity, setSeverity] = useState('ALL');
  const [resolving, setResolving] = useState<Incident | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, notify] = useToast();

  const load = useCallback(() => api.get('/safety/events', { params: { limit: 200 } }).then((r) => setItems(r.data)).catch((e) => notify(errorText(e), 'bad')), [notify]);
  useEffect(() => { load(); }, [load, alert]);

  const update = async (id: string, body: { status: Status; notes?: string }) => {
    setBusy(id);
    try {
      const { data } = await api.patch(`/safety/events/${id}`, body);
      setItems((all) => (all ?? []).map((i) => (i.id === id ? data : i)));
      setResolving(null);
      notify(`Marked ${label(data.status).toLowerCase()}`);
    } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(''); }
  };
  const save = (url: string, file: string) => download(url, file).catch(() => notify('Export failed', 'bad'));
  const count = (s: Status) => (items ?? []).filter((i) => i.status === s).length;
  const shown = (items ?? []).filter((i) => (status === 'ALL' || i.status === status) && (severity === 'ALL' || i.severity === severity));

  const [page, more] = useMore(shown);

  return (
    <Page title="Incidents" actions={<><Button icon={<FileText />} onClick={() => save('/safety/report?days=30', 'safety-report-30d.pdf')}>PDF</Button><Button icon={<Download />} onClick={() => save('/safety/export', 'incidents.csv')}>CSV</Button></>}>
      <div className="flex flex-wrap gap-3">
        <Segmented<Status | 'ALL'> label="Status" value={status} onChange={setStatus} options={[
          { value: 'OPEN', label: `Open ${count('OPEN')}` }, { value: 'ACKNOWLEDGED', label: `Seen ${count('ACKNOWLEDGED')}` },
          { value: 'RESOLVED', label: `Resolved ${count('RESOLVED')}` }, { value: 'ALL', label: 'All' }
        ]} />
        <Segmented label="Severity" value={severity} onChange={setSeverity} options={[{ value: 'ALL', label: 'Any' }, { value: 'CRITICAL', label: 'Critical' }, { value: 'WARNING', label: 'Warning' }]} />
      </div>
      <Card className="!p-0">
        {shown.length === 0 ? <Empty>{items ? 'Nothing here' : 'Loading'}</Empty> : (
          <ul className="divide-y divide-line">
            {page.map((i) => (
              <li key={i.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 md:grid-cols-[6.5rem_1fr_9rem_7rem_12rem]">
                <span className="hidden md:block"><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge></span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{label(i.eventType)}{i.closureDuration ? <span className="font-normal text-slate-400"> · eyes closed {i.closureDuration.toFixed(1)}s</span> : null}</p>
                  <p className="truncate text-xs text-slate-400" title={i.notes ?? undefined}>{i.vehicle?.plateNumber ?? 'Unknown vehicle'} · {short(i.driver?.user?.name) || 'No driver'}{i.notes && ` · ${i.notes}`}</p>
                  <p className="mt-1.5 flex items-center gap-2 text-xs text-slate-400 md:hidden"><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge>{when(i.createdAt)}</p>
                </div>
                <time className="hidden text-sm tabular-nums text-slate-400 md:block">{when(i.createdAt)}</time>
                <span className="hidden md:block">{status === 'ALL' && <Badge tone={TONES[i.status]}>{label(i.status)}</Badge>}</span>
                <div className="flex justify-end gap-2">
                  {i.status === 'OPEN' && <Button icon={<Eye />} title="Mark seen" aria-label="Mark seen" busy={busy === i.id} onClick={() => update(i.id, { status: 'ACKNOWLEDGED' })} />}
                  {i.status !== 'RESOLVED' && <Button icon={<Check />} aria-label="Resolve" onClick={() => { setNote(i.notes ?? ''); setResolving(i); }}><span className="hidden md:inline">Resolve</span></Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {more}
      </Card>
      {resolving && (
        <Modal title="Resolve incident" onClose={() => setResolving(null)}>
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); update(resolving.id, { status: 'RESOLVED', notes: note }); }} className="space-y-4">
            <Field label="What was done?" required autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
            <Button type="submit" kind="primary" busy={busy === resolving.id} className="w-full">Resolve</Button>
          </form>
        </Modal>
      )}
      {toast}
    </Page>
  );
};
export default Incidents;
