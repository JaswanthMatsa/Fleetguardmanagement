import { Languages } from 'lucide-react';
import { LANGUAGES, setLang, t, useLang } from '../lib/i18n';

/** Each language is written in its own script, so that it can be found without knowing the current one. */
export const LanguageSwitch = ({ className = '' }: { className?: string }) => {
  const lang = useLang();
  return (
    <label className={`flex items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm ${className}`}>
      <Languages className="size-4 shrink-0 text-muted" aria-hidden="true" /><span className="sr-only">{t('Language')}</span>
      <select value={LANGUAGES.some(([c]) => c === lang) ? lang : 'en'} onChange={(e) => { localStorage.removeItem('voiceLang'); void setLang(e.target.value); }} className="h-10 min-w-0 flex-1 bg-transparent">{LANGUAGES.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}</select>
    </label>
  );
};
