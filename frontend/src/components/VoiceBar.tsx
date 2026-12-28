import { Mic, Volume2, VolumeX } from 'lucide-react';
import { ask, earLang, setVoiceLang, useAssistant } from '../lib/assistant';
import { t } from '../lib/i18n';
import { canListen, canSpeak, listen, setMuted, useSpeech, voiceFor } from '../lib/speech';

const CHOICES = [['auto', 'Auto'], ['hi', 'हिन्दी'], ['en', 'English']] as const;

/** Which language Buddy speaks, and whether it speaks at all. */
export const VoiceBar = () => {
  const { voice } = useAssistant();
  const { muted } = useSpeech();
  const wanted = earLang();
  return (
    <div className="flex items-center gap-1.5">
      <div role="group" aria-label={t("Buddy's language")} className="flex rounded-lg bg-sand p-0.5">
        {CHOICES.map(([id, name]) => <button key={id} type="button" aria-pressed={voice === id} title={id === 'auto' ? t('Answers in the language you ask in') : name} onClick={() => setVoiceLang(id)} className={`rounded-md px-2 py-1 text-xs font-medium ${voice === id ? 'bg-surface text-ink shadow-card' : 'text-ink-2 hover:text-ink'}`}>{id === 'auto' ? t(name) : name}</button>)}
      </div>
      {canSpeak && <button type="button" aria-pressed={!muted} aria-label={t(muted ? 'Turn voice on' : 'Turn voice off')} title={!voiceFor(wanted) ? t('This device has no voice for this language') : t(muted ? 'Turn voice on' : 'Turn voice off')} onClick={() => setMuted(!muted)} className={`rounded-lg p-2 ${muted ? 'text-muted' : 'bg-good/12 text-good'} hover:bg-sand`}>{muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}</button>}
    </div>
  );
};

export const MicButton = ({ className = '' }: { className?: string }) => {
  const { listening } = useSpeech();
  const { thinking } = useAssistant();
  if (!canListen) return null;
  return <button type="button" disabled={thinking} aria-pressed={listening} aria-label={t(listening ? 'Stop listening' : 'Speak your question')} title={t(listening ? 'Stop listening' : 'Speak your question')} onClick={() => listen(earLang(), (text) => void ask(text))} className={`grid shrink-0 place-items-center transition-colors disabled:opacity-40 ${listening ? 'animate-pulse bg-c1 text-on-accent' : 'bg-sand text-ink-2 hover:text-ink'} ${className}`}><Mic className="size-5" /></button>;
};
/** What the microphone hears, or why it could not. */
export const Heard = () => {
  const { listening, heard, error } = useSpeech();
  return listening || error ? <p role="status" className={`px-4 py-2 text-sm ${error && !listening ? 'text-bad' : 'text-ink-2'}`}>{listening ? heard || t('Listening') : t(error)}</p> : null;
};
