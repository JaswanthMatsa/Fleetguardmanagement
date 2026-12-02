import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Users, Award, Truck, Plus, Trash2, Search, CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';

interface DriverItem {
  id: string;
  licenseNumber: string;
  safetyRating: number;
  status: string;
  user: {
    name: string;
    email: string;
  };
  vehicles?: { plateNumber: string; model: string }[];
  _count?: {
    driverSafetyEvents: number;
    trips: number;
  };
}

export const Drivers: React.FC = () => {
  const [drivers, setDrivers] = useState<DriverItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [deletingDriverId, setDeletingDriverId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Form State
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [licenseNumber, setLicenseNumber] = useState<string>('');
  const [safetyRating, setSafetyRating] = useState<number>(95.0);

  const showFeedback = (message: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ message, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const fetchDrivers = async () => {
    try {
      setLoading(true);
      const resp = await axios.get('/api/drivers');
      if (resp.data && Array.isArray(resp.data)) {
        setDrivers(resp.data);
      }
    } catch (err) {
      console.warn('Failed to fetch drivers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrivers();
  }, []);

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email) return;
    try {
      await axios.post('/api/drivers', {
        name: name.trim(),
        email: email.trim(),
        licenseNumber: licenseNumber.trim(),
        safetyRating: Number(safetyRating) || 95.0,
        status: 'AVAILABLE'
      });
      setIsAddModalOpen(false);
      setName('');
      setEmail('');
      setLicenseNumber('');
      setSafetyRating(95.0);
      showFeedback(`✅ Pilot ${name} successfully certified & enrolled.`);
      fetchDrivers();
    } catch (err: any) {
      console.error('Error adding driver:', err);
      showFeedback(`❌ Failed to enroll pilot: ${err.response?.data?.error || err.message}`, 'error');
    }
  };

  const handleDeleteDriver = async (driver: DriverItem) => {
    if (!window.confirm(`Are you sure you want to delete pilot ${driver.user?.name}? This will remove pilot credentials and safety records.`)) {
      return;
    }

    try {
      setDeletingDriverId(driver.id);
      await axios.delete(`/api/drivers/${driver.id}`);
      showFeedback(`🗑️ Pilot ${driver.user?.name} removed from active roster.`);
      fetchDrivers();
    } catch (err: any) {
      console.error('Error deleting driver:', err);
      showFeedback(`❌ Failed to delete pilot: ${err.response?.data?.error || err.message}`, 'error');
    } finally {
      setDeletingDriverId(null);
    }
  };

  const filteredDrivers = drivers.filter((d) =>
    (d.user?.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (d.licenseNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (d.user?.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
            <Users className="w-6 h-6 text-cyan-400" />
            Certified Commercial Pilot Roster
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Cognitive Fatigue Profiles • Real-Time Safety Scores • Fleet Unit Assignments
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
            Enroll Certified Pilot
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-900/80 border border-slate-800">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search pilots by name, email, or commercial license number..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDrivers.map((driver) => (
          <div
            key={driver.id}
            className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl space-y-4 hover:border-cyan-500/40 transition-all shadow-xl relative overflow-hidden group"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-bold text-white text-base font-display flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  {driver.user?.name}
                </h3>
                <p className="text-xs font-mono text-slate-400">{driver.licenseNumber}</p>
                <p className="text-[10px] font-mono text-slate-500">{driver.user?.email}</p>
              </div>

              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                  driver.status === 'ON_TRIP'
                    ? 'bg-emerald-950/80 border border-emerald-500/40 text-emerald-400'
                    : driver.status === 'AVAILABLE'
                    ? 'bg-cyan-950/80 border border-cyan-500/40 text-cyan-300'
                    : 'bg-slate-800 text-slate-300'
                }`}>
                  {driver.status}
                </span>

                <button
                  onClick={() => handleDeleteDriver(driver)}
                  disabled={deletingDriverId === driver.id}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 border border-transparent hover:border-rose-600/40 transition-all cursor-pointer disabled:opacity-50"
                  title={`Delete Pilot ${driver.user?.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-slate-400 flex items-center gap-1">
                  <Award className="w-3.5 h-3.5 text-amber-400" /> Safety Score
                </span>
                <span className="text-emerald-400 font-bold">{driver.safetyRating.toFixed(1)} / 100</span>
              </div>
              <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden p-0.5 border border-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                  style={{ width: `${Math.min(100, driver.safetyRating)}%` }}
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs font-mono space-y-1">
              <div className="text-slate-400 text-[10px] uppercase">Assigned Machine</div>
              <div className="text-white font-bold flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-cyan-400" />
                {driver.vehicles && driver.vehicles.length > 0
                  ? `${driver.vehicles[0].plateNumber} (${driver.vehicles[0].model})`
                  : 'Assigned on Dispatch'}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/60 flex justify-between text-[11px] font-mono text-slate-400">
              <span>Completed Trips: <span className="text-white font-bold">{driver._count?.trips ?? 0}</span></span>
              <span>Fatigue Events: <span className="text-amber-400 font-bold">{driver._count?.driverSafetyEvents ?? 0}</span></span>
            </div>
          </div>
        ))}
      </div>

      {filteredDrivers.length === 0 && !loading && (
        <div className="p-12 text-center rounded-2xl bg-slate-900/60 border border-slate-800 text-slate-500 text-xs font-mono">
          No matching certified pilots found in fleet roster.
        </div>
      )}

      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-bold font-display text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-cyan-400" />
              Enroll Certified Commercial Pilot
            </h2>
            <form onSubmit={handleAddDriver} className="space-y-3 text-xs font-mono">
              <div>
                <label className="text-slate-400 block mb-1">Pilot Full Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vikram Singh (Express Pilot)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. vikram.singh@fleetguard.ai"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Commercial License Number</label>
                <input
                  type="text"
                  placeholder="e.g. DL-07-2022-9988112"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="text-slate-400 block mb-1">Initial Safety Score Rating</label>
                <input
                  type="number"
                  min="50"
                  max="100"
                  step="0.1"
                  value={safetyRating}
                  onChange={(e) => setSafetyRating(parseFloat(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
                />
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
                  Confirm Pilot Certification
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Drivers;

