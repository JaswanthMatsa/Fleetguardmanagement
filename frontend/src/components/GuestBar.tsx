import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../lib/i18n';
import { Button, Modal } from './ui';

/** For visitors without an account: says what they are looking at, and offers an account when they reach for something that needs one. */
export const GuestBar = () => {
  const [asking, setAsking] = useState(false);
  useEffect(() => { const ask = () => setAsking(true); window.addEventListener('need-account', ask); return () => window.removeEventListener('need-account', ask); }, []);
  const link = 'inline-flex h-9 items-center justify-center rounded-xl px-3.5 text-sm font-semibold';
  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line bg-sand/70 px-4 py-2 text-sm md:px-8">
        <p className="text-ink-2">{t('You are looking around. This fleet is made up.')}</p>
        <div className="flex items-center gap-1">
          <Link to="/login" className={`${link} hover:bg-ink/[0.06]`}>{t('Sign in')}</Link>
          <Link to="/signup" className={`${link} bg-accent text-on-accent hover:bg-accent/85`}>{t('Create account')}</Link>
        </div>
      </div>
      {asking && (
        <Modal title="Create a free account to do this" onClose={() => setAsking(false)}>
          <p className="mb-5 text-ink-2">{t('With an account you can start trips, run scenarios and connect your camera to a truck.')}</p>
          <div className="grid grid-cols-2 gap-3">
            <Button className="!h-10" onClick={() => setAsking(false)}>Not now</Button>
            <Link to="/signup" className={`${link} !h-10 bg-accent text-on-accent hover:bg-accent/85`}>{t('Create account')}</Link>
          </div>
        </Modal>
      )}
    </>
  );
};
