import { useSyncExternalStore } from 'react';
import api, { errorText } from '../services/api';
import { getLang } from './i18n';
import { hush, speak, type SpeechLang } from './speech';
import { SKY_NAME, skyNow, weatherNow } from './weather';
import { startTour, tourActive } from './tour';

export interface Citation { n: number; chunk_id: string; doc_id: string; title: string; section: string; type: string; provenance: string; snippet: string; similarity: number; bm25: number; used: boolean }
export interface Reply {
  lang: SpeechLang;
  answer: { summary: string; root_cause: string; actions: string[]; risk_alert: string };
  generator: { mode: 'live' | 'llm' | 'template' | 'abstain'; provider?: string; model?: string; reason?: string };
  citations: Citation[];
  retrieval: { method: string; backend: string; top_k: number; searched: number; coverage: number; latency_ms: number };
  cached: boolean;
  vehicle: string | null;
}
export interface Turn { id: number; question: string; vehicle: string; reply?: Reply; error?: string }
interface State { open: boolean; thinking: boolean; turns: Turn[]; vehicle: string; voice: SpeechLang | 'auto' }

/** One conversation, shared by Guard Buddy's drawer and the Copilot page. Kept for this visit only. */
let state: State = { open: false, thinking: false, turns: [], vehicle: '', voice: (['hi', 'en'].includes(localStorage.getItem('buddyLang') ?? '') ? localStorage.getItem('buddyLang') : 'auto') as State['voice'] };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAssistant = () => useSyncExternalStore(subscribe, () => state);

export const openAssistant = (open: boolean) => { if (!open) hush(); set({ open }); };
/** Buddy answers in the language of the question, unless one is chosen. */
export const setVoiceLang = (voice: State['voice']) => { localStorage.setItem('buddyLang', voice); set({ voice }); };
/** The language to listen in and to start with: the chosen one, or the interface's. */
export const earLang = (): SpeechLang => (state.voice !== 'auto' ? state.voice : getLang() === 'en' ? 'en' : 'hi');
/** The answer as Buddy says it: the danger first, then the facts, then the first two steps. */
export const sayReply = (r: Reply) => speak([r.answer.risk_alert, r.answer.summary, ...r.answer.actions.slice(0, 2)].filter(Boolean).map((x) => x.trim().replace(/(\s*\[\d+\])+$/, '').replace(/([^.!?।])$/, r.lang === 'hi' ? '$1।' : '$1.')).join(' '), r.lang);
export const aboutVehicle = (vehicle: string) => set({ vehicle });
export const clearChat = () => { if (!state.thinking) set({ turns: [] }); };

let next = 1;
/** A page can answer what it alone knows, such as the trip on screen. It gives null for everything else. */
type Helper = (q: string, say: typeof template) => Reply | null;
let helper: Helper | null = null;
export const setHelper = (h: Helper | null) => { helper = h; };
/**
 * Weather questions are answered here, from the reading we already hold.
 *
 * No model is called, so this costs nothing and works offline. It says plainly which numbers are
 * observed and which belong to the simulation, because the two must never be read as the same
 * thing. Anything that is not a weather question goes to the usual assistant untouched.
 */
const TOUR_WORDS = /\b(tour|show me around|walk me through|guide me|how do i use (this|the app)|what can you do)\b|दौरा|घुमा|सैर/i;
const tourReply = (q: string): Reply | null => {
  if (!TOUR_WORDS.test(q)) return null;
  startTour();
  if (tourActive()) {
    openAssistant(false); // he needs the screen to show you around
    return template('Come with me. I will walk you through the app, one place at a time.', 'A short tour of what each part is for.', []);
  }
  return template('I cannot show you around from here. Open the app on a wider screen and ask me again.', 'The menu is hidden at this size, so there is nothing for me to point at.', []);
};

const WEATHER_WORDS = /\b(weather|rain|raining|snow|fog|foggy|storm|wind|windy|sunny|temperature|hot|cold|forecast|sky|outside)\b/i;
const weatherReply = (q: string): Reply | null => {
  const w = weatherNow();
  if (!WEATHER_WORDS.test(q)) return null;
  const now = skyNow(w);
  if (!now) {
    return template('Weather mode is off, so I am not watching the sky. You can turn it on in Settings.', 'The simulated fleet is running on its own conditions.', []);
  }
  const r = w.reading;
  const name = SKY_NAME[now.sky].toLowerCase();
  const real = w.mode === 'live' && r;
  const where = real ? `observed at ${r.place}` : 'chosen for this demonstration';
  const bits: string[] = [];
  if (real && r.temperature !== null) bits.push(`${Math.round(r.temperature)}\u00b0C`);
  if (real && r.wind !== null) bits.push(`wind ${Math.round(r.wind)} km/h`);
  if (real && r.visibility !== null) bits.push(`visibility ${Math.round(r.visibility / 1000)} km`);
  const head = `It is ${name} (${where})${bits.length ? `, ${bits.join(', ')}` : ''}.`;
  const effect: Record<string, string> = {
    rain: 'I have set the simulated route to wet conditions. The forecast still depends on the camera, so watch for it going quiet if the lens is blocked.',
    storm: 'The simulated route is wet and gusty. Critical warnings always come through, whatever the weather is doing.',
    fog: 'Visibility is low. Camera predictions become less reliable in fog, and Guard Buddy will say nothing rather than guess.',
    snow: 'The simulated road has less grip. Allow longer stopping distances in the scenario.',
    wind: 'Strong wind is affecting the simulated steering trace.',
    heat: 'Heat is raising the simulated cabin load.',
    night: 'Night conditions are in effect on the simulated route.',
    sunny: 'Clear skies. The virtual fleet is ready.',
    cloudy: 'Overcast and steady. Nothing in the simulated route needs attention.',
    sunrise: 'Early light. The simulated fleet is starting its day.',
    sunset: 'Evening light on the simulated route.',
    'after-rain': 'The rain has passed and the simulated road is drying.'
  };
  return template(head, effect[now.sky] ?? '', [
    'These are the conditions the simulation is using, not a measurement of any real vehicle.'
  ]);
};
const template = (summary: string, cause: string, actions: string[]): Reply => ({
  lang: earLang(),
  answer: { summary, root_cause: cause, actions, risk_alert: '' },
  generator: { mode: 'template' },
  citations: [],
  retrieval: { method: 'none', backend: 'local', top_k: 0, searched: 0, coverage: 0, latency_ms: 0 },
  cached: false,
  vehicle: null
});

export const ask = async (question: string, vehicle = state.vehicle) => {
  const q = question.trim();
  if (q.length < 3 || state.thinking) return;
  hush();
  const id = next++;
  set({ thinking: true, turns: [...state.turns, { id, question: q, vehicle }].slice(-30) });
  const finish = (patch: Partial<Turn>) => set({ thinking: false, turns: state.turns.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  const local = tourReply(q) ?? helper?.(q, template) ?? weatherReply(q);
  if (local) { finish({ reply: local }); sayReply(local); return; }
  try {
    const { data } = await api.post<Reply>('/ai/copilot', { question: q, ...(state.voice !== 'auto' ? { lang: state.voice } : {}), ...(vehicle ? { vehicleId: vehicle } : {}) }, { timeout: 80_000 });
    finish({ reply: data });
    sayReply(data);
  } catch (e) { finish({ error: errorText(e) }); }
};
export const retry = (t: Turn) => { set({ turns: state.turns.filter((x) => x.id !== t.id) }); void ask(t.question, t.vehicle); };
