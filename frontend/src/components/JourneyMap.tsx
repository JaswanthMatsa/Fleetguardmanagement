import { useEffect, useRef, useState } from 'react';
import { LocateFixed, Maximize2, Minus, Plus } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { t, useLang } from '../lib/i18n';
import { alternative, away, choose, focusOn, googleTo, GROUPS, KIND_NAME, select, suggestions, toggle, useJourney, type Facility, type Group, type Kind, type Point, type Stop } from '../lib/journey';
import { Button } from './ui';

/** The same line icons the rest of the app uses, as plain paths, because a map marker is not a React component. */
const PATHS: Record<Kind, string> = {
  dhaba: '<path d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z"/><path d="M6 17h12"/>',
  restaurant: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  cafe: '<path d="M10 2v2M14 2v2M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>',
  stay: '<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/>',
  fuel: '<path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5"/><path d="M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16"/><path d="M2 21h13"/><path d="M3 9h11"/>',
  washroom: '<path d="M7 12h13a1 1 0 0 1 1 1 5 5 0 0 1-5 5h-.598a.5.5 0 0 0-.424.765l1.544 2.47a.5.5 0 0 1-.424.765H5.402a.5.5 0 0 1-.424-.765L7 18"/><path d="M8 18a5 5 0 0 1-5-5V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8"/>',
  rest: '<path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19v3"/><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/>',
  parking: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 17V7h4a3 3 0 0 1 0 6H9"/>'
};
const COLOR: Record<Kind, string> = { dhaba: '#b8502f', restaurant: '#b8502f', cafe: '#b8502f', stay: '#7b52ab', fuel: '#007ea0', washroom: '#4a6b45', rest: '#8c5a0a', parking: '#8c5a0a' };
const GROUP_COLOR: Record<Group, string> = { food: '#b8502f', stay: '#7b52ab', fuel: '#007ea0', washroom: '#4a6b45', rest: '#8c5a0a' };
const glyph = (kind: Kind, size: number, x: number, color: string) => `<svg x="${x}" y="${x}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${PATHS[kind]}</svg>`;

const facilityIcon = (kind: Kind, on: boolean) => {
  const s = on ? 38 : 30, c = s / 2;
  return L.divIcon({ className: '', iconSize: [s, s], iconAnchor: [c, c], popupAnchor: [0, -c], html: `<svg width="${s}" height="${s}"><circle cx="${c}" cy="${c}" r="${c - 1.5}" fill="${on ? COLOR[kind] : '#fffdf9'}" stroke="${on ? '#ffffff' : COLOR[kind]}" stroke-width="2"/>${glyph(kind, s * 0.5, s * 0.25, on ? '#ffffff' : COLOR[kind])}</svg>` });
};
/** A teardrop: numbered while a stop is open, with a green badge of what was chosen once it is settled. */
const stopIcon = (n: number, stop: Stop, on: boolean) => {
  const w = on ? 40 : 32, h = w * 1.25, fill = stop.place ? '#4a6b45' : '#dfa032';
  return L.divIcon({ className: '', iconSize: [w, h], iconAnchor: [w / 2, h], popupAnchor: [0, -h], html: `<svg width="${w}" height="${h}" viewBox="0 0 32 40"><path d="M16 39C9 29 2 23.500 2 15.500a14 14 0 0 1 28 0C30 23.500 23 29 16 39z" fill="${fill}" stroke="#ffffff" stroke-width="2"/>${stop.place ? glyph(stop.place.kind, 16, 8, '#ffffff') : `<text x="16" y="21" text-anchor="middle" font-size="14" font-weight="700" fill="#35414a">${n}</text>`}</svg>` });
};
const endIcon = (finish: boolean) => L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -15], html: `<svg width="30" height="30"><circle cx="15" cy="15" r="13" fill="#3d4f5a" stroke="#ffffff" stroke-width="3"/>${finish ? '<path d="M11 21V9h8l-2 3 2 3h-8" fill="none" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' : '<circle cx="15" cy="15" r="4.500" fill="#ffffff"/>'}</svg>` });

