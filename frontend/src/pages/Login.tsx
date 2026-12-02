import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { ShieldCheck, Loader2, KeyRound, Mail, Sparkles, ArrowRight } from 'lucide-react';

export const Login = () => {
  const [email, setEmail] = useState('admin@fleetguard.ai');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from?.pathname || '/';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    
    try {
      const response = await api.post('/auth/login', { email, password });
      login(response.data.user, response.data.token);
      navigate(from, { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to authenticate. Please check credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fillCredentials = (userEmail: string, userPass: string) => {
    setEmail(userEmail);
    setPassword(userPass);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#070a13] text-[#f1f5f9] p-4 relative overflow-hidden font-sans">
      {/* Cyberpunk Ambient Neon Blobs */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
      
      {/* Background Matrix Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff05_1px,transparent_1px),linear-gradient(to_bottom,#ffffff05_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none" />

      <div className="w-full max-w-md p-8 rounded-3xl bg-[#0c1222]/90 backdrop-blur-2xl border border-white/10 shadow-[0_0_50px_rgba(0,0,0,0.8)] relative z-10 space-y-6">
        
        {/* Logo & Title */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="relative p-4 bg-gradient-to-br from-cyan-500/20 to-blue-600/30 border border-cyan-500/40 rounded-2xl shadow-[0_0_24px_rgba(6,182,212,0.35)]">
            <ShieldCheck className="h-10 w-10 text-cyan-400" />
            <div className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#0c1222] animate-pulse" />
          </div>
          
          <div className="pt-2">
            <h1 className="text-2xl font-extrabold font-display tracking-wider bg-gradient-to-r from-white via-slate-100 to-cyan-300 bg-clip-text text-transparent">
              FLEETGUARD AI
            </h1>
            <p className="text-xs text-slate-400 font-mono mt-1">
              Autonomous Fleet Safety & ADAS Command Portal
            </p>
          </div>
        </div>

        {error && (
          <div className="bg-rose-500/15 text-rose-300 text-xs p-3.5 rounded-xl border border-rose-500/30 text-center font-medium shadow-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-300">Command Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full pl-10 pr-4 py-2.5 bg-[#070a13] border border-white/10 rounded-xl focus:ring-2 focus:ring-cyan-400 focus:border-transparent transition-all text-xs text-slate-200 outline-none font-mono"
                placeholder="admin@fleetguard.ai"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-slate-300">Security Key</label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full pl-10 pr-4 py-2.5 bg-[#070a13] border border-white/10 rounded-xl focus:ring-2 focus:ring-cyan-400 focus:border-transparent transition-all text-xs text-slate-200 outline-none font-mono"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-extrabold py-3 rounded-xl transition-all shadow-[0_0_24px_rgba(6,182,212,0.35)] flex justify-center items-center gap-2 text-xs uppercase tracking-wider hover:scale-[1.02] disabled:opacity-50"
          >
            {isSubmitting ? <Loader2 className="animate-spin h-4 w-4" /> : (
              <>
                <span>Authenticate Session</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
        
        {/* Quick-Fill Demo Chips */}
        <div className="pt-2 border-t border-white/5 space-y-2">
          <div className="text-[11px] font-mono text-slate-400 text-center flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" /> One-Click Demo Access:
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillCredentials('admin@fleetguard.ai', 'admin123')}
              className="p-2.5 bg-white/[0.03] hover:bg-cyan-500/20 hover:border-cyan-500/40 border border-white/10 rounded-xl text-[11px] text-slate-300 hover:text-white transition-all text-center font-mono"
            >
              🚀 <strong>Admin</strong>
            </button>
            <button
              type="button"
              onClick={() => fillCredentials('manager@fleetguard.ai', 'manager123')}
              className="p-2.5 bg-white/[0.03] hover:bg-cyan-500/20 hover:border-cyan-500/40 border border-white/10 rounded-xl text-[11px] text-slate-300 hover:text-white transition-all text-center font-mono"
            >
              🚛 <strong>Fleet Manager</strong>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
