import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, MapPin, Pause, Play, Plus, Square, TriangleAlert } from 'lucide-react';
import api, { errorText } from '../services/api';
import { useVehicleLive } from '../lib/live';
import { label, short, TONES } from '../lib/format';
import { AdasCameraFeed } from '../components/AdasCameraFeed';
import { MapTracker } from '../components/MapTracker';
import { HeadroomCard, ResponseCard, RiskCard } from '../components/Safety';
import { TripModal } from '../components/TripModal';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { Badge, Bar, Button, Card, Page, Segmented, Stat, useToast } from '../components/ui';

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
  const fresh = alert && driving && alert.stage >= 2 && now - new Date(alert.timestamp).getTime() < 15000;

  return (
    <Page
      title="Live"
      actions={
        <>
          <VehicleSelect vehicles={vehicles} value={plate} onChange={(v) => setParams({ v }, { replace: true })} />
          {driving && <Button icon={<Pause />} aria-label="Pause" title="Pause" onClick={() => post('/simulation/pause', {})} />}
          {status === 'PAUSED' && <Button icon={<Play />} aria-label="Resume" title="Resume" onClick={() => post('/simulation/resume', {})} />}
          {(driving || status === 'PAUSED') && <Button kind="danger" icon={<Square />} onClick={() => post('/simulation/stop', {}, 'Trip ended')}>End trip</Button>}
          <Button kind="primary" icon={<Plus />} disabled={!plate} onClick={() => setPlanning(true)}>New trip</Button>
        </>
      }
    >
      {fresh && (
        <div role="alert" className={`flex items-center gap-3 rounded-xl border px-4 py-3 font-medium ${alert.stage >= 3 ? 'border-bad bg-bad/20 text-rose-100' : 'border-warn bg-warn/15 text-amber-100'}`}>
          <TriangleAlert className="size-5" /> {label(alert.eventType)} · {short(t?.driverName) || plate}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
          <Card>
            <div className="mb-3 flex items-center justify-between gap-3 text-sm">
              <p className="flex min-w-0 items-center gap-2 font-medium">
                <span className="truncate" title={t?.originName}>{short(t?.originName) || 'No trip'}</span>
                {t?.destinationName && <><ArrowRight className="size-3.5 shrink-0 text-slate-500" /><span className="truncate" title={t.destinationName}>{short(t.destinationName)}</span></>}
              </p>
              <Badge tone={TONES[status]}>{label(status)}</Badge>
            </div>
            <Bar label="Trip progress" value={t?.tripProgressPct ?? 0} />
          </Card>
          <div className="min-h-80 flex-1">
            <MapTracker latitude={t?.latitude} longitude={t?.longitude} heading={t?.heading} route={route} warn={safety?.cognitiveHeadroom.macroState === 'ADVISORY_ACTIVE'} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Speed" value={t ? Math.round(t.speed) : '—'} unit="km/h" />
            <Stat label="Engine" value={t ? Math.round(t.rpm) : '—'} unit="rpm" />
            <Stat label="Temp" value={t ? Math.round(t.engineTemp) : '—'} unit="°C" tone={t && t.engineTemp > 105 ? 'bad' : undefined} />
            <Stat label="Fuel" value={t ? Math.round(t.fuelLevel) : '—'} unit="%" tone={t && t.fuelLevel < 20 ? 'bad' : undefined} />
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
      {planning && <TripModal plate={plate} driverId={vehicles.find((v) => v.plateNumber === plate)?.driverId} onClose={() => setPlanning(false)} onStarted={() => { setDemo('NORMAL'); notify('Trip started'); }} />}
      {toast}
    </Page>
  );
};
export default LiveTracking;
