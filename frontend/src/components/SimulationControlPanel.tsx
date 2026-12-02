import React, { useState, useEffect } from 'react';
import { 
  Play, 
  Pause, 
  Square, 
  Truck, 
  UserCheck, 
  Navigation, 
  Gauge, 
  CheckCircle2, 
  Clock, 
  Sliders,
  Plus,
  Route,
  ArrowRight,
  Sparkles,
  MapPin
} from 'lucide-react';
import axios from 'axios';
import { INDIAN_CITIES, type IndianCity } from '../data/indian-cities';
import CitySearchCombobox from './CitySearchCombobox';

export interface VehicleOption {
  id: string;
  plateNumber: string;
  model: string;
  manufacturer: string;
  status: string;
  driver?: {
    id: string;
    safetyRating: number;
    user?: { name: string; email: string };
  };
}

export interface DriverOption {
  id: string;
  safetyRating: number;
  status: string;
  user?: { name: string; email: string };
}

export interface CorridorOption {
  id: string;
  name: string;
  corridorCode: string;
  originName: string;
  destinationName: string;
  distanceKm: number;
}

interface SimulationControlPanelProps {
  activeVehicleId: string;
  onSelectVehicle: (vehicleId: string) => void;
  onTripStarted?: (tripInfo: { originName: string; destinationName: string; routeCoordinates?: [number, number][] }) => void;
}

