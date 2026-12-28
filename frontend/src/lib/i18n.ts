import { useSyncExternalStore } from 'react';

/** Languages of the interface. The driver's screen adds Kannada; anything it does not translate stays in English. */
export const LANGUAGES = [['en', 'English'], ['hi', 'हिन्दी'], ['pa', 'ਪੰਜਾਬੀ'], ['bn', 'বাংলা'], ['mr', 'मराठी'], ['ta', 'தமிழ்'], ['te', 'తెలుగు']] as const;
export type Lang = (typeof LANGUAGES)[number][0] | 'kn';
const COLUMNS: Lang[] = ['hi', 'pa', 'bn', 'mr', 'ta', 'te'];
const isLang = (l: unknown): l is Lang => l === 'kn' || LANGUAGES.some(([c]) => c === l);

const saved = localStorage.getItem('lang');
let lang: Lang = isLang(saved) ? saved : 'en';
let words = new Map<string, string>();
const listeners = new Set<() => void>();

/** One text file holds every language, one line per phrase, so that a translator needs no code. */
const load = async (l: Lang) => {
  const col = COLUMNS.indexOf(l);
  if (col < 0) return new Map<string, string>();
  const { default: raw } = await import('../i18n/phrases.txt?raw');
  return new Map(raw.split(/\r?\n/).filter((x) => x.includes(' | ') && x[0] !== '#').map((x) => { const p = x.split(' | '); return [p[0].trim(), p[col + 1]?.trim() || p[0].trim()]; }));
};
const fonts = (l: Lang) => ({ hi: () => import('@fontsource-variable/noto-sans-devanagari'), mr: () => import('@fontsource-variable/noto-sans-devanagari'), pa: () => import('@fontsource-variable/noto-sans-gurmukhi'), bn: () => import('@fontsource-variable/noto-sans-bengali'), ta: () => import('@fontsource-variable/noto-sans-tamil'), te: () => import('@fontsource-variable/noto-sans-telugu') } as Partial<Record<Lang, () => Promise<unknown>>>)[l]?.();

export const setLang = async (l: string) => {
  if (!isLang(l)) return;
  try { [words] = await Promise.all([load(l), fonts(l)]); } catch { if (l !== 'en') return; } // offline: stay as we are
  lang = l;
  localStorage.setItem('lang', l);
  document.documentElement.lang = l;
  listeners.forEach((f) => f());
};
/** Before the first paint, so that nothing flashes in English. */
export const startLang = () => (lang === 'en' ? Promise.resolve() : setLang(lang));

export const getLang = () => lang;
export const useLang = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, getLang);
/** Local date words, but digits everyone in the office can read. */
export const locale = () => `${lang}-IN-u-nu-latn`;

/** Phrases without a translation yet. The language test reads this. */
const missing = new Set<string>();
Object.assign(window, { __untranslated: missing });

/** t('Assigned to {name}', { name }) */
export const t = (text: string, values?: Record<string, string | number>): string => {
  const found = words.get(text);
  if (found === undefined && words.size && /[a-z]{2}/.test(text)) missing.add(text);
  const out = found ?? text;
  return values ? out.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? '')) : out;
};
