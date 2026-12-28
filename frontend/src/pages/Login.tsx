import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { homeFor } from '../lib/roles';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { t, useLang } from '../lib/i18n';
import { FleetDiorama } from '../components/FleetDiorama';
import { REMOTE } from '../lib/backend';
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
  useLang();
  const navigate = useNavigate();

  // A free server sleeps when nobody visits. Wake it as soon as this page opens, and say so if it takes a while.
  const [waking, setWaking] = useState(false);
  useEffect(() => {
    if (!REMOTE) return;
    const slow = window.setTimeout(() => setWaking(true), 2500);
    const done = () => { clearTimeout(slow); setWaking(false); };
    api.get('/health', { timeout: 120_000 }).then(done, done);
    return () => clearTimeout(slow);
  }, []);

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
    <main className="grid min-h-dvh items-center gap-6 p-5 sm:p-10 lg:grid-cols-[1fr_26rem] lg:p-14">
      <div className="flex min-w-0 flex-col self-stretch">
        <h1 className="flex items-center gap-2.5 text-3xl font-semibold leading-none"><ShieldCheck className="size-8 text-c1" /> FleetGuard</h1>
        <p className="display mt-8 hidden text-7xl font-semibold leading-[0.95] lg:block xl:text-8xl">{t('Everyone gets home.')}</p>
        <FleetDiorama className="mt-2 h-56 flex-1 sm:h-72 lg:h-auto lg:min-h-80" />
      </div>
      <div className="w-full max-w-md justify-self-center rounded-[2rem] bg-surface p-8 shadow-lift">
        <LanguageSwitch className="mb-6" />
        <h2 className="mb-5 text-2xl font-semibold">{t('Sign in')}</h2>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
          <Button type="submit" kind="primary" busy={busy} className="!h-11 w-full">Sign in</Button>
        </form>
        {waking && <p role="status" className="mt-4 rounded-2xl bg-sand/70 p-3 text-sm text-ink-2">{t('The server was asleep and is starting. This takes about a minute.')}</p>}
        {DEMO.length > 0 && (<div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm text-muted">
          {t('Demo')}
          {DEMO.map(([name, mail, pass]) => (
            <Button key={name} onClick={() => { setEmail(mail); setPassword(pass); }}>{name}</Button>
          ))}
        </div>)}
      </div>
    </main>
  );
};
