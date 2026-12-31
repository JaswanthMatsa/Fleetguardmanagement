import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowUpDown, Cloud, CloudFog, CloudLightning, CloudRain, ExternalLink, Flag, LocateFixed, MapPin, Moon, Navigation, RefreshCw, Snowflake, Sun, Wind, type LucideIcon } from 'lucide-react';
import { BuddyFace } from '../components/BuddyFace';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Button, Card, Field, Page, Skeleton, Slider } from '../components/ui';
import { locale, t } from '../lib/i18n';
import { useEntrance } from '../lib/motion';
import { fromCode, SKY_NAME, type Sky as SkyName } from '../lib/weather';
import {
  alternative, away, choose, cities, edit, END, focusOn, generate, googleTo, googleTrip, helpWithTrip, KIND_NAME, localInput, search, select, setRest,
  START, startOver, suggestions, swap, unchoose, useJourney, whereAmI, type Facility, type Place, type Sky, type Stop
} from '../lib/journey';

/** The map is the heaviest part and is needed only once there is a road to draw. */
const load = () => import('../components/JourneyMap');
const JourneyMap = lazy(() => load().then((m) => ({ default: m.JourneyMap })));

const span = (min: number) => {
  const m = Math.round(min / 5) * 5 || Math.round(min), h = Math.floor(m / 60);
  return h ? (m % 60 ? t('{h} h {m} min', { h, m: m % 60 }) : t('{h} h', { h })) : t('{m} min', { m });
};
const clock = (at: number, from?: number) => {
  const day = from !== undefined && new Date(at).toDateString() !== new Date(from).toDateString();
  return new Date(at).toLocaleString(locale(), { ...(day ? { weekday: 'short' } : {}), hour: 'numeric', minute: '2-digit' });
};
const km = (n: number) => `${n < 10 ? n.toFixed(1) : Math.round(n)} km`;


// ---- weather --------------------------------------------------------------------------------------------------------------
const SKY_ICON: Partial<Record<SkyName, LucideIcon>> = { sunny: Sun, cloudy: Cloud, rain: CloudRain, storm: CloudLightning, snow: Snowflake, fog: CloudFog, wind: Wind, night: Moon };
const skyOf = (s: Sky): SkyName => (s.visibility !== null && s.visibility < 1000 && s.code < 51 ? 'fog' : fromCode(s.code, s.day, s.wind));
const Weather = ({ sky }: { sky: Sky | null | undefined }) => {
  if (!sky) return null;
  const name = skyOf(sky), Icon = SKY_ICON[name] ?? Cloud, wet = sky.rainChance !== null && sky.rainChance >= 30;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
      <Icon className="size-4 shrink-0" />{Math.round(sky.temp)}° {name === 'night' ? t('Clear') : t(SKY_NAME[name])}
      {wet && <> · {t('Rain {n}%', { n: Math.round(sky.rainChance!) })}</>}{sky.wind >= 38 && name !== 'wind' && <> · {t('Strong wind')}</>}
    </span>
  );
};

