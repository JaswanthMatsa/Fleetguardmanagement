import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, MessageCircleQuestion, RotateCcw } from 'lucide-react';
import api, { download, errorText } from '../services/api';
import { ask, openAssistant } from '../lib/assistant';
import { label, riskLabel, riskTone } from '../lib/format';
import { useVehicleLive } from '../lib/live';
import { useEntrance } from '../lib/motion';
import { served, useResearch, type Model, type Research } from '../lib/research';
import { Bars, ConfusionMatrix, Contributions, DataTable, DotRange, Roc } from '../components/Charts';
import { HeadroomCard, ResponseCard } from '../components/Safety';
import { useVehicles, VehicleSelect } from '../components/VehicleSelect';
import { Badge, Button, Card, Count, Empty, Page, Segmented, Skeleton, useToast } from '../components/ui';

type Tab = 'vehicle' | 'evidence' | 'retrieval';
type Maintenance = { available: false; reason: string } | { available: true; failure_score: number; alarm_threshold: number; alarm: boolean; percentile: number; contributions: { feature: string; label: string; value: number | null; impact: number }[]; replay: { test_row: number; actually_failed: boolean; note: string } };

const pct = (v: number) => `${Math.round(v * 100)}%`;
const Limits = ({ items }: { items: string[] }) => <Card title="What this does not show"><ul className="list-disc space-y-1.5 pl-5 text-ink-2 marker:text-c1">{items.map((l) => <li key={l}>{l}</li>)}</ul></Card>;
const Figure = ({ name, value, digits = 3, note }: { name: string; value?: number; digits?: number; note: string }) => <div data-enter className="rounded-3xl bg-surface p-5 shadow-card"><p className="text-sm text-muted">{name}</p><p className="display mt-2 text-4xl font-semibold leading-none"><Count value={value} digits={digits} /></p><p className="mt-2 text-sm text-ink-2">{note}</p></div>;

