import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { homeFor } from '../lib/roles';
import { Button, Field } from '../components/ui';

const DEMO = [
  ['Admin', 'admin@fleetguard.ai', 'admin123'],
  ['Manager', 'manager@fleetguard.ai', 'manager123'],
  ['Driver', 'rajesh.kumar@fleetguard.ai', 'driver123']
];

/** What the product does, in one picture: attention falls, and the warning comes before the limit. */
const Forecast = () => (
  <div aria-hidden="true" className="relative hidden overflow-hidden border-l border-line bg-surface lg:block">
    <svg viewBox="0 0 900 900" preserveAspectRatio="none" className="absolute inset-0 size-full">
      {[180, 360, 540, 720].map((y) => <line key={y} x2="900" y1={y} y2={y} stroke="#fff" strokeOpacity=".05" />)}
      <path d="M0 250 C60 235 90 262 140 248 S230 225 280 255 S350 300 400 330 S500 420 560 470 L560 900 L0 900 Z" fill="var(--color-accent)" opacity=".07" />
      <path d="M0 250 C60 235 90 262 140 248 S230 225 280 255 S350 300 400 330 S500 420 560 470" fill="none" stroke="var(--color-accent)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      <path d="M560 470 L780 660" stroke="var(--color-accent)" strokeWidth="3" strokeDasharray="8 8" vectorEffect="non-scaling-stroke" />
      <line x2="900" y1="660" y2="660" stroke="var(--color-bad)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
    <span className="absolute left-[62.2%] top-[52.2%] size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-8 ring-accent/20" />
    <p className="absolute left-[66%] top-[47%] text-2xl font-medium tracking-tight">Warned here</p>
    <p className="absolute left-8 top-[75%] text-bad">Safe limit</p>
    <p className="absolute left-8 top-[21%] text-slate-300">Driver attention</p>
  </div>
);

export const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/auth/login', { email, password });
      login(data.user, data.token);
      navigate(homeFor(data.user.role), { replace: true });
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(26rem,2fr)_3fr]">
      <div className="mx-auto flex w-full max-w-sm flex-col justify-center gap-8 p-6">
        <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight"><ShieldCheck className="size-7 text-accent" /> FleetGuard</h1>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <Button type="submit" kind="primary" busy={busy} className="w-full">Sign in</Button>
        </form>
        <div className="flex items-center gap-2 border-t border-line pt-6 text-sm text-slate-400">
          Demo
          {DEMO.map(([name, mail, pass]) => (
            <Button key={name} onClick={() => { setEmail(mail); setPassword(pass); }}>{name}</Button>
          ))}
        </div>
      </div>
      <Forecast />
    </main>
  );
};
