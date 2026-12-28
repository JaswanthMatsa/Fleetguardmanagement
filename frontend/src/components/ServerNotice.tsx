import type { Server } from '../lib/wake';
import { t } from '../lib/i18n';

export const ServerNotice = ({ server, retry, className = '' }: { server: Server; retry: () => void; className?: string }) =>
  server === 'ok' ? null : (
    <p role="status" className={`rounded-2xl bg-sand/70 p-3 text-sm text-ink-2 ${className}`}>
      {t(server === 'waking' ? 'The server was asleep and is starting. This takes about a minute.' : 'The server is not answering. Check your connection.')}
      {server === 'down' && <button type="button" onClick={retry} className="ml-2 font-semibold underline">{t('Try again')}</button>}
    </p>
  );
