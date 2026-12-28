import { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, RotateCcw, Video, VideoOff, Volume2, VolumeX } from 'lucide-react';
import api, { errorText } from '../services/api';
import { API_URL, REMOTE } from '../lib/backend';
import { sendReading, stopReadings, type Blinks } from '../lib/live';
import { chime, unlock } from '../lib/chime';
import { STAFF } from '../lib/roles';
import { useAuth } from '../hooks/useAuth';
import type { Tone } from '../lib/format';
import { t } from '../lib/i18n';
import type { Reading, Session } from '../vision/camera';
import { Badge, Button, Card } from './ui';

interface Status { edge_worker_status?: string; camera_active?: boolean; current_stage?: number; ear?: number; face_detected?: boolean; drowsiness_injected?: boolean }
const STAGES: [string, Tone][] = [['Attentive', 'good'], ['Distracted', 'warn'], ['Drowsy', 'warn'], ['Asleep', 'bad']];
interface Props { driving: boolean; blinks?: Blinks | null; driverId?: string; vehicleId?: string; notify: (t: string, tone?: Tone) => void }

/** The camera of this phone or laptop. Everything is worked out in the browser. */
const useBrowserCamera = (vehicleId: string | undefined, share: boolean) => {
  const video = useRef<HTMLVideoElement>(null), overlay = useRef<HTMLCanvasElement>(null);
  const session = useRef<Session | null>(null), attempt = useRef(0), latest = useRef<Reading | null>(null);
  const [state, setState] = useState<'off' | 'starting' | 'on'>('off');
  const [reading, setReading] = useState<Reading | null>(null);
  const [problem, setProblem] = useState('');
  const [used, setUsed] = useState(true);

  const stop = useCallback(() => { attempt.current++; session.current?.stop(); session.current = null; latest.current = null; stopReadings(); setState('off'); setReading(null); }, []);
  useEffect(() => stop, [stop]); // leaving the page switches the camera off

  const start = async () => {
    const mine = ++attempt.current;
    setProblem('');
    setState('starting');
    try {
      const { startCamera } = await import('../vision/camera');
      const s = await startCamera(video.current!, overlay.current!, (r) => {
        const before = latest.current;
        latest.current = r;
        if (!before || before.stage !== r.stage || before.face !== r.face || before.blinks.total !== r.blinks.total || before.test !== r.test) setReading(r);
      }, stop, () => mine !== attempt.current);
      if (s && mine === attempt.current) { session.current = s; setState('on'); } else s?.stop();
    } catch (e) {
      if (mine !== attempt.current) return;
      const { cameraProblem } = await import('../vision/camera').catch(() => ({ cameraProblem: () => 'The camera could not start. Check your connection.' }));
      setProblem(cameraProblem(e));
      setState('off');
    }
  };

  useEffect(() => {
    if (state !== 'on' || !share || !vehicleId) return;
    const send = setInterval(() => {
      const r = latest.current;
      if (r) sendReading(vehicleId, { face: r.face, ear: Math.min(1, r.ear), mar: Math.min(3, r.mar), stage: r.stage, closure: r.closure, blinks: r.blinks }, setUsed);
    }, 500);
    return () => { clearInterval(send); stopReadings(); };
  }, [state, share, vehicleId]);

  return { video, overlay, state, reading, problem, used, start, stop, test: () => session.current?.test(5) };
};

