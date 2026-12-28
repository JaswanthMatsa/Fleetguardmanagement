import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { label, plural, short, TONES } from '../lib/format';
import { FitBadge, type Fitness } from '../components/FitCheck';
import { STAFF } from '../lib/roles';
import { t } from '../lib/i18n';
import { Badge, Bar, Button, Card, Empty, Field, Modal, Page, SearchBox, useToast } from '../components/ui';

interface Driver { fitnessChecks?: Fitness[]; id: string; licenseNumber?: string; safetyRating: number; status: string; user: { name: string; email: string }; vehicles?: { plateNumber: string }[]; _count?: { driverSafetyEvents: number; trips: number } }
const BLANK = { name: '', email: '', licenseNumber: '' };

const Drivers = () => {
  const { user } = useAuth();
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [removing, setRemoving] = useState<Driver | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();

  const load = useCallback(() => api.get('/drivers').then((r) => setDrivers(r.data)).catch((e) => notify(errorText(e), 'bad')), [notify]);
  useEffect(() => { load(); }, [load]);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post('/drivers', form);
      setForm(null);
      setCreated({ email: data.user.email, password: data.tempPassword });
      load();
    } catch (err) { notify(errorText(err), 'bad'); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    try { await api.delete(`/drivers/${removing.id}`); setRemoving(null); notify('Driver deleted'); load(); } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(false); }
  };
  const shown = (drivers ?? []).filter((d) => `${d.user?.name} ${d.licenseNumber} ${d.user?.email}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Page title="Drivers" actions={<><SearchBox value={q} onChange={setQ} />{STAFF.includes(user?.role ?? '') && <Button kind="primary" icon={<Plus />} onClick={() => setForm(BLANK)}>Add driver</Button>}</>}>
      {shown.length === 0 ? <Card><Empty>{drivers ? 'No drivers' : 'Loading'}</Empty></Card> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {shown.map((d) => (
            <Card key={d.id} className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold" title={d.user?.email}>{short(d.user?.name)}</h2>
                  <p className="truncate text-xs text-muted">{d.vehicles?.[0]?.plateNumber ?? t('No vehicle')}</p>
                </div>
                <Badge tone={TONES[d.status]}>{label(d.status)}</Badge>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs"><span className="text-muted">{t('Safety score')}</span><span className="tabular-nums">{Math.round(d.safetyRating)}</span></div>
                <Bar label="Safety score" value={d.safetyRating} tone={d.safetyRating >= 85 ? 'good' : d.safetyRating >= 70 ? 'warn' : 'bad'} />
              </div>
              {d.fitnessChecks && <div className="flex items-center justify-between text-xs"><span className="text-muted">{t('Fit check')}</span><FitBadge check={d.fitnessChecks[0]} /></div>}
              <div className="flex h-8 items-center justify-between text-sm tabular-nums text-ink-2">
                <span>{plural(d._count?.trips ?? 0, 'trip')}</span>
                <span className="flex items-center gap-1">
                  {plural(d._count?.driverSafetyEvents ?? 0, 'alert')}
                  {user?.role === 'ADMIN' && (
                    <button type="button" aria-label={`Delete ${short(d.user?.name)}`} onClick={() => setRemoving(d)} className="-mr-2 rounded-lg p-2 text-muted hover:text-bad"><Trash2 className="size-4" /></button>
                  )}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
      {form && (
        <Modal title="Add driver" onClose={() => setForm(null)}>
          <form onSubmit={add} className="space-y-4">
            <Field label="Name" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Field label="Licence" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} />
            <Button type="submit" kind="primary" busy={busy} className="w-full">Add driver</Button>
          </form>
        </Modal>
      )}
      {created && (
        <Modal title="Driver added" onClose={() => setCreated(null)}>
          <p className="mb-3 text-sm text-ink-2">{t("Share this sign-in now. The password won't be shown again.")}</p>
          <div className="space-y-1 rounded-lg border border-line bg-base p-3 text-sm select-all"><p>{created.email}</p><p className="font-semibold">{created.password}</p></div>
        </Modal>
      )}
      {removing && (
        <Modal title={t('Delete {name}?', { name: short(removing.user?.name) })} onClose={() => setRemoving(null)}>
          <p className="mb-5 text-sm text-ink-2">{t('Their sign-in and trips are deleted too.')}</p>
          <div className="flex justify-end gap-2"><Button onClick={() => setRemoving(null)}>Cancel</Button><Button kind="danger" busy={busy} onClick={remove}>Delete</Button></div>
        </Modal>
      )}
      {toast}
    </Page>
  );
};
export default Drivers;
