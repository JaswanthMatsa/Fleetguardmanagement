import { useSyncExternalStore } from 'react';

/**
 * Buddy's voice and ears, from the browser itself, so they cost nothing. Speaking stays on the device or uses the
 * browser's own service. Listening in Chrome sends the sound to Google, so it only starts when the button is pressed.
 */
export type SpeechLang = 'hi' | 'en';
const TAGS = { hi: 'hi-IN', en: 'en-IN' } as const;
interface State { muted: boolean; speaking: boolean; listening: boolean; heard: string; error: string; voices: number }
let state: State = { muted: localStorage.getItem('buddyMuted') === '1', speaking: false, listening: false, heard: '', error: '', voices: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };
export const useSpeech = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);

const synth = window.speechSynthesis as SpeechSynthesis | undefined;
const voices = () => synth?.getVoices() ?? [];
synth?.addEventListener?.('voiceschanged', () => set({ voices: voices().length })); // browsers load voices late
export const canSpeak = !!synth;
const tag = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
/** Indian voice first, then any voice of the language. */
export const voiceFor = (lang: SpeechLang) => voices().find((v) => tag(v) === TAGS[lang].toLowerCase()) ?? voices().find((v) => tag(v).startsWith(lang));

/** What to say aloud: no source numbers, and plates and units the way a person says them. */
export const speakable = (text: string, lang: SpeechLang) =>
  text.replace(/\s*\[\d+\]/g, '').replace(/\b([A-Z]{2})-(\d{2})-([A-Z]{1,3})-(\d{4})\b/g, (_, a, b, c, d) => `${[...a].join(' ')} ${b} ${[...c].join(' ')} ${[...d].join(' ')}`)
    .replace(/km\/h/g, lang === 'hi' ? 'किलोमीटर प्रति घंटा' : 'kilometres per hour').replace(/°C/g, lang === 'hi' ? 'डिग्री' : 'degrees').replace(/%/g, lang === 'hi' ? ' प्रतिशत' : ' percent').replace(/\s+/g, ' ').trim();

let run = 0;
export const hush = () => { run++; synth?.cancel(); if (state.speaking) set({ speaking: false }); };
/** Sentence by sentence, because some browsers cut off long speech after about 15 seconds. */
export const speak = (text: string, lang: SpeechLang) => {
  hush();
  if (!synth || state.muted) return;
  const mine = run;
  const parts = speakable(text, lang).match(/[^.!?।]+[.!?।]*(?:\d+[^.!?।]*[.!?।]*)*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  const next = (i: number) => {
    if (mine !== run) return;
    if (i >= parts.length) { set({ speaking: false }); return; }
    const u = new SpeechSynthesisUtterance(parts[i]);
    const v = voiceFor(lang);
    if (v) u.voice = v;
    u.lang = v?.lang ?? TAGS[lang];
    u.rate = lang === 'hi' ? 0.95 : 1;
    u.onend = () => next(i + 1);
    u.onerror = () => { if (mine === run) set({ speaking: false }); };
    synth.speak(u);
  };
  set({ speaking: true });
  next(0);
};
export const setMuted = (muted: boolean) => { localStorage.setItem('buddyMuted', muted ? '1' : '0'); if (muted) hush(); set({ muted }); };

interface Recognition { lang: string; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const Ear = ((w) => w.SpeechRecognition ?? w.webkitSpeechRecognition)(window as unknown as Record<string, (new () => Recognition) | undefined>);
export const canListen = !!Ear;
let ear: Recognition | null = null;
export const listen = (lang: SpeechLang, done: (text: string) => void) => {
  if (!Ear || state.listening) { ear?.stop(); return; }
  hush();
  const e = (ear = new Ear());
  e.lang = TAGS[lang];
  e.interimResults = true;
  let final = '';
  e.onresult = ({ results }) => { const all = Array.from(results); set({ heard: all.map((r) => r[0].transcript).join('') }); final = all.filter((r) => r.isFinal).map((r) => r[0].transcript).join(' '); };
  e.onerror = (x) => set({ error: x.error === 'not-allowed' || x.error === 'service-not-allowed' ? 'The microphone is blocked. Allow it in the browser.' : x.error === 'no-speech' ? 'I heard nothing. Try again.' : x.error === 'aborted' ? '' : 'Listening did not work. Please type instead.' });
  e.onend = () => { ear = null; set({ listening: false, heard: '' }); if (final.trim()) done(final.trim()); };
  set({ listening: true, heard: '', error: '' });
  try { e.start(); } catch { ear = null; set({ listening: false }); }
};
export const stopListening = () => ear?.abort();
