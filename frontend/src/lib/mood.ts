import { useAssistant } from './assistant';
import { useLive, type Safety, type Telemetry } from './live';
import type { Mood } from '../three/buddy';

/** One word for how a vehicle is doing right now. */
export const toneOf = (t: Telemetry, s?: Safety): 'good' | 'warn' | 'bad' | 'mute' => {
  if (t.status !== 'RUNNING') return 'mute';
  const h = s?.cognitiveHeadroom;
  if (!h) return 'mute';
  if (h.headroomLevel === 'CRITICAL_STRAIN' || h.recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY' || s.mlRisk.riskLevel === 'CRITICAL') return 'bad';
  if (s.blinks?.state === 'slow' || h.headroomLevel === 'LOW' || h.recommendedIntervention !== 'NONE' || s.mlRisk.riskLevel === 'HIGH') return 'warn';
  return 'good';
};

export const useFleetMood = () => {
  const { connected, telemetry, safety } = useLive();
  const { thinking } = useAssistant();
  const fleet = Object.values(telemetry).map((t) => ({ t, tone: toneOf(t, safety[t.vehicleId]) }));
  const bad = fleet.filter((f) => f.tone === 'bad'), warn = fleet.filter((f) => f.tone === 'warn'), driving = fleet.filter((f) => f.tone !== 'mute');
  const mood: Mood = thinking ? 'think' : !connected ? 'away' : bad.length ? 'alert' : warn.length ? 'watch' : 'calm';
  return { mood, bad: bad.map((f) => f.t), warn: warn.map((f) => f.t), driving: driving.length, total: fleet.length, connected };
};
