import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useLive } from '../lib/live';
import { label, short, TONES, type Tone } from '../lib/format';
import { STAFF } from '../lib/roles';
import { t } from '../lib/i18n';
import { Badge, Bar, Button, Card, Empty, Field, Modal, Page, SearchBox, useToast } from '../components/ui';

interface Vehicle { id: string; plateNumber: string; model: string; manufacturer: string; status: string; healthScore: number; fuelLevel: number; driver?: { user?: { name: string } } }
const BLANK = { plateNumber: '', model: '', manufacturer: '' };
const level = (v: number): Tone => (v < 20 ? 'bad' : v < 40 ? 'warn' : 'good');

const Vehicles = () => {
  const { user } = useAuth();
  const { telemetry } = useLive();
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [q, setQ] = useState('');
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [removing, setRemoving] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();

  const load = useCallback(() => api.get('/vehicles').then((r) => setVehicles(r.data)).catch((e) => notify(errorText(e), 'bad')), [notify]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, done: string, close: () => void) => {
    setBusy(true);
    try { await fn(); close(); notify(done); load(); } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(false); }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (form) act(() => api.post('/vehicles', { ...form, plateNumber: form.plateNumber.trim().toUpperCase(), status: 'ACTIVE' }), 'Vehicle added', () => setForm(null));
  };
  const shown = (vehicles ?? []).filter((v) => `${v.plateNumber} ${v.model} ${v.manufacturer}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Page title="Vehicles" actions={<><SearchBox value={q} onChange={setQ} />{STAFF.includes(user?.role ?? '') && <Button kind="primary" icon={<Plus />} onClick={() => setForm(BLANK)}>Add vehicle</Button>}</>}>
      {shown.length === 0 ? <Card><Empty>{vehicles ? 'No vehicles' : 'Loading'}</Empty></Card> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {shown.map((v) => {
            const live = telemetry[v.id];
            const fuel = live?.fuelLevel ?? v.fuelLevel;
            return (
              <Card key={v.id} className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold">{v.plateNumber}</h2>
                    <p className="truncate text-sm text-muted" title={v.model}>{short(v.model)}</p>
                  </div>
                  <Badge tone={TONES[v.status]}>{label(v.status)}</Badge>
                </div>
                {([['Fuel', fuel], ['Health', v.healthScore]] as const).map(([name, value]) => (
                  <div key={name} className="space-y-1.5">
                    <div className="flex justify-between text-xs"><span className="text-muted">{t(name)}</span><span className="tabular-nums">{Math.round(value)}%</span></div>
                    <Bar label={name} value={value} tone={level(value)} />
                  </div>
                ))}
                <div className="flex h-8 items-center justify-between text-sm">
                  <span className="truncate text-ink-2">{short(v.driver?.user?.name) || <span className="text-muted">{t('No driver')}</span>}</span>
                  <span className="flex items-center gap-1 tabular-nums">
                    {live && `${Math.round(live.speed)} km/h`}
                    {user?.role === 'ADMIN' && (
                      <button type="button" aria-label={`Delete ${v.plateNumber}`} onClick={() => setRemoving(v)} className="-mr-2 rounded-lg p-2 text-muted hover:text-bad"><Trash2 className="size-4" /></button>
                    )}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {form && (
        <Modal title="Add vehicle" onClose={() => setForm(null)}>
          <form onSubmit={add} className="space-y-4">
            <Field label="Plate" required autoFocus placeholder="KA-04-AB-1234" value={form.plateNumber} onChange={(e) => setForm({ ...form, plateNumber: e.target.value })} />
            <Field label="Model" required value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
            <Field label="Make" required value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} />
            <Button type="submit" kind="primary" busy={busy} className="w-full">Add vehicle</Button>
          </form>
        </Modal>
      )}
      {removing && (
        <Modal title={t('Delete {name}?', { name: removing.plateNumber })} onClose={() => setRemoving(null)}>
          <p className="mb-5 text-sm text-ink-2">{t('Its trips and readings are deleted too.')}</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setRemoving(null)}>Cancel</Button>
            <Button kind="danger" busy={busy} onClick={() => act(() => api.delete(`/vehicles/${removing.id}`), 'Vehicle deleted', () => setRemoving(null))}>Delete</Button>
          </div>
        </Modal>
      )}
      {toast}
    </Page>
  );
};
export default Vehicles;
