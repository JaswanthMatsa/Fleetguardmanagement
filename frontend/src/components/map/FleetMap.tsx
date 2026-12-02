import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { 
  Crosshair, 
  Maximize2, 
  Minimize2, 
  AlertTriangle, 
  Navigation,
  Plus,
  Minus
} from 'lucide-react';

interface FleetMapProps {
  telemetryData: Record<string, any>;
  vehicles: any[];
  activeTrips?: any[];
  drowsyVehicleIds?: string[];
  driverMetrics?: {
    faceDetected?: boolean;
    ear?: number;
    earThreshold?: number;
    fatigueScore?: number;
    attentionScore?: number;
    closureDuration?: number;
    state?: string;
    adasStage?: number;
  };
  selectedVehicleId?: string;
  onSelectVehicle?: (vehicleId: string) => void;
}

export type LeafletMapStyle = 'dark' | 'streets' | 'satellite' | 'osm';

const TILE_LAYERS: Record<LeafletMapStyle, { url: string; attribution: string; subdomains?: string[]; maxZoom?: number }> = {
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: ['a', 'b', 'c', 'd'],
    maxZoom: 20
  },
  streets: {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: ['a', 'b', 'c', 'd'],
    maxZoom: 20
  },
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    maxZoom: 19
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    subdomains: ['a', 'b', 'c'],
    maxZoom: 19
  }
};

