import { useEffect, useState } from 'react';
import { Moon, RotateCcw, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import api, { errorText } from '../services/api';
import { API_URL } from '../lib/backend';
import type { Blinks } from '../lib/live';
import { chime, unlock } from '../lib/chime';
import type { Tone } from '../lib/format';
import { t } from '../lib/i18n';
import { Badge, Button, Card } from './ui';

interface Status { edge_worker_status?: string; camera_active?: boolean; current_stage?: number; ear?: number; face_detected?: boolean; drowsiness_injected?: boolean }
const STAGES: [string, Tone][] = [['Attentive', 'good'], ['Distracted', 'warn'], ['Drowsy', 'warn'], ['Asleep', 'bad']];

export const AdasCameraFeed = ({ driving, blinks, driverId, notify }: { driving: boolean; blinks?: Blinks | null; driverId?: string; notify: (t: string, tone?: Tone) => void }) => {
  const [s, setS] = useState<Status | null>(null);
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [streamKey, setStreamKey] = useState(0);
  const online = !!s && s.edge_worker_status !== 'offline';
  const on = online && !!s.camera_active;
  const stage = on ? Math.min(3, s.current_stage ?? 0) : 0;

  // Fast while the camera is up, slow while it isn't.
  useEffect(() => {
    let live = true;
    let timer: number;
    const poll = async () => {
      const next: Status = await api.get('/adas/status', { timeout: 6000 }).then((r) => r.data).catch(() => ({ edge_worker_status: 'offline' }));
      if (!live) return;
      setS(next);
      timer = window.setTimeout(poll, next.edge_worker_status === 'offline' ? 5000 : 500);
    };
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!sound || !driving || stage < 2) return;
    chime();
    const t = setInterval(() => chime(), 700);
    return () => clearInterval(t);
  }, [sound, driving, stage]);

  const send = async (path: string, body: object) => {
    setBusy(true);
    try { await api.post(path, body); setStreamKey((k) => k + 1); } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(false); }
  };
  const relearn = async () => {
    try { await api.delete(`/drivers/${driverId}/blinks`); notify('Learning again'); } catch (e) { notify(errorText(e), 'bad'); }
  };
  const [text, tone] = STAGES[stage];

  return (
    <Card title="Cab camera" aside={on ? <Badge tone={s.face_detected ? tone : 'mute'}>{s.face_detected ? text : 'No face'}</Badge> : <Badge>{online ? 'Off' : 'Offline'}</Badge>}>
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-base">
        {on ? (
          <img key={streamKey} src={`${API_URL}/adas/stream?k=${streamKey}&token=${encodeURIComponent(localStorage.getItem('token') ?? '')}`} alt={t('Driver in the cab')} className="h-full w-full object-cover" onError={() => setTimeout(() => setStreamKey((k) => k + 1), 2000)} />
        ) : <VideoOff className="size-8 text-faint" />}
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Button className="flex-1" busy={busy} disabled={!online} icon={on ? <VideoOff /> : <Video />} onClick={() => send('/adas/toggle_camera', { enabled: !on })}>{on ? 'Turn off' : 'Turn on'}</Button>
        <Button disabled={!on || s.drowsiness_injected} icon={<Moon />} aria-label="Test drowsiness alert" title="Test drowsiness alert" onClick={() => send('/adas/inject_drowsiness', { duration: 5 })} />
        <Button aria-pressed={sound} icon={sound ? <Volume2 /> : <VolumeX />} aria-label="Alert sound" title="Alert sound" onClick={() => { unlock(); setSound(!sound); }} />
      </div>
      {on && blinks && (
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">{t('Blinks')}</span>
          <span className="flex items-center gap-1">
            <Badge tone={blinks.state === 'slow' ? 'warn' : blinks.state === 'usual' ? 'good' : 'mute'}>{blinks.state === 'learning' ? `${t('Learning')} ${blinks.learned}/${blinks.need}` : blinks.state === 'slow' ? 'Slower than usual' : 'Usual'}</Badge>
            <button type="button" aria-label={t('Learn again')} title={t('Learn again')} onClick={relearn} className="-mr-2 rounded-lg p-2 text-muted hover:text-ink"><RotateCcw className="size-4" /></button>
          </span>
        </div>
      )}
    </Card>
  );
};
