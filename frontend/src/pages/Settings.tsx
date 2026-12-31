import { useEffect, useState, type FormEvent } from 'react';
import api, { errorText } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { useLive } from '../lib/live';
import { when } from '../lib/format';
import { Team } from '../components/Team';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { WeatherCard } from '../components/WeatherCard';
import { useAlarm } from '../lib/alarm';
import { t } from '../lib/i18n';
import { Badge, Button, Card, More, Page, Slider, useToast } from '../components/ui';
import { STAFF } from '../lib/roles';

const LEVELS: Record<string, [string, string]> = { quiet: ['Quiet', 'Fewest interruptions. Catches the fewest tired drivers.'], balanced: ['Balanced', 'A good start for most fleets.'], early: ['Early', 'Warns soonest, and interrupts alert drivers more often.'] };

interface Notify { channels: string[]; recent: { at: string; channel: string; ok: boolean; error?: string }[]; mqtt: string; deviceToken: boolean }
const CHANNELS = [['webhook', 'Webhook'], ['sms', 'SMS'], ['email', 'Email']];

const Settings = () => {
  const role = useAuth().user?.role;
  const admin = role === 'ADMIN';
  // Everyone may set language and weather: they are personal, and kept in this browser.
  // Everything else configures the fleet, so it stays with the staff who are allowed to change it.
  const staff = STAFF.includes(role ?? '');
  const { connected } = useLive();
  const [ear, setEar] = useState(0.22);
  const [closure, setClosure] = useState(1.5);
  const [camera, setCamera] = useState<boolean | null>(null);
  const [database, setDatabase] = useState('');
  const [alerts, setAlerts] = useState<Notify | null>(null);
  const [busy, setBusy] = useState('');
  const [toast, notify] = useToast();
  const { alarm, choose } = useAlarm();

  const loadAlerts = () => api.get('/notifications/status').then((r) => setAlerts(r.data)).catch(() => {});
  useEffect(() => {
    if (!staff) return; // these endpoints are staff-only; asking would just earn a 403
    loadAlerts();
    api.get('/health').then((r) => setDatabase(r.data.database)).catch(() => {});
    api.get('/adas/status').then(({ data }) => {
      setCamera(data.edge_worker_status !== 'offline');
      if (data.metrics?.earThreshold) setEar(data.metrics.earThreshold);
      if (data.metrics?.closureWarningSec) setClosure(data.metrics.closureWarningSec);
    }).catch(() => setCamera(false));
  }, [staff]);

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
      notify(bad ? 'Test failed' : 'Test sent', bad ? 'bad' : 'good');
      loadAlerts();
    } catch (err) { notify(errorText(err), 'bad'); } finally { setBusy(''); }
  };
  const row = (name: string, on: boolean | undefined, text: string) => (
    <div key={name} className="flex items-center justify-between py-2.5 text-sm">
      <span className="text-ink-2">{t(name)}</span>
      <Badge tone={on ? 'good' : 'mute'}>{text}</Badge>
    </div>
  );

  return (
    <Page title="Settings">
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {staff && <Card title="Fatigue warnings" className="lg:col-span-2">
          <p className="text-ink-2">{t('How often may FleetGuard disturb a driver who is wide awake?')}</p>
          <div role="radiogroup" aria-label={t('Fatigue warnings')} className="mt-4 grid gap-3 sm:grid-cols-3">
            {alarm?.options.map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={o.id === alarm.level} onClick={() => choose(o.id).then(() => notify('Saved'), (e) => notify(errorText(e), 'bad'))} className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-colors ${o.id === alarm.level ? 'border-accent bg-sand/70' : 'border-line hover:bg-sand/40'}`}>
                <span className="font-semibold">{t(LEVELS[o.id][0])}</span>
                <span className="display mt-2 block text-3xl font-semibold leading-none">{o.perHour}</span><span className="text-xs text-muted">{t('false alerts an hour at most, on average')}</span>
                <span className="mt-2 block text-sm text-ink-2">{t(LEVELS[o.id][1])}</span>
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm text-muted">{t('The limits come from a study of 58 people. Check them with your own drivers before relying on them.')}</p>
        </Card>}
        <Card title="Language"><LanguageSwitch /></Card>
        <WeatherCard />
        {staff && <Card title="Closed eyes">
          <form onSubmit={save} className="space-y-5">
            <Slider label="Eyes count as closed below" min={0.1} max={0.35} step={0.01} value={ear} display={ear.toFixed(2)} disabled={!admin} onChange={setEar} />
            <Slider label="Warn after" min={0.4} max={5} step={0.1} value={closure} display={`${closure.toFixed(1)} s`} disabled={!admin} onChange={setClosure} />
            {admin && <Button type="submit" kind="primary" busy={busy === 'save'} disabled={!camera} className="w-full">{camera === false ? 'Camera offline' : 'Save'}</Button>}
          </form>
        </Card>}
        {staff && <Card title="Critical alerts" aside={admin && <Button busy={busy === 'test'} disabled={!alerts?.channels.length} onClick={test}>Send test</Button>}>
          <div className="divide-y divide-line">
            {CHANNELS.map(([id, name]) => { const on = alerts?.channels.includes(id); return row(name, on, on ? 'On' : 'Not set up'); })}
            {alerts?.recent.slice(0, 3).map((r) => (
              <p key={r.at + r.channel} className="flex justify-between py-2.5 text-xs text-muted"><span>{r.channel} {t(r.ok ? 'sent' : 'failed')}</span><time>{when(r.at)}</time></p>
            ))}
          </div>
        </Card>}
        {staff && <Card title="System">
          <div className="divide-y divide-line">
            {row('Live data', connected, connected ? 'Connected' : 'Offline')}
            {row('Camera', !!camera, camera ? 'Online' : 'Offline')}
          </div>
          <div className="mt-2 border-t border-line pt-2"><More title="Technical details">
            <div className="divide-y divide-line">
              {row('Database', !!database, database || '—')}
              {row('MQTT', alerts?.mqtt === 'connected', alerts?.mqtt === 'connected' ? 'Connected' : alerts?.mqtt === 'connecting' ? 'Connecting' : 'Off')}
              {row('Device token', alerts?.deviceToken, alerts?.deviceToken ? 'Set' : 'Not set')}
            </div>
          </More></div>
        </Card>}
        {admin && <Team notify={notify} />}
      </div>
      {toast}
    </Page>
  );
};
export default Settings;
