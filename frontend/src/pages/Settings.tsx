import { useEffect, useState, type FormEvent } from 'react';
import api, { errorText } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useLive } from '../lib/live';
import { when } from '../lib/format';
import { Team } from '../components/Team';
import { Badge, Button, Card, Page, Slider, useToast } from '../components/ui';

interface Notify { channels: string[]; recent: { at: string; channel: string; ok: boolean; error?: string }[]; mqtt: string; deviceToken: boolean }
const CHANNELS = [['webhook', 'Webhook'], ['sms', 'SMS'], ['email', 'Email']];

const Settings = () => {
  const admin = useAuth().user?.role === 'ADMIN';
  const { connected } = useLive();
  const [ear, setEar] = useState(0.22);
  const [closure, setClosure] = useState(1.5);
  const [camera, setCamera] = useState<boolean | null>(null);
  const [database, setDatabase] = useState('');
  const [alerts, setAlerts] = useState<Notify | null>(null);
  const [busy, setBusy] = useState('');
  const [toast, notify] = useToast();

  const loadAlerts = () => api.get('/notifications/status').then((r) => setAlerts(r.data)).catch(() => {});
  useEffect(() => {
    loadAlerts();
    api.get('/health').then((r) => setDatabase(r.data.database)).catch(() => {});
    api.get('/adas/status').then(({ data }) => {
      setCamera(data.edge_worker_status !== 'offline');
      if (data.metrics?.earThreshold) setEar(data.metrics.earThreshold);
      if (data.metrics?.closureWarningSec) setClosure(data.metrics.closureWarningSec);
    }).catch(() => setCamera(false));
  }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('save');
    try { await api.post('/adas/config', { ear_threshold: ear, closure_warning_sec: closure }); notify('Saved'); } catch (err) { notify(errorText(err), 'bad'); } finally { setBusy(''); }
  };
  const test = async () => {
    setBusy('test');
    try {
      const { data } = await api.post('/notifications/test');
      const bad = data.results.filter((r: { ok: boolean }) => !r.ok).length;
      notify(bad ? `${bad} failed` : 'Test sent', bad ? 'bad' : 'good');
      loadAlerts();
    } catch (err) { notify(errorText(err), 'bad'); } finally { setBusy(''); }
  };
  const row = (name: string, on: boolean | undefined, text: string) => (
    <div key={name} className="flex items-center justify-between py-2.5 text-sm">
      <span className="text-ink-2">{name}</span>
      <Badge tone={on ? 'good' : 'mute'}>{text}</Badge>
    </div>
  );

  return (
    <Page title="Settings">
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card title="Drowsiness detection">
          <form onSubmit={save} className="space-y-5">
            <Slider label="Eyes count as closed below" min={0.1} max={0.35} step={0.01} value={ear} display={ear.toFixed(2)} disabled={!admin} onChange={setEar} />
            <Slider label="Warn after" min={0.4} max={5} step={0.1} value={closure} display={`${closure.toFixed(1)} s`} disabled={!admin} onChange={setClosure} />
            {admin && <Button type="submit" kind="primary" busy={busy === 'save'} disabled={!camera} className="w-full">{camera === false ? 'Camera offline' : 'Save'}</Button>}
          </form>
        </Card>
        <Card title="Critical alerts" aside={admin && <Button busy={busy === 'test'} disabled={!alerts?.channels.length} onClick={test}>Send test</Button>}>
          <div className="divide-y divide-line">
            {CHANNELS.map(([id, name]) => { const on = alerts?.channels.includes(id); return row(name, on, on ? 'On' : 'Not set up'); })}
            {alerts?.recent.slice(0, 3).map((r) => (
              <p key={r.at + r.channel} className="flex justify-between py-2.5 text-xs text-muted"><span>{r.channel} {r.ok ? 'sent' : `failed · ${r.error}`}</span><time>{when(r.at)}</time></p>
            ))}
          </div>
        </Card>
        <Card title="System">
          <div className="divide-y divide-line">
            {row('Live data', connected, connected ? 'Connected' : 'Offline')}
            {row('Camera', !!camera, camera ? 'Online' : 'Offline')}
            {row('Database', !!database, database || '—')}
            {row('MQTT', alerts?.mqtt === 'connected', alerts?.mqtt === 'connected' ? 'Connected' : alerts?.mqtt === 'connecting' ? 'Connecting' : 'Off')}
            {row('Device token', alerts?.deviceToken, alerts?.deviceToken ? 'Set' : 'Not set')}
          </div>
        </Card>
        {admin && <Team notify={notify} />}
      </div>
      {toast}
    </Page>
  );
};
export default Settings;