// ---- the form ------------------------------------------------------------------------------------------------------------
const PlaceInput = ({ label, value, onPick, aside }: { label: string; value: Place | null; onPick: (p: Place | null) => void; aside?: ReactNode }) => {
  const id = useId(), [typed, setTyped] = useState<string | null>(null), [found, setFound] = useState<{ q: string; list: Place[]; failed?: boolean } | null>(null), [at, setAt] = useState(0);
  const text = typed ?? value?.name ?? '', q = (typed ?? '').trim();
  useEffect(() => {
    if (q.length < 3) return;
    const ctl = new AbortController(), timer = setTimeout(() => search(q, ctl.signal).then((list) => setFound({ q, list })).catch(() => { if (!ctl.signal.aborted) setFound({ q, list: cities(q), failed: true }); }), 350);
    return () => { clearTimeout(timer); ctl.abort(); };
  }, [q]);
  const done = found?.q === q, list = q.length < 2 ? [] : done ? found.list : cities(q), open = q.length >= 2 && (list.length > 0 || done);
  const pick = (p: Place) => { onPick(p); setTyped(null); setAt(0); };
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') setTyped(null);
    if (!open || !list.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length); }
    if (e.key === 'Enter') { e.preventDefault(); pick(list[Math.min(at, list.length - 1)]); }
  };
  return (
    <div className="relative">
      <div className="mb-1.5 flex h-6 items-center justify-between"><label htmlFor={id} className="text-sm text-ink-2">{t(label)}</label>{aside}</div>
      <input
        id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && list.length ? `${id}-${Math.min(at, list.length - 1)}` : undefined}
        autoComplete="off" spellCheck={false} maxLength={80} placeholder={t('City, town or address')} value={text}
        onChange={(e) => { setTyped(e.target.value); setAt(0); if (!e.target.value) onPick(null); }} onKeyDown={key}
        onBlur={() => { if (typed !== null && list.length && list[0].name.toLowerCase() === q.toLowerCase()) pick(list[0]); else setTyped(null); }}
        className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted"
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={t(label)} className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-raised py-1 shadow-lift">
          {list.map((p, i) => (
            <li key={`${p.lat},${p.lng}`} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setAt(i)} className={`flex cursor-pointer items-baseline gap-2 px-3 py-2 text-sm ${i === at ? 'bg-sand' : ''}`}>
              <span className="shrink-0 font-medium">{p.name}</span><span className="truncate text-xs text-muted">{p.detail}</span>
            </li>
          ))}
          {!list.length && <li className="px-3 py-2 text-sm text-muted">{found?.failed ? t('Search is not available right now. Try a big city nearby.') : t('No place found')}</li>}
        </ul>
      )}
    </div>
  );
};

const JourneyForm = () => {
  const { form, plan, busy, error } = useJourney();
  const [finding, setFinding] = useState(false), [note, setNote] = useState('');
  const here = () => { setFinding(true); setNote(''); whereAmI().then((p) => edit({ from: p })).catch((e: Error) => setNote(e.message)).finally(() => setFinding(false)); };
  const same = !!form.from && !!form.to && form.from.lat === form.to.lat && form.from.lng === form.to.lng, valid = Number.isFinite(Date.parse(form.departAt));
  const problem = same ? 'Start and destination are the same.' : note || error;
  return (
    <Card>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void load(); void generate(); }}>
        <PlaceInput label="From" value={form.from} onPick={(p) => edit({ from: p })} aside={<button type="button" disabled={finding} onClick={here} className="inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink disabled:opacity-50"><LocateFixed className={`size-3.5 ${finding ? 'animate-pulse' : ''}`} />{t('Use Current Location')}</button>} />
        <PlaceInput label="To" value={form.to} onPick={(p) => edit({ to: p })} aside={<button type="button" disabled={!form.from && !form.to} onClick={swap} className="inline-flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink disabled:opacity-40"><ArrowUpDown className="size-3.5" />{t('Swap')}</button>} />
        <Field label="Departure" type="datetime-local" required min={localInput(new Date(new Date().setHours(0, 0, 0, 0)))} value={form.departAt} onChange={(e) => edit({ departAt: e.target.value })} />
        <Slider label="Sleep last night" min={0} max={12} step={0.5} value={form.slept} display={t('{h} h', { h: form.slept })} onChange={(slept) => edit({ slept })} />
        <Slider label="Already driven today" min={0} max={14} step={0.5} value={form.driven} display={t('{h} h', { h: form.driven })} onChange={(driven) => edit({ driven })} />
        <Button type="submit" kind="primary" className="!h-11 w-full" busy={busy} icon={plan ? <RefreshCw /> : <Navigation />} disabled={!form.from || !form.to || same || !valid}>{plan ? 'Recalculate' : 'Generate Smart Trip'}</Button>
        {problem && <p role="alert" className="text-sm text-bad">{t(problem)}</p>}
      </form>
    </Card>
  );
};

