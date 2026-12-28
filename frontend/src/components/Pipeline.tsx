import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Brain, Radio, Search, ShieldAlert, SquarePen } from 'lucide-react';
import { calm, gsap, useGSAP } from '../lib/motion';
import { served, type Research } from '../lib/research';

/** The path from a sensor reading to advice. Each step shows a measured number, not a promise. */
export const Pipeline = ({ r }: { r: Research | null }) => {
  const [at, setAt] = useState(0);
  const panel = useRef<HTMLDivElement>(null), rail = useRef<HTMLSpanElement>(null);
  useGSAP(() => { if (!calm()) gsap.from(panel.current!.children, { y: 12, autoAlpha: 0, stagger: 0.05, duration: 0.4, clearProps: 'all' }); }, [at]);
  useGSAP(() => { gsap.to(rail.current, { scaleX: at / 4, duration: calm() ? 0 : 0.6 }); }, [at]);
  const risk = served(r?.risk_simulation?.models), hybrid = r?.rag?.methods.find((m) => /served/.test(m.method));
  const steps = [
    { icon: Radio, name: 'Sense', head: 'Ten readings a second', text: 'Speed, steering, eyes and mouth arrive from each vehicle. Without a device, a simulated truck stands in, and says so.', stat: '10 Hz', of: 'telemetry', to: '/tracking', link: 'See it live' },
    { icon: ShieldAlert, name: 'Protect', head: 'Fixed rules raise the alarm', text: 'Driver headroom and its forecast decide every warning. They never wait for a model or the internet.', stat: '0.30', of: 'headroom limit', to: '/simulator', link: 'Try the rules' },
    { icon: Brain, name: 'Explain', head: 'A model scores, SHAP explains', text: 'LightGBM turns nine readings into a risk score, and each reading gets its exact share of the result.', stat: risk ? `${risk.latency?.p50_ms.toFixed(1)} ms` : '—', of: 'per prediction', to: '/diagnostics', link: 'Open diagnostics' },
    { icon: Search, name: 'Retrieve', head: 'Find the right page', text: `Word search and vector search look through ${r?.rag?.data.chunks ?? '—'} passages plus your fleet's own records.`, stat: hybrid ? `${Math.round(hybrid.recall_at_5 * 100)}%` : '—', of: 'found in the top 5', to: '/diagnostics?tab=retrieval', link: 'See the test' },
    { icon: SquarePen, name: 'Advise', head: 'Every sentence has a source', text: 'A language model writes the answer when a key is set. Without one, the answer quotes the sources directly.', stat: r?.rag ? `${Math.round(r.rag.refusal.refused_when_it_should * 100)}%` : '—', of: 'of off-topic questions refused', to: '/copilot', link: 'Ask the copilot' }
  ];
  const s = steps[at];
  return (
    <div>
      <div role="tablist" aria-label="How FleetGuard works" className="relative grid grid-cols-5">
        <span className="absolute left-[10%] right-[10%] top-6 h-0.5 rounded bg-sand" /><span ref={rail} className="absolute left-[10%] right-[10%] top-6 h-0.5 origin-left scale-x-0 rounded bg-c1" />
        {steps.map(({ icon: Icon, name }, i) => (
          <button key={name} role="tab" type="button" aria-selected={i === at} aria-controls="step" onClick={() => setAt(i)} onPointerEnter={(e) => e.pointerType === 'mouse' && setAt(i)} className="group flex flex-col items-center gap-2">
            <span className={`relative grid size-12 place-items-center rounded-2xl transition-colors duration-300 ${i === at ? 'bg-c1 text-on-accent' : i < at ? 'bg-[#eccdbd] text-ink' : 'bg-sand text-ink-2 group-hover:text-ink'}`}><Icon className="size-5" /></span>
            <span className={`text-sm ${i === at ? 'font-semibold' : 'text-muted'}`}>{name}</span>
          </button>
        ))}
      </div>
      <div id="step" role="tabpanel" ref={panel} className="mt-6 grid items-end gap-5 sm:grid-cols-[1fr_auto]">
        <div className="min-h-32"><h3 className="text-2xl font-semibold">{s.head}</h3><p className="mt-2 max-w-prose text-ink-2">{s.text}</p><Link to={s.to} className="mt-3 inline-flex items-center gap-1.5 font-semibold text-accent underline-offset-4 hover:underline">{s.link} <ArrowRight className="size-4" /></Link></div>
        <p className="sm:text-right"><span className="display block text-5xl font-semibold leading-none">{s.stat}</span><span className="text-sm text-muted">{s.of}</span></p>
      </div>
    </div>
  );
};
