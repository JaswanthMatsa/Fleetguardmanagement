import { useEffect, useState } from 'react';

export const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['mr', 'मराठी'], ['pa', 'ਪੰਜਾਬੀ'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ']] as const;
type Lang = (typeof LANGS)[number][0];
interface Phrases { good: string; rest: string; stop: string; stopped: string; none: string; say: [string, string] }

/** On-screen words, then what is spoken for a warning and for an alarm. */
export const PHRASES: Record<Lang, Phrases> = {
  en: { good: 'Good', rest: 'Take a break', stop: 'Pull over', stopped: 'Stopped', none: 'No trip', say: ['You look tired. Please take a break.', 'Danger. Pull over safely now.'] },
  hi: { good: 'ठीक है', rest: 'आराम करें', stop: 'गाड़ी रोकें', stopped: 'रुके हुए', none: 'कोई यात्रा नहीं', say: ['आप थके हुए लग रहे हैं। कृपया थोड़ा आराम करें।', 'खतरा! गाड़ी तुरंत सुरक्षित जगह पर रोकें।'] },
  mr: { good: 'ठीक आहे', rest: 'विश्रांती घ्या', stop: 'गाडी थांबवा', stopped: 'थांबलेले', none: 'प्रवास नाही', say: ['तुम्ही थकलेले दिसत आहात. कृपया थोडी विश्रांती घ्या.', 'धोका! गाडी लगेच सुरक्षित ठिकाणी थांबवा.'] },
  pa: { good: 'ਠੀਕ ਹੈ', rest: 'ਆਰਾਮ ਕਰੋ', stop: 'ਗੱਡੀ ਰੋਕੋ', stopped: 'ਰੁਕੇ ਹੋਏ', none: 'ਕੋਈ ਸਫ਼ਰ ਨਹੀਂ', say: ['ਤੁਸੀਂ ਥੱਕੇ ਹੋਏ ਲੱਗਦੇ ਹੋ। ਕਿਰਪਾ ਕਰਕੇ ਥੋੜ੍ਹਾ ਆਰਾਮ ਕਰੋ।', 'ਖ਼ਤਰਾ! ਗੱਡੀ ਤੁਰੰਤ ਸੁਰੱਖਿਅਤ ਥਾਂ ਤੇ ਰੋਕੋ।'] },
  te: { good: 'బాగుంది', rest: 'విశ్రాంతి తీసుకోండి', stop: 'బండి ఆపండి', stopped: 'ఆగి ఉంది', none: 'ప్రయాణం లేదు', say: ['మీరు అలసిపోయినట్లు ఉన్నారు. దయచేసి కాస్త విశ్రాంతి తీసుకోండి.', 'ప్రమాదం! వెంటనే బండిని సురక్షితమైన చోట ఆపండి.'] },
  ta: { good: 'நன்று', rest: 'ஓய்வெடுங்கள்', stop: 'வண்டியை நிறுத்துங்கள்', stopped: 'நிற்கிறது', none: 'பயணம் இல்லை', say: ['நீங்கள் சோர்வாக இருக்கிறீர்கள். தயவுசெய்து சிறிது ஓய்வெடுங்கள்.', 'ஆபத்து! உடனே வண்டியை பாதுகாப்பான இடத்தில் நிறுத்துங்கள்.'] },
  kn: { good: 'ಚೆನ್ನಾಗಿದೆ', rest: 'ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ', stop: 'ಗಾಡಿ ನಿಲ್ಲಿಸಿ', stopped: 'ನಿಂತಿದೆ', none: 'ಪ್ರಯಾಣವಿಲ್ಲ', say: ['ನೀವು ದಣಿದಂತೆ ಕಾಣುತ್ತಿದ್ದೀರಿ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ.', 'ಅಪಾಯ! ತಕ್ಷಣ ಗಾಡಿಯನ್ನು ಸುರಕ್ಷಿತ ಜಾಗದಲ್ಲಿ ನಿಲ್ಲಿಸಿ.'] }
};

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
const voiceFor = (lang: string) => synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));

export const getLang = (): Lang => { const l = localStorage.getItem('lang') as Lang; return l in PHRASES ? l : 'en'; };
export const saveLang = (l: string) => localStorage.setItem('lang', l);
export const speaking = () => !!synth?.speaking;

/** Uses the device's own voice. Stays silent if it has none for the language; the beep still sounds. */
export const say = (lang: Lang, level: number) => {
  const voice = voiceFor(lang);
  if (!synth || !voice || level < 1) return;
  const u = new SpeechSynthesisUtterance(PHRASES[lang].say[level - 1]);
  u.voice = voice;
  u.lang = voice.lang;
  synth.cancel();
  synth.speak(u);
};

/** Browsers load their voices late, so this updates once they arrive. */
export const useCanSpeak = (lang: string) => {
  const [, refresh] = useState(0);
  useEffect(() => {
    const on = () => refresh((n) => n + 1);
    synth?.addEventListener?.('voiceschanged', on);
    return () => synth?.removeEventListener?.('voiceschanged', on);
  }, []);
  return !!voiceFor(lang);
};
