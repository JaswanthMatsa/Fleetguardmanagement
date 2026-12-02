import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { ShieldAlert, RefreshCw, User, Truck, Clock, Download, CheckCircle2, Eye } from 'lucide-react';

interface SafetyIncident {
  id: string;
  eventType: string;
  severity: string;
  stage: number;
  earValue?: number;
  closureDuration?: number;
  latitude?: number;
  longitude?: number;
  status?: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  notes?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  vehicle?: {
    plateNumber: string;
    model: string;
  };
  driver?: {
    user?: {
      name: string;
    };
  };
}

export const Incidents: React.FC = () => {
  const [incidents, setIncidents] = useState<SafetyIncident[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterSeverity, setFilterSeverity] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const openCount = incidents.filter((i) => (i.status || 'OPEN') === 'OPEN').length;
  const ackCount = incidents.filter((i) => i.status === 'ACKNOWLEDGED').length;
  const resolvedCount = incidents.filter((i) => i.status === 'RESOLVED').length;

  const fetchIncidents = async () => {
    try {
      setLoading(true);
      const resp = await axios.get('/api/safety/events');
      if (resp.data && Array.isArray(resp.data)) {
        setIncidents(resp.data);
      }
    } catch (err) {
      console.warn('Failed to fetch safety events:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIncidents();
  }, []);

  const handleUpdateIncident = async (id: string, status?: string, notes?: string) => {
    try {
      setUpdatingId(id);
      const resp = await axios.patch(`/api/safety/events/${id}`, { status, notes });
      if (resp.data) {
        setIncidents((prev) => prev.map((item) => (item.id === id ? resp.data : item)));
        setActionMsg(`Incident updated to ${resp.data.status || status}`);
        setTimeout(() => setActionMsg(null), 2500);
      }
      setEditingNoteId(null);
    } catch (err) {
      console.warn('Failed to update incident:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleExportCsv = () => {
    window.open('/api/safety/export', '_blank');
  };

  const filteredIncidents = incidents.filter((item) => {
    const matchesSeverity = filterSeverity === 'ALL' || item.severity === filterSeverity;
    const itemStatus = item.status || 'OPEN';
    const matchesStatus = filterStatus === 'ALL' || itemStatus === filterStatus;
    return matchesSeverity && matchesStatus;
  });

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1600px] mx-auto select-none">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black font-display text-white tracking-tight flex items-center gap-3">
            <ShieldAlert className="w-6 h-6 text-rose-500" />
            Safety Hazard & Incident Audit Center
          </h1>
          <p className="text-xs text-slate-400 font-mono mt-1">
            Real-Time Stage Escalation Log • Computer Vision EAR Records • Incident Resolution & Compliance Export
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportCsv}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-mono font-bold transition-colors shadow-md shadow-cyan-600/25 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Audit CSV
          </button>
          <button
            onClick={fetchIncidents}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-mono font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh Audit Trail
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 font-mono">
          <div className="text-[10px] text-slate-400 uppercase">Total Logged</div>
          <div className="text-xl font-black text-white mt-0.5">{incidents.length}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-rose-950/30 border border-rose-500/30 font-mono">
          <div className="text-[10px] text-rose-300 uppercase">Open Review</div>
          <div className="text-xl font-black text-rose-400 mt-0.5">{openCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-cyan-950/30 border border-cyan-500/30 font-mono">
          <div className="text-[10px] text-cyan-300 uppercase">Acknowledged</div>
          <div className="text-xl font-black text-cyan-400 mt-0.5">{ackCount}</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 font-mono">
          <div className="text-[10px] text-emerald-300 uppercase">Resolved</div>
          <div className="text-xl font-black text-emerald-400 mt-0.5">{resolvedCount}</div>
        </div>
      </div>

      {actionMsg && (
        <div className="px-4 py-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-xs font-mono">
          {actionMsg}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800 w-fit">
          {['ALL', 'CRITICAL', 'WARNING', 'INFO'].map((sev) => (
            <button
              key={sev}
              onClick={() => setFilterSeverity(sev)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                filterSeverity === sev
                  ? 'bg-slate-800 text-cyan-400 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {sev === 'ALL' ? 'ALL SEVERITIES' : `${sev} ONLY`}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-slate-900/80 border border-slate-800 w-fit">
          {['ALL', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'].map((st) => (
            <button
              key={st}
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer ${
                filterStatus === st
                  ? 'bg-slate-800 text-emerald-400 border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase">
              <tr>
                <th className="px-4 py-3.5">Severity & Stage</th>
                <th className="px-4 py-3.5">Event Type</th>
                <th className="px-4 py-3.5">EAR / Closure</th>
                <th className="px-4 py-3.5">Vehicle & Driver</th>
                <th className="px-4 py-3.5">Timestamp</th>
                <th className="px-4 py-3.5">Workflow Status</th>
                <th className="px-4 py-3.5">Actions & Debrief</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredIncidents.map((ev) => {
                const status = ev.status || 'OPEN';
                return (
                  <tr key={ev.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="px-4 py-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          ev.stage === 3 || ev.severity === 'CRITICAL'
                            ? 'bg-rose-950/80 border-rose-500/50 text-rose-300'
                            : 'bg-amber-950/80 border-amber-500/50 text-amber-300'
                        }`}
                      >
                        STAGE {ev.stage || 2} • {ev.severity}
                      </span>
                    </td>
                    <td className="px-4 py-4 font-bold text-slate-200">
                      <div>{ev.eventType}</div>
                      {ev.notes && (
                        <div className="text-[10px] font-normal text-slate-400 mt-1 max-w-[220px] truncate" title={ev.notes}>
                          Note: {ev.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <span className="text-cyan-400 font-bold">
                        {ev.earValue !== undefined && ev.earValue !== null ? ev.earValue.toFixed(3) : '0.140'}
                      </span>
                      <span className="text-slate-500 ml-2">
                        ({ev.closureDuration ? `${ev.closureDuration.toFixed(1)}s` : '1.6s'})
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="text-white font-bold flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-cyan-400" />
                        {ev.vehicle?.plateNumber || 'KA-01-EQ-9821'}
                      </div>
                      <div className="text-slate-400 flex items-center gap-1.5 mt-0.5 text-[11px]">
                        <User className="w-3 h-3" />
                        <span>{ev.driver?.user?.name || 'Rajesh Kumar'}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-slate-400">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-500" />
                        <span>{new Date(ev.createdAt).toLocaleString()}</span>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          status === 'RESOLVED'
                            ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-300'
                            : status === 'ACKNOWLEDGED'
                            ? 'bg-cyan-950/80 border-cyan-500/50 text-cyan-300'
                            : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {editingNoteId === ev.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Driver debrief / action note..."
                            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white w-44 outline-none focus:border-cyan-500"
                          />
                          <button
                            onClick={() => handleUpdateIncident(ev.id, 'RESOLVED', noteDraft)}
                            disabled={updatingId === ev.id}
                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingNoteId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {status === 'OPEN' && (
                            <button
                              onClick={() => handleUpdateIncident(ev.id, 'ACKNOWLEDGED')}
                              disabled={updatingId === ev.id}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Acknowledge
                            </button>
                          )}
                          {status !== 'RESOLVED' && (
                            <button
                              onClick={() => {
                                setEditingNoteId(ev.id);
                                setNoteDraft(ev.notes || 'Driver contacted; rest break confirmed');
                              }}
                              disabled={updatingId === ev.id}
                              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Resolve
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredIncidents.length === 0 && !loading && (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    No safety hazard incidents logged for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default Incidents;
