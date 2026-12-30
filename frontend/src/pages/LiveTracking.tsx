import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Clapperboard, Hexagon, MapPin, Pause, Play, Plus, Square, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useVehicleLive } from '../lib/live';
import { unlock } from '../lib/chime';
import { label, place, short, TONES } from '../lib/format';
import { t as tr } from '../lib/i18n';
import { useAlarm } from '../lib/alarm';
import { AdasCameraFeed } from '../components/AdasCameraFeed';
import { MapTracker, type LatLng, type Zone } from '../components/MapTracker';
import { RouteLine } from '../components/Trace';
import { StopHint } from '../components/StopHint';
import { BandCard, BlinkCard, HeadroomCard, ResponseCard, RiskCard } from '../components/Safety';
import { DemoStory } from '../components/DemoStory';
import { TripModal } from '../components/TripModal';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { Badge, Button, Card, Field, Modal, More, Page, Segmented, useToast } from '../components/ui';

const DEMOS = [['SCENARIO_A', 'Fatigue'], ['SCENARIO_B', 'Swerve'], ['SCENARIO_C', 'Recovery'], ['NORMAL', 'Normal']].map(([value, l]) => ({ value, label: l }));

const LiveTracking = () => {
  const vehicles = useVehicles();
  const [params, setParams] = useSearchParams();
  const plate = params.get('v') || (vehicles.find((v) => v.driverId) ?? vehicles[0])?.plateNumber || '';
  const { telemetry: t, safety, alert, stop } = useVehicleLive(plate);
  const [route, setRoute] = useState<[number, number][]>();
  const [planning, setPlanning] = useState(false);
  const [demo, setDemo] = useState('NORMAL');
  const [story, setStory] = useState(0);
  const [scale, setScale] = useState(1);
  const [gps, setGps] = useState(false);
  const watch = useRef<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [toast, notify] = useToast();
  const [zones, setZones] = useState<Zone[]>([]);
  const [draft, setDraft] = useState<LatLng[] | null>(null);
  const [zoneName, setZoneName] = useState('');
  const [listing, setListing] = useState(false);

  const loadZones = useCallback(() => api.get('/geofences').then((r) => setZones(r.data)).catch(() => {}), []);
  useEffect(() => { loadZones(); }, [loadZones]);
  const saveZone = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post('/geofences', { name: zoneName, polygon: draft }); setDraft(null); setZoneName(''); notify('Zone saved'); loadZones(); } catch (err) { notify(errorText(err), 'bad'); }
  };
  const removeZone = async (id: string) => {
    try { await api.delete(`/geofences/${id}`); loadZones(); } catch (err) { notify(errorText(err), 'bad'); }
  };

  const tripId = t?.tripId;
  useEffect(() => {
    setRoute(undefined);
    if (!tripId) return;
    const ctl = new AbortController();
    api.get(`/trips/${tripId}`, { signal: ctl.signal }).then((r) => setRoute(r.data.parsedGeometry)).catch(() => {});
    return () => ctl.abort();
  }, [tripId]);

  useEffect(() => {
    api.get('/simulation/time-scale').then((r) => setScale(r.data.timeScale)).catch(() => {});
    const tick = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => setDemo('NORMAL'), [plate]);

  const post = async (path: string, body: object, done?: string) => {
    try { await api.post(path, { vehicleId: plate, ...body }); if (done) notify(done); return true; } catch (e) { notify(errorText(e), 'bad'); return false; }
  };

  const stopGps = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setGps(false);
  }, []);
  useEffect(() => stopGps, [stopGps, plate]);
  const toggleGps = () => {
    if (gps) return stopGps();
    if (!navigator.geolocation) return notify('No GPS on this device', 'bad');
    setGps(true);
    watch.current = navigator.geolocation.watchPosition(
      ({ coords }) => api.post('/telemetry/ingest', {
        vehicleId: plate, latitude: coords.latitude, longitude: coords.longitude, speed: Math.max(0, (coords.speed ?? 0) * 3.6),
        ...(coords.heading != null && !Number.isNaN(coords.heading) ? { heading: coords.heading } : {})
      }).catch(() => {}),
      (e) => { stopGps(); notify(e.code === 1 ? 'Location blocked' : 'No GPS signal', 'bad'); },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
    );
  };

  const perHour = useAlarm().current;
  const status = t?.status ?? 'IDLE';
  const driving = status === 'RUNNING';
  const fresh = alert && driving && (alert.stage >= 2 || ['ZONE_ENTRY', 'OFF_ROUTE'].includes(alert.eventType)) && now - new Date(alert.timestamp).getTime() < 15000;

  const gauges: [string, string | number, string, boolean][] = [
    ['Engine', t ? Math.round(t.rpm) : '—', 'rpm', false],
    ['Temp', t ? Math.round(t.engineTemp) : '—', '°C', !!t && t.engineTemp > 105],
    ['Fuel', t ? Math.round(t.fuelLevel) : '—', '%', !!t && t.fuelLevel < 20]
  ];

  return (
    <Page
      title="Live"
      actions={
        <>
          <Badge tone={TONES[status]}>{label(status)}</Badge>
          <VehicleSelect vehicles={vehicles} value={plate} onChange={(v) => setParams({ v }, { replace: true })} />
          {driving && <Button icon={<Pause />} aria-label="Pause" title="Pause" onClick={() => post('/simulation/pause', {})} />}
          {status === 'PAUSED' && <Button icon={<Play />} aria-label="Resume" title="Resume" onClick={() => post('/simulation/resume', {})} />}
          {(driving || status === 'PAUSED') && <Button kind="danger" icon={<Square />} onClick={() => post('/simulation/stop', {}, 'Trip ended')}>End trip</Button>}
          <Button icon={<Clapperboard />} disabled={!driving} onClick={async () => { unlock(); if (await post('/simulation/trigger-scenario', { scenario: 'STORY' })) { setDemo(''); setStory(Date.now()); } }}>Demo</Button>
          <Button icon={<Hexagon />} aria-label="Zones" title="Zones" onClick={() => setListing(true)} />
          <Button kind="primary" icon={<Plus />} disabled={!plate} onClick={() => setPlanning(true)}>New trip</Button>
        </>
      }
    >
      {story > 0 && <DemoStory key={`${plate}-${story}`} data={safety?.cognitiveHeadroom} onClose={() => setStory(0)} />}
      {fresh && (
        <div role="alert" className={`flex items-center gap-3 display rounded-2xl px-5 py-4 text-2xl font-semibold leading-none ${alert.stage >= 3 ? 'bg-bad text-on-accent' : 'bg-marigold text-ink'}`}>
          <TriangleAlert className="size-5" /> {label(alert.eventType)} · {short(t?.driverName) || plate}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2 lg:h-[calc(100dvh-12rem)] lg:min-h-[34rem] lg:sticky lg:top-4">
          {draft && (
            <form onSubmit={saveZone} className="flex flex-wrap items-end gap-2 rounded-lg border border-warn/40 bg-surface p-3">
              <div className="min-w-40 flex-1"><Field label={draft.length < 3 ? 'Tap the map to mark corners' : 'Zone name'} required maxLength={60} value={zoneName} onChange={(e) => setZoneName(e.target.value)} /></div>
              <Button icon={<Undo2 />} aria-label="Undo corner" title="Undo corner" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))} />
              <Button onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" kind="primary" disabled={draft.length < 3}>Save</Button>
            </form>
          )}
          <div className="relative min-h-80 flex-1 lg:min-h-0">
            <MapTracker latitude={t?.latitude} longitude={t?.longitude} heading={t?.heading} stop={stop} route={route} warn={safety?.cognitiveHeadroom.macroState === 'ADVISORY_ACTIVE'} zones={zones} draft={draft} onPoint={(p) => setDraft((d) => [...(d ?? []), p])} />
          </div>
          {stop && driving && <div aria-label={tr('Safe stop')} className="flex items-center justify-between gap-4 rounded-2xl bg-surface px-5 py-3 shadow-card"><span className="text-sm text-muted">{tr('Safe stop')}</span><StopHint stop={stop} className="min-w-0 text-lg" /></div>}
          <div className="grid items-center gap-x-8 gap-y-4 rounded-2xl bg-surface p-5 shadow-card xl:grid-cols-[auto_1fr]">
            <div className="flex flex-wrap items-end gap-x-7 gap-y-3">
              <p className="display text-6xl font-semibold leading-none">{t ? Math.round(t.speed) : '—'}<span className="ml-1.5 text-[1rem] font-sans font-normal text-muted">km/h</span></p>
              {gauges.map(([name, value, unit, bad]) => (
                <p key={name}><span className="block text-xs text-muted">{tr(name)}</span><span className={`text-lg font-medium ${bad ? 'text-bad' : ''}`}>{value}</span> <span className="text-xs text-muted">{unit}</span></p>
              ))}
            </div>
            <RouteLine progress={t?.tripProgressPct ?? 0} from={place(t?.originName)} to={place(t?.destinationName)} />
          </div>
        </div>
        <div className="min-w-0 space-y-4">
          <AdasCameraFeed driving={driving} blinks={safety?.blinks} driverId={t?.driverId} vehicleId={t?.vehicleId} notify={notify} />
          <HeadroomCard data={safety?.cognitiveHeadroom} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <BlinkCard data={safety?.blinks} perHour={perHour} />
        <ResponseCard key={plate} data={safety} />
        <BandCard data={safety?.band} disabled={!driving} onSimulate={(on) => post('/simulation/band', { on })} />
        <RiskCard score={safety?.mlRisk.riskScorePct} level={safety?.mlRisk.riskLevel} factors={safety?.mlRisk.featureContributions} source={safety?.mlRisk.source} forecast={safety?.forecast} />
      </div>
      <Card>
        <More title="Demo controls">
          <div className="flex flex-wrap items-center gap-3">
            <Segmented label="Scenario" value={demo} options={DEMOS} onChange={async (scenario) => { if (await post('/simulation/trigger-scenario', { scenario })) { setDemo(scenario); setStory(0); } }} />
            <Segmented label="Playback speed" value={scale} options={[1, 10, 50].map((v) => ({ value: v, label: `${v}×` }))} onChange={async (v) => { if (await post('/simulation/time-scale', { timeScale: v })) setScale(v); }} />
            <Button aria-pressed={gps} className={gps ? '!text-accent' : ''} icon={<MapPin />} onClick={toggleGps}>{gps ? 'Stop my GPS' : 'Use my GPS'}</Button>
          </div>
        </More>
      </Card>
      {listing && (
        <Modal title="Zones" onClose={() => setListing(false)}>
          <ul className="mb-4 divide-y divide-line">
            {zones.length === 0 && <li className="py-4 text-sm text-muted">{tr('No zones yet')}</li>}
            {zones.map((z) => (
              <li key={z.id} className="flex items-center justify-between py-1 text-sm">
                <span className="truncate">{z.name}</span>
                <button type="button" aria-label={`Delete ${z.name}`} onClick={() => removeZone(z.id)} className="rounded-lg p-2 text-muted hover:text-bad"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
          <Button kind="primary" className="w-full" icon={<Plus />} onClick={() => { setListing(false); setDraft([]); }}>Draw zone</Button>
        </Modal>
      )}
      {planning && <TripModal plate={plate} driverId={vehicles.find((v) => v.plateNumber === plate)?.driverId} onClose={() => setPlanning(false)} onStarted={() => { setDemo('NORMAL'); notify('Trip started'); }} />}
      {toast}
    </Page>
  );
};
export default LiveTracking;
