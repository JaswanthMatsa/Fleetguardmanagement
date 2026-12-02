import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Truck, Plus, Search, Fuel, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface VehicleItem {
  id: string;
  plateNumber: string;
  model: string;
  manufacturer: string;
  status: string;
  healthScore?: number;
  fuelLevel?: number;
  driver?: {
    user?: {
      name: string;
      email: string;
    };
  };
  liveTelemetry?: {
    speed: number;
    rpm: number;
    engineTemp: number;
    fuelLevel: number;
    batteryVoltage: number;
  };
}

export const Vehicles: React.FC = () => {
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [deletingVehicleId, setDeletingVehicleId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Form State
  const [plateNumber, setPlateNumber] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [manufacturer, setManufacturer] = useState<string>('Volvo Trucks');
  const [fuelLevel, setFuelLevel] = useState<number>(85.0);
  const [healthScore, setHealthScore] = useState<number>(98.5);

  const showFeedback = (message: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ message, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const fetchVehicles = async () => {
    try {
      setLoading(true);
      const resp = await axios.get('/api/vehicles');
      if (resp.data && Array.isArray(resp.data)) {
        setVehicles(resp.data);
      }
    } catch (err) {
      console.warn('Failed to fetch vehicles:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVehicles();
  }, []);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plateNumber || !model) return;
    try {
      await axios.post('/api/vehicles', {
        plateNumber: plateNumber.toUpperCase().trim(),
        model: model.trim(),
        manufacturer: manufacturer.trim(),
        healthScore: Number(healthScore) || 98.5,
        fuelLevel: Number(fuelLevel) || 85.0,
        status: 'ACTIVE'
      });
      setIsAddModalOpen(false);
      setPlateNumber('');
      setModel('');
      setFuelLevel(85.0);
      showFeedback(`✅ Vehicle ${plateNumber.toUpperCase()} successfully enrolled in fleet.`);
      fetchVehicles();
    } catch (err: any) {
      console.error('Error creating vehicle:', err);
      showFeedback(`❌ Failed to enroll vehicle: ${err.response?.data?.error || err.message}`, 'error');
    }
  };

  const handleDeleteVehicle = async (vehicle: VehicleItem) => {
    if (!window.confirm(`Are you sure you want to delete vehicle ${vehicle.plateNumber} (${vehicle.model})? All associated telematics history will be removed.`)) {
      return;
    }

    try {
      setDeletingVehicleId(vehicle.id);
      await axios.delete(`/api/vehicles/${vehicle.id}`);
      showFeedback(`🗑️ Vehicle ${vehicle.plateNumber} removed from active fleet roster.`);
      fetchVehicles();
    } catch (err: any) {
      console.error('Error deleting vehicle:', err);
      showFeedback(`❌ Failed to delete vehicle: ${err.response?.data?.error || err.message}`, 'error');
    } finally {
      setDeletingVehicleId(null);
    }
  };

  const filteredVehicles = vehicles.filter((v) =>
    (v.plateNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (v.model || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (v.manufacturer || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
            <Truck className="w-6 h-6 text-cyan-400" />
            Commercial Fleet Asset Roster
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Real-Time Vehicle Health Index • Fuel Depletion Tracking • Active Pilot Assignment
          </p>
        </div>

        <div className="flex items-center gap-3">
          {feedback && (
            <div className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 border shadow-lg animate-fade-in ${
              feedback.type === 'success'
                ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-950/80 border-rose-500/40 text-rose-300'
            }`}>
              {feedback.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {feedback.message}
            </div>
          )}

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono font-bold transition-all shadow-lg shadow-cyan-600/30 cursor-pointer active:scale-95"
          >
            <Plus className="w-4 h-4" />
            Enroll New Heavy Vehicle
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by license plate (e.g. KA-01-EQ-9821) or truck model..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl overflow-hidden shadow-xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase">
              <tr>
                <th className="px-5 py-3.5">Registration / Plate</th>
                <th className="px-5 py-3.5">Model & Spec</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Health Score</th>
                <th className="px-5 py-3.5">Fuel Level</th>
                <th className="px-5 py-3.5">Assigned Pilot</th>
                <th className="px-5 py-3.5">Telemetry Core</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredVehicles.map((vehicle) => (
                <tr key={vehicle.id} className="hover:bg-slate-800/30 transition-colors">
                  <td className="px-5 py-4 font-bold text-white flex items-center gap-2">
                    <Truck className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                    <span>{vehicle.plateNumber}</span>
                  </td>
                  <td className="px-5 py-4 text-slate-300">
                    <div>{vehicle.model}</div>
                    <div className="text-[10px] text-slate-500">{vehicle.manufacturer}</div>
                  </td>
                  <td className="px-5 py-4">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950 border border-emerald-500/40 text-emerald-400">
                      {vehicle.status}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <span className="font-bold text-emerald-400">
                      {vehicle.healthScore || 98.5}%
                    </span>
                  </td>
                  <td className="px-5 py-4 text-slate-300">
                    <div className="flex items-center gap-2">
                      <Fuel className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{(vehicle.liveTelemetry?.fuelLevel || vehicle.fuelLevel || 85.0).toFixed(1)}%</span>
                    </div>
                  </td>
                  <td className="px-5 py-4 text-slate-300">
                    {vehicle.driver?.user?.name || (
                      <span className="text-slate-500 italic">Unassigned</span>
                    )}
                  </td>
                  <td className="px-5 py-4">
                    {vehicle.liveTelemetry ? (
                      <span className="text-cyan-400 font-bold">
                        {vehicle.liveTelemetry.speed.toFixed(1)} km/h • {vehicle.liveTelemetry.engineTemp.toFixed(0)}°C
                      </span>
                    ) : (
                      <span className="text-slate-500">Standby</span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <button
                      onClick={() => handleDeleteVehicle(vehicle)}
                      disabled={deletingVehicleId === vehicle.id}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-950/40 border border-transparent hover:border-rose-600/40 transition-all cursor-pointer disabled:opacity-50"
                      title={`Delete Vehicle ${vehicle.plateNumber}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {filteredVehicles.length === 0 && !loading && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-slate-500">
                    No matching commercial fleet assets found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
              <Truck className="w-5 h-5 text-cyan-400" />
              Enroll New Heavy Vehicle
            </h2>
            <form onSubmit={handleAddVehicle} className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-1">License Plate Number</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. KA-04-AB-1234"
                  value={plateNumber}
                  onChange={(e) => setPlateNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500 uppercase"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Vehicle Model & Configuration</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Volvo FH16 Heavy Haul 750"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Manufacturer</label>
                <input
                  type="text"
                  value={manufacturer}
                  onChange={(e) => setManufacturer(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Initial Fuel Level (%)</label>
                  <input
                    type="number"
                    min="10"
                    max="100"
                    value={fuelLevel}
                    onChange={(e) => setFuelLevel(parseFloat(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Health Score (%)</label>
                  <input
                    type="number"
                    min="50"
                    max="100"
                    step="0.1"
                    value={healthScore}
                    onChange={(e) => setHealthScore(parseFloat(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-cyan-600 text-white font-bold hover:bg-cyan-500 shadow-lg shadow-cyan-600/30 cursor-pointer"
                >
                  Confirm Asset Enrollment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Vehicles;

