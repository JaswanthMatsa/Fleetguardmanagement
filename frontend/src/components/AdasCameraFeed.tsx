import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  AlertOctagon,
  Activity,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
  Video,
  VideoOff,
  RefreshCw,
  Cpu,
  Volume2,
  Eye,
  Zap
} from 'lucide-react';
import axios from 'axios';

interface AdasCameraFeedProps {
  currentStage?: number;
  earValue?: number;
  faceDetected?: boolean;
  closureDuration?: number;
  tripActive?: boolean;
  onAlertTriggered?: () => void;
}

interface AdasStatusData {
  running?: boolean;
  camera_active?: boolean;
  camera_enabled?: boolean;
  camera_available?: boolean;
  camera_index?: number;
  current_stage?: number;
  ear?: number;
  fatigue_score?: number;
  attention_score?: number;
  closure_duration?: number;
  fps?: number;
  state?: string;
  force_sleep_demo?: boolean;
  drowsiness_injected?: boolean;
  edge_worker_status?: string;
  error?: string;
  vehicleId?: string;
  driverId?: string;
  metrics?: {
    faceDetected?: boolean;
    ear?: number;
    earThreshold?: number;
    fatigueScore?: number;
    attentionScore?: number;
    closureDuration?: number;
    state?: string;
    adasStage?: number;
  };
}

