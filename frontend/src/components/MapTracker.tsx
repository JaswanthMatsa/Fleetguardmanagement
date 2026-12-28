import { useEffect, useRef, useState } from 'react';
import { Crosshair, Maximize2 } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { t } from '../lib/i18n';
import { Button } from './ui';

export type LatLng = [number, number];
export interface Zone { id: string; name: string; polygon: LatLng[] }
interface Props { latitude?: number; longitude?: number; heading?: number; route?: [number, number][]; warn?: boolean; stop?: { name: string; latitude: number; longitude: number } | null; zones?: Zone[]; draft?: LatLng[] | null; onPoint?: (p: LatLng) => void }

const icon = (heading: number, warn?: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    html: `<svg width="32" height="32" viewBox="0 0 32 32" style="transform:rotate(${heading}deg)"><circle cx="16" cy="16" r="15" fill="${warn ? '#b07a0e' : '#3d4f5a'}" stroke="#ffffff" stroke-width="2"/><path d="M16 7l6 16-6-4-6 4z" fill="#ffffff"/></svg>`
  });
const dot = (at: [number, number], color: string) => L.circleMarker(at, { radius: 6, fillColor: color, color: '#ffffff', weight: 2, fillOpacity: 1 });

export const MapTracker = ({ latitude, longitude, heading = 0, route, warn, stop, zones, draft, onPoint }: Props) => {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const truck = useRef<L.Marker | null>(null);
  const line = useRef<L.FeatureGroup | null>(null);
  const [follow, setFollow] = useState(true);
  const ready = latitude !== undefined && longitude !== undefined;

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { center: [20.6, 78.9], zoom: 5, zoomControl: false });
    m.attributionControl.setPrefix(false).setPosition('bottomright');
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
    m.on('dragstart', () => setFollow(false));
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    map.current = m;
    return () => { ro.disconnect(); m.remove(); map.current = truck.current = line.current = null; };
  }, []);

  useEffect(() => {
    if (!map.current) return;
    line.current?.remove();
    line.current = null;
    if (!route || route.length < 2) return;
    line.current = L.featureGroup([L.polyline(route, { color: '#3d4f5a', weight: 4, opacity: 0.8 }), dot(route[0], '#fffdf9'), dot(route[route.length - 1], '#4a6b45')]).addTo(map.current);
  }, [route]);

  useEffect(() => {
    if (!map.current || !zones?.length) return;
    const group = L.featureGroup(zones.map((z) => L.polygon(z.polygon, { color: '#b07a0e', weight: 2, fillOpacity: 0.12 }).bindTooltip(document.createTextNode(z.name) as unknown as HTMLElement))).addTo(map.current);
    return () => { group.remove(); };
  }, [zones]);

  const [stopName, stopLat, stopLng] = [stop?.name, stop?.latitude, stop?.longitude];
  useEffect(() => {
    if (!map.current || stopLat === undefined || stopLng === undefined) return;
    const pin = L.circleMarker([stopLat, stopLng], { radius: 9, fillColor: '#4a6b45', color: '#ffffff', weight: 3, fillOpacity: 1 }).bindTooltip(document.createTextNode(stopName || t('Safe stop')) as unknown as HTMLElement, { permanent: true, direction: 'top', offset: [0, -8] }).addTo(map.current);
    return () => { pin.remove(); };
  }, [stopName, stopLat, stopLng]);

  // Drawing: each click adds a corner, and the map stops following the vehicle.
  const drawing = !!draft;
  const point = useRef(onPoint);
  useEffect(() => { point.current = onPoint; });
  useEffect(() => {
    const m = map.current;
    if (!m || !drawing) return;
    const click = (e: L.LeafletMouseEvent) => point.current?.([e.latlng.lat, e.latlng.lng]);
    m.on('click', click);
    m.getContainer().style.cursor = 'crosshair';
    return () => { m.off('click', click); m.getContainer().style.cursor = ''; };
  }, [drawing]);
  useEffect(() => {
    if (!map.current || !draft?.length) return;
    const group = L.featureGroup([L.polygon(draft, { color: '#b07a0e', weight: 2, dashArray: '5 5', interactive: false }), ...draft.map((p) => dot(p, '#b07a0e'))]).addTo(map.current);
    return () => { group.remove(); };
  }, [draft]);

  useEffect(() => {
    if (!map.current || !ready) return;
    const at: [number, number] = [latitude, longitude];
    if (truck.current) truck.current.setLatLng(at).setIcon(icon(heading, warn));
    else { truck.current = L.marker(at, { icon: icon(heading, warn), zIndexOffset: 1000 }).addTo(map.current); map.current.setView(at, 9); }
    if (follow && !drawing) map.current.panTo(at, { animate: false });
  }, [latitude, longitude, heading, warn, follow, ready, drawing]);

  return (
    <div className="absolute inset-0 overflow-hidden rounded-2xl shadow-card">
      <div ref={box} className="absolute inset-0" />
      <div className="absolute right-3 top-3 z-[400] flex gap-2">
        <Button className={`${follow ? '!bg-accent !text-on-accent' : '!bg-surface'}`} icon={<Crosshair />} aria-label="Follow vehicle" title="Follow vehicle" aria-pressed={follow} onClick={() => { setFollow(true); if (ready) map.current?.setView([latitude, longitude], 11); }} />
        <Button className="!bg-surface" icon={<Maximize2 />} aria-label="Show route" title="Show route" disabled={!route} onClick={() => { setFollow(false); if (line.current) map.current?.fitBounds(line.current.getBounds(), { padding: [40, 40] }); }} />
      </div>
    </div>
  );
};