/** Built from text nodes, never from markup, because place names are written by strangers. */
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '', ...children: Node[]) => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  e.append(...children);
  return e;
};
const facilityPopup = (f: Facility, stop: Stop, chosen: boolean) => {
  const act = (text: string, run: () => void, main = false) => { const b = el('button', `h-8 rounded-lg px-2.5 text-xs font-semibold ${main ? 'bg-accent text-on-accent' : 'border border-line text-ink'}`, t(text)); b.type = 'button'; b.onclick = run; return b; };
  const go = el('a', 'inline-flex h-8 items-center rounded-lg border border-line px-2.5 text-xs font-semibold !text-ink', t('Navigate'));
  Object.assign(go, { href: googleTo(f), target: '_blank', rel: 'noopener noreferrer' });
  return el('div', 'space-y-2', '',
    el('div', '', '', el('p', '!m-0 text-sm font-semibold text-ink', f.name || t(KIND_NAME[f.kind])), el('p', '!m-0 text-xs text-muted', [f.name ? t(KIND_NAME[f.kind]) : '', away(f.off)].filter(Boolean).join(' · '))),
    el('div', 'flex flex-wrap gap-1.5', '', ...(chosen ? [] : [act('Add Stop', () => { choose(stop, f); }, true)]), go, ...(chosen ? [] : [act('Find Alternative', () => { alternative(stop, f); })])));
};

