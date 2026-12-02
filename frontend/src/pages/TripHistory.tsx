import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { History, MapPin, Truck, User, Clock } from 'lucide-react';

interface TripItem {
  id: string;
  origin: string;
  destination: string;
  distance: number;
  estimatedDuration: number;
  status: string;
  startedAt: string;
  completedAt?: string;
  vehicle: {
    plateNumber: string;
    model: string;
  };
  driver: {
    user: {
      name: string;
    };
  };
  _count?: {
    driverSafetyEvents: number;
  };
}

export const TripHistory: React.FC = () => {
  const [trips, setTrips] = useState<TripItem[]>([
    {
      id: 'trip-01',
      origin: 'Bengaluru Tech Logistics Hub (KA)',
      destination: 'Jawaharlal Nehru Port Trust, Mumbai (MH)',
      distance: 984.5,
      estimatedDuration: 17.8,
      status: 'IN_PROGRESS',
      startedAt: new Date(Date.now() - 3.5 * 3600 * 1000).toISOString(),
      vehicle: {
        plateNumber: 'KA-01-EQ-9821',
        model: 'Volvo FH16 750'
      },
      driver: {
        user: { name: 'Rajesh Kumar (Senior Pilot)' }
      },
      _count: { driverSafetyEvents: 1 }
    }
  ]);

  useEffect(() => {
    const fetchTrips = async () => {
      try {
        const resp = await axios.get('/api/trips');
        if (resp.data && Array.isArray(resp.data) && resp.data.length > 0) {
          setTrips(resp.data);
        }
      } catch {}
    };
    fetchTrips();
  }, []);

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div>
        <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
          <History className="w-6 h-6 text-cyan-400" />
          Highway Mission & Logistics Trip History
        </h1>
        <p className="text-xs text-slate-400 font-mono mt-1">
          Historical Telemetry Records • Route Polyline Verification • Safety Score Audits
        </p>
      </div>

      <div className="space-y-3">
        {trips.map((trip) => (
          <div
            key={trip.id}
            className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-cyan-500/40 transition-all"
          >
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                  trip.status === 'IN_PROGRESS'
                    ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 animate-pulse'
                    : 'bg-slate-800 text-slate-300'
                }`}>
                  {trip.status}
                </span>
                <span className="text-xs font-mono text-cyan-400 font-bold flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" />
                  {trip.vehicle?.plateNumber}
                </span>
              </div>

              <div className="flex items-center gap-2 text-sm font-bold text-white font-display">
                <MapPin className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>{trip.origin}</span>
                <span className="text-slate-500">→</span>
                <MapPin className="w-4 h-4 text-purple-400 flex-shrink-0" />
                <span>{trip.destination}</span>
              </div>

              <div className="flex items-center gap-4 text-xs font-mono text-slate-400">
                <span className="flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  Pilot: {trip.driver?.user?.name || 'Rajesh Kumar'}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-500" />
                  Started: {new Date(trip.startedAt).toLocaleTimeString()}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-6 border-t md:border-t-0 md:border-l border-slate-800/80 pt-3 md:pt-0 md:pl-6 text-xs font-mono">
              <div>
                <div className="text-slate-500 text-[10px] uppercase">Route Length</div>
                <div className="text-white font-bold text-sm">{trip.distance} km</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px] uppercase">Est. Duration</div>
                <div className="text-cyan-400 font-bold text-sm">{trip.estimatedDuration} hrs</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px] uppercase">Safety Hazards</div>
                <div className="text-amber-400 font-bold text-sm">
                  {trip._count?.driverSafetyEvents || 1}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TripHistory;
