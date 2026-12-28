import { useId, useState, type ReactNode } from 'react';
import { t } from '../lib/i18n';

/** Small charts drawn to one set of rules: thin marks, quiet grid, names in ink rather than in colour. */
export const SERIES = ['var(--color-c1)', 'var(--color-c2)', 'var(--color-c3)', 'var(--color-c4)'];
const num = (v: number, d = 3) => v.toFixed(d);
export const signed = (v: number, d = 2) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;

/** What pushed a score up (terracotta, right) or down (blue, left). */
export const Contributions = ({ items, unit, compact }: { items: { label: string; impact: number; note?: string }[]; unit: string; compact?: boolean }) => {
  const max = Math.max(0.0001, ...items.map((i) => Math.abs(i.impact)));
  return (
    <div>
      <ul className={compact ? 'space-y-2' : 'space-y-1'}>
        {items.map((i) => {
          const w = (Math.abs(i.impact) / max) * 50;
          return (
            <li key={i.label} title={`${i.label}: ${signed(i.impact, 3)} ${unit}${i.note ? `, ${i.note}` : ''}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_3.2rem] items-center gap-3 rounded-lg px-1 py-1 text-sm hover:bg-sand/60">
              <span className="min-w-0"><span className="block truncate">{i.label}</span>{i.note && <span className="block truncate text-xs text-muted">{i.note}</span>}</span>
              <span className="relative h-3" aria-hidden="true">
                <span className="absolute inset-y-[-4px] left-1/2 w-px bg-line" />
                <span className="absolute inset-y-0 transition-[width] duration-500" style={{ background: i.impact >= 0 ? 'var(--color-c1)' : 'var(--color-c2)', width: `${w}%`, ...(i.impact >= 0 ? { left: 'calc(50% + 1px)', borderRadius: '0 4px 4px 0' } : { right: 'calc(50% + 1px)', borderRadius: '4px 0 0 4px' }) }} />
              </span>
              <span className="text-right text-xs tabular-nums text-ink-2">{signed(i.impact)}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm" style={{ background: 'var(--color-c2)' }} />{t('Lowers risk')}</span>
        <span className="flex items-center gap-1.5"><i className="size-2 rounded-sm" style={{ background: 'var(--color-c1)' }} />{t('Raises risk')}</span>
        <span>{unit}</span>
      </p>
    </div>
  );
};

/** One dot per model with its 95% interval, on a shared axis. */
export const DotRange = ({ rows, min, max, ticks, mark, format = num }: { rows: { label: string; value: number; ci?: [number, number] | null; strong?: boolean }[]; min: number; max: number; ticks: number[]; mark?: { value: number; label: string }; format?: (v: number) => string }) => {
  const x = (v: number) => `${Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100))}%`;
  return (
    <div role="table" className="text-sm">
      {rows.map((r) => (
        <div role="row" key={r.label} title={`${r.label}: ${format(r.value)}${r.ci ? ` (95% interval ${format(r.ci[0])} to ${format(r.ci[1])})` : ''}`} className="grid grid-cols-[minmax(0,9.5rem)_1fr_3.4rem] items-center gap-3 rounded-lg px-1 py-2 hover:bg-sand/60">
          <span role="cell" className={r.strong ? 'font-semibold' : 'text-ink-2'}>{r.label}</span>
          <span role="cell" aria-hidden="true" className="relative h-4">
            {ticks.map((t) => <i key={t} className="absolute -inset-y-2 w-px bg-line" style={{ left: x(t) }} />)}
            {mark && <i className="absolute -inset-y-2 border-l border-dashed border-ink-2" style={{ left: x(mark.value) }} />}
            {r.ci && <i className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full" style={{ left: x(r.ci[0]), right: `calc(100% - ${x(r.ci[1])})`, background: r.strong ? 'var(--color-c1)' : 'var(--color-faint)' }} />}
            <i className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface" style={{ left: x(r.value), background: r.strong ? 'var(--color-c1)' : 'var(--color-ink-2)' }} />
          </span>
          <span role="cell" className={`text-right tabular-nums ${r.strong ? 'font-semibold' : ''}`}>{format(r.value)}</span>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,9.5rem)_1fr_3.4rem] gap-3 px-1 pt-1 text-xs text-muted" aria-hidden="true">
        <span /><span className="relative h-4">{ticks.map((t) => <i key={t} className="absolute -translate-x-1/2 not-italic" style={{ left: x(t) }}>{format(t).replace(/\.?0+$/, '')}</i>)}</span><span />
      </div>
      {mark && <p className="px-1 pt-1 text-xs text-muted">Dashed line: {mark.label}, {format(mark.value)}</p>}
    </div>
  );
};

export const Roc = ({ curves, main }: { curves: Record<string, [number, number][]>; main: string }) => {
  // The model under discussion keeps the accent colour it has in every other chart.
  const names = Object.keys(curves).sort((a, b) => Number(b === main) - Number(a === main)).slice(0, 4);
  const [at, setAt] = useState<number | null>(null);
  const id = useId();
  const S = 240, P = 30;
  const px = (v: number) => P + v * (S - P - 8), py = (v: number) => S - P - v * (S - P - 8);
  const n = curves[names[0]].length;
  return (
    <figure>
      <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-full max-w-sm touch-none" role="img" aria-labelledby={id}
        onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); const v = (((e.clientX - r.left) / r.width) * S - P) / (S - P - 8); setAt(v >= 0 && v <= 1 ? Math.round(v * (n - 1)) : null); }} onPointerLeave={() => setAt(null)}>
        <title id={id}>ROC curves for {names.join(', ')}</title>
        {[0, 0.5, 1].map((v) => <g key={v} stroke="var(--color-line)"><line x1={px(0)} x2={px(1)} y1={py(v)} y2={py(v)} /><line y1={py(0)} y2={py(1)} x1={px(v)} x2={px(v)} /></g>)}
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} stroke="var(--color-faint)" strokeDasharray="3 4" />
        {/* The main model is drawn last, so the others never hide it. */}
        {names.map((k, i) => [k, i] as const).reverse().map(([k, i]) => <polyline key={k} points={`${px(0)},${py(0)} ${curves[k].map(([a, b]) => `${px(a)},${py(b)}`).join(' ')}`} fill="none" stroke={SERIES[i]} strokeWidth="2" strokeLinejoin="round" />)}
        {at !== null && <line x1={px(at / (n - 1))} x2={px(at / (n - 1))} y1={py(0)} y2={py(1)} stroke="var(--color-ink-2)" strokeWidth="1" />}
        {at !== null && names.map((k, i) => <circle key={k} cx={px(curves[k][at][0])} cy={py(curves[k][at][1])} r="4" fill={SERIES[i]} stroke="var(--color-surface)" strokeWidth="2" />)}
        <g fill="var(--color-muted)" fontSize="9">{[0, 0.5, 1].map((v) => <g key={v}><text x={px(v)} y={S - 17} textAnchor="middle">{v}</text><text x={P - 5} y={py(v) + 3} textAnchor="end">{v}</text></g>)}<text x={px(0.5)} y={S - 4} textAnchor="middle">False alarm rate</text><text transform={`translate(8 ${py(0.5)}) rotate(-90)`} textAnchor="middle">Caught</text></g>
      </svg>
      <figcaption className="mt-2 grid gap-x-5 gap-y-1 text-xs text-ink-2 sm:grid-cols-2">
        {names.map((k, i) => <span key={k} className="flex items-center gap-1.5"><i className="h-0.5 w-4 rounded" style={{ background: SERIES[i] }} />{k}{at !== null && <b className="ml-auto font-medium tabular-nums">{Math.round(curves[k][at][1] * 100)}%</b>}</span>)}
      </figcaption>
    </figure>
  );
};

export interface Confusion { tn: number; fp: number; fn: number; tp: number }
export const ConfusionMatrix = ({ c, positive, negative }: { c: Confusion; positive: string; negative: string }) => {
  const cell = (n: number, of: number, text: string, right: boolean) => {
    const share = of ? n / of : 0;
    return (
      <td className="p-0.5"><div className="rounded-xl px-3 py-4 text-center" style={{ background: `color-mix(in oklab, ${right ? 'var(--color-c2)' : 'var(--color-c1)'} ${Math.round(6 + share * 30)}%, var(--color-surface))` }}>
        <p className="display text-3xl font-semibold leading-none">{n.toLocaleString()}</p><p className="mt-1.5 text-xs text-ink-2">{text}, {Math.round(share * 100)}%</p></div></td>
    );
  };
  return (
    <table className="w-full table-fixed text-sm">
      <thead><tr className="text-xs text-muted"><th className="w-24" /><th className="pb-1 font-normal">Model says {negative}</th><th className="pb-1 font-normal">Model says {positive}</th></tr></thead>
      <tbody>
        <tr><th className="pr-2 text-left text-xs font-normal text-muted">Really {negative}</th>{cell(c.tn, c.tn + c.fp, 'correct', true)}{cell(c.fp, c.tn + c.fp, 'false alarm', false)}</tr>
        <tr><th className="pr-2 text-left text-xs font-normal text-muted">Really {positive}</th>{cell(c.fn, c.fn + c.tp, 'missed', false)}{cell(c.tp, c.fn + c.tp, 'caught', true)}</tr>
      </tbody>
    </table>
  );
};

/** Plain bars from zero, for one measure. */
export const Bars = ({ rows, format = num, max }: { rows: { label: string; value: number }[]; format?: (v: number) => string; max?: number }) => {
  const top = max ?? Math.max(...rows.map((r) => r.value), 1e-9);
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${format(r.value)}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_3.4rem] items-center gap-3 rounded-lg px-1 py-1.5 text-sm hover:bg-sand/60">
          <span className="truncate">{r.label}</span>
          <span aria-hidden="true" className="h-2.5 rounded-r bg-c2" style={{ width: `${Math.max(1, (r.value / top) * 100)}%` }} />
          <span className="text-right text-xs tabular-nums text-ink-2">{format(r.value)}</span>
        </li>
      ))}
    </ul>
  );
};

export const DataTable = ({ head, rows, strong }: { head: string[]; rows: ReactNode[][]; strong?: number }) => (
  <div className="overflow-x-auto"><table className="w-full min-w-max text-sm">
    <thead><tr className="border-b border-line text-left text-xs text-muted">{head.map((h, i) => <th key={h} className={`py-2 pr-4 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className={`border-b border-line last:border-0 ${i === strong ? 'font-semibold' : ''}`}>{r.map((c, j) => <td key={j} className={`py-2.5 pr-4 tabular-nums ${j ? 'text-right' : ''}`}>{c}</td>)}</tr>)}</tbody>
  </table></div>
);