export const SimulationControlPanel: React.FC<SimulationControlPanelProps> = ({
  activeVehicleId,
  onSelectVehicle,
  onTripStarted
}) => {
  // Options State
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [corridors, setCorridors] = useState<CorridorOption[]>([]);
  const [cities, setCities] = useState<IndianCity[]>(INDIAN_CITIES);

  // Routing Mode: 'CITIES' (dynamic search) or 'PRESETS' (national corridors)
  const [routeMode, setRouteMode] = useState<'CITIES' | 'PRESETS'>('CITIES');

  // Dynamic Cities Selections (Defaults: Hyderabad -> Amritsar, Punjab)
  const [originCity, setOriginCity] = useState<IndianCity>(
    INDIAN_CITIES.find((c) => c.id === 'hyderabad-ts') || INDIAN_CITIES[0]
  );
  const [destCity, setDestCity] = useState<IndianCity>(
    INDIAN_CITIES.find((c) => c.id === 'amritsar-pb') || INDIAN_CITIES[4]
  );

  // Preset Corridor Selection
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>('bengaluru-mumbai');

  // Driver and Speed Selections
  const [selectedDriverId, setSelectedDriverId] = useState<string>('');
  const [cruisingSpeed, setCruisingSpeed] = useState<number>(80);

  // Route calculation metadata
  const [calculatedRoute, setCalculatedRoute] = useState<{
    distanceKm: number;
    durationHours: number;
    waypointsCount: number;
  } | null>(null);
  const [isCalculatingRoute, setIsCalculatingRoute] = useState<boolean>(false);

  // Quick Enrollment Modals
  const [isQuickVehicleModalOpen, setIsQuickVehicleModalOpen] = useState<boolean>(false);
  const [isQuickDriverModalOpen, setIsQuickDriverModalOpen] = useState<boolean>(false);
  const [newPlate, setNewPlate] = useState<string>('');
  const [newModel, setNewModel] = useState<string>('');
  const [newManufacturer, setNewManufacturer] = useState<string>('Volvo Trucks');
  const [newDriverName, setNewDriverName] = useState<string>('');
  const [newDriverEmail, setNewDriverEmail] = useState<string>('');
  const [newDriverLicense, setNewDriverLicense] = useState<string>('');

  // Simulation Running State
  const [simStatus, setSimStatus] = useState<'RUNNING' | 'PAUSED' | 'IDLE' | 'COMPLETED'>('RUNNING');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [timeScale, setTimeScale] = useState<number>(1);
  const [liveGpsActive, setLiveGpsActive] = useState<boolean>(false);
  const gpsWatchIdRef = React.useRef<number | null>(null);

  // Fetch initial data
  const loadInitialData = async () => {
    try {
      const [vehiclesRes, driversRes, corridorsRes, citiesRes] = await Promise.all([
        axios.get('/api/vehicles').catch(() => ({ data: [] })),
        axios.get('/api/drivers').catch(() => ({ data: [] })),
        axios.get('/api/simulation/corridors').catch(() => ({ data: [] })),
        axios.get('/api/simulation/cities').catch(() => ({ data: INDIAN_CITIES }))
      ]);

      if (Array.isArray(vehiclesRes.data) && vehiclesRes.data.length > 0) {
        setVehicles(vehiclesRes.data);
      }

      if (Array.isArray(driversRes.data) && driversRes.data.length > 0) {
        setDrivers(driversRes.data);
        if (!selectedDriverId && driversRes.data[0]) {
          setSelectedDriverId(driversRes.data[0].id);
        }
      }

      if (Array.isArray(corridorsRes.data) && corridorsRes.data.length > 0) {
        setCorridors(corridorsRes.data);
      }

      if (Array.isArray(citiesRes.data) && citiesRes.data.length > 0) {
        setCities(citiesRes.data);
      }
    } catch (err) {
      console.warn('Could not load simulation options:', err);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  // Recalculate route metadata when origin or destination changes
  useEffect(() => {
    if (routeMode === 'CITIES' && originCity && destCity && originCity.id !== destCity.id) {
      const calculateRoute = async () => {
        setIsCalculatingRoute(true);
        try {
          const resp = await axios.post('/api/simulation/calculate-route', {
            originLat: originCity.lat,
            originLng: originCity.lng,
            destLat: destCity.lat,
            destLng: destCity.lng
          });
          if (resp.data) {
            setCalculatedRoute({
              distanceKm: resp.data.distanceKm,
              durationHours: resp.data.durationHours,
              waypointsCount: resp.data.waypointsCount
            });
          }
        } catch {
          // Fallback approximate Haversine distance
          const dLat = (destCity.lat - originCity.lat) * 111;
          const dLng = (destCity.lng - originCity.lng) * 105;
          const dist = Math.round(Math.sqrt(dLat * dLat + dLng * dLng) * 1.3);
          setCalculatedRoute({
            distanceKm: dist,
            durationHours: Math.round((dist / 65) * 10) / 10,
            waypointsCount: 250
          });
        } finally {
          setIsCalculatingRoute(false);
        }
      };
      calculateRoute();
    }
  }, [originCity, destCity, routeMode]);

  // Fetch live status of selected vehicle
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const resp = await axios.get(`/api/simulation/status/${activeVehicleId}`);
        if (resp.data) {
          if (resp.data.status) setSimStatus(resp.data.status);
          if (resp.data.targetSpeed) setCruisingSpeed(Math.round(resp.data.targetSpeed));
          if (resp.data.driverId) setSelectedDriverId(resp.data.driverId);
        }
      } catch {}
    };
    fetchStatus();
  }, [activeVehicleId]);

  // Show temporary action feedback
  const showFeedback = (msg: string) => {
    setActionFeedback(msg);
    setTimeout(() => {
      setActionFeedback(null);
    }, 3500);
  };

  // Playback Control Handlers
  const handleStartTrip = async () => {
    setIsLoading(true);
    try {
      let payload: any = {
        vehicleId: activeVehicleId,
        driverId: selectedDriverId || undefined,
        speed: cruisingSpeed
      };

      if (routeMode === 'CITIES') {
        payload = {
          ...payload,
          originLat: originCity.lat,
          originLng: originCity.lng,
          originName: originCity.hubName,
          destLat: destCity.lat,
          destLng: destCity.lng,
          destinationName: destCity.hubName
        };
      } else {
        payload = {
          ...payload,
          corridorId: selectedCorridorId
        };
      }

      const resp = await axios.post('/api/simulation/start', payload);
      setSimStatus('RUNNING');
      showFeedback(`🚀 Mission Launched: ${resp.data.state?.originName || 'Origin'} → ${resp.data.state?.destinationName || 'Dest'}`);
      if (onTripStarted && resp.data.state) {
        onTripStarted({
          originName: resp.data.state.originName,
          destinationName: resp.data.state.destinationName,
          routeCoordinates: resp.data.state.routeCoordinates
        });
      }
    } catch (err: any) {
      showFeedback(`❌ Start Failed: ${err.response?.data?.error || err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePause = async () => {
    setIsLoading(true);
    try {
      await axios.post('/api/simulation/pause', { vehicleId: activeVehicleId });
      setSimStatus('PAUSED');
      showFeedback('⏸️ Simulation Paused — Telematics Frozen (Stream Alive)');
    } catch (err: any) {
      showFeedback(`❌ Pause Failed: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResume = async () => {
    setIsLoading(true);
    try {
      await axios.post('/api/simulation/resume', { vehicleId: activeVehicleId });
      setSimStatus('RUNNING');
      showFeedback('▶️ Simulation Resumed — 10Hz Dynamic Trajectory Resumed');
    } catch (err: any) {
      showFeedback(`❌ Resume Failed: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStopTrip = async () => {
    setIsLoading(true);
    try {
      await axios.post('/api/simulation/stop', { vehicleId: activeVehicleId });
      setSimStatus('COMPLETED');
      showFeedback('🏁 Trip Cleanly Finalized & Logged in Database');
    } catch (err: any) {
      showFeedback(`❌ Stop Failed: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSpeedChange = async (newSpeed: number) => {
    const clamped = Math.max(30, Math.min(110, newSpeed));
    setCruisingSpeed(clamped);
    try {
      await axios.post('/api/simulation/speed', {
        vehicleId: activeVehicleId,
        speed: clamped
      });
    } catch {}
  };

  const handleTimeScaleChange = async (scale: number) => {
    setTimeScale(scale);
    try {
      await axios.post('/api/simulation/time-scale', { timeScale: scale });
      showFeedback(`⚡ Map Playback Speed set to ${scale}×`);
    } catch {}
  };

  const handleToggleLiveGps = () => {
    if (liveGpsActive) {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
      setLiveGpsActive(false);
      showFeedback('📍 Live Device GPS stopped — returned to road simulator');
      return;
    }

    if (!navigator.geolocation) {
      showFeedback('❌ Browser geolocation not supported');
      return;
    }

    setLiveGpsActive(true);
    showFeedback('📡 Streaming live device GPS to fleet map...');
    gpsWatchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        try {
          await axios.post('/api/simulation/ingest-gps', {
            vehicleId: activeVehicleId,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            speed: pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : cruisingSpeed,
            heading: pos.coords.heading ?? 0
          });
        } catch {}
      },
      (err) => {
        showFeedback(`❌ GPS Error: ${err.message}`);
        setLiveGpsActive(false);
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 5000 }
    );
  };

  useEffect(() => {
    axios
      .get('/api/simulation/time-scale')
      .then((res) => {
        if (res.data?.timeScale) setTimeScale(res.data.timeScale);
      })
      .catch(() => {});
    return () => {
      if (gpsWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
      }
    };
  }, []);

  // Quick Add Vehicle
  const handleQuickAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlate || !newModel) return;
    try {
      const resp = await axios.post('/api/vehicles', {
        plateNumber: newPlate.toUpperCase().trim(),
        model: newModel.trim(),
        manufacturer: newManufacturer.trim(),
        healthScore: 99.0,
        fuelLevel: 90.0,
        status: 'ACTIVE'
      });
      setIsQuickVehicleModalOpen(false);
      setNewPlate('');
      setNewModel('');
      showFeedback(`✅ Vehicle ${resp.data.plateNumber} added and selected!`);
      await loadInitialData();
      onSelectVehicle(resp.data.plateNumber || resp.data.id);
    } catch (err: any) {
      showFeedback(`❌ Failed to add vehicle: ${err.response?.data?.error || err.message}`);
    }
  };

  // Quick Add Driver
  const handleQuickAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDriverName || !newDriverEmail) return;
    try {
      const resp = await axios.post('/api/drivers', {
        name: newDriverName.trim(),
        email: newDriverEmail.trim(),
        licenseNumber: newDriverLicense.trim() || `DL-${Date.now().toString().slice(-8)}`,
        safetyRating: 98.0,
        status: 'AVAILABLE'
      });
      setIsQuickDriverModalOpen(false);
      setNewDriverName('');
      setNewDriverEmail('');
      setNewDriverLicense('');
      showFeedback(`✅ Pilot ${resp.data.user?.name} enrolled & assigned!`);
      await loadInitialData();
      if (resp.data.id) {
        setSelectedDriverId(resp.data.id);
      }
    } catch (err: any) {
      showFeedback(`❌ Failed to enroll pilot: ${err.response?.data?.error || err.message}`);
    }
  };

  return (
    <div className="w-full p-4 rounded-2xl bg-slate-900/90 border border-slate-800/80 backdrop-blur-xl shadow-2xl relative transition-all z-30">
      {/* Background Neon Accent Glow */}
      <div className="absolute top-0 right-1/4 w-96 h-28 bg-cyan-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* Top Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/70">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold font-display text-white tracking-tight">
                Mission Route & Simulation Control
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-purple-950/80 border border-purple-500/30 text-purple-300 text-[10px] font-mono font-bold flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" /> All-India OSRM Routing
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-400">
              Select origin & destination cities (e.g. Hyderabad → Punjab), driver, and control road telemetry
            </p>
          </div>
        </div>

        {/* Right Side: Route Mode Toggle & Live Sim Status Indicator */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher: Cities vs Presets */}
          <div className="flex items-center p-0.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setRouteMode('CITIES')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                routeMode === 'CITIES'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              City-to-City
            </button>
            <button
              type="button"
              onClick={() => setRouteMode('PRESETS')}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                routeMode === 'PRESETS'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Corridor Presets
            </button>
          </div>

          {actionFeedback && (
            <span className="text-[11px] font-mono font-semibold px-2.5 py-1 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 animate-fade-in truncate max-w-[260px]">
              {actionFeedback}
            </span>
          )}

          <div className={`px-3 py-1 rounded-xl border flex items-center gap-2 text-xs font-mono font-bold shadow-inner ${
            simStatus === 'RUNNING'
              ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-400'
              : simStatus === 'PAUSED'
              ? 'bg-amber-950/80 border-amber-500/40 text-amber-400'
              : simStatus === 'COMPLETED'
              ? 'bg-blue-950/80 border-blue-500/40 text-blue-300'
              : 'bg-slate-800/80 border-slate-700 text-slate-400'
          }`}>
            <span className={`w-2 h-2 rounded-full ${
              simStatus === 'RUNNING'
                ? 'bg-emerald-400 animate-ping'
                : simStatus === 'PAUSED'
                ? 'bg-amber-400 animate-pulse'
                : simStatus === 'COMPLETED'
                ? 'bg-blue-400'
                : 'bg-slate-500'
            }`} />
            <span>{simStatus}</span>
          </div>
        </div>
      </div>

      {/* Row 1: Vehicle & Driver Selectors */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3.5 mt-3.5 items-end">
        {/* A. VEHICLE SELECTOR (xl:col-span-4) */}
        <div className="xl:col-span-4 space-y-1.5">
          <label className="text-[11px] font-mono font-semibold text-slate-300 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-cyan-400" /> Fleet Vehicle Unit
            </span>
            <button
              type="button"
              onClick={() => setIsQuickVehicleModalOpen(true)}
              className="text-[10px] text-cyan-400 hover:text-cyan-300 flex items-center gap-0.5 font-bold cursor-pointer transition-colors"
              title="Enroll new vehicle into fleet"
            >
              <Plus className="w-3 h-3" /> Add Unit
            </button>
          </label>
          <select
            value={activeVehicleId}
            onChange={(e) => onSelectVehicle(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all cursor-pointer"
          >
            {vehicles.length > 0 ? (
              vehicles.map((v) => (
                <option key={v.id} value={v.plateNumber || v.id} className="bg-slate-900 text-white">
                  {v.plateNumber} — {v.model.length > 20 ? v.model.substring(0, 20) + '...' : v.model}
                </option>
              ))
            ) : (
              <>
                <option value="KA-01-EQ-9821">KA-01-EQ-9821 (Volvo FH16)</option>
                <option value="MH-12-PQ-4510">MH-12-PQ-4510 (Tata Prima)</option>
              </>
            )}
          </select>
        </div>

        {/* B. DRIVER SELECTOR (xl:col-span-4) */}
        <div className="xl:col-span-4 space-y-1.5">
          <label className="text-[11px] font-mono font-semibold text-slate-300 uppercase tracking-wider flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-emerald-400" /> Commercial Pilot Profile
            </span>
            <button
              type="button"
              onClick={() => setIsQuickDriverModalOpen(true)}
              className="text-[10px] text-emerald-400 hover:text-emerald-300 flex items-center gap-0.5 font-bold cursor-pointer transition-colors"
              title="Enroll certified commercial pilot"
            >
              <Plus className="w-3 h-3" /> Add Pilot
            </button>
          </label>
          <select
            value={selectedDriverId}
            onChange={(e) => setSelectedDriverId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition-all cursor-pointer"
          >
            {drivers.length > 0 ? (
              drivers.map((d) => (
                <option key={d.id} value={d.id} className="bg-slate-900 text-white">
                  {d.user?.name || 'Driver'} (★ {d.safetyRating.toFixed(1)})
                </option>
              ))
            ) : (
              <option value="default-driver">Rajesh Kumar (Safety: 98.4)</option>
            )}
          </select>
        </div>

        {/* C. SPEED CONTROL (xl:col-span-4) */}
        <div className="xl:col-span-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-300">
            <span className="font-semibold uppercase tracking-wider flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-amber-400" /> Cruising Speed
            </span>
            <span className="font-bold text-amber-300 px-1.5 py-0.2 rounded bg-amber-950/40 border border-amber-800/40">
              {cruisingSpeed} km/h
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={30}
              max={110}
              step={1}
              value={cruisingSpeed}
              onChange={(e) => handleSpeedChange(parseInt(e.target.value))}
              className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
            />
            <div className="flex gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => handleSpeedChange(60)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-all ${
                  cruisingSpeed === 60 ? 'bg-amber-600 text-white font-bold' : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
                title="City/Congested"
              >
                60
              </button>
              <button
                type="button"
                onClick={() => handleSpeedChange(80)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-all ${
                  cruisingSpeed === 80 ? 'bg-amber-600 text-white font-bold' : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
                title="Highway Standard"
              >
                80
              </button>
              <button
                type="button"
                onClick={() => handleSpeedChange(95)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono transition-all ${
                  cruisingSpeed === 95 ? 'bg-amber-600 text-white font-bold' : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
                title="Express Haul"
              >
                95
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Origin & Destination City Selectors / Highway Corridors */}
      <div className="mt-3.5 pt-3.5 border-t border-slate-800/60">
        {routeMode === 'CITIES' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
            {/* 1. FROM (ORIGIN CITY) */}
            <div className="lg:col-span-5">
              <CitySearchCombobox
                label="From (Origin Hub)"
                icon={<MapPin className="w-3.5 h-3.5 text-emerald-400" />}
                selectedCity={originCity}
                cities={cities}
                onSelectCity={(c) => setOriginCity(c)}
                placeholder="Search origin city or state (e.g. Hyderabad, Bengaluru, Delhi)..."
                themeColor="emerald"
              />
            </div>

            {/* Middle Route Direction Icon */}
            <div className="lg:col-span-2 flex flex-col items-center justify-center pb-1">
              <div className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-slate-400 shadow-inner">
                <Route className="w-3.5 h-3.5 text-cyan-400" />
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                {isCalculatingRoute ? (
                  <span className="text-cyan-400 animate-pulse">OSRM...</span>
                ) : calculatedRoute ? (
                  <span className="text-cyan-300 font-bold">{calculatedRoute.distanceKm} km</span>
                ) : (
                  <span>Direct</span>
                )}
              </div>
            </div>

            {/* 2. TO (DESTINATION CITY) */}
            <div className="lg:col-span-5">
              <CitySearchCombobox
                label="To (Destination City / State)"
                icon={<Navigation className="w-3.5 h-3.5 text-purple-400" />}
                selectedCity={destCity}
                cities={cities}
                onSelectCity={(c) => setDestCity(c)}
                placeholder="Type 'Punjab' or city name (e.g. Amritsar, Ludhiana, Mohali)..."
                themeColor="purple"
              />
            </div>
          </div>
        ) : (
          /* Preset Corridor Mode */
          <div className="space-y-1.5">
            <label className="text-[11px] font-mono font-semibold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-purple-400" /> National Highway Corridor Presets
              </span>
              <span className="text-[10px] text-purple-400 font-mono">Turn-by-turn road curves</span>
            </label>
            <select
              value={selectedCorridorId}
              onChange={(e) => setSelectedCorridorId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-xs font-mono text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all cursor-pointer"
            >
              {corridors.length > 0 ? (
                corridors.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                    {c.name} ({c.distanceKm} km — {c.corridorCode})
                  </option>
                ))
              ) : (
                <>
                  <option value="bengaluru-mumbai">Bengaluru → Mumbai (NH-48, 984 km)</option>
                  <option value="chennai-hyderabad">Chennai → Hyderabad (NH-65, 628 km)</option>
                  <option value="delhi-jaipur">Delhi NCR → Jaipur (NH-48, 268 km)</option>
                  <option value="kolkata-bhubaneswar">Kolkata → Bhubaneswar (NH-16, 442 km)</option>
                </>
              )}
            </select>
          </div>
        )}
      </div>

      {/* Playback Control Actions Button Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 mt-4 pt-3 border-t border-slate-800/60">
        <div className="flex items-center gap-2">
          {/* 1. START / RESTART TRIP */}
          <button
            onClick={handleStartTrip}
            disabled={isLoading || (routeMode === 'CITIES' && originCity?.id === destCity?.id)}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold shadow-lg shadow-emerald-600/25 flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>START MISSION</span>
          </button>

          {/* 2. PAUSE */}
          {simStatus === 'RUNNING' && (
            <button
              onClick={handlePause}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-mono font-bold shadow-lg shadow-amber-600/25 flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>PAUSE</span>
            </button>
          )}

          {/* 3. RESUME */}
          {simStatus === 'PAUSED' && (
            <button
              onClick={handleResume}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono font-bold shadow-lg shadow-cyan-600/25 flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>RESUME</span>
            </button>
          )}

          {/* 4. STOP / END TRIP */}
          <button
            onClick={handleStopTrip}
            disabled={isLoading || simStatus === 'COMPLETED'}
            className="px-3.5 py-2 rounded-xl bg-rose-950/80 hover:bg-rose-900 border border-rose-600/40 text-rose-300 hover:text-white text-xs font-mono font-bold shadow-lg flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>END TRIP</span>
          </button>

          {/* 5. DEMO PLAYBACK TIME-SCALE (1x / 10x / 50x) */}
          <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono">
            <Clock className="w-3.5 h-3.5 text-cyan-400 mr-0.5" />
            <span className="text-slate-400 mr-1">Demo Speed:</span>
            {[1, 10, 50].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => handleTimeScaleChange(s)}
                className={`px-2 py-0.5 rounded-lg font-bold transition-all cursor-pointer ${
                  timeScale === s
                    ? 'bg-cyan-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                {s}×
              </button>
            ))}
          </div>

          {/* 6. REAL DEVICE GPS INGESTION TOGGLE */}
          <button
            type="button"
            onClick={handleToggleLiveGps}
            className={`px-3 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              liveGpsActive
                ? 'bg-emerald-600/90 border-emerald-400 text-white animate-pulse shadow-lg shadow-emerald-600/25'
                : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-cyan-300'
            }`}
            title="Stream real device GPS coordinates into /api/simulation/ingest-gps"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{liveGpsActive ? 'GPS LIVE' : 'Use Device GPS'}</span>
          </button>
        </div>

        {/* Dynamic Route Transit Summary */}
        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
          {routeMode === 'CITIES' && calculatedRoute ? (
            <span className="text-slate-300">
              Highway Distance: <span className="text-cyan-400 font-bold">{calculatedRoute.distanceKm} km</span> • Est: <span className="text-emerald-400 font-bold">~{calculatedRoute.durationHours} hrs</span>
            </span>
          ) : (
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3 text-cyan-400" />
              10Hz Telematics Engine
            </span>
          )}
          <span className="hidden md:inline text-slate-600">•</span>
          <span className="hidden md:inline flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
            Active Road Adherence
          </span>
        </div>
      </div>

      {/* QUICK ENROLL VEHICLE MODAL */}
      {isQuickVehicleModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold font-display text-white flex items-center gap-2">
              <Truck className="w-5 h-5 text-cyan-400" />
              Quick Enroll Vehicle Unit
            </h3>
            <form onSubmit={handleQuickAddVehicle} className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-1">Registration / Plate Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. DL-01-AX-9921"
                  value={newPlate}
                  onChange={(e) => setNewPlate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500 uppercase"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Model Spec</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. BharatBenz 5528TT"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Manufacturer</label>
                <input
                  type="text"
                  value={newManufacturer}
                  onChange={(e) => setNewManufacturer(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsQuickVehicleModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-600 text-white font-bold hover:bg-cyan-500 shadow-lg shadow-cyan-600/30 cursor-pointer"
                >
                  Enroll & Select
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK ENROLL PILOT MODAL */}
      {isQuickDriverModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold font-display text-white flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-emerald-400" />
              Quick Enroll Pilot Profile
            </h3>
            <form onSubmit={handleQuickAddDriver} className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-1">Pilot Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Amit Verma (Highway Master)"
                  value={newDriverName}
                  onChange={(e) => setNewDriverName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. amit.verma@fleetguard.ai"
                  value={newDriverEmail}
                  onChange={(e) => setNewDriverEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Commercial License</label>
                <input
                  type="text"
                  placeholder="e.g. DL-09-2023-44129"
                  value={newDriverLicense}
                  onChange={(e) => setNewDriverLicense(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsQuickDriverModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-500 shadow-lg shadow-emerald-600/30 cursor-pointer"
                >
                  Enroll & Assign
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SimulationControlPanel;

