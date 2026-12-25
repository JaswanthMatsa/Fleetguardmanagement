import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { homeFor } from '../lib/roles';
import { Scene } from '../components/Scene';
import { Button, Field } from '../components/ui';

/** Shown while developing, or when built with VITE_DEMO=true. A normal production build has none. */
const DEMO = !import.meta.env.DEV && import.meta.env.VITE_DEMO !== 'true' ? [] : [
  ['Admin', 'admin@fleetguard.ai', 'admin123'],
  ['Manager', 'manager@fleetguard.ai', 'manager123'],
  ['Driver', 'rajesh.kumar@fleetguard.ai', 'driver123']
];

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
    <main className="dusk relative isolate grid min-h-dvh items-center gap-10 bg-base p-5 sm:p-10 lg:grid-cols-[1fr_25rem] lg:p-16">
      <Scene className="absolute inset-0 -z-10 size-full" />
      <div className="flex flex-col gap-10 self-start lg:h-full lg:justify-between lg:self-stretch">
        <h1 className="flex items-center gap-2.5 text-3xl font-semibold leading-none"><ShieldCheck className="size-8 text-accent" /> FleetGuard</h1>
        <p className="display hidden max-w-xl text-8xl font-semibold leading-[0.9] [text-shadow:0_2px_30px_rgb(11_31_46/0.6)] lg:block">Everyone gets home.</p>
      </div>
      <div className="w-full max-w-md justify-self-center rounded-3xl bg-base/85 p-7 shadow-2xl backdrop-blur-md">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <Button type="submit" kind="primary" busy={busy} className="w-full">Sign in</Button>
        </form>
        {DEMO.length > 0 && (<div className="flex items-center gap-2 mt-6 border-t border-line pt-5 text-sm text-muted">
          Demo
          {DEMO.map(([name, mail, pass]) => (
            <Button key={name} onClick={() => { setEmail(mail); setPassword(pass); }}>{name}</Button>
          ))}
        </div>)}
      </div>
    </main>
  );
};
