import React, { useEffect, useRef, useState } from 'react';
import { Navigation, MapPin, Compass, Crosshair, Maximize2 } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface MapTrackerProps {
  latitude?: number;
  longitude?: number;
  speed?: number;
  heading?: number;
  plateNumber?: string;
  routeGeometry?: [number, number][]; // [lat, lng]
  originName?: string;
  destinationName?: string;
  macroState?: string;
  macroMfi?: number;
}

export const MapTracker: React.FC<MapTrackerProps> = ({
  latitude = 12.9716,
  longitude = 77.5946,
  speed = 78.4,
  heading = 330,
  plateNumber = 'KA-01-EQ-9821',
  routeGeometry,
  originName = 'Bengaluru Tech Logistics Hub (KA)',
  destinationName = 'Jawaharlal Nehru Port Trust, Mumbai (MH)',
  macroState = 'INACTIVE',
  macroMfi = 0.0
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const vehicleMarkerRef = useRef<L.Marker | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const originMarkerRef = useRef<L.CircleMarker | null>(null);
  const destMarkerRef = useRef<L.CircleMarker | null>(null);
  const [autoFollow, setAutoFollow] = useState<boolean>(true);

  const isFatigueActive = macroState === 'ADVISORY_ACTIVE' || macroMfi >= 0.65;
  const markerBg = isFatigueActive ? '#eab308' : '#06b6d4';
  const pingBg = isFatigueActive ? 'rgba(234, 179, 8, 0.45)' : 'rgba(6, 182, 212, 0.35)';

  // Initialize Map Instance
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [latitude, longitude],
        zoom: 7,
        zoomControl: false,
        attributionControl: false
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);

      // Disable auto-follow if user manually drags or zooms map
      map.on('dragstart', () => {
        setAutoFollow(false);
      });

      const truckIcon = L.divIcon({
        className: 'custom-vehicle-marker',
        html: `
          <div style="position: relative; transform: rotate(${heading}deg); transition: transform 0.15s ease-out;">
            <div style="width: 26px; height: 26px; border-radius: 50%; background: ${pingBg}; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
            <div style="position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: ${markerBg}; border: 2px solid #ffffff; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 16px ${markerBg};">
              <div style="width: 0; height: 0; border-left: 3.5px solid transparent; border-right: 3.5px solid transparent; border-bottom: 7px solid #070a13; transform: translateY(-1px);"></div>
            </div>
          </div>
        `,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      vehicleMarkerRef.current = L.marker([latitude, longitude], { icon: truckIcon })
        .addTo(map)
        .bindPopup(`<b>${plateNumber}</b><br/>Speed: ${speed.toFixed(1)} km/h${isFatigueActive ? '<br/><span style="color:#eab308;font-weight:bold;">⚠️ STAGE 1: FATIGUE ACCUMULATING</span>' : ''}`);

      mapInstanceRef.current = map;
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Update Route Polyline & Origin/Destination Markers
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;

    if (routeGeometry && routeGeometry.length > 1) {
      if (polylineRef.current) {
        polylineRef.current.setLatLngs(routeGeometry);
      } else {
        polylineRef.current = L.polyline(routeGeometry, {
          color: '#06b6d4',
          weight: 4,
          opacity: 0.85,
          lineJoin: 'round',
          lineCap: 'round'
        }).addTo(map);
      }

      // Origin Marker
      const originCoord = routeGeometry[0];
      if (originMarkerRef.current) {
        originMarkerRef.current.setLatLng(originCoord);
      } else {
        originMarkerRef.current = L.circleMarker(originCoord, {
          radius: 7,
          fillColor: '#10b981',
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1
        }).addTo(map);
      }
      originMarkerRef.current.bindPopup(`<b>Origin Hub:</b><br/>${originName}`);

      // Destination Marker
      const destCoord = routeGeometry[routeGeometry.length - 1];
      if (destMarkerRef.current) {
        destMarkerRef.current.setLatLng(destCoord);
      } else {
        destMarkerRef.current = L.circleMarker(destCoord, {
          radius: 7,
          fillColor: '#a855f7',
          color: '#ffffff',
          weight: 2,
          fillOpacity: 1
        }).addTo(map);
      }
      destMarkerRef.current.bindPopup(`<b>Destination Port:</b><br/>${destinationName}`);
    }
  }, [routeGeometry, originName, destinationName]);

  // Update Vehicle Marker Position & Heading
  useEffect(() => {
    if (vehicleMarkerRef.current && mapInstanceRef.current) {
      vehicleMarkerRef.current.setLatLng([latitude, longitude]);

      const truckIcon = L.divIcon({
        className: 'custom-vehicle-marker',
        html: `
          <div style="position: relative; transform: rotate(${heading}deg); transition: transform 0.15s ease-out;">
            <div style="width: 26px; height: 26px; border-radius: 50%; background: ${pingBg}; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
            <div style="position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%; background: ${markerBg}; border: 2px solid #ffffff; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 16px ${markerBg};">
              <div style="width: 0; height: 0; border-left: 3.5px solid transparent; border-right: 3.5px solid transparent; border-bottom: 7px solid #070a13; transform: translateY(-1px);"></div>
            </div>
          </div>
        `,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      vehicleMarkerRef.current.setIcon(truckIcon);
      vehicleMarkerRef.current.setPopupContent(`<b>${plateNumber}</b><br/>Speed: ${speed.toFixed(1)} km/h<br/>Heading: ${heading}°${isFatigueActive ? '<br/><span style="color:#eab308;font-weight:bold;">⚠️ STAGE 1: FATIGUE ACCUMULATING</span>' : ''}`);

      if (autoFollow) {
        mapInstanceRef.current.panTo([latitude, longitude], { animate: true, duration: 0.2 });
      }
    }
  }, [latitude, longitude, heading, speed, plateNumber, autoFollow, isFatigueActive, markerBg, pingBg]);

  const handleRecenter = () => {
    if (mapInstanceRef.current) {
      setAutoFollow(true);
      mapInstanceRef.current.setView([latitude, longitude], 11, { animate: true });
    }
  };

  const handleFitRoute = () => {
    if (mapInstanceRef.current && polylineRef.current) {
      setAutoFollow(false);
      mapInstanceRef.current.fitBounds(polylineRef.current.getBounds(), { padding: [50, 50], animate: true });
    }
  };

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-2xl overflow-hidden border border-slate-800/80 bg-slate-950">
      <div ref={mapContainerRef} className="w-full h-full" />

      {/* Top Left Live Status Card */}
      <div className="absolute top-3 left-3 z-[400] flex flex-col gap-1.5 pointer-events-none">
        {isFatigueActive && (
          <div className="px-3 py-1.5 rounded-xl bg-amber-950/95 backdrop-blur-md border border-amber-500/80 text-amber-300 text-xs font-mono font-bold flex items-center gap-2 shadow-[0_0_16px_rgba(245,158,11,0.35)] animate-pulse">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            <span>STAGE 1: FATIGUE ACCUMULATING • MFI {(macroMfi * 100).toFixed(0)}% (TARGET 0.40)</span>
          </div>
        )}
        <div className="px-3 py-1.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-800 text-xs font-mono text-slate-300 flex items-center gap-2 shadow-lg">
          <span className={`w-2 h-2 rounded-full ${isFatigueActive ? 'bg-amber-400' : 'bg-emerald-400'} animate-pulse`} />
          <span className="text-white font-bold">{plateNumber}</span>
          <span className="text-slate-500">|</span>
          <span className="text-cyan-400 font-bold">{latitude.toFixed(4)}° N, {longitude.toFixed(4)}° E</span>
        </div>
        <div className="px-3 py-1 rounded-lg bg-slate-950/90 backdrop-blur-md border border-slate-800 text-[10px] font-mono text-slate-400 flex items-center gap-3">
          <span className="flex items-center gap-1">
            <Compass className="w-3 h-3 text-cyan-400" /> Heading: {heading}°
          </span>
          <span className="flex items-center gap-1">
            <Navigation className={`w-3 h-3 ${isFatigueActive ? 'text-amber-400' : 'text-emerald-400'}`} /> Highway Road Tracking
          </span>
        </div>
      </div>

      {/* Top Right Map View Controls */}
      <div className="absolute top-3 right-3 z-[400] flex items-center gap-1.5">
        <button
          onClick={handleRecenter}
          className={`px-2.5 py-1.5 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 border shadow-lg transition-all ${
            autoFollow
              ? 'bg-cyan-600 text-white border-cyan-400 shadow-cyan-500/20'
              : 'bg-slate-950/90 text-slate-300 border-slate-800 hover:text-white hover:bg-slate-800'
          }`}
          title="Center map on vehicle and enable auto-tracking"
        >
          <Crosshair className="w-3.5 h-3.5 text-cyan-300" />
          <span>Follow Unit</span>
        </button>
        <button
          onClick={handleFitRoute}
          className="p-1.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 shadow-lg text-xs font-mono transition-all"
          title="Fit full corridor highway route into view"
        >
          <Maximize2 className="w-4 h-4 text-slate-300" />
        </button>
      </div>

      {/* Bottom Route Summary Bar */}
      <div className="absolute bottom-3 inset-x-3 z-[400] px-4 py-2.5 rounded-xl bg-slate-950/90 backdrop-blur-md border border-slate-800/80 flex items-center justify-between text-xs font-mono shadow-2xl">
        <div className="flex items-center gap-2 text-slate-300 truncate mr-2">
          <MapPin className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
          <span className="text-white font-semibold truncate">{originName}</span>
          <span className="text-slate-600">→</span>
          <MapPin className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
          <span className="text-white font-semibold truncate">{destinationName}</span>
        </div>
        <div className="flex items-center gap-3 text-slate-400 flex-shrink-0">
          <span>Speed: <span className="text-cyan-400 font-bold">{speed.toFixed(1)} km/h</span></span>
        </div>
      </div>
    </div>
  );
};

export default MapTracker;