// ---- results ---------------------------------------------------------------------------------------------------------------
const Summary = () => {
  const { plan } = useJourney();
  if (!plan) return null;
  const cells: [string, string][] = [
    ['Distance', km(plan.route.km)], ['Driving', span(plan.route.min)], ['Stops', String(plan.stops.length)], ['Rest', plan.rest ? span(plan.rest) : '—'], ['Total time', span(plan.route.min + plan.rest)], ['Arrival', clock(plan.arrive, plan.depart)]
  ];
  return <dl className="grid grid-cols-3 gap-x-4 gap-y-3 rounded-3xl bg-surface p-5 shadow-card xl:flex xl:justify-between">{cells.map(([k, v]) => <div key={k} className="min-w-0"><dt className="truncate text-xs text-muted">{t(k)}</dt><dd className="mt-0.5 text-[1.0625rem] font-semibold text-ink leading-tight tabular-nums xl:whitespace-nowrap">{v}</dd></div>)}</dl>;
};

/** One thing worth saying, chosen by rule. It never calls a journey safe. */
const advice = (s: ReturnType<typeof useJourney>): string => {
  const { rests, stops } = s.plan!, has = (r: string) => rests.reasons.includes(r as never);
  if (rests.advice === 'rest') return t(has('sleep') ? 'You need more sleep before this drive. Rest first, or ask a rested driver to take the wheel.' : has('hours') ? 'You have driven a lot today. Rest first, or ask a rested driver to take the wheel.' : 'This is a tiring drive. Rest first, or ask a rested driver to take the wheel.');
  const base = rests.advice === 'care' ? t(has('night') ? 'Night driving will make you sleepy. Take every stop, and leave after sunrise if you can.' : has('sleep') ? 'Short sleep will catch up with you. Take every stop, even if you feel fine.' : 'It is a long day of driving. Take every stop, even if you feel fine.')
    : t(stops.length ? 'Take the stops as planned, and stop sooner if you feel sleepy.' : 'A short drive. Stop if you feel sleepy.');
  const spots: [string, string][] = [[START, t('the start')], ...stops.map((x, i): [string, string] => [x.id, t('stop {n}', { n: i + 1 })]), [END, t('your destination')]];
  for (const [bad, text] of [['storm', 'Thunderstorm expected near {place}.'], ['fog', 'Fog expected near {place}. Slow down.'], ['rain', 'Rain expected near {place}. Leave more distance.'], ['wind', 'Strong wind expected near {place}.']] as const) {
    const hit = spots.find(([id]) => { const w = s.sky[id]; return w && (skyOf(w) === bad || (bad === 'wind' && w.wind >= 38)); });
    if (hit) return `${base} ${t(text, { place: hit[1] })}`;
  }
  return base;
};
const Buddy = () => {
  const s = useJourney(), [note, setNote] = useState('');
  if (!s.plan) return null;
  const tone = s.plan.rests.advice === 'rest' ? '#cf6643' : s.plan.rests.advice === 'care' ? '#e0a63f' : '#8fae7f';
  const stop = s.plan.stops.find((x) => x.id === s.selected && !x.place) ?? s.plan.stops.find((x) => !x.place);
  const near = (fits: (f: Facility) => boolean) => () => {
    const f = stop && suggestions(stop, { ...s, off: [] }, 60).find(fits);
    if (!f) { setNote(t('Nothing like that near your next open stop.')); return; }
    setNote(''); if (stop.id !== s.selected) select(stop.id); focusOn(f.id, true);
  };
  const chips: [string, () => void][] = stop ? [['Find a dhaba', near((f) => f.kind === 'dhaba')], ['Find petrol', near((f) => f.kind === 'fuel')], ['Find a hotel', near((f) => f.kind === 'stay')]] : [];
  return (
    <div className="flex items-start gap-3 rounded-3xl bg-surface p-4 shadow-card">
      <BuddyFace color={tone} className="size-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed" role="status">{note || advice(s)}</p>
        {chips.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{chips.map(([text, run]) => <button key={text} type="button" onClick={run} className="h-8 rounded-full bg-sand px-3 text-xs font-semibold text-ink-2 hover:text-ink">{t(text)}</button>)}</div>}
      </div>
    </div>
  );
};