const VehicleTab = ({ plate }: { plate: string }) => {
  const { safety } = useVehicleLive(plate);
  const [m, setM] = useState<{ plate: string; data?: Maintenance; error?: string } | null>(null);
  const [told, setTold] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, notify] = useToast();
  useEffect(() => {
    if (!plate) return;
    const ctl = new AbortController();
    api.get(`/ai/vehicles/${encodeURIComponent(plate)}/diagnostics`, { signal: ctl.signal }).then((r) => setM({ plate, data: r.data.maintenance })).catch((e) => { if (!ctl.signal.aborted) setM({ plate, error: errorText(e) }); });
    return () => ctl.abort();
  }, [plate]);
  const r = safety?.mlRisk, model = r?.source === 'model', aps = m?.plate === plate ? m : null, d = aps?.data;
  const save = async () => { setBusy(true); try { await download(`/ai/vehicles/${encodeURIComponent(plate)}/report`, `diagnostics-${plate}.pdf`); } catch { notify('The report could not be made. Try again in a moment.', 'bad'); } finally { setBusy(false); } };
  const explain = () => { openAssistant(true); void ask('Explain the current risk for this vehicle and what to check next', plate); };

  return (
    <>
      <div className="grid gap-5 lg:grid-cols-5">
        <div data-enter className="lg:col-span-3"><Card title="Driver risk, right now" aside={r && <Badge tone={riskTone(r.riskLevel)}>{riskLabel(r.riskLevel)}</Badge>} className="h-full">
          {!r ? <Empty>This vehicle is not driving, so there is nothing to score</Empty> : (
            <div className="grid gap-6 md:grid-cols-[auto_1fr]">
              <div><p className="display text-7xl font-semibold leading-none">{Math.round(r.riskScorePct)}<span className="text-2xl text-muted"> /100</span></p>
                <p className="mt-3 max-w-44 text-sm text-ink-2">{model ? 'LightGBM score. It learned from simulated labels, so read it as an indicator, not the chance of a crash.' : 'The ML service is offline, so the built-in formula is scoring.'}</p></div>
              <Contributions items={r.featureContributions.map((c) => ({ label: (c.feature && WORD[c.feature]) || c.factor, impact: c.impact }))} unit={model ? 'SHAP, log-odds' : 'Share of score'} />
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-5"><Button kind="primary" icon={<MessageCircleQuestion />} disabled={!plate} onClick={explain}>Explain and advise</Button><Button icon={<FileDown />} busy={busy} disabled={!plate} onClick={save}>PDF report</Button></div>
        </Card></div>
        <div data-enter className="lg:col-span-2"><HeadroomCard data={safety?.cognitiveHeadroom} /></div>
      </div>
      <div className="grid gap-5 lg:grid-cols-5">
        <div data-enter className="lg:col-span-3"><Card title="Air brake failure" aside={d?.available && <Badge tone={d.alarm ? 'bad' : 'good'}>{d.alarm ? 'Inspect' : 'No alarm'}</Badge>} className="h-full">
          {!aps ? <Skeleton className="h-48" /> : aps.error ? <Empty>{aps.error}</Empty> : !d?.available ? <p className="text-ink-2">This model learns from real Scania failure records, and it has not been trained in this copy yet. Run <code className="rounded bg-sand px-1.5 py-0.5 text-sm">python ml/experiments/maintenance_aps.py</code> to add it.</p> : (
            <>
              <p className="mb-4 rounded-2xl bg-sand/70 p-3.5 text-sm text-ink-2"><b className="font-semibold text-ink">Replayed record.</b> These readings come from truck {d.replay.test_row} in Scania's test set, not from {plate}. FleetGuard vehicles do not send these sensors yet.</p>
              <div className="grid gap-6 md:grid-cols-[auto_1fr]">
                <div><p className="display text-5xl font-semibold leading-none">{d.failure_score < 0.001 ? '<0.001' : d.failure_score.toFixed(3)}</p><p className="mt-2 text-sm text-ink-2">Alarm at {d.alarm_threshold.toPrecision(2)}<br />Higher than {d.percentile}% of trucks</p>
                  <button type="button" onClick={() => setTold(plate)} className="mt-4 rounded-xl border border-line px-3 py-2 text-left text-sm font-medium hover:bg-sand">{told === plate ? `What really happened: ${d.replay.actually_failed ? 'the air system failed' : 'no air system failure'}. The model was ${d.alarm === d.replay.actually_failed ? 'right' : 'wrong'}.` : 'Show what really happened'}</button></div>
                <Contributions items={d.contributions.map((c) => ({ label: c.label, impact: c.impact, note: c.value === null ? 'not reported' : undefined }))} unit="SHAP, log-odds" />
              </div>
            </>
          )}
        </Card></div>
        <div data-enter className="lg:col-span-2"><ResponseCard key={plate} data={safety} /></div>
      </div>
      {toast}
    </>
  );
};

const TASKS = { drowsy_vs_alert: 'Drowsy or alert', low_vigilance_vs_alert: 'Dull or alert', drowsy_vs_low_vigilance: 'Drowsy or dull' } as const;
const WORD: Record<string, string> = { ear: 'Eye openness', mar: 'Mouth openness', speed: 'Speed', steer_rate: 'Steering', lat_accel: 'Cornering', session_hours: 'Hours driven', hour_of_day: 'Time of day', cumulative_strain: 'Past alerts', engine_temp: 'Engine heat' };
const PART: Record<string, string> = { mean: 'average', std: 'variation', p10: 'low end', p90: 'high end', slope: 'trend', late_minus_early: 'late against early' };
const blink = (f: string) => { const m = f.match(/^(frequency|amplitude|duration|speed)_(.+)$/); return m && PART[m[2]] ? `Blink ${m[1]}, ${PART[m[2]]}` : undefined; };
const pretty = (f: string) => WORD[f] ?? blink(f) ?? (f.charAt(0).toUpperCase() + f.slice(1)).replace(/_/g, ' ');
const range = (c?: [number, number] | null) => (c ? `${c[0].toFixed(3)} to ${c[1].toFixed(3)}` : '—');

const EvidenceTab = ({ r }: { r: Research }) => {
  const studies = [r.maintenance_aps && { value: 'aps', label: 'Brake failure' }, r.drowsiness && { value: 'blinks', label: 'Drowsiness' }, r.risk_simulation && { value: 'risk', label: 'Live risk score' }].filter(Boolean) as { value: string; label: string }[];
  const [study, setStudy] = useState(studies[0]?.value);
  const [task, setTask] = useState<keyof typeof TASKS>('drowsy_vs_alert');
  const [name, setName] = useState('');
  const aps = r.maintenance_aps, blinks = r.drowsiness, risk = r.risk_simulation;
  const s = study === 'aps' && aps ? { models: aps.models, roc: aps.roc, shap: aps.global_shap, limits: aps.limits, yes: 'failure', no: 'healthy', floor: 0.98, real: true, intro: `${aps.data.train_rows.toLocaleString()} Scania trucks to learn from and ${aps.data.test_rows.toLocaleString()} others to test on, ${aps.data.test_failures} of which had an air system failure. The test set was scored once.` }
    : study === 'blinks' && blinks ? { models: blinks.tasks[task], roc: blinks.roc, shap: blinks.global_shap, limits: blinks.limits, yes: task === 'low_vigilance_vs_alert' ? 'dull' : 'drowsy', no: task === 'drowsy_vs_low_vigilance' ? 'dull' : 'alert', floor: 0.4, real: true, intro: `${blinks.data.people} people filmed at home while alert, dull and drowsy. Nobody is in both the training and the test data. Scores are per video.` }
    : risk ? { models: risk.models, roc: risk.roc, shap: risk.global_shap, limits: risk.limits, yes: 'risky', no: 'safe', floor: 0.5, real: false, intro: `${risk.data.rows.toLocaleString()} simulated drivers whose true risk is known, because a formula made it. This checks that the live model recovers that formula. It says nothing about real crashes.` } : null;
  if (!s) return <Card><Empty>No experiment results yet</Empty></Card>;
  const main = served(s.models)!, pick: Model = s.models.find((m) => m.model === name) ?? main;
  const rows = s.models.filter((m) => m.roc_auc > 0.5 || m.roc_auc_95ci);
  const best = [...rows].sort((a, b) => b.roc_auc - a.roc_auc)[0];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3"><Segmented label="Study" value={study} options={studies} onChange={(v) => { setStudy(v); setName(''); }} />{study === 'blinks' && <Segmented label="Task" value={task} options={Object.entries(TASKS).map(([value, l]) => ({ value: value as keyof typeof TASKS, label: l }))} onChange={setTask} />}<Badge tone={s.real ? 'good' : 'warn'}>{s.real ? 'Real data' : 'Simulated data'}</Badge></div>
      <p className="max-w-3xl text-lg text-ink-2">{s.intro}</p>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Figure name="ROC AUC" value={main.roc_auc} note={`95% interval ${range(main.roc_auc_95ci)}`} />
        {study === 'aps' ? <Figure name="Cost on the test set" value={main.test_cost} digits={0} note={`10 per needless check, 500 per miss`} /> : <Figure name="F1 score" value={main.f1} note={`Precision ${pct(main.precision)}, recall ${pct(main.recall)}`} />}
        {study === 'risk' ? <Figure name="Distance from the truth" value={main.rmse_to_truth} note={`RMSE. The mean error is ${main.mae_to_truth?.toFixed(3)}`} /> : <Figure name="Brier score" value={main.brier} note="Lower is better, 0 is perfect" />}
        {main.latency ? <Figure name="One prediction" value={main.latency.p50_ms} digits={2} note={`ms, typical. 95% are under ${main.latency.p95_ms.toFixed(2)}`} /> : <Figure name="Severity error" value={blinks?.severity_regression.lightgbm.mae} digits={2} note={`Points of 10. Guessing the average gives ${blinks?.severity_regression.mean_predictor.mae.toFixed(2)}`} />}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Against the baselines"><DotRange min={s.floor} max={1} ticks={[s.floor, (s.floor + 1) / 2, 1]} format={(v) => v.toFixed(3)} rows={rows.map((m) => ({ label: m.model, value: m.roc_auc, ci: m.roc_auc_95ci, strong: m === main }))} mark={study === 'risk' && risk ? { value: risk.oracle.roc_auc, label: 'the best any model could reach' } : undefined} />
          <p className="mt-3 text-sm text-ink-2">{best === main ? 'The served model has the highest AUC here' : `${best.model} scores higher than our tuned model here`}{study !== 'risk' && ', but look at the intervals: where they overlap, the order is not settled'}.</p></Card>
        <Card title="Right and wrong" aside={<select aria-label="Model" value={pick.model} onChange={(e) => setName(e.target.value)} className="h-9 max-w-48 rounded-xl border border-line bg-surface px-2 text-sm">{s.models.map((m) => <option key={m.model}>{m.model}</option>)}</select>}><ConfusionMatrix c={pick.confusion} positive={s.yes} negative={s.no} /><p className="mt-3 text-sm text-ink-2">Precision {pct(pick.precision)}, recall {pct(pick.recall)}. The threshold was chosen without looking at the test data.</p></Card>
        {(study !== 'blinks' || task === 'drowsy_vs_alert') && <Card title="ROC curves"><Roc curves={s.roc} main={main.model} /></Card>}
        <Card title="What the model relies on"><Bars rows={s.shap.slice(0, 9).map((f) => ({ label: f.label ?? pretty(f.feature), value: f.mean_abs_shap }))} /><p className="mt-3 text-sm text-muted">Average size of each feature's SHAP value, in log-odds.{study === 'risk' && ' Engine heat has no effect in the simulation, so a sound explanation gives it almost nothing.'}</p></Card>
        <Card title="What happens without each part" className="lg:col-span-2">
          {study === 'aps' && aps ? <DataTable head={['Variant', 'Cross-validation cost', 'Test cost', 'ROC AUC']} strong={0} rows={aps.ablation.map((a) => [a.variant, a.cv_cost.toLocaleString(), a.test_cost.toLocaleString(), a.roc_auc.toFixed(4)])} />
            : study === 'blinks' && blinks ? <DataTable head={['Features (drowsy or alert)', 'Count', 'ROC AUC', '95% interval']} strong={0} rows={blinks.ablation.map((a) => [a.features, a.count, a.roc_auc.toFixed(3), range(a.roc_auc_95ci)])} />
            : <DataTable head={['Removed', 'ROC AUC', 'Change']} rows={risk!.ablation_drop_one.map((a) => [pretty(a.removed), a.roc_auc.toFixed(3), `${a.change > 0 ? '+' : a.change < 0 ? '−' : ''}${Math.abs(a.change).toFixed(3)}`])} />}
        </Card>
        <Card title="All numbers" className="lg:col-span-2"><DataTable head={['Model', 'ROC AUC', '95% interval', 'PR AUC', 'Precision', 'Recall', 'F1', 'Brier', ...(study === 'aps' ? ['Cost'] : [])]} strong={s.models.indexOf(main)} rows={s.models.map((m) => [m.model, m.roc_auc.toFixed(3), range(m.roc_auc_95ci), m.pr_auc.toFixed(3), m.precision.toFixed(3), m.recall.toFixed(3), m.f1.toFixed(3), m.brier.toFixed(3), ...(study === 'aps' ? [m.test_cost?.toLocaleString()] : [])])} /></Card>
      </div>
      <Limits items={s.limits} />
    </>
  );
};

