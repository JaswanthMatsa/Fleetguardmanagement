import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { label, short, type Tone } from '../lib/format';
import { t } from '../lib/i18n';
import { Button, Card, Field, Modal, Select } from './ui';

interface Person { id: string; name: string; email: string; role: string }
const BLANK = { name: '', email: '', role: 'FLEET_MANAGER' };

/** Office logins. Drivers have their own page. */
export const Team = ({ notify }: { notify: (text: string, tone?: Tone) => void }) => {
  const me = useAuth().user;
  const [people, setPeople] = useState<Person[]>([]);
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [login, setLogin] = useState<{ email: string; tempPassword: string } | null>(null);
  const [asking, setAsking] = useState<{ person: Person; what: 'delete' | 'reset' } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get('/users').then((r) => setPeople(r.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);

  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); load(); } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(false); } };
  const add = (e: FormEvent) => { e.preventDefault(); run(async () => { const { data } = await api.post('/users', form); setForm(null); setLogin(data); }); };
  const confirm = () => asking && run(async () => {
    if (asking.what === 'delete') { await api.delete(`/users/${asking.person.id}`); notify('Deleted'); }
    else { const { data } = await api.post(`/users/${asking.person.id}/password`); setLogin(data); }
    setAsking(null);
  });

  const change = (p: Person, role: string) => run(async () => { await api.patch(`/users/${p.id}/role`, { role }); notify('Saved'); });

  return (
    <Card title="Team" aside={<Button icon={<Plus />} onClick={() => setForm(BLANK)}>Add</Button>}>
      <ul className="divide-y divide-line">
        {people.map((p) => (
          <li key={p.id} className="flex items-center gap-1 py-2">
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium" title={p.email}>{short(p.name)}</p><p className="truncate text-xs text-muted">{p.id === me?.id ? label(p.role) : p.email}</p></div>
            {p.id !== me?.id && <>
              <select aria-label={t('Role for {name}', { name: short(p.name) })} value={p.role} disabled={busy} onChange={(e) => change(p, e.target.value)} className="h-8 rounded-lg border border-line bg-surface px-1.5 text-xs">{['MEMBER', 'MAINTENANCE_MANAGER', 'FLEET_MANAGER', 'ADMIN'].map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>
              <button type="button" aria-label={`New password for ${short(p.name)}`} title="New password" onClick={() => setAsking({ person: p, what: 'reset' })} className="rounded-lg p-2 text-muted hover:text-ink"><KeyRound className="size-4" /></button>
              <button type="button" aria-label={`Delete ${short(p.name)}`} title="Delete" onClick={() => setAsking({ person: p, what: 'delete' })} className="rounded-lg p-2 text-muted hover:text-bad"><Trash2 className="size-4" /></button>
            </>}
          </li>
        ))}
      </ul>
      {form && (
        <Modal title="Add to team" onClose={() => setForm(null)}>
          <form onSubmit={add} className="space-y-4">
            <Field label="Name" required autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Field label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{['FLEET_MANAGER', 'MAINTENANCE_MANAGER', 'ADMIN'].map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
            <Button type="submit" kind="primary" busy={busy} className="w-full">Add</Button>
          </form>
        </Modal>
      )}
      {asking && (
        <Modal title={t(asking.what === 'delete' ? 'Delete {name}?' : 'New password for {name}?', { name: short(asking.person.name) })} onClose={() => setAsking(null)}>
          <p className="mb-4 text-sm text-ink-2">{t('They will be signed out.')}</p>
          <Button kind={asking.what === 'delete' ? 'danger' : 'primary'} busy={busy} className="w-full" onClick={confirm}>{asking.what === 'delete' ? 'Delete' : 'Create password'}</Button>
        </Modal>
      )}
      {login && (
        <Modal title="Sign-in details" onClose={() => setLogin(null)}>
          <dl className="space-y-3 text-sm"><div><dt className="text-muted">{t('Email')}</dt><dd className="font-medium">{login.email}</dd></div><div><dt className="text-muted">{t('Password, shown once')}</dt><dd className="select-all font-mono text-lg">{login.tempPassword}</dd></div></dl>
        </Modal>
      )}
    </Card>
  );
};