const FacilityRow = ({ f, stop, on }: { f: Facility; stop: Stop; on: boolean }) => {
  const [last, setLast] = useState(false);
  const facts = [f.name ? t(KIND_NAME[f.kind]) : '', typeof f.extra === 'number' ? t('{n} min extra', { n: Math.max(1, Math.round(f.extra)) }) : away(f.off), f.open === true ? t('Open at arrival') : f.open === false ? t('Closed at arrival') : f.hours ?? '', ...f.has.map((h) => t(h))].filter(Boolean);
  return (
    <li className={`rounded-2xl p-3 transition-colors ${on ? 'bg-sand' : 'bg-sand/40'}`}>
      <p className="truncate text-sm font-semibold" title={f.name}>{f.name || t(KIND_NAME[f.kind])}</p>
      <p className="mt-0.5 line-clamp-2 text-xs text-muted">{facts.join(' · ')}</p>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold [&>*]:py-1">
        <button type="button" onClick={() => choose(stop, f)} className="text-c1 hover:underline">{t('Add Stop')}</button>
        <button type="button" onClick={() => { focusOn(f.id, true); document.getElementById('journey-map')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }} className="hover:underline">{t('View on Map')}</button>
        <a href={googleTo(f)} target="_blank" rel="noopener noreferrer" className="hover:underline">{t('Navigate')}</a>
        <button type="button" disabled={last} onClick={() => setLast(!alternative(stop, f))} className="hover:underline disabled:text-muted disabled:no-underline">{t(last ? 'No other place here' : 'Find Alternative')}</button>
      </div>
    </li>
  );
};

