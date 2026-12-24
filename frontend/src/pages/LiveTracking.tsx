import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Hexagon, MapPin, Pause, Play, Plus, Square, Trash2, TriangleAlert, Undo2 } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useVehicleLive } from '../lib/live';
import { label, place, short, TONES } from '../lib/format';
import { AdasCameraFeed } from '../components/AdasCameraFeed';
import { MapTracker, type LatLng, type Zone } from '../components/MapTracker';
import { Lane, Plate } from '../components/Road';
import { HeadroomCard, ResponseCard, RiskCard } from '../components/Safety';
import { TripModal } from '../components/TripModal';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { Badge, Button, Card, Field, Modal, Page, Segmented, useToast } from '../components/ui';

const DEMOS = [['SCENARIO_A', 'Fatigue'], ['SCENARIO_B', 'Swerve'], ['SCENARIO_C', 'Recovery'], ['NORMAL', 'Normal']].map(([value, l]) => ({ value, label: l }));

const LiveTracking = () => {
  const vehicles = useVehicles();
  const [params, setParams] = useSearchParams();
  const plate = params.get('v') || vehicles[0]?.plateNumber || '';
  const { telemetry: t, safety, alert } = useVehicleLive(plate);
  const [route, setRoute] = useState<[number, number][]>();
  const [planning, setPlanning] = useState(false);
  const [demo, setDemo] = useState('NORMAL');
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
          <VehicleSelect vehicles={vehicles} value={plate} onChange={(v) => setParams({ v }, { replace: true })} />
          {driving && <Button icon={<Pause />} aria-label="Pause" title="Pause" onClick={() => post('/simulation/pause', {})} />}
          {status === 'PAUSED' && <Button icon={<Play />} aria-label="Resume" title="Resume" onClick={() => post('/simulation/resume', {})} />}
          {(driving || status === 'PAUSED') && <Button kind="danger" icon={<Square />} onClick={() => post('/simulation/stop', {}, 'Trip ended')}>End trip</Button>}
          <Button icon={<Hexagon />} aria-label="Zones" title="Zones" onClick={() => setListing(true)} />
          <Button kind="primary" icon={<Plus />} disabled={!plate} onClick={() => setPlanning(true)}>New trip</Button>
        </>
      }
    >
      {fresh && (
        <div role="alert" className={`flex items-center gap-3 rounded-2xl px-5 py-4 font-display text-2xl font-bold ${alert.stage >= 3 ? 'bg-bad text-slate-950' : 'bg-warn text-slate-950'}`}>
          <TriangleAlert className="size-7" /> {label(alert.eventType)} · {short(t?.driverName) || plate}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2 lg:h-[calc(100dvh-12rem)] lg:min-h-[34rem] lg:sticky lg:top-4">
          {draft && (
            <form onSubmit={saveZone} className="flex flex-wrap items-end gap-2 rounded-xl border border-warn/40 bg-surface p-3">
              <div className="min-w-40 flex-1"><Field label={draft.length < 3 ? 'Tap the map to mark corners' : 'Zone name'} required maxLength={60} value={zoneName} onChange={(e) => setZoneName(e.target.value)} /></div>
              <Button icon={<Undo2 />} aria-label="Undo corner" title="Undo corner" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))} />
              <Button onClick={() => setDraft(null)}>Cancel</Button>
              <Button type="submit" kind="primary" disabled={draft.length < 3}>Save</Button>
            </form>
          )}
          <div className="relative min-h-[34rem] flex-1 lg:min-h-0">
            <MapTracker latitude={t?.latitude} longitude={t?.longitude} heading={t?.heading} route={route} warn={safety?.cognitiveHeadroom.macroState === 'ADVISORY_ACTIVE'} zones={zones} draft={draft} onPoint={(p) => setDraft((d) => [...(d ?? []), p])} />
            <div className="pointer-events-none absolute left-3 top-3 z-[400] flex max-w-[calc(100%-8rem)] flex-wrap items-center gap-2">
              {plate && <Plate big>{plate}</Plate>}
              <span className="rounded-full bg-base"><Badge tone={TONES[status]}>{label(status)}</Badge></span>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[400] bg-gradient-to-t from-base via-base/90 to-transparent px-4 pb-6 pt-16 sm:px-5">
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <p><span className="num text-7xl sm:text-8xl">{t ? Math.round(t.speed) : '—'}</span><span className="ml-2 text-slate-300">km/h</span></p>
                <div className="flex gap-5 pb-1.5 sm:gap-7">
                  {gauges.map(([name, value, unit, bad]) => (
                    <p key={name}><span className="block text-sm text-slate-400">{name}</span><span className={`num text-3xl ${bad ? 'text-bad' : ''}`}>{value}</span> <span className="text-sm text-slate-400">{unit}</span></p>
                  ))}
                </div>
              </div>
              <Lane progress={t?.tripProgressPct ?? 0} speed={driving ? t?.speed ?? 0 : 0} color="var(--color-accent)" />
              <p className="flex justify-between gap-4 font-medium"><span>{place(t?.originName) || 'No trip'}</span><span>{place(t?.destinationName)}</span></p>
            </div>
          </div>
        </div>
        <div className="min-w-0 space-y-4">
          <AdasCameraFeed driving={driving} notify={notify} />
          <HeadroomCard data={safety?.cognitiveHeadroom} />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <RiskCard score={safety?.mlRisk.riskScorePct} level={safety?.mlRisk.riskLevel} factors={safety?.mlRisk.featureContributions} />
        <ResponseCard key={plate} data={safety} />
        <Card title="Demo" className="space-y-3">
          <Segmented label="Scenario" value={demo} options={DEMOS} onChange={async (scenario) => { if (await post('/simulation/trigger-scenario', { scenario })) setDemo(scenario); }} />
          <div className="flex flex-wrap gap-3">
            <Segmented label="Playback speed" value={scale} options={[1, 10, 50].map((v) => ({ value: v, label: `${v}×` }))} onChange={async (v) => { if (await post('/simulation/time-scale', { timeScale: v })) setScale(v); }} />
            <Button aria-pressed={gps} className={gps ? '!text-accent' : ''} icon={<MapPin />} onClick={toggleGps}>{gps ? 'Stop my GPS' : 'Use my GPS'}</Button>
          </div>
        </Card>
      </div>
      {listing && (
        <Modal title="Zones" onClose={() => setListing(false)}>
          <ul className="mb-4 divide-y divide-line">
            {zones.length === 0 && <li className="py-4 text-sm text-slate-500">No zones yet</li>}
            {zones.map((z) => (
              <li key={z.id} className="flex items-center justify-between py-1 text-sm">
                <span className="truncate">{z.name}</span>
                <button type="button" aria-label={`Delete ${z.name}`} onClick={() => removeZone(z.id)} className="rounded-lg p-2 text-slate-500 hover:text-bad"><Trash2 className="size-4" /></button>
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