const RetrievalTab = ({ r }: { r: Research }) => {
  const g = r.rag;
  if (!g) return <Card><Empty>No retrieval results yet</Empty></Card>;
  const main = g.methods.find((m) => /served/.test(m.method))!;
  return (
    <>
      <p className="max-w-3xl text-lg text-ink-2">{g.data.questions_test} questions in a manager's own words, each with a known right page among {g.data.chunks}. Another {g.data.unanswerable_test} have no answer here, and the copilot should say so.</p>
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Figure name="Right page in the top 5" value={main.recall_at_5 * 100} digits={0} note="percent of questions" /><Figure name="Right page first" value={main.recall_at_1 * 100} digits={0} note="percent of questions" />
        <Figure name="Off-topic refused" value={g.refusal.refused_when_it_should * 100} digits={0} note={`percent. Real questions answered: ${pct(g.refusal.answered_when_it_should)}`} /><Figure name="One search" value={g.latency.p50_ms} digits={2} note="ms, typical" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Search methods, mean reciprocal rank"><DotRange min={0.4} max={1} ticks={[0.4, 0.7, 1]} rows={g.methods.map((m) => ({ label: m.method, value: m.mrr_at_10, ci: m.mrr_at_10_95ci, strong: m === main }))} /><p className="mt-3 text-sm text-ink-2">On a set this small the methods cannot be told apart. The hybrid is kept because it can match both exact terms and related wording.</p></Card>
        <Card title="Ways to cut up the documents"><DataTable head={['Chunks', 'Count', 'Top 5', 'MRR']} strong={0} rows={g.chunking.map((c) => [c.chunking, c.chunks, pct(c.recall_at_5), c.mrr_at_10.toFixed(3)])} /></Card>
      </div>
      <Limits items={[...g.limits, g.data.note]} />
    </>
  );
};

