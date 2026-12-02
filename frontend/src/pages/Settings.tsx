import { useState, useEffect } from 'react';
import axios from 'axios';
import { Shield, Database, Key, Check, Copy, Sliders } from 'lucide-react';

export const Settings = () => {
  const [edgeToken, setEdgeToken] = useState('adas-edge-secure-token-demo-999');
  const [copied, setCopied] = useState(false);
  const [drowsinessThreshold, setDrowsinessThreshold] = useState('0.22');
  const [closureDuration, setClosureDuration] = useState('1.5');
  const [saved, setSaved] = useState(false);
  const [saveMessage, setSaveMessage] = useState('System calibration parameters updated.');
  const [dbEngine, setDbEngine] = useState('SQLite (Prisma ORM)');

  const adasBaseUrl = import.meta.env.VITE_ADAS_URL?.replace(/\/$/, '') || '/api/adas';

  useEffect(() => {
    axios
      .get('/api/health')
      .then((res) => {
        if (res.data?.database) {
          setDbEngine(`${res.data.database} (Prisma ORM)`);
        }
      })
      .catch(() => {});

    axios
      .get(`${adasBaseUrl}/status`, { timeout: 1500 })
      .then((res) => {
        const m = res.data?.metrics;
        if (m?.earThreshold) setDrowsinessThreshold(String(m.earThreshold));
        if (m?.closureWarningSec) setClosureDuration(String(m.closureWarningSec));
      })
      .catch(() => {});
  }, [adasBaseUrl]);

  const handleCopy = () => {
    navigator.clipboard.writeText(edgeToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post(
        `${adasBaseUrl}/config`,
        {
          ear_threshold: parseFloat(drowsinessThreshold),
          closure_warning_sec: parseFloat(closureDuration)
        },
        { timeout: 2000 }
      );
      setSaveMessage('Live Edge ADAS calibration updated on port 5050.');
    } catch {
      setSaveMessage('Saved calibration locally (start Edge ADAS worker on port 5050 to sync live).');
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold font-display tracking-tight text-white flex items-center gap-2">
          <Sliders className="w-6 h-6 text-cyan-400" /> Platform & Edge System Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
          Configure ADAS edge device tokens, DMS vision sensitivity cutoffs, and gateway services
        </p>
      </div>

      {saved && (
        <div className="p-4 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 rounded-2xl text-xs flex items-center gap-2 shadow-lg animate-in slide-in-from-top-2">
          <Check className="w-4 h-4 text-emerald-400" /> {saveMessage}
        </div>
      )}

      <div className="space-y-6">
        {/* Edge Device Auth */}
        <div className="p-6 rounded-2xl bg-[#0c1222]/90 backdrop-blur-xl border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
              <Key className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white font-display">Edge Gateway Authentication Token</h3>
              <p className="text-xs text-slate-400 font-mono">In-Cab DMS to FleetGuard Telemetry API Key</p>
            </div>
          </div>
          
          <p className="text-xs text-slate-400">
            Supply this Bearer token in your in-cab camera computer header (<code className="bg-[#070a13] px-2 py-0.5 rounded text-cyan-300 font-mono border border-white/5">Authorization: Bearer &lt;TOKEN&gt;</code>) when pushing safety alerts to <code className="bg-[#070a13] px-2 py-0.5 rounded text-cyan-300 font-mono border border-white/5">/api/events/safety</code>.
          </p>

          <div className="flex gap-2">
            <input 
              type="text" 
              value={edgeToken} 
              onChange={(e) => setEdgeToken(e.target.value)} 
              className="flex-1 bg-[#070a13] border border-white/10 rounded-xl px-4 py-2.5 text-xs font-mono text-cyan-300 focus:ring-2 focus:ring-cyan-400 outline-none"
            />
            <button 
              onClick={handleCopy}
              className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy Key'}
            </button>
          </div>
        </div>

        {/* ADAS / DMS Sensitivity Thresholds */}
        <form onSubmit={handleSave} className="p-6 rounded-2xl bg-[#0c1222]/90 backdrop-blur-xl border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white font-display">Driver Monitoring System (DMS) AI Parameters</h3>
              <p className="text-xs text-slate-400 font-mono">Real-time Computer Vision Trigger Thresholds</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 pt-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Eye Aspect Ratio (EAR) Drowsiness Cutoff
              </label>
              <input 
                type="number" 
                step="0.01" 
                value={drowsinessThreshold} 
                onChange={(e) => setDrowsinessThreshold(e.target.value)} 
                className="w-full bg-[#070a13] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-slate-200 focus:ring-2 focus:ring-cyan-400 outline-none font-mono"
              />
              <span className="text-[11px] text-slate-500 font-mono block">Default: 0.22 (values below trigger eye closure detection)</span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Eye Closure Alarm Trigger Duration (Seconds)
              </label>
              <input 
                type="number" 
                step="0.1" 
                value={closureDuration} 
                onChange={(e) => setClosureDuration(e.target.value)} 
                className="w-full bg-[#070a13] border border-white/10 rounded-xl px-4 py-2.5 text-xs text-slate-200 focus:ring-2 focus:ring-cyan-400 outline-none font-mono"
              />
              <span className="text-[11px] text-slate-500 font-mono block">Default: 1.5s (continuous closure before Stage 2/3 alarm)</span>
            </div>
          </div>

          <div className="pt-3 flex justify-end">
            <button 
              type="submit" 
              className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 px-6 py-2.5 rounded-xl font-bold text-xs transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)]"
            >
              Save Calibration
            </button>
          </div>
        </form>

        {/* Database & Gateway Info */}
        <div className="p-6 rounded-2xl bg-[#0c1222]/90 backdrop-blur-xl border border-white/10 space-y-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white font-display">System Infrastructure Diagnostics</h3>
              <p className="text-xs text-slate-400 font-mono">Live Routing & Database Connectors</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 text-xs font-mono">
            <div className="bg-[#070a13] p-3.5 rounded-xl border border-white/5">
              <span className="text-slate-500 block text-[10px]">OSRM Driving Gateway:</span>
              <div className="font-bold text-cyan-300 mt-1">https://router.project-osrm.org</div>
            </div>
            <div className="bg-[#070a13] p-3.5 rounded-xl border border-white/5">
              <span className="text-slate-500 block text-[10px]">Database Engine:</span>
              <div className="font-bold text-emerald-400 mt-1">{dbEngine}</div>
            </div>
            <div className="bg-[#070a13] p-3.5 rounded-xl border border-white/5">
              <span className="text-slate-500 block text-[10px]">Real-Time Protocol:</span>
              <div className="font-bold text-cyan-300 mt-1">Socket.IO (JWT Handshake)</div>
            </div>
            <div className="bg-[#070a13] p-3.5 rounded-xl border border-white/5">
              <span className="text-slate-500 block text-[10px]">AI Vision Models:</span>
              <div className="font-bold text-emerald-400 mt-1">MediaPipe FaceLandmarker v2</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