export const AdasCameraFeed = ({ driving, blinks, driverId, vehicleId, notify }: Props) => {
  const role = useAuth().user?.role ?? '';
  const staff = STAFF.includes(role), guest = role === 'GUEST';
  const [s, setS] = useState<Status | null>(null);
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [streamKey, setStreamKey] = useState(0);
  const { video, overlay, ...mine } = useBrowserCamera(vehicleId, !guest);
  // A camera program in the cab, where one is installed, comes first. Everyone else uses their own camera.
  const cab = staff && !!s && s.edge_worker_status !== 'offline';
  const on = cab ? !!s.camera_active : mine.state === 'on';
  const stage = !on ? 0 : cab ? Math.min(3, s.current_stage ?? 0) : mine.reading?.stage ?? 0;
  const face = cab ? s.face_detected : !!mine.reading && (mine.reading.face || mine.reading.test);
  const testing = cab ? s.drowsiness_injected : mine.reading?.test;

  // Fast while the cab camera is up, slow while it isn't.
  useEffect(() => {
    if (!staff) return;
    let live = true;
    let timer: number;
    const poll = async () => {
      const next: Status = await api.get('/adas/status', { timeout: 6000 }).then((r) => r.data).catch(() => ({ edge_worker_status: 'offline' }));
      if (!live) return;
      setS(next);
      timer = window.setTimeout(poll, next.edge_worker_status !== 'offline' ? 500 : REMOTE ? 60_000 : 5000);
    };
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, [staff]);

  const alarm = sound && stage >= 2 && (driving || !cab);
  useEffect(() => {
    if (!alarm) return;
    chime();
    const t = setInterval(() => chime(), 700);
    return () => clearInterval(t);
  }, [alarm]);

  const send = async (path: string, body: object) => {
    setBusy(true);
    try { await api.post(path, body); setStreamKey((k) => k + 1); } catch (e) { notify(errorText(e), 'bad'); } finally { setBusy(false); }
  };
  const relearn = async () => {
    try { await api.delete(`/drivers/${driverId}/blinks`); notify('Learning again'); } catch (e) { notify(errorText(e), 'bad'); }
  };
  const toggle = () => {
    if (cab) return send('/adas/toggle_camera', { enabled: !on });
    if (mine.state !== 'off') return mine.stop();
    unlock(); // the click that starts the camera also allows its alarm
    setSound(true);
    return mine.start();
  };
  const [text, tone] = STAGES[stage];
  const note = guest ? 'The video stays on this device. Nothing is sent.'
    : !mine.used ? 'Another camera is watching this truck.'
    : !driving ? 'Start a trip to connect your camera to this truck.'
    : 'The video stays on this device. Only eye readings are sent.';

  return (
    <Card title="Cab camera" aside={on ? <Badge tone={face ? tone : 'mute'}>{face ? text : 'No face'}</Badge> : <Badge>{mine.state === 'starting' ? 'Starting' : 'Off'}</Badge>}>
      <div className={`relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-base ${stage >= 2 ? 'ring-4 ring-bad' : ''}`}>
        {cab && on && <img key={streamKey} src={`${API_URL}/adas/stream?k=${streamKey}&token=${encodeURIComponent(localStorage.getItem('token') ?? '')}`} alt={t('Driver in the cab')} className="h-full w-full object-cover" onError={() => setTimeout(() => setStreamKey((k) => k + 1), 2000)} />}
        <div className={`absolute inset-0 -scale-x-100 ${!cab && on ? '' : 'invisible'}`}>
          <video ref={video} muted playsInline aria-label={t('Driver in the cab')} className="absolute inset-0 h-full w-full object-cover" />
          <canvas ref={overlay} aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        {!on && <VideoOff className="size-8 text-faint" />}
        {!cab && stage >= 2 && <p role="alert" className="display absolute inset-x-0 bottom-0 bg-bad p-2 text-center text-2xl font-semibold text-on-accent">{t('Wake up')}</p>}
      </div>
      {mine.problem && !on && <p role="alert" className="mt-3 text-sm text-bad">{t(mine.problem)}</p>}
      <div className="mt-3 flex items-center gap-2">
        <Button className="flex-1" kind={on ? 'ghost' : 'primary'} busy={busy || (!cab && mine.state === 'starting')} icon={on ? <VideoOff /> : <Video />} onClick={toggle}>{on ? 'Turn off' : 'Turn on camera'}</Button>
        <Button disabled={!on || testing} icon={<Moon />} aria-label="Test drowsiness alert" title="Test drowsiness alert" onClick={() => (cab ? send('/adas/inject_drowsiness', { duration: 5 }) : mine.test())} />
        <Button aria-pressed={sound} icon={sound ? <Volume2 /> : <VolumeX />} aria-label="Alert sound" title="Alert sound" onClick={() => { unlock(); setSound(!sound); }} />
      </div>
      {!cab && <p className="mt-3 text-xs text-muted">{t(on ? note : 'Uses the camera of this device. The video never leaves it.')}</p>}
      {on && (cab ? blinks : mine.reading) && (
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
          <span className="text-muted">{t('Blinks')}{!cab && ` · ${mine.reading!.blinks.total}`}</span>
          {blinks && !blinks.simulated && <span className="flex items-center gap-1">
            <Badge tone={blinks.state === 'slow' ? 'warn' : blinks.state === 'usual' ? 'good' : 'mute'}>{blinks.state === 'learning' ? `${t('Learning')} ${blinks.learned}/${blinks.need}` : blinks.state === 'slow' ? 'Slower than usual' : 'Usual'}</Badge>
            {staff && <button type="button" aria-label={t('Learn again')} title={t('Learn again')} onClick={relearn} className="-mr-2 rounded-lg p-2 text-muted hover:text-ink"><RotateCcw className="size-4" /></button>}
          </span>}
        </div>
      )}
    </Card>
  );
};
