import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, MessageCircleQuestion } from 'lucide-react';
import api, { download, errorText } from '../services/api';
import { useAlarm } from '../lib/alarm';
import { ask, openAssistant } from '../lib/assistant';
import { getLang, t } from '../lib/i18n';
import { useVehicleLive } from '../lib/live';
import { toneOf } from '../lib/mood';
import { useEntrance } from '../lib/motion';
import { Contributions } from '../components/Charts';
import { BlinkCard, HeadroomCard, RiskCard } from '../components/Safety';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { Badge, Button, Card, Empty, More, Page, Skeleton, useToast } from '../components/ui';

type Maintenance = { available: false; reason: string } | { available: true; failure_score: number; alarm_threshold: number; alarm: boolean; percentile: number; contributions: { label: string; value: number | null; impact: number }[]; replay: { test_row: number; actually_failed: boolean } };
interface Readings { speed: number; engineTemp: number; batteryVoltage: number; fuelLevel: number; status: string }

/** One plain verdict per vehicle, with the reasons folded away. */
const VehicleCheck = () => {
  const vehicles = useVehicles();
  const [params, setParams] = useSearchParams();
  const plate = params.get('v') || (vehicles.find((v) => v.driverId) ?? vehicles[0])?.plateNumber || '';
  const { telemetry, safety } = useVehicleLive(plate);
  const perHour = useAlarm().current;
  const [got, setGot] = useState<{ plate: string; maintenance?: Maintenance; readings?: Readings | null; error?: string } | null>(null);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();
  const page = useRef<HTMLDivElement>(null);
  useEntrance(page);
  useEffect(() => {
    if (!plate) return;
    const ctl = new AbortController();
    api.get(`/ai/vehicles/${encodeURIComponent(plate)}/diagnostics`, { signal: ctl.signal }).then((r) => setGot({ plate, ...r.data })).catch((e) => { if (!ctl.signal.aborted) setGot({ plate, error: errorText(e) }); });
    return () => ctl.abort();
  }, [plate]);

  const now = got?.plate === plate ? got : null, m = now?.maintenance;
  // The verdict uses only this vehicle's own data. The brake model replays a Scania truck, so it stays out of it.
  const tone = telemetry ? toneOf(telemetry, safety) : 'mute';
  const hot = (telemetry?.engineTemp ?? 0) > 105, lowFuel = (telemetry?.fuelLevel ?? 100) < 20;
  const verdict = tone === 'bad' ? 'Stop this vehicle now' : hot ? 'The engine is too hot. Stop and let it cool' : tone === 'warn' ? 'The driver is getting tired. Plan a rest' : lowFuel ? 'Refuel soon' : tone === 'mute' ? 'This vehicle is not driving' : 'Safe to keep driving';
  const verdictTone = tone === 'bad' || hot ? 'text-bad' : tone === 'warn' || lowFuel ? 'text-warn' : 'text-good';
  const save = async () => { setBusy(true); try { await download(`/ai/vehicles/${encodeURIComponent(plate)}/report`, `diagnostics-${plate}.pdf`); } catch { notify('The report could not be made. Try again in a moment.', 'bad'); } finally { setBusy(false); } };

  return (
    <Page title="Vehicle check" actions={<VehicleSelect vehicles={vehicles} value={plate} onChange={(v) => setParams({ v }, { replace: true })} />}>
      <div ref={page} className="space-y-5">
        <section data-enter className="flex flex-wrap items-end justify-between gap-5 rounded-3xl bg-surface p-6 shadow-card md:p-8">
          <div className="min-w-0"><p className="text-muted">{plate}</p><h2 role="status" className={`mt-1 max-w-2xl text-4xl font-semibold leading-tight ${verdictTone}`}>{t(verdict)}</h2>
            <dl className="mt-5 flex flex-wrap gap-x-8 gap-y-3">{([['Speed', telemetry && Math.round(telemetry.speed), 'km/h'], ['Engine', telemetry && Math.round(telemetry.engineTemp), '°C'], ['Battery', telemetry?.batteryVoltage.toFixed(1), 'V'], ['Fuel', telemetry && Math.round(telemetry.fuelLevel), '%']] as const).map(([name, v, unit]) => <div key={name}><dt className="text-xs text-muted">{t(name)}</dt><dd className="text-xl font-medium">{v ?? '—'} <span className="text-sm text-muted">{unit}</span></dd></div>)}</dl></div>
          <div className="flex flex-wrap gap-2"><Button kind="primary" icon={<MessageCircleQuestion />} disabled={!plate} onClick={() => { openAssistant(true); void ask(getLang() === 'hi' ? 'इस गाड़ी की स्थिति क्या है?' : 'What is the status of this vehicle?', plate); }}>Ask Buddy</Button><Button icon={<FileDown />} busy={busy} disabled={!plate} onClick={save}>PDF report</Button></div>
        </section>
        <div className="grid items-start gap-5 lg:grid-cols-3">
          <div data-enter><HeadroomCard data={safety?.cognitiveHeadroom} /></div>
          <div data-enter><BlinkCard data={safety?.blinks} perHour={perHour} /></div>
          <div data-enter><RiskCard score={safety?.mlRisk.riskScorePct} level={safety?.mlRisk.riskLevel} factors={safety?.mlRisk.featureContributions} source={safety?.mlRisk.source} /></div>
        </div>
        <div data-enter><Card title="Brake system" aside={m?.available && <Badge>Example</Badge>}>
          {!now ? <Skeleton className="h-20" /> : now.error ? <Empty>{now.error}</Empty> : !m?.available ? <Empty>The brake model is not installed</Empty> : (
            <>
              <p className="text-ink-2">{t('Example data from a Scania truck, because this vehicle does not send these sensors yet.')}</p>
              <p className="mt-2 text-lg">{t(m.alarm ? 'That truck shows signs seen before air system failures.' : 'That truck shows no sign of an air system failure.')}</p>
              <div className="mt-3"><More title="Why this score">
                <div className="grid gap-6 md:grid-cols-[auto_1fr]"><div className="max-w-56 text-sm text-ink-2"><p>{t('Higher than {n}% of trucks', { n: m.percentile })}</p><button type="button" onClick={() => setTold(plate)} className="mt-3 rounded-xl border border-line px-3 py-2 text-left font-medium hover:bg-sand">{told === plate ? `${t(m.replay.actually_failed ? 'The air system really failed.' : 'The air system did not fail.')} ${t(m.alarm === m.replay.actually_failed ? 'The model was right.' : 'The model was wrong.')}` : t('Show what really happened')}</button></div>
                  <Contributions items={m.contributions.map((c) => ({ label: c.label, impact: c.impact }))} unit="" /></div>
              </More></div>
            </>
          )}
        </Card></div>
      </div>
      {toast}
    </Page>
  );
};
export default VehicleCheck;