export const JourneyMap = () => {
  const s = useJourney();
  const { plan, selected, focus, aim, form } = s;
  const lang = useLang();
  const box = useRef<HTMLDivElement>(null), map = useRef<L.Map | null>(null);
  const [lost, setLost] = useState(false);
  const stop = plan?.stops.find((x) => x.id === selected) ?? null;
  const shown = stop && !stop.place ? suggestions(stop, s) : [];

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { center: [22.6, 79.5], zoom: 5, zoomControl: false });
    m.attributionControl.setPrefix(false);
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    // One lost tile is nothing. Several and not one that loaded means there is no map, and the page says so.
    let bad = 0;
    tiles.on('tileerror', () => { if (++bad >= 4) setLost(true); });
    tiles.on('tileload', () => { bad = 0; setLost(false); });
    tiles.addTo(m);
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    map.current = m;
    return () => {
      ro.disconnect();
      // Leaflet ends a zoom with a timer it does not cancel, and on a map that is gone that timer throws.
      Object.assign(m, { _animatingZoom: false });
      m.remove(); map.current = null;
    };
  }, []);

  const route = plan?.route;
  const fit = () => { if (route) map.current?.fitBounds(L.latLngBounds(route.line), { padding: [46, 46] }); };
  useEffect(() => {
    const m = map.current;
    if (!m || !route) return;
    const credit = route.credit === 'ors' ? '© <a href="https://openrouteservice.org">openrouteservice.org</a> by HeiGIT' : 'Route: <a href="https://project-osrm.org">OSRM</a>';
    const group = L.featureGroup([L.polyline(route.line, { color: '#fffdf9', weight: 9, opacity: 0.9, interactive: false }), L.polyline(route.line, { color: '#3d4f5a', weight: 5, interactive: false })]).addTo(m);
    m.attributionControl.addAttribution(credit);
    m.fitBounds(group.getBounds(), { padding: [46, 46] });
    return () => { group.remove(); m.attributionControl.removeAttribution(credit); };
  }, [route]);

  // The two ends stand still while stops come and go.
  const { from, to } = form;
  useEffect(() => {
    const m = map.current;
    if (!m || !from || !to || !route) return;
    const group = L.featureGroup([[from, false], [to, true]].map(([p, finish]) => { const x = p as typeof from; return L.marker([x.lat, x.lng], { icon: endIcon(finish as boolean), title: x.name, alt: x.name, zIndexOffset: 500 }).bindPopup(el('p', '!m-0 text-sm font-semibold text-ink', x.name)); })).addTo(m);
    return () => { group.remove(); };
  }, [from, to, route]);

  useEffect(() => {
    const m = map.current;
    if (!m || !plan) return;
    const group = L.featureGroup(plan.stops.map((x, i) => {
      const at: Point = x.place ? [x.place.lat, x.place.lng] : x.point, name = x.place?.name || t('Stop {n}', { n: i + 1 });
      const marker = L.marker(at, { icon: stopIcon(i + 1, x, x.id === selected), title: name, alt: name, zIndexOffset: x.id === selected ? 900 : 600 }).on('click', () => { if (x.id !== selected) select(x.id); });
      return x.place ? marker.bindPopup(facilityPopup(x.place, x, true), { minWidth: 180 }) : marker;
    })).addTo(m);
    return () => { group.remove(); };
  }, [plan, selected, lang]);

  const ids = shown.map((f) => f.id).join();
  useEffect(() => {
    const m = map.current;
    if (!m || !stop || !shown.length) return;
    let open: L.Marker | undefined;
    const group = L.featureGroup(shown.map((f) => {
      const name = f.name || t(KIND_NAME[f.kind]);
      const marker = L.marker([f.lat, f.lng], { icon: facilityIcon(f.kind, f.id === focus), title: name, alt: name, zIndexOffset: f.id === focus ? 1000 : 700 }).bindPopup(facilityPopup(f, stop, false), { minWidth: 200, autoPanPadding: [30, 56] }).on('click', () => focusOn(f.id));
      if (f.id === focus) open = marker;
      return marker;
    })).addTo(m);
    open?.openPopup();
    return () => { group.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ids` stands for the list, which is a new array each time
  }, [ids, stop?.id, focus, lang]);

  // Someone picked a stop or a place: go there. Not on the first plan, which shows the whole road.
  const went = useRef(aim);
  useEffect(() => {
    const m = map.current;
    if (!m || !stop || went.current === aim) return;
    const target = shown.find((f) => f.id === focus);
    if (!target && !stop.place && s.looking) return; // wait for the places, then frame them together
    went.current = aim;
    if (target) m.setView([target.lat, target.lng], Math.max(m.getZoom(), 14));
    else if (stop.place) m.setView([stop.place.lat, stop.place.lng], 14);
    else m.fitBounds(L.latLngBounds([stop.point, ...shown.map((f): Point => [f.lat, f.lng])]), { padding: [60, 60], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a request to move may move the map
  }, [aim, ids, s.looking]);

  const recenter = () => { const m = map.current; if (!m || !stop) return fit(); m.setView(stop.place ? [stop.place.lat, stop.place.lng] : stop.point, Math.max(m.getZoom(), 12)); };
  return (
    <div className="relative isolate h-[min(26rem,62vh)] overflow-hidden rounded-3xl shadow-card lg:h-[clamp(20rem,calc(100dvh-21rem),42rem)]" role="region" aria-label={t('Route map')}>
      <div ref={box} className="absolute inset-0" />
      <div className="absolute right-3 top-3 z-[400] flex flex-col gap-2">
        <Button icon={<Plus />} aria-label="Zoom in" title="Zoom in" onClick={() => map.current?.zoomIn()} />
        <Button icon={<Minus />} aria-label="Zoom out" title="Zoom out" onClick={() => map.current?.zoomOut()} />
        <Button icon={<Maximize2 />} aria-label="Show whole route" title="Show whole route" onClick={fit} />
        <Button icon={<LocateFixed />} aria-label="Go to selected stop" title="Go to selected stop" onClick={recenter} />
      </div>
      <div role="group" aria-label={t('Show on map')} className="absolute left-3 right-14 top-3 z-[400] flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {GROUPS.map(([g, text]) => {
          const on = !s.off.includes(g);
          return <button key={g} type="button" aria-pressed={on} onClick={() => toggle(g)} className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold transition-colors ${on ? 'text-ink' : 'text-muted line-through'}`}><span className="size-2 rounded-full" style={{ background: on ? GROUP_COLOR[g] : '#97a0a6' }} />{t(text)}</button>;
        })}
      </div>
      {lost && <p role="status" className="absolute inset-x-3 bottom-8 z-[400] rounded-xl bg-surface px-4 py-3 text-sm text-ink shadow-card">{t('The map picture is not loading. Your route and stops are listed on this page.')}</p>}
    </div>
  );
};
