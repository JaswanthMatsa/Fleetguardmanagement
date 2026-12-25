import { BedDouble, Fuel, MapPin } from 'lucide-react';
import type { Stop } from '../lib/live';

const ICONS = { REST: BedDouble, FUEL: Fuel, TOWN: MapPin };
/** Next place to stop. The icon carries the kind, so it reads the same in every language. */
export const StopHint = ({ stop, className = '' }: { stop: Stop; className?: string }) => {
  const Icon = ICONS[stop.kind];
  return <p className={`flex items-center gap-2 ${className}`}><Icon className="size-[1.1em] shrink-0" /><span className="truncate">{stop.name}</span><span className="shrink-0 font-semibold tabular-nums">{stop.km < 10 ? stop.km.toFixed(1) : Math.round(stop.km)} km</span></p>;
};
