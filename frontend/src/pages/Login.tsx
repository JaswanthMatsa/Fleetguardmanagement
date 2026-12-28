import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { homeFor } from '../lib/roles';
import { t } from '../lib/i18n';
import { FrontDoor } from '../components/FrontDoor';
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
    <FrontDoor title="Sign in">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
          <Button type="submit" kind="primary" busy={busy} className="!h-11 w-full">Sign in</Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted">{t('New here?')} <Link to="/signup" className="font-semibold text-accent underline">{t('Create account')}</Link></p>
        <p className="mt-2 text-center text-sm"><Link to="/welcome" className="text-muted underline">{t('Explore the app')}</Link></p>
        {DEMO.length > 0 && (<div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5 text-sm text-muted">
          {t('Demo')}
          {DEMO.map(([name, mail, pass]) => (
            <Button key={name} onClick={() => { setEmail(mail); setPassword(pass); }}>{name}</Button>
          ))}
        </div>)}
    </FrontDoor>
  );
};