const RESTS = [5, 10, 15, 20, 30, 45, 60, 90, 120], NIGHTS = [360, 420, 480, 540, 600];
const StopItem = ({ stop, n, start }: { stop: Stop; n: number; start: number }) => {
  const s = useJourney(), open = s.selected === stop.id, [changing, setChanging] = useState(false);
  const list = open && (!stop.place || changing) ? suggestions(stop, s).filter((f) => f.id !== stop.place?.id) : [];
  const times = [...new Set([...(stop.rest > 240 ? NIGHTS : RESTS), stop.rest])].sort((a, b) => a - b);
  const title = stop.place ? stop.place.name || t(KIND_NAME[stop.place.kind]) : stop.kind === 'overnight' ? t('Sleep here tonight') : stop.kind === 'nap' ? t('Break with a nap') : t('Rest break');
  return (
    <li className="relative pb-6 pl-10">
      <span className={`absolute left-0 top-0 grid size-7 place-items-center rounded-full text-xs font-bold ${stop.place ? 'bg-good text-on-accent' : 'bg-marigold text-ink'}`}>{n}</span>
      <button type="button" aria-expanded={open} onClick={() => select(open ? null : stop.id)} className="block w-full text-left">
        <span className="flex items-baseline justify-between gap-3"><span className="truncate font-semibold">{title}</span><span className="shrink-0 text-sm tabular-nums">{clock(stop.arrive, start)}</span></span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">{t('{n} km from start', { n: Math.round(stop.km) })}<Weather sky={s.sky[stop.id]} /></span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold">
        <label className="inline-flex items-center gap-1.5 font-normal text-ink-2">{t('Break')}
          <select aria-label={t('Break length at stop {n}', { n })} value={stop.rest} onChange={(e) => void setRest(stop, Number(e.target.value))} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs font-semibold text-ink">{times.map((m) => <option key={m} value={m}>{span(m)}</option>)}</select>
        </label>
        {stop.place && <a href={googleTo(stop.place)} target="_blank" rel="noopener noreferrer" className="py-1 hover:underline">{t('Navigate')}</a>}
        {stop.place && <button type="button" onClick={() => { setChanging(!changing || !open); if (!open) select(stop.id); }} className="py-1 hover:underline">{t('Replace')}</button>}
        {stop.pin && <button type="button" onClick={() => void unchoose(stop)} className="py-1 text-bad hover:underline">{t(stop.place ? 'Remove' : 'Reset')}</button>}
      </div>
      {open && (!stop.place || changing) && (
        <div className="mt-3">
          {s.looking && !list.length ? <div className="space-y-2" role="status" aria-label={t('Loading')}><Skeleton className="h-20" /><Skeleton className="h-20" /></div>
            : list.length ? <ul className="space-y-2">{list.map((f) => <FacilityRow key={f.id} f={f} stop={stop} on={f.id === s.focus} />)}</ul>
              : <p className="text-sm text-muted">{t(s.lost ? 'Nearby places are not available right now.' : s.off.length ? 'No places of the chosen kinds here.' : 'No listed places close to the road here.')} <a href={`https://www.google.com/maps/search/restaurant/@${stop.point[0].toFixed(5)},${stop.point[1].toFixed(5)},13z`} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline">{t('Look on Google Maps')}</a></p>}
        </div>
      )}
    </li>
  );
};
const Itinerary = () => {
  const { plan, form, sky, skyLost } = useJourney();
  if (!plan) return null;
  const far = Object.keys(sky).length > 0 && Object.values(sky).some((x) => !x);
  const End = ({ icon: Icon, name, at, id, last }: { icon: LucideIcon; name: string; at: number; id: string; last?: boolean }) => (
    <li className={`relative pl-10 ${last ? '' : 'pb-6'}`}>
      <span className="absolute left-0 top-0 grid size-7 place-items-center rounded-full bg-accent text-on-accent"><Icon className="size-3.5" /></span>
      <p className="flex items-baseline justify-between gap-3"><span className="truncate font-semibold">{name}</span><span className="shrink-0 text-sm tabular-nums">{clock(at, plan.depart)}</span></p>
      <p className="mt-0.5 min-h-4"><Weather sky={sky[id]} /></p>
    </li>
  );
  return (
    <Card title="Your trip">
      <ol className="relative mt-4 before:absolute before:bottom-6 before:left-[13px] before:top-3 before:w-0.5 before:bg-line">
        {End({ icon: MapPin, name: form.from!.name, at: plan.depart, id: START })}
        {plan.stops.map((x, i) => <StopItem key={x.id} stop={x} n={i + 1} start={plan.depart} />)}
        {End({ icon: Flag, name: form.to!.name, at: plan.arrive, id: END, last: true })}
      </ol>
      {(skyLost || far) && <p className="mt-3 text-xs text-muted">{t(skyLost ? 'Weather is not available right now.' : 'The weather forecast does not reach that far yet.')}</p>}
      <p className="mt-3 text-xs text-muted">{t('Times are estimates.')} {t('Places')}: <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>. {t('Weather')}: <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>.</p>
    </Card>
  );
};

const TripPlanner = () => {
  const { plan, busy } = useJourney(), page = useRef<HTMLDivElement>(null), result = useRef<HTMLDivElement>(null), had = useRef(!!plan);
  useEntrance(page);
  useEffect(() => { const off = helpWithTrip(); return () => { off(); startOver(); }; }, []);
  // On a phone the result starts below the form, so bring it into view the first time.
  useEffect(() => {
    if (plan && !had.current && window.innerWidth < 1024) result.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    had.current = !!plan;
  }, [plan]);
  return (
    <div ref={page}>
      <Page title="Plan My Trip" actions={<>
        <Link to="/trips" className="inline-flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium hover:bg-ink/[0.06]"><ArrowLeft className="size-4" />{t('Trips')}</Link>
        {plan && <a href={googleTrip()} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-xl bg-accent px-3.5 text-sm font-semibold text-on-accent hover:bg-accent/85"><ExternalLink className="size-4" />{t('Open in Google Maps')}</a>}
      </>}>
        <div className={`grid items-start gap-5 ${plan || busy ? 'lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]' : 'mx-auto max-w-lg'}`}>
          <div data-enter className="relative z-10 min-w-0"><JourneyForm /></div>
          {(plan || busy) && (
            <div ref={result} aria-busy={busy} className={`min-w-0 scroll-mt-4 space-y-5 lg:sticky lg:top-5 lg:col-start-2 lg:row-span-2 lg:row-start-1 ${plan && busy ? 'opacity-70' : ''}`}>
              {plan ? <><Summary /><Buddy /><div id="journey-map"><ErrorBoundary quiet><Suspense fallback={<Skeleton className="h-96" />}><JourneyMap /></Suspense></ErrorBoundary></div></> : <div role="status" aria-label={t('Loading')} className="space-y-5"><Skeleton className="h-20" /><Skeleton className="h-96" /></div>}
            </div>
          )}
          {plan && <div className="min-w-0 lg:col-start-1"><Itinerary /></div>}
        </div>
      </Page>
    </div>
  );
};
export default TripPlanner;
