import { locale, t } from './i18n';
import { INDIAN_CITIES } from '../data/indian-cities';

/** "Rajesh Kumar (Senior Pilot)" → "Rajesh Kumar" */
export const short = (s?: string | null) => (s || '').replace(/\s*\(.*?\)\s*$/, '');

/** "Hyderabad Cyberabad Multi-Cargo Park (TS)" → "Hyderabad", falling back to the shortened original. */
export const place = (hub?: string | null) => INDIAN_CITIES.find((c) => c.hubName === hub)?.name ?? INDIAN_CITIES.find((c) => hub?.includes(c.name))?.name ?? short(hub);

const LABELS: Record<string, string> = {
  IN_PROGRESS: 'On the road', ON_TRIP: 'On trip', OFF_DUTY: 'Off duty', RUNNING: 'Driving', IDLE: 'Idle',
  CRITICAL_STRAIN: 'Critical', OPTIMAL: 'Good', MODERATE: 'Fair', LOW: 'Low',
  DRIVER_DROWSINESS: 'Drowsiness', MICRO_SLEEP: 'Micro-sleep', FLEET_MANAGER: 'Manager', MEMBER: 'Member', GUEST: 'Guest', MAINTENANCE_MANAGER: 'Maintenance',
  ACKNOWLEDGED: 'Seen', NO_RESPONSE: 'No answer', READY: 'Ready', TIRED: 'Tired', REDO: 'Redo', ZONE_ENTRY: 'Entered zone', OFF_ROUTE: 'Off route'
};
export const label = (s?: string) =>
  s ? t(LABELS[s] ?? (s.charAt(0) + s.slice(1).toLowerCase()).replace(/_/g, ' ')) : '—';

export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export const duration = (sec: number) => (sec >= 60 ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s` : `${Math.round(sec)}s`);

export const plural = (n: number, word: string) => t(n === 1 ? `{n} ${word}` : `{n} ${word}s`, { n });

export type Tone = 'good' | 'warn' | 'bad' | 'info' | 'mute';
export const TONES: Record<string, Tone> = {
  OPTIMAL: 'good', MODERATE: 'warn', LOW: 'bad', CRITICAL_STRAIN: 'bad',
  RUNNING: 'good', PAUSED: 'warn', COMPLETED: 'mute', IDLE: 'mute', IN_PROGRESS: 'good',
  ACTIVE: 'good', MAINTENANCE: 'warn', STOPPED: 'bad', INACTIVE: 'mute',
  ON_TRIP: 'good', AVAILABLE: 'info', OPEN: 'bad', ACKNOWLEDGED: 'info', RESOLVED: 'good', ARCHIVED: 'mute',
  READY: 'good', TIRED: 'bad', REDO: 'warn',
  CRITICAL: 'bad', WARNING: 'warn', INFO: 'info'
};
/** Risk uses LOW for "good", unlike headroom. */
export const riskTone = (l?: string): Tone => (l === 'LOW' ? 'good' : l === 'MODERATE' ? 'warn' : l ? 'bad' : 'mute');

export const riskLabel = (l?: string) => (l === 'MODERATE' ? t('Medium') : label(l));
