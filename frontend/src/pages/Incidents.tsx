import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Archive, Check, Download, Eye, FileText, UserPlus } from 'lucide-react';
import api, { download, errorText } from '../services/api';
import { useLive } from '../lib/live';
import { STAFF } from '../lib/roles';
import { t } from '../lib/i18n';
import { label, short, TONES, when } from '../lib/format';
import { Badge, Button, Card, Empty, Field, Modal, Page, Segmented, useMore, useToast } from '../components/ui';

type Status = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED' | 'ARCHIVED';
interface Incident {
  id: string; eventType: string; severity: string; earValue?: number | null; closureDuration?: number | null; status: Status; notes?: string | null; createdAt: string;
  assignee?: { id: string; name: string } | null;
  vehicle?: { plateNumber: string }; driver?: { user?: { name: string } };
}

const Incidents = () => {
  const { alert } = useLive();
  const [items, setItems] = useState<Incident[] | null>(null);
  const [status, setStatus] = useState<Status | 'ALL'>('OPEN');
  const [severity, setSeverity] = useState('ALL');
  const [resolving, setResolving] = useState<Incident | null>(null);
  const [assigning, setAssigning] = useState<Incident | null>(null);
  const [team, setTeam] = useState<{ id: string; name: string; role: string }[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [toast, notify] = useToast();

  const load = useCallback(() => api.get('/safety/events', { params: { limit: 200 } }).then((r) => setItems(r.data)).catch((e) => notify(errorText(e), 'bad')), [notify]);
  useEffect(() => { load(); }, [load, alert]);

  useEffect(() => { api.get('/users').then((r) => setTeam(r.data.filter((u: { role: string }) => STAFF.includes(u.role)))).catch(() => {}); }, []);

  const update = async (id: string, body: { status?: Status; notes?: string; assigneeId?: string | null }) => {
    setBusy(id);
    try {
      const { data } = await api.patch(`/safety/events/${id}`, body);
      setItems((all) => (all ?? []).map((i) => (i.id === id ? data : i)));
      setResolving(null);
      setAssigning(null);
      notify(body.status ? t({ ACKNOWLEDGED: 'Marked seen', RESOLVED: 'Marked resolved', ARCHIVED: 'Marked archived', OPEN: 'Opened again' }[data.status as Status]) : data.assignee ? t('Assigned to {name}', { name: short(data.assignee.name) }) : 'Unassigned');
    } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(''); }
  };
  const save = (url: string, file: string) => download(url, file).catch(() => notify('Export failed', 'bad'));
  const count = (s: Status) => (items ?? []).filter((i) => i.status === s).length;
  const shown = (items ?? []).filter((i) => (status === 'ALL' ? i.status !== 'ARCHIVED' : i.status === status) && (severity === 'ALL' || i.severity === severity));

  const [page, more] = useMore(shown);

  return (
    <Page title="Incidents" actions={<><Button icon={<FileText />} onClick={() => save('/safety/report?days=30', 'safety-report-30d.pdf')}>PDF</Button><Button icon={<Download />} onClick={() => save('/safety/export', 'incidents.csv')}>CSV</Button></>}>
      <div className="flex flex-wrap gap-3">
        <Segmented<Status | 'ALL'> label="Status" value={status} onChange={setStatus} options={[
          { value: 'OPEN', label: `${t('Open')} ${count('OPEN')}` }, { value: 'ACKNOWLEDGED', label: `${t('Seen')} ${count('ACKNOWLEDGED')}` },
          { value: 'RESOLVED', label: `${t('Resolved')} ${count('RESOLVED')}` }, { value: 'ALL', label: 'All' }, { value: 'ARCHIVED', label: 'Archived' }
        ]} />
        <Segmented label="Severity" value={severity} onChange={setSeverity} options={[{ value: 'ALL', label: 'Any' }, { value: 'CRITICAL', label: 'Critical' }, { value: 'WARNING', label: 'Warning' }]} />
      </div>
      <Card className="!p-0">
        {shown.length === 0 ? <Empty>{items ? 'Nothing here' : 'Loading'}</Empty> : (
          <ul className="divide-y divide-line">
            {page.map((i) => (
              <li key={i.id} className="grid grid-cols-[1fr_auto] items-center gap-x-4 px-4 py-3 md:grid-cols-[6.5rem_1fr_9rem_7rem_15rem]">
                <span className="hidden md:block"><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge></span>
                <div className="min-w-0">
                  <p className="truncate font-medium">{label(i.eventType)}{i.closureDuration ? <span className="font-normal text-muted"> · {t('eyes closed {n} s', { n: i.closureDuration.toFixed(1) })}</span> : null}</p>
                  <p className="truncate text-xs text-muted" title={i.notes ?? undefined}>{i.vehicle?.plateNumber ?? t('Unknown vehicle')} · {short(i.driver?.user?.name) || t('No driver')}{i.assignee && ` · ${short(i.assignee.name)}`}{i.notes && ` · ${i.notes}`}</p>
                  <p className="mt-1.5 flex items-center gap-2 text-xs text-muted md:hidden"><Badge tone={TONES[i.severity]}>{label(i.severity)}</Badge>{when(i.createdAt)}</p>
                </div>
                <time className="hidden text-sm tabular-nums text-muted md:block">{when(i.createdAt)}</time>
                <span className="hidden md:block">{status === 'ALL' && <Badge tone={TONES[i.status]}>{label(i.status)}</Badge>}</span>
                <div className="flex justify-end gap-2">
                  {i.status === 'OPEN' && <Button icon={<Eye />} title="Mark seen" aria-label="Mark seen" busy={busy === i.id} onClick={() => update(i.id, { status: 'ACKNOWLEDGED' })} />}
                  {(i.status === 'OPEN' || i.status === 'ACKNOWLEDGED') && <Button icon={<UserPlus />} title="Assign" aria-label="Assign" onClick={() => setAssigning(i)} />}
                  {i.status === 'RESOLVED' && <Button icon={<Archive />} title="Archive" aria-label="Archive" busy={busy === i.id} onClick={() => update(i.id, { status: 'ARCHIVED' })} />}
                  {(i.status === 'OPEN' || i.status === 'ACKNOWLEDGED') && <Button icon={<Check />} aria-label="Resolve" onClick={() => { setNote(i.notes ?? ''); setResolving(i); }}><span className="hidden md:inline">{t('Resolve')}</span></Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {more}
      </Card>
      {assigning && (
        <Modal title="Assign incident" onClose={() => setAssigning(null)}>
          <ul className="space-y-2">
            {team.map((u) => <li key={u.id}><Button className="w-full" kind={assigning.assignee?.id === u.id ? 'primary' : 'ghost'} busy={busy === assigning.id} onClick={() => update(assigning.id, { assigneeId: u.id })}>{short(u.name)}</Button></li>)}
            {assigning.assignee && <li><Button className="w-full" onClick={() => update(assigning.id, { assigneeId: null })}>No one</Button></li>}
          </ul>
        </Modal>
      )}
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
