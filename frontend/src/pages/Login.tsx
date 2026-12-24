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
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="flex items-center justify-center gap-2.5 text-2xl font-semibold">
          <ShieldCheck className="size-7 text-accent" /> FleetGuard
        </h1>
        <form onSubmit={submit} className="space-y-4 rounded-xl border border-line bg-surface p-6">
          <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
          <Button type="submit" kind="primary" busy={busy} className="w-full">Sign in</Button>
        </form>
        <div className="flex items-center justify-center gap-2 text-sm text-slate-400">
          Demo
          {DEMO.map(([name, mail, pass]) => (
            <Button key={name} onClick={() => { setEmail(mail); setPassword(pass); }}>{name}</Button>
          ))}
        </div>
      </div>
    </main>
  );
};
