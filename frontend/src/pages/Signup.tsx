import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { homeFor } from '../lib/roles';
import { t } from '../lib/i18n';
import { FrontDoor } from '../components/FrontDoor';
import { Button, Field } from '../components/ui';

export const Signup = () => {
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/auth/signup', form);
      login(data.user, data.token);
      navigate(homeFor(data.user.role), { replace: true });
    } catch (err) { setError(errorText(err)); setBusy(false); }
  };

  return (
    <FrontDoor title="Create account">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" autoComplete="name" required maxLength={80} value={form.name} onChange={set('name')} />
        <Field label="Email" type="email" autoComplete="username" required maxLength={200} value={form.email} onChange={set('email')} />
        <div>
          <Field label="Password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={form.password} onChange={set('password')} />
          <p className="mt-1.5 text-xs text-muted">{t('At least 8 characters')}</p>
        </div>
        {error && <p role="alert" className="text-sm text-bad">{t(error)}</p>}
        <Button type="submit" kind="primary" busy={busy} className="!h-11 w-full">Create account</Button>
      </form>
      <p className="mt-5 text-center text-sm text-muted">{t('Already have an account?')} <Link to="/login" className="font-semibold text-accent underline">{t('Sign in')}</Link></p>
      <p className="mt-2 text-center text-sm"><Link to="/welcome" className="text-muted underline">{t('Explore the app')}</Link></p>
    </FrontDoor>
  );
};