export const FleetMap: React.FC<FleetMapProps> = ({
  telemetryData,
  vehicles,
  activeTrips = [],
  drowsyVehicleIds = [],
  driverMetrics,
  selectedVehicleId,
  onSelectVehicle
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const routeLayersRef = useRef<L.LayerGroup | null>(null);
  const waypointsGroupRef = useRef<L.LayerGroup | null>(null);

  const [currentStyle, setCurrentStyle] = useState<LeafletMapStyle>('dark');
  const [followVehicle, setFollowVehicle] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedVehiclePopup, setSelectedVehiclePopup] = useState<any | null>(null);

  const initialBoundsSetRef = useRef(false);

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;
    
    // In React 19 StrictMode, ensure any lingering leaflet state is cleaned up
    if ((mapContainerRef.current as any)._leaflet_id) {
      delete (mapContainerRef.current as any)._leaflet_id;
    }
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    // Default center on India with custom cockpit controls
    const map = L.map(mapContainerRef.current, {
      center: [20.5937, 78.9629],
      zoom: 5,
      zoomControl: false,
      attributionControl: false
    });

    // Initial Tile Layer
    const cfg = TILE_LAYERS['dark'];
    const tileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      subdomains: cfg.subdomains || 'abc',
      maxZoom: cfg.maxZoom || 19
    }).addTo(map);

    tileLayerRef.current = tileLayer;

    // Layer groups for routes and waypoints
    const routeGroup = L.layerGroup().addTo(map);
    const waypointsGroup = L.layerGroup().addTo(map);

    routeLayersRef.current = routeGroup;
    waypointsGroupRef.current = waypointsGroup;
    mapRef.current = map;

    // Handle container resize
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    if (mapContainerRef.current) {
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      resizeObserver.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      if (mapContainerRef.current) {
        delete (mapContainerRef.current as any)._leaflet_id;
      }
      markersRef.current.clear();
    };
  }, []);

  // Switch Map Style dynamically
  const handleStyleChange = (newStyle: LeafletMapStyle) => {
    if (newStyle === currentStyle || !mapRef.current) return;
    setCurrentStyle(newStyle);

    if (tileLayerRef.current) {
      mapRef.current.removeLayer(tileLayerRef.current);
    }

    const cfg = TILE_LAYERS[newStyle];
    const newTileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      subdomains: cfg.subdomains || 'abc',
      maxZoom: cfg.maxZoom || 19
    }).addTo(mapRef.current);

    tileLayerRef.current = newTileLayer;
  };

  // Toggle Fullscreen
  const toggleFullscreen = () => {
    if (!mapContainerRef.current) return;
    if (!document.fullscreenElement) {
      mapContainerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Fit Bounds to All Assets or Active Route
  const fitBoundsToAssets = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const bounds = L.latLngBounds([]);
    let hasCoords = false;

    // 1. Prioritize active trips route geometry
    if (activeTrips.length > 0) {
      activeTrips.forEach(trip => {
        if (trip.routeGeometry && Array.isArray(trip.routeGeometry) && trip.routeGeometry.length > 0) {
          trip.routeGeometry.forEach((coord: any) => {
            const lat = Number(coord.lat);
            const lng = Number(coord.lng);
            if (!isNaN(lat) && !isNaN(lng)) {
              bounds.extend([lat, lng]);
              hasCoords = true;
            }
          });
        } else if (trip.originLatitude && trip.destinationLatitude) {
          bounds.extend([trip.originLatitude, trip.originLongitude]);
          bounds.extend([trip.destinationLatitude, trip.destinationLongitude]);
          hasCoords = true;
        }
      });
    }

    // 2. Also include vehicle positions
    vehicles.forEach(v => {
      const tel = telemetryData[v.id] || (v.telemetry && v.telemetry[0] ? v.telemetry[0] : null);
      const lat = Number(tel?.latitude ?? tel?.lat);
      const lon = Number(tel?.longitude ?? tel?.lon ?? tel?.lng);
      if (!isNaN(lat) && !isNaN(lon) && lat >= 5 && lat <= 40 && lon >= 65 && lon <= 100) {
        bounds.extend([lat, lon]);
        hasCoords = true;
      }
    });

    if (hasCoords && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 13, animate: true });
    } else {
      map.setView([20.5937, 78.9629], 5, { animate: true });
    }
  }, [activeTrips, vehicles, telemetryData]);

  // Initial bounds fit once data is loaded
  useEffect(() => {
    if (!initialBoundsSetRef.current && (activeTrips.length > 0 || Object.keys(telemetryData).length > 0)) {
      fitBoundsToAssets();
      initialBoundsSetRef.current = true;
    }
  }, [activeTrips, telemetryData, fitBoundsToAssets]);

  // Render Routes and Waypoint Pins
  useEffect(() => {
    const routeGroup = routeLayersRef.current;
    const waypointsGroup = waypointsGroupRef.current;
    if (!routeGroup || !waypointsGroup) return;

    routeGroup.clearLayers();
    waypointsGroup.clearLayers();

    activeTrips.forEach(trip => {
      if (trip.routeGeometry && Array.isArray(trip.routeGeometry) && trip.routeGeometry.length > 0) {
        const latlngs: L.LatLngExpression[] = trip.routeGeometry.map((c: any) => [c.lat, c.lng]);

        // Outer glow line
        L.polyline(latlngs, {
          color: '#0284c7',
          weight: 8,
          opacity: 0.45,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(routeGroup);

        // Core line
        L.polyline(latlngs, {
          color: '#38bdf8',
          weight: 4,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(routeGroup);

        // Origin Marker Pin
        if (trip.originLatitude && trip.originLongitude) {
          const originIcon = L.divIcon({
            className: 'origin-waypoint-icon',
            iconSize: [120, 40],
            iconAnchor: [60, 20],
            html: `
              <div style="display: flex; flex-direction: column; align-items: center; pointer-events: none;">
                <div style="
                  width: 18px; height: 18px; border-radius: 50%; background: #10b981; 
                  border: 2px solid #ffffff; box-shadow: 0 0 14px rgba(16,185,129,0.9);
                  display: flex; align-items: center; justify-content: center;
                ">
                  <div style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></div>
                </div>
                <div style="
                  margin-top: 2px; background: rgba(7, 10, 19, 0.95); border: 1.5px solid rgba(16,185,129,0.8); 
                  color: #10b981; font-size: 10px; font-weight: 800; font-family: 'JetBrains Mono', monospace; 
                  padding: 2px 6px; border-radius: 4px; white-space: nowrap; box-shadow: 0 4px 10px rgba(0,0,0,0.8);
                ">${trip.originName || 'ORIGIN'}</div>
              </div>
            `
          });
          L.marker([trip.originLatitude, trip.originLongitude], { icon: originIcon }).addTo(waypointsGroup);
        }

        // Destination Marker Pin
        if (trip.destinationLatitude && trip.destinationLongitude) {
          const destIcon = L.divIcon({
            className: 'dest-waypoint-icon',
            iconSize: [120, 40],
            iconAnchor: [60, 20],
            html: `
              <div style="display: flex; flex-direction: column; align-items: center; pointer-events: none;">
                <div style="
                  width: 18px; height: 18px; border-radius: 50%; background: #f43f5e; 
                  border: 2px solid #ffffff; box-shadow: 0 0 14px rgba(244,63,94,0.9);
                  display: flex; align-items: center; justify-content: center;
                ">
                  <div style="width: 6px; height: 6px; border-radius: 50%; background: #ffffff;"></div>
                </div>
                <div style="
                  margin-top: 2px; background: rgba(7, 10, 19, 0.95); border: 1.5px solid rgba(244,63,94,0.8); 
                  color: #f43f5e; font-size: 10px; font-weight: 800; font-family: 'JetBrains Mono', monospace; 
                  padding: 2px 6px; border-radius: 4px; white-space: nowrap; box-shadow: 0 4px 10px rgba(0,0,0,0.8);
                ">${trip.destinationName || 'DESTINATION'}</div>
              </div>
            `
          });
          L.marker([trip.destinationLatitude, trip.destinationLongitude], { icon: destIcon }).addTo(waypointsGroup);
        }
      }
    });
  }, [activeTrips]);

  // Update & Animate Vehicle Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const currentVehicleIds = new Set<string>();

    vehicles.forEach(vehicle => {
      const tel = telemetryData[vehicle.id] || (vehicle.telemetry && vehicle.telemetry[0] ? vehicle.telemetry[0] : null);
      if (!tel) return;

      const lat = Number(tel.latitude ?? tel.lat);
      const lon = Number(tel.longitude ?? tel.lon ?? tel.lng);

      if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return;

      currentVehicleIds.add(vehicle.id);
      const isDrowsy = drowsyVehicleIds.includes(vehicle.id);
      const isVehicleOnTrip = activeTrips.some(t => t.vehicleId === vehicle.id && t.status === 'IN_PROGRESS');
      const speed = isVehicleOnTrip ? Math.round(tel.speed || 0) : 0;
      const heading = Math.round(tel.heading || 0);
      const isSelected = selectedVehicleId === vehicle.id;

      const markerColor = isDrowsy ? '#f43f5e' : isVehicleOnTrip ? '#06b6d4' : '#94a3b8';
      const markerGlow = isDrowsy ? 'rgba(244, 63, 94, 0.8)' : isVehicleOnTrip ? 'rgba(6, 182, 212, 0.7)' : 'rgba(148, 163, 184, 0.3)';
      const speedBadgeText = isVehicleOnTrip ? `${speed}kph` : 'PARKED';
      const speedBadgeColor = isVehicleOnTrip ? '#38bdf8' : '#64748b';

      const markerHtml = `
        <div style="display: flex; flex-direction: column; align-items: center; cursor: pointer; transition: transform 0.2s;">
          <div style="
            background: rgba(12, 18, 34, 0.95);
            border: 1.5px solid ${markerColor};
            border-radius: 6px;
            padding: 2px 7px;
            font-size: 10px;
            font-weight: 800;
            font-family: 'JetBrains Mono', monospace;
            color: #ffffff;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.8);
            display: flex;
            align-items: center;
            gap: 4px;
            white-space: nowrap;
            margin-bottom: 2px;
          ">
            <span style="color: ${markerColor};">${vehicle.vehicleNumber}</span>
            <span style="color: ${speedBadgeColor}; font-size: 9px;">${speedBadgeText}</span>
          </div>

          <div style="
            position: relative;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
          ">
            ${isVehicleOnTrip || isDrowsy ? `
            <div style="
              position: absolute;
              inset: 0;
              border-radius: 50%;
              background: ${markerColor};
              opacity: 0.25;
              animation: ping 2s cubic-bezier(0, 0, 0.2, 1) infinite;
            "></div>` : ''}

            <div style="
              width: 26px;
              height: 26px;
              border-radius: 50%;
              background: #0c1222;
              border: 2px solid ${markerColor};
              box-shadow: 0 0 16px ${markerGlow};
              display: flex;
              align-items: center;
              justify-content: center;
              transform: rotate(${heading}deg);
              transition: transform 0.4s ease;
            ">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="${markerColor}">
                <polygon points="12 2 19 21 12 17 5 21 12 2" />
              </svg>
            </div>
          </div>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'leaflet-vehicle-marker-container',
        iconSize: [120, 60],
        iconAnchor: [60, 30],
        html: markerHtml
      });

      let marker = markersRef.current.get(vehicle.id);

      if (!marker) {
        marker = L.marker([lat, lon], { icon: customIcon, zIndexOffset: isSelected ? 1000 : 100 }).addTo(map);
        
        marker.on('click', () => {
          setSelectedVehiclePopup({
            vehicle,
            telemetry: tel,
            isDrowsy
          });
          if (onSelectVehicle) onSelectVehicle(vehicle.id);
        });

        markersRef.current.set(vehicle.id, marker);
      } else {
        marker.setLatLng([lat, lon]);
        marker.setIcon(customIcon);
        marker.setZIndexOffset(isSelected ? 1000 : 100);
      }

      if (followVehicle && (isSelected || vehicle.id === vehicles[0]?.id)) {
        map.panTo([lat, lon], { animate: true, duration: 0.5 });
      }
    });

    markersRef.current.forEach((marker, id) => {
      if (!currentVehicleIds.has(id)) {
        map.removeLayer(marker);
        markersRef.current.delete(id);
      }
    });
  }, [vehicles, telemetryData, drowsyVehicleIds, selectedVehicleId, followVehicle, onSelectVehicle]);

  return (
    <div 
      ref={mapContainerRef} 
      className="w-full h-full min-h-[420px] rounded-2xl overflow-hidden relative border border-white/10 bg-[#070a13] shadow-2xl z-0"
    >
      {/* Top Floating MapHUD: Style Switcher & Action Controls */}
      <div className="absolute top-3 left-3 z-[1000] flex flex-wrap items-center gap-2 pointer-events-auto">
        {/* Map Styles */}
        <div className="bg-[#0c1222]/95 backdrop-blur-xl border border-white/15 p-1 rounded-xl shadow-2xl flex items-center gap-1 font-mono text-[11px]">
          <button onClick={() => handleStyleChange('dark')} className={`px-3 py-1.5 rounded-lg font-bold transition-all ${currentStyle === 'dark' ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.4)]' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}>DARK</button>
          <button onClick={() => handleStyleChange('streets')} className={`px-3 py-1.5 rounded-lg font-bold transition-all ${currentStyle === 'streets' ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.4)]' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}>STREETS</button>
          <button onClick={() => handleStyleChange('satellite')} className={`px-3 py-1.5 rounded-lg font-bold transition-all ${currentStyle === 'satellite' ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.4)]' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}>SATELLITE</button>
          <button onClick={() => handleStyleChange('osm')} className={`px-3 py-1.5 rounded-lg font-bold transition-all ${currentStyle === 'osm' ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-slate-950 shadow-[0_0_12px_rgba(6,182,212,0.4)]' : 'text-slate-300 hover:text-white hover:bg-white/5'}`}>OSM</button>
        </div>

        {/* Action Controls */}
        <div className="bg-[#0c1222]/95 backdrop-blur-xl border border-white/15 p-1 rounded-xl shadow-2xl flex items-center gap-1">
          <button onClick={() => mapRef.current?.zoomIn()} className="p-1.5 hover:bg-cyan-500/20 hover:text-cyan-300 text-slate-300 rounded-lg transition-all" title="Zoom In"><Plus className="w-3.5 h-3.5" /></button>
          <button onClick={() => mapRef.current?.zoomOut()} className="p-1.5 hover:bg-cyan-500/20 hover:text-cyan-300 text-slate-300 rounded-lg transition-all" title="Zoom Out"><Minus className="w-3.5 h-3.5" /></button>
          <div className="w-[1px] h-4 bg-white/15 mx-0.5" />
          <button onClick={fitBoundsToAssets} className="px-2.5 py-1.5 hover:bg-cyan-500/20 hover:text-cyan-300 text-slate-300 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5" title="Locate Fleet"><Crosshair className="w-3.5 h-3.5" /><span className="hidden sm:inline">Locate</span></button>
          <button onClick={() => setFollowVehicle(!followVehicle)} className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-1.5 ${followVehicle ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-[0_0_10px_rgba(6,182,212,0.3)]' : 'text-slate-400 hover:text-white'}`} title="Follow Active Vehicle"><Navigation className={`w-3.5 h-3.5 ${followVehicle ? 'text-cyan-300 fill-current animate-pulse' : ''}`} /><span className="hidden sm:inline">Follow</span></button>
          <button onClick={toggleFullscreen} className="p-1.5 hover:bg-white/10 text-slate-300 rounded-lg transition-all" title="Fullscreen">{isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}</button>
        </div>
      </div>

      {/* High-Accuracy GPS & Navigation HUD Status */}
      <div className="absolute bottom-3 left-3 z-[1000] bg-[#0c1222]/95 backdrop-blur-xl border border-cyan-500/30 px-3 py-1.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-mono pointer-events-auto">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
        <span className="text-slate-300 text-[11px]">GIS HIGHWAY ROUTING: <strong className="text-cyan-300">LEAFLET ACTIVE</strong></span>
      </div>

      {selectedVehiclePopup && (
        <div className="absolute top-16 right-3 z-[1000] w-80 bg-[#0c1222]/95 backdrop-blur-2xl border border-cyan-500/40 p-4 rounded-2xl shadow-[0_0_30px_rgba(0,0,0,0.8)] space-y-3 pointer-events-auto text-slate-100">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="font-extrabold text-sm text-cyan-300">{selectedVehiclePopup.vehicle.vehicleNumber}</div>
            <button onClick={() => setSelectedVehiclePopup(null)} className="text-slate-400">✕</button>
          </div>
          {selectedVehiclePopup.isDrowsy && (
            <div className="p-2 bg-rose-500/20 text-rose-300 rounded-lg text-xs font-bold border border-rose-500/40 flex items-center gap-2 animate-pulse">
              <AlertTriangle className="w-4 h-4" /> CRITICAL FATIGUE
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <div><span className="text-slate-500 block">Velocity</span><span className="font-bold">{Math.round(selectedVehiclePopup.telemetry?.speed || 0)} km/h</span></div>
            <div><span className="text-slate-500 block">Heading</span><span className="font-bold">{Math.round(selectedVehiclePopup.telemetry?.heading || 0)}°</span></div>
          </div>
          {driverMetrics && (
            <div className="p-2 bg-white/5 rounded-lg text-xs font-mono border border-white/10 space-y-1">
              <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Driver Safety Telemetry</div>
              <div className="flex justify-between">
                <span className="text-slate-400">Fatigue Score:</span>
                <span className="font-bold text-amber-400">{driverMetrics.fatigueScore ?? 0}%</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Attention:</span>
                <span className="font-bold text-cyan-400">{driverMetrics.attentionScore ?? 0}%</span>
              </div>
              {driverMetrics.state && (
                <div className="flex justify-between">
                  <span className="text-slate-400">State:</span>
                  <span className="font-bold text-slate-200">{driverMetrics.state}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
