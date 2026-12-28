import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronRight, Loader2, Search, X } from 'lucide-react';
import type { Tone } from '../lib/format';
import { useCount } from '../lib/motion';
import { t } from '../lib/i18n';

/** Every plain phrase that reaches one of these parts is translated here, so pages just write English. */
const tr = <N,>(x: N) => (typeof x === 'string' ? t(x) : x);


const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');
export const FILL: Record<Tone, string> = { good: 'bg-good', warn: 'bg-warn', bad: 'bg-bad', info: 'bg-ink-2', mute: 'bg-muted' };

export const Page = ({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) => (
  <div className="mx-auto w-full max-w-[1480px] space-y-5 p-4 pb-32 md:p-8 lg:pb-12">
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
      <h1 className="text-4xl font-semibold leading-none">{tr(title)}</h1>
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
    </div>
    {children}
  </div>
);

export const Card = ({ title, aside, className, children }: { title?: string; aside?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={cx('min-w-0 rounded-3xl bg-surface p-5 shadow-card md:p-6', className)}>
    {(title || aside) && (
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-xl font-semibold leading-none">{tr(title)}</h2>
        {aside}
      </div>
    )}
    {children}
  </section>
);

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'ghost' | 'danger'; busy?: boolean; icon?: ReactNode };
export const Button = ({ kind = 'ghost', busy, icon, children, className, disabled, ...rest }: BtnProps) => (
  <button
    type="button"
    {...rest}
    aria-label={tr(rest['aria-label'])}
    title={tr(rest.title)}
    disabled={disabled || busy}
    className={cx(
      'inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-4',
      children ? 'px-3.5' : 'w-9',
      kind === 'primary' && 'bg-accent font-semibold text-on-accent hover:bg-accent/85',
      kind === 'ghost' && 'border border-line bg-surface text-ink hover:bg-ink/[0.06]',
      kind === 'danger' && 'border border-bad/40 text-bad hover:bg-bad/15',
      className
    )}
  >
    {busy ? <Loader2 className="animate-spin" /> : icon}
    {tr(children)}
  </button>
);

const BADGE: Record<Tone, string> = {
  good: 'bg-good/12 text-good', warn: 'bg-warn/12 text-warn', bad: 'bg-bad/15 text-bad',
  info: 'bg-ink/10 text-ink', mute: 'bg-ink/[0.06] text-ink-2'
};
export const Badge = ({ tone = 'mute', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={cx('inline-flex items-center gap-1.5 justify-self-start whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', BADGE[tone])}>
    <span className={cx('size-1.5 rounded-full', FILL[tone])} />
    {tr(children)}
  </span>
);

export const Stat = ({ label, value, unit, tone }: { label: string; value: ReactNode; unit?: string; tone?: Tone }) => (
  <div className="stat bg-surface p-5">
    <div className="flex items-center gap-1.5 text-sm text-muted">
      {tone && <span className={cx('size-1.5 rounded-full', FILL[tone])} />}
      {tr(label)}
    </div>
    <div className="mt-1 display text-4xl font-semibold leading-none">
      {tr(value)}
      {unit && <span className="ml-1.5 text-sm font-normal text-muted">{unit}</span>}
    </div>
  </div>
);

export const Bar = ({ value, tone = 'info', marker, label }: { value: number; tone?: Tone; marker?: number; label: string }) => (
  <div role="meter" aria-label={tr(label)} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="relative h-1.5 rounded-full bg-ink/10">
    <div className={cx('h-full rounded-full transition-[width] duration-300', FILL[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    {marker !== undefined && <span className="absolute -inset-y-1 w-0.5 rounded bg-ink-2" style={{ left: `${marker}%` }} title={`Limit ${marker}%`} />}
  </div>
);

export const Segmented = <T extends string | number>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) => (
  <div role="group" aria-label={tr(label)} className="inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface p-0.5">
    {options.map((o) => (
      <button
        key={o.value}
        type="button"
        aria-pressed={o.value === value}
        onClick={() => onChange(o.value)}
        className={cx('h-8 whitespace-nowrap rounded-md px-3 text-sm transition-colors', o.value === value ? 'bg-accent font-medium text-on-accent' : 'text-muted hover:text-ink')}
      >
        {tr(o.label)}
      </button>
    ))}
  </div>
);

const CONTROL = 'h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted';
export const Field = ({ label, ...rest }: { label: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block space-y-1.5">
    <span className="text-sm text-ink-2">{tr(label)}</span>
    <input {...rest} className={CONTROL} />
  </label>
);
export const Select = ({ label, hideLabel, className, children, ...rest }: { label: string; hideLabel?: boolean } & SelectHTMLAttributes<HTMLSelectElement>) => (
  <label className={cx('block space-y-1.5', className)}>
    <span className={hideLabel ? 'sr-only' : 'text-sm text-ink-2'}>{tr(label)}</span>
    <select {...rest} className={cx(CONTROL, hideLabel && '!h-9')}>{children}</select>
  </label>
);
export const Slider = ({ label, value, display, onChange, ...rest }: { label: string; value: number; display: string; onChange: (v: number) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) => (
  <label className="block space-y-2">
    <span className="flex justify-between text-sm">
      <span className="text-ink-2">{tr(label)}</span>
      <span className="font-medium tabular-nums">{display}</span>
    </span>
    <input type="range" {...rest} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full" />
  </label>
);
export const SearchBox = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <div className="relative">
    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
    <input type="search" aria-label={t('Search')} placeholder={t('Search')} value={value} onChange={(e) => onChange(e.target.value)} className={cx(CONTROL, '!h-9 !w-44 pl-9 sm:!w-56')} />
  </div>
);

/** Native dialog: focus trap, Esc and backdrop come with it. */
export const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={tr(title)}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl bg-surface text-ink backdrop:bg-ink/40 backdrop:backdrop-blur-sm"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-2xl font-semibold leading-none">{tr(title)}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="rounded p-1 text-muted hover:text-ink"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
};

/** Long lists start short. */
export const useMore = <T,>(items: T[], step = 10): [T[], ReactNode] => {
  const [n, setN] = useState(step);
  return [
    items.slice(0, n),
    items.length > n && (
      <button key="more" type="button" onClick={() => setN(n + step * 2)} className="w-full border-t border-line py-3 text-sm text-muted hover:text-ink">
        {t('Show more')}
      </button>
    )
  ];
};

export const Empty = ({ children }: { children: ReactNode }) => <p className="py-10 text-center text-sm text-muted">{tr(children)}</p>;

/** const [toast, notify] = useToast() — render {toast} anywhere. */
export const useToast = (): [ReactNode, (text: string, tone?: Tone) => void] => {
  const [msg, setMsg] = useState<{ text: string; tone: Tone } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const notify = useCallback((text: string, tone: Tone = 'good') => {
    setMsg({ text, tone });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(null), 3500);
  }, []);
  return [
    <div key="toast" role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-[1000] flex justify-center px-4">
      {msg && (
        <span className="flex items-center gap-2 rounded-lg border border-line bg-raised px-4 py-2.5 text-sm shadow-xl">
          <span className={cx('size-2 rounded-full', FILL[msg.tone])} />
          {tr(msg.text)}
        </span>
      )}
    </div>,
    notify
  ];
};

/** Holds the space of something that is still loading. */
export const Skeleton = ({ className = 'h-4' }: { className?: string }) => <div aria-hidden="true" className={cx('skeleton', className)} />;

/** A number that counts to each new value. */
export const Count = ({ value, digits }: { value?: number | null; digits?: number }) => <span ref={useCount(value, digits)} />;

/** Details that most people do not need. Closed until asked for. */
export const More = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => (
  <details className="group" open={open}>
    <summary className="flex items-center gap-1.5 py-1 text-sm font-semibold text-accent [&::-webkit-details-marker]:hidden"><ChevronRight className="size-4 transition-transform group-open:rotate-90" />{tr(title)}</summary>
    <div className="pt-3">{children}</div>
  </details>
);
