import { useEffect, useState, type FormEvent } from 'react';
import api, { errorText } from '../services/api';
import { INDIAN_CITIES } from '../data/indian-cities';
import { short } from '../lib/format';
import { t } from '../lib/i18n';
import { FitBadge, isToday, type Fitness } from './FitCheck';
import { Button, Modal, Segmented, Select, Slider } from './ui';

const STATES = [...new Set(INDIAN_CITIES.map((c) => c.state))].sort();
const city = (id: string) => INDIAN_CITIES.find((c) => c.id === id)!;

const CitySelect = ({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) => (
  <Select label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    {STATES.map((s) => (
      <optgroup key={s} label={s}>
        {INDIAN_CITIES.filter((c) => c.state === s).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </optgroup>
    ))}
  </Select>
);

export const TripModal = ({ plate, driverId, onClose, onStarted }: { plate: string; driverId?: string | null; onClose: () => void; onStarted: () => void }) => {
  const [mode, setMode] = useState<'city' | 'corridor'>('city');
  const [drivers, setDrivers] = useState<{ id: string; user?: { name: string }; fitnessChecks?: Fitness[] }[]>([]);
  const [corridors, setCorridors] = useState<{ id: string; name: string; distanceKm: number }[]>([]);
  const [driver, setDriver] = useState(driverId ?? '');
  const [from, setFrom] = useState('hyderabad-ts');
  const [to, setTo] = useState('amritsar-pb');
  const [corridor, setCorridor] = useState('');
  const [speed, setSpeed] = useState(80);
  const [route, setRoute] = useState<{ distanceKm: number; durationHours: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/drivers').then((r) => { setDrivers(r.data); setDriver((d) => d || r.data[0]?.id || ''); }).catch(() => {});
    api.get('/simulation/corridors').then((r) => { setCorridors(r.data); setCorridor(r.data[0]?.id ?? ''); }).catch(() => {});
  }, []);
  useEffect(() => {
    setRoute(null);
    if (from === to) return;
    const ctl = new AbortController();
    const a = city(from), b = city(to);
    api.post('/simulation/calculate-route', { originLat: a.lat, originLng: a.lng, destLat: b.lat, destLng: b.lng }, { signal: ctl.signal }).then((r) => setRoute(r.data)).catch(() => {});
    return () => ctl.abort();
  }, [from, to]);

  const check = drivers.find((d) => d.id === driver)?.fitnessChecks?.[0];
  const tired = isToday(check) && check?.result === 'TIRED';

  const start = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const a = city(from), b = city(to);
    try {
      await api.post('/simulation/start', {
        vehicleId: plate, driverId: driver || undefined, speed,
        ...(mode === 'corridor' ? { corridorId: corridor } : { originLat: a.lat, originLng: a.lng, originName: a.hubName, destLat: b.lat, destLng: b.lng, destinationName: b.hubName })
      });
      onStarted();
      onClose();
    } catch (err) { setError(errorText(err)); setBusy(false); }
  };

  return (
    <Modal title={`${t('New trip')} · ${plate}`} onClose={onClose}>
      <form onSubmit={start} className="space-y-4">
        <Select label="Driver" value={driver} onChange={(e) => setDriver(e.target.value)}>
          {drivers.map((d) => <option key={d.id} value={d.id}>{short(d.user?.name)}</option>)}
        </Select>
        <div className="flex items-center justify-between text-sm"><span className="text-muted">{t('Fit check')}</span><FitBadge check={check} /></div>
        <Segmented label="Route type" value={mode} onChange={setMode} options={[{ value: 'city', label: 'Cities' }, { value: 'corridor', label: 'Highway' }]} />
        {mode === 'city' ? (
          <div className="grid grid-cols-2 gap-3"><CitySelect label="From" value={from} onChange={setFrom} /><CitySelect label="To" value={to} onChange={setTo} /></div>
        ) : (
          <Select label="Highway" value={corridor} onChange={(e) => setCorridor(e.target.value)}>
            {corridors.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.distanceKm} km</option>)}
          </Select>
        )}
        <Slider label="Cruising speed" min={30} max={110} value={speed} display={`${speed} km/h`} onChange={setSpeed} />
        {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
        <Button type="submit" kind="primary" busy={busy} disabled={mode === 'city' ? from === to : !corridor} className="w-full">
          {t(tired ? 'Start anyway' : 'Start')}{mode === 'city' && route ? ` · ${Math.round(route.distanceKm)} km, ${route.durationHours.toFixed(1)} h` : ''}
        </Button>
      </form>
    </Modal>
  );
};
