import { useSyncExternalStore } from 'react';
import api, { errorText } from '../services/api';

export interface Citation { n: number; chunk_id: string; doc_id: string; title: string; section: string; type: string; provenance: string; snippet: string; similarity: number; bm25: number; used: boolean }
export interface Reply {
  answer: { summary: string; root_cause: string; actions: string[]; risk_alert: string };
  generator: { mode: 'llm' | 'template' | 'abstain'; provider?: string; model?: string; reason?: string };
  citations: Citation[];
  retrieval: { method: string; backend: string; top_k: number; searched: number; coverage: number; latency_ms: number };
  cached: boolean;
  vehicle: string | null;
}
export interface Turn { id: number; question: string; vehicle: string; reply?: Reply; error?: string }
interface State { open: boolean; thinking: boolean; turns: Turn[]; vehicle: string }

/** One conversation, shared by Guard Buddy's drawer and the Copilot page. Kept for this visit only. */
let state: State = { open: false, thinking: false, turns: [], vehicle: '' };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAssistant = () => useSyncExternalStore(subscribe, () => state);

export const openAssistant = (open: boolean) => set({ open });
export const aboutVehicle = (vehicle: string) => set({ vehicle });
export const clearChat = () => { if (!state.thinking) set({ turns: [] }); };

let next = 1;
export const ask = async (question: string, vehicle = state.vehicle) => {
  const q = question.trim();
  if (q.length < 3 || state.thinking) return;
  const id = next++;
  set({ thinking: true, turns: [...state.turns, { id, question: q, vehicle }].slice(-30) });
  const finish = (patch: Partial<Turn>) => set({ thinking: false, turns: state.turns.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  try {
    const { data } = await api.post<Reply>('/ai/copilot', { question: q, ...(vehicle ? { vehicleId: vehicle } : {}) }, { timeout: 80_000 });
    finish({ reply: data });
  } catch (e) { finish({ error: errorText(e) }); }
};
export const retry = (t: Turn) => { set({ turns: state.turns.filter((x) => x.id !== t.id) }); void ask(t.question, t.vehicle); };
