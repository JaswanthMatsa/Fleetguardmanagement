import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api, { errorText } from '../services/api';
import { t } from '../lib/i18n';
import { FrontDoor } from '../components/FrontDoor';
import { Button } from '../components/ui';

/** The first page. A visitor can go straight in and decide about an account later. */
export const Welcome = () => {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: { pathname: string; search: string } } | null)?.from;

  const explore = async () => {
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post('/auth/guest');
      login(data.user, data.token);
      navigate(from ? from.pathname + from.search : '/', { replace: true });
    } catch (e) { setError(errorText(e)); setBusy(false); }
  };

  return (
    <FrontDoor title="Welcome">
      <p className="mb-6 text-ink-2">{t('FleetGuard spots tired drivers and failing trucks, and warns before it becomes an accident.')}</p>
      <Button kind="primary" busy={busy} icon={<Compass />} className="!h-12 w-full !text-base" onClick={explore}>Explore the app</Button>
      <p className="mt-2 text-center text-sm text-muted">{t('Look around first. No account needed.')}</p>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{t(error)}</p>}
      <div className="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-6 text-sm font-medium">
        <Link to="/signup" className="flex h-11 items-center justify-center rounded-xl border border-line text-center hover:bg-ink/[0.06]">{t('Create account')}</Link>
        <Link to="/login" className="flex h-11 items-center justify-center rounded-xl border border-line text-center hover:bg-ink/[0.06]">{t('Sign in')}</Link>
      </div>
    </FrontDoor>
  );
};