const Diagnostics = () => {
  const vehicles = useVehicles();
  const [params, setParams] = useSearchParams();
  const tab = (['evidence', 'retrieval'].includes(params.get('tab') ?? '') ? params.get('tab') : 'vehicle') as Tab;
  const plate = params.get('v') || (vehicles.find((v) => v.driverId) ?? vehicles[0])?.plateNumber || '';
  const { data, error, reload } = useResearch();
  const body = useRef<HTMLDivElement>(null);
  const set = (k: string, v: string) => setParams((p) => { p.set(k, v); return p; }, { replace: true });
  return (
    <Page title="Diagnostics" actions={<>{tab === 'vehicle' && <VehicleSelect vehicles={vehicles} value={plate} onChange={(v) => set('v', v)} />}<Segmented<Tab> label="View" value={tab} options={[{ value: 'vehicle', label: 'This vehicle' }, { value: 'evidence', label: 'Model evidence' }, { value: 'retrieval', label: 'Search quality' }]} onChange={(v) => set('tab', v)} /></>}>
      <Body key={tab} scope={body}>
        {tab === 'vehicle' ? <VehicleTab plate={plate} /> : error ? <Card><Empty>{error}</Empty><div className="flex justify-center pb-6"><Button icon={<RotateCcw />} onClick={reload}>Try again</Button></div></Card>
          : !data ? <div className="space-y-5" role="status" aria-label={label('LOADING')}><Skeleton className="h-8 w-2/3" /><div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32" />)}</div><Skeleton className="h-72" /></div>
          : tab === 'evidence' ? <EvidenceTab r={data} /> : <RetrievalTab r={data} />}
      </Body>
    </Page>
  );
};
const Body = ({ scope, children }: { scope: React.RefObject<HTMLDivElement | null>; children: React.ReactNode }) => { useEntrance(scope); return <div ref={scope} className="space-y-5">{children}</div>; };
export default Diagnostics;