export const AdasCameraFeed: React.FC<AdasCameraFeedProps> = ({
  currentStage = 0,
  earValue = 0.31,
  tripActive = true,
  onAlertTriggered
}) => {
  const edgeAdasUrl = import.meta.env.VITE_ADAS_URL?.replace(/\/$/, '');
  const adasBaseUrl = edgeAdasUrl || '/api/adas';
  const streamUrl = edgeAdasUrl ? `${edgeAdasUrl}/video_feed` : '/api/adas/stream';

  // Server state from Python MediaPipe DMS
  const [adasOnline, setAdasOnline] = useState<boolean>(true);
  const [cameraActive, setCameraActive] = useState<boolean>(true);
  const [streamError, setStreamError] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [cameraIndex, setCameraIndex] = useState<number>(0);

  // Live Metrics directly from Hemanth's FatigueAnalyzer
  const [liveEar, setLiveEar] = useState<number>(earValue);
  const [liveFatigue, setLiveFatigue] = useState<number>(5.0);
  const [liveAttention, setLiveAttention] = useState<number>(95.0);
  const [liveClosure, setLiveClosure] = useState<number>(0.0);
  const [liveStage, setLiveStage] = useState<number>(currentStage);
  const [liveState, setLiveState] = useState<string>('ATTENTIVE');
  const [faceDetected, setFaceDetected] = useState<boolean>(true);
  const [injectedDrowsiness, setInjectedDrowsiness] = useState<boolean>(false);
  const [liveFps, setLiveFps] = useState<number>(30.0);

  // Stream reload key to force clean reconnections
  const [streamKey, setStreamKey] = useState<number>(Date.now());
  const [audioEnabled, setAudioEnabled] = useState<boolean>(true);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const injectedRef = useRef<boolean>(false);

  // Sound generator for Stage 2/3 warnings (silenced when camera is off, trip is paused/stopped, or audio muted)
  const playAlertSound = useCallback((frequency = 880, duration = 0.18) => {
    if (!audioEnabled || !tripActive || !cameraActive) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
      const osc = audioCtxRef.current.createOscillator();
      const gain = audioCtxRef.current.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(frequency, audioCtxRef.current.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtxRef.current.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtxRef.current.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtxRef.current.destination);
      osc.start();
      osc.stop(audioCtxRef.current.currentTime + duration);
    } catch {
      // Audio guarded
    }
  }, [audioEnabled, tripActive, cameraActive]);

  // Immediately silence audio context if camera is off, trip is paused/ended, or audio is muted
  useEffect(() => {
    if ((!tripActive || !audioEnabled || !cameraActive) && audioCtxRef.current && audioCtxRef.current.state === 'running') {
      audioCtxRef.current.suspend().catch(() => {});
    }
  }, [tripActive, audioEnabled, cameraActive]);

  // High-frequency polling of real MediaPipe ADAS server status
  useEffect(() => {
    let isMounted = true;

    const fetchAdasStatus = async () => {
      try {
        const resp = await axios.get<AdasStatusData>(`${adasBaseUrl}/status`, { timeout: 1200 });
        if (isMounted && resp.data) {
          const data = resp.data;
          const edgeOnline = !(data.edge_worker_status === 'offline' || data.error);
          const camActive = data.camera_active ?? data.camera_enabled ?? true;
          setAdasOnline(edgeOnline);
          setStreamError(!edgeOnline);
          setCameraActive(camActive);
          setCameraIndex(data.camera_index ?? 0);

          const m = data.metrics || {};
          const ear = data.ear ?? m.ear ?? 0.31;
          const fatigue = data.fatigue_score ?? m.fatigueScore ?? 5.0;
          const attn = data.attention_score ?? m.attentionScore ?? 95.0;
          const closure = data.closure_duration ?? m.closureDuration ?? 0.0;
          const stage = camActive ? (data.current_stage ?? m.adasStage ?? 0) : 0;
          const stateStr = camActive ? (data.state ?? m.state ?? 'ATTENTIVE') : 'STANDBY';
          const face = camActive ? (m.faceDetected ?? true) : false;
          const injected = camActive ? Boolean(data.force_sleep_demo || data.drowsiness_injected) : false;

          setLiveEar(ear);
          setLiveFatigue(fatigue);
          setLiveAttention(attn);
          setLiveClosure(closure);
          setLiveStage(stage);
          setLiveState(stateStr);
          setFaceDetected(face);
          injectedRef.current = injected;
          setInjectedDrowsiness(injected);
          setLiveFps(data.fps || 30.0);

          if (camActive && tripActive && stage >= 2 && !injected) {
            playAlertSound(760, 0.2);
            onAlertTriggered?.();
          }
        }
      } catch {
        if (isMounted) {
          setAdasOnline(false);
        }
      }
    };

    fetchAdasStatus();
    const timer = setInterval(fetchAdasStatus, 450);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [adasBaseUrl, onAlertTriggered, playAlertSound, tripActive]);

  // Toggle Camera Sensor via Python ADAS Engine
  const handleToggleCamera = async (forceEnabled?: boolean) => {
    setLoading(true);
    const targetState = forceEnabled !== undefined ? forceEnabled : !cameraActive;
    try {
      const resp = await axios.post(`${adasBaseUrl}/toggle_camera`, { enabled: targetState }, { timeout: 3000 });
      setStreamKey(Date.now());
      if (resp.data && typeof resp.data.camera_enabled === 'boolean') {
        setCameraActive(resp.data.camera_enabled);
      } else {
        setCameraActive(targetState);
      }
      setStreamError(false);
    } catch {
      try {
        await axios.post('/api/adas/camera/toggle', { enabled: targetState }, { timeout: 3000 });
        setStreamKey(Date.now());
        setCameraActive(targetState);
        setStreamError(false);
      } catch (err) {
        console.warn('Camera toggle error:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  // Trigger Real Drowsiness Simulation on Python Engine
  const handleTriggerDrowsiness = async () => {
    if (injectedDrowsiness) return;
    setLoading(true);
    try {
      await axios.post(`${adasBaseUrl}/trigger_drowsiness`, {}, { timeout: 2000 });
      setInjectedDrowsiness(true);
      playAlertSound(780, 0.3);
      onAlertTriggered?.();

      // Automatically reset drowsiness after 5.5 seconds
      setTimeout(async () => {
        try {
          await axios.post(`${adasBaseUrl}/reset_drowsiness`, {}, { timeout: 2000 });
        } catch {
          // Fallback reset
        }
        setInjectedDrowsiness(false);
      }, 5500);
    } catch {
      try {
        await axios.post('/api/adas/inject_drowsiness', { duration: 5.0 }, { timeout: 2000 });
        setInjectedDrowsiness(true);
        setTimeout(() => setInjectedDrowsiness(false), 5500);
      } catch (e) {
        console.warn('Trigger drowsiness failed:', e);
      }
    } finally {
      setLoading(false);
    }
  };

  // Get stage badge configuration
  const getStageBadge = (stage: number, stateStr: string) => {
    if (stage >= 3 || stateStr === 'CRITICAL FATIGUE') {
      return {
        label: 'STAGE 3: CRITICAL FATIGUE',
        color: 'bg-rose-500/20 border-rose-500 text-rose-300 animate-pulse',
        icon: ShieldAlert
      };
    }
    if (stage >= 2 || stateStr === 'DROWSY') {
      return {
        label: 'STAGE 2: DROWSY ALERT',
        color: 'bg-amber-500/20 border-amber-500 text-amber-300 animate-pulse',
        icon: AlertOctagon
      };
    }
    if (stage === 1 || stateStr === 'FATIGUE RISK' || stateStr === 'DISTRACTED') {
      return {
        label: 'STAGE 1: ADVISORY DISTRACTION',
        color: 'bg-yellow-500/20 border-yellow-500 text-yellow-300',
        icon: Activity
      };
    }
    return {
      label: 'STAGE 0: ATTENTIVE',
      color: 'bg-emerald-500/20 border-emerald-500/60 text-emerald-300',
      icon: CheckCircle2
    };
  };

  const badge = getStageBadge(liveStage, liveState);
  const BadgeIcon = badge.icon;

  return (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 backdrop-blur-xl overflow-hidden flex flex-col h-full shadow-2xl transition-all">
      {/* 1. Header Bar */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-950/90">
        <div className="flex items-center gap-2">
          <Camera className="w-4 h-4 text-cyan-400" />
          <span className="text-xs font-mono font-bold tracking-wider text-slate-100 uppercase">
            Cab Driver Vision Feed
          </span>
          <span className="px-1.5 py-0.5 text-[9px] font-mono bg-cyan-950/90 border border-cyan-800 text-cyan-300 rounded">
            MediaPipe 468 DMS
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!tripActive && (
            <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[9px] font-mono text-slate-400">
              ALERTS MUTED (TRIP STOPPED)
            </span>
          )}
          <button
            onClick={() => setAudioEnabled((prev) => !prev)}
            className={`p-1 rounded text-slate-400 hover:text-slate-200 transition-colors cursor-pointer ${
              audioEnabled && tripActive ? 'text-cyan-400' : 'text-slate-600'
            }`}
            title={audioEnabled ? 'Cab Warning Chime Enabled' : 'Cab Warning Chime Muted'}
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors ${badge.color}`}
          >
            <BadgeIcon className="w-3.5 h-3.5" />
            <span>{badge.label}</span>
          </div>
        </div>
      </div>

      {/* 2. Hardware Allocation Indicator Bar */}
      <div className="px-4 py-2 bg-slate-950/80 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <div className="flex items-center gap-2">
          <span className="text-slate-400">Sensor Allocation:</span>
          {cameraActive && !streamError ? (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              CAMERA [{cameraIndex}] ALLOCATED • HARDWARE ACTIVE
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-800/80 border border-slate-700 text-slate-400">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              CAMERA HARDWARE PAUSED (STANDBY)
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 text-slate-400">
          <div className="flex items-center gap-1">
            <Cpu className="w-3 h-3 text-cyan-400" />
            <span className="text-slate-300">ADAS Worker:</span>
            <span className={adasOnline ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
              {adasOnline ? 'PORT 5050 (ONLINE)' : 'OFFLINE'}
            </span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1">
            <Zap className="w-3 h-3 text-amber-400" />
            <span>DMS Model:</span>
            <span className="text-slate-200">MediaPipe FaceLandmarker</span>
          </div>
        </div>
      </div>

      {/* 3. Main Viewport: Real Python MediaPipe ADAS MJPEG Video Stream (Burned HUD) */}
      <div className="relative aspect-video bg-slate-950 flex items-center justify-center overflow-hidden group select-none">
        {cameraActive ? (
          <img
            key={streamKey}
            src={`${streamUrl}?t=${streamKey}`}
            alt="Real Driver Cab Vision Feed"
            onError={() => {
              setTimeout(() => setStreamKey(Date.now()), 1000);
            }}
            className="w-full h-full object-cover select-none"
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-md z-10">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-slate-900/90 border border-slate-700/80 flex items-center justify-center text-cyan-400 shadow-xl shadow-cyan-950/40">
                <Camera className="w-8 h-8" />
              </div>
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-amber-500 border-2 border-slate-950 flex items-center justify-center text-[9px] text-slate-950 font-bold">
                !
              </span>
            </div>

            <div className="space-y-1">
              <h4 className="text-sm font-bold font-mono text-slate-200">
                Camera Sensor Hardware Released
              </h4>
              <p className="text-xs font-mono text-slate-400">
                Hardware capture released. LED is off. Click Start Camera to allocate webcam sensor.
              </p>
            </div>

            <button
              onClick={() => handleToggleCamera(true)}
              disabled={loading}
              className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-mono font-bold shadow-lg shadow-cyan-900/40 transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Allocating Camera Sensor...
                </>
              ) : (
                <>
                  <Video className="w-3.5 h-3.5" />
                  Start Camera (Allocate Sensor)
                </>
              )}
            </button>
          </div>
        )}

        {/* Live Top-Right Telematics Badges (Overlay synced with Python metrics) */}
        {cameraActive && (
          <div className="absolute top-3 right-3 flex flex-col items-end gap-1.5 pointer-events-none z-20">
            <div className="px-2.5 py-1 rounded-lg bg-black/85 backdrop-blur border border-slate-700/80 text-[10px] font-mono text-cyan-300 flex items-center gap-1.5 shadow-lg">
              <Eye className="w-3 h-3 text-cyan-400" />
              EAR: <span className="font-bold text-white">{liveEar.toFixed(3)}</span>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-black/85 backdrop-blur border border-slate-700/80 text-[10px] font-mono text-emerald-400 flex items-center gap-1.5 shadow-lg">
              <Activity className="w-3 h-3 text-emerald-400" />
              FPS: <span className="font-bold text-white">{liveFps.toFixed(1)}</span>
            </div>
            {injectedDrowsiness && (
              <div className="px-2.5 py-1 rounded-lg bg-rose-600/90 border border-rose-400 text-[10px] font-mono text-white font-bold animate-pulse shadow-lg flex items-center gap-1">
                <AlertOctagon className="w-3 h-3" />
                DROWSINESS SIMULATION ACTIVE ({liveClosure.toFixed(1)}s)
              </div>
            )}
          </div>
        )}

        {/* Live Bottom-Left Telematics Bar */}
        {cameraActive && (
          <div className="absolute bottom-3 left-3 flex items-center gap-2 pointer-events-none z-20">
            <div className="px-2.5 py-1 rounded-lg bg-black/85 backdrop-blur border border-slate-800 text-[10px] font-mono text-slate-300 flex items-center gap-2.5 shadow-lg">
              <span className={`w-2 h-2 rounded-full ${faceDetected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="font-semibold text-slate-100">
                {faceDetected ? 'FACE LOCKED (MEDIAPIPE 478)' : 'CENTER FACE IN CAMERA...'}
              </span>
              <span className="text-amber-400 border-l border-slate-700 pl-2">
                Fatigue: {liveFatigue.toFixed(0)}%
              </span>
              <span className="text-cyan-400 border-l border-slate-700 pl-2">
                Attention: {liveAttention.toFixed(0)}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 4. Bottom Controls: Power Toggle & Drowsiness Test */}
      <div className="p-3 border-t border-slate-800/80 bg-slate-950/60 grid grid-cols-1 sm:grid-cols-2 gap-2 mt-auto">
        <button
          onClick={() => handleToggleCamera(!cameraActive)}
          disabled={loading}
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-mono font-semibold transition-all border active:scale-[0.98] ${
            cameraActive
              ? 'bg-rose-950/40 hover:bg-rose-900/60 border-rose-500/40 text-rose-300'
              : 'bg-emerald-950/40 hover:bg-emerald-900/60 border-emerald-500/40 text-emerald-300'
          }`}
        >
          {cameraActive ? (
            <>
              <VideoOff className="w-3.5 h-3.5" />
              Camera Power OFF (Release Sensor)
            </>
          ) : (
            <>
              <Video className="w-3.5 h-3.5" />
              Start Camera (Allocate Sensor)
            </>
          )}
        </button>

        <button
          onClick={handleTriggerDrowsiness}
          disabled={!cameraActive || injectedDrowsiness || loading}
          className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-mono font-semibold bg-amber-950/40 hover:bg-amber-900/60 border border-amber-500/40 text-amber-300 transition-all disabled:opacity-40 active:scale-[0.98]"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {injectedDrowsiness ? 'Drowsiness Test Active...' : 'Test Drowsiness Stage 2/3'}
        </button>
      </div>
    </div>
  );
};

export default AdasCameraFeed;
