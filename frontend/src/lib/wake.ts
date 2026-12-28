import { useEffect, useState } from 'react';
import api from '../services/api';
import { REMOTE } from './backend';

/** ok: answering. waking: a free server is starting. down: it did not answer for about three minutes. */
export type Server = 'ok' | 'waking' | 'down';
const QUIET_MS = 2500, GIVE_UP_MS = 180_000;

/** Asks for /health until the server answers, waiting longer each time. It stops at the first answer, so it never keeps a server awake. */
export const useServer = (needed = true) => {
  const [server, setServer] = useState<Server>('ok');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!REMOTE || !needed) return;
    const ctl = new AbortController(), started = Date.now();
    const slow = window.setTimeout(() => setServer('waking'), QUIET_MS);
    let next: number | undefined;
    const ask = async (wait: number) => {
      try {
        await api.get('/health', { timeout: 70_000, signal: ctl.signal });
        clearTimeout(slow);
        setServer('ok');
      } catch {
        if (ctl.signal.aborted) return;
        if (Date.now() - started > GIVE_UP_MS) return setServer('down');
        next = window.setTimeout(() => void ask(Math.min(wait * 2, 15_000)), wait + Math.random() * 500);
      }
    };
    void ask(1000);
    return () => { ctl.abort(); clearTimeout(slow); clearTimeout(next); };
  }, [needed, attempt]);
  return { server: REMOTE && needed ? server : ('ok' as Server), retry: () => { setServer('waking'); setAttempt((n) => n + 1); } };
};
