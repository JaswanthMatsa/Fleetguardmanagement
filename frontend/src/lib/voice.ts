import { useEffect, useState } from 'react';

export const LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['mr', 'मराठी'], ['pa', 'ਪੰਜਾਬੀ'], ['te', 'తెలుగు'], ['ta', 'தமிழ்'], ['kn', 'ಕನ್ನಡ']] as const;
type Lang = (typeof LANGS)[number][0];
interface Phrases { good: string; rest: string; stop: string; stopped: string; none: string; awake: string; tap: string; check: string; how: string; READY: string; TIRED: string; REDO: string; ask: string; say: [string, string] }

/** On-screen words, then what is spoken for a warning and for an alarm. */
export const PHRASES: Record<Lang, Phrases> = {
  en: { good: 'Good', rest: 'Take a break', stop: 'Pull over', stopped: 'Stopped', none: 'No trip', awake: 'Are you awake?', tap: 'Tap anywhere', check: 'Fit check', how: 'Tap when the screen turns yellow', READY: 'Ready to drive', TIRED: 'Rest before driving', REDO: 'Try again', ask: 'Are you awake? Tap the screen.', say: ['You look tired. Please take a break.', 'Danger. Pull over safely now.'] },
  hi: { good: 'ठीक है', rest: 'आराम करें', stop: 'गाड़ी रोकें', stopped: 'रुके हुए', none: 'कोई यात्रा नहीं', awake: 'क्या आप जाग रहे हैं?', tap: 'कहीं भी छुएँ', check: 'फिटनेस जाँच', how: 'स्क्रीन पीली होते ही छुएँ', READY: 'गाड़ी चलाने के लिए तैयार', TIRED: 'पहले आराम करें', REDO: 'फिर से करें', ask: 'क्या आप जाग रहे हैं? स्क्रीन को छुएँ।', say: ['आप थके हुए लग रहे हैं। कृपया थोड़ा आराम करें।', 'खतरा! गाड़ी तुरंत सुरक्षित जगह पर रोकें।'] },
  bn: { good: 'ঠিক আছে', rest: 'বিশ্রাম নিন', stop: 'গাড়ি থামান', stopped: 'থেমে আছে', none: 'কোনো যাত্রা নেই', awake: 'আপনি কি জেগে আছেন?', tap: 'যেকোনো জায়গায় ছুঁন', check: 'ফিটনেস পরীক্ষা', how: 'স্ক্রিন হলুদ হলেই ছুঁন', READY: 'গাড়ি চালাতে প্রস্তুত', TIRED: 'আগে বিশ্রাম নিন', REDO: 'আবার করুন', ask: 'আপনি কি জেগে আছেন? স্ক্রিন ছুঁন।', say: ['আপনাকে ক্লান্ত দেখাচ্ছে। দয়া করে একটু বিশ্রাম নিন।', 'বিপদ! এখনই নিরাপদ জায়গায় গাড়ি থামান।'] },
  mr: { good: 'ठीक आहे', rest: 'विश्रांती घ्या', stop: 'गाडी थांबवा', stopped: 'थांबलेले', none: 'प्रवास नाही', awake: 'तुम्ही जागे आहात का?', tap: 'कुठेही स्पर्श करा', check: 'फिटनेस तपासणी', how: 'स्क्रीन पिवळी होताच स्पर्श करा', READY: 'गाडी चालवण्यास तयार', TIRED: 'आधी विश्रांती घ्या', REDO: 'पुन्हा करा', ask: 'तुम्ही जागे आहात का? स्क्रीनला स्पर्श करा.', say: ['तुम्ही थकलेले दिसत आहात. कृपया थोडी विश्रांती घ्या.', 'धोका! गाडी लगेच सुरक्षित ठिकाणी थांबवा.'] },
  pa: { good: 'ਠੀਕ ਹੈ', rest: 'ਆਰਾਮ ਕਰੋ', stop: 'ਗੱਡੀ ਰੋਕੋ', stopped: 'ਰੁਕੇ ਹੋਏ', none: 'ਕੋਈ ਸਫ਼ਰ ਨਹੀਂ', awake: 'ਕੀ ਤੁਸੀਂ ਜਾਗ ਰਹੇ ਹੋ?', tap: 'ਕਿਤੇ ਵੀ ਛੂਹੋ', check: 'ਫਿਟਨੈਸ ਜਾਂਚ', how: 'ਸਕ੍ਰੀਨ ਪੀਲੀ ਹੁੰਦੇ ਹੀ ਛੂਹੋ', READY: 'ਗੱਡੀ ਚਲਾਉਣ ਲਈ ਤਿਆਰ', TIRED: 'ਪਹਿਲਾਂ ਆਰਾਮ ਕਰੋ', REDO: 'ਦੁਬਾਰਾ ਕਰੋ', ask: 'ਕੀ ਤੁਸੀਂ ਜਾਗ ਰਹੇ ਹੋ? ਸਕ੍ਰੀਨ ਨੂੰ ਛੂਹੋ।', say: ['ਤੁਸੀਂ ਥੱਕੇ ਹੋਏ ਲੱਗਦੇ ਹੋ। ਕਿਰਪਾ ਕਰਕੇ ਥੋੜ੍ਹਾ ਆਰਾਮ ਕਰੋ।', 'ਖ਼ਤਰਾ! ਗੱਡੀ ਤੁਰੰਤ ਸੁਰੱਖਿਅਤ ਥਾਂ ਤੇ ਰੋਕੋ।'] },
  te: { good: 'బాగుంది', rest: 'విశ్రాంతి తీసుకోండి', stop: 'బండి ఆపండి', stopped: 'ఆగి ఉంది', none: 'ప్రయాణం లేదు', awake: 'మీరు మేల్కొని ఉన్నారా?', tap: 'ఎక్కడైనా తాకండి', check: 'ఫిట్‌నెస్ పరీక్ష', how: 'స్క్రీన్ పసుపు రంగులోకి మారగానే తాకండి', READY: 'నడపడానికి సిద్ధం', TIRED: 'ముందు విశ్రాంతి తీసుకోండి', REDO: 'మళ్ళీ చేయండి', ask: 'మీరు మేల్కొని ఉన్నారా? స్క్రీన్‌ను తాకండి.', say: ['మీరు అలసిపోయినట్లు ఉన్నారు. దయచేసి కాస్త విశ్రాంతి తీసుకోండి.', 'ప్రమాదం! వెంటనే బండిని సురక్షితమైన చోట ఆపండి.'] },
  ta: { good: 'நன்று', rest: 'ஓய்வெடுங்கள்', stop: 'வண்டியை நிறுத்துங்கள்', stopped: 'நிற்கிறது', none: 'பயணம் இல்லை', awake: 'விழித்திருக்கிறீர்களா?', tap: 'எங்கும் தொடுங்கள்', check: 'உடல்தகுதி சோதனை', how: 'திரை மஞ்சளானதும் தொடுங்கள்', READY: 'ஓட்டத் தயார்', TIRED: 'முதலில் ஓய்வெடுங்கள்', REDO: 'மீண்டும் செய்யுங்கள்', ask: 'விழித்திருக்கிறீர்களா? திரையைத் தொடுங்கள்.', say: ['நீங்கள் சோர்வாக இருக்கிறீர்கள். தயவுசெய்து சிறிது ஓய்வெடுங்கள்.', 'ஆபத்து! உடனே வண்டியை பாதுகாப்பான இடத்தில் நிறுத்துங்கள்.'] },
  kn: { good: 'ಚೆನ್ನಾಗಿದೆ', rest: 'ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ', stop: 'ಗಾಡಿ ನಿಲ್ಲಿಸಿ', stopped: 'ನಿಂತಿದೆ', none: 'ಪ್ರಯಾಣವಿಲ್ಲ', awake: 'ನೀವು ಎಚ್ಚರವಾಗಿದ್ದೀರಾ?', tap: 'ಎಲ್ಲಿಯಾದರೂ ಸ್ಪರ್ಶಿಸಿ', check: 'ಫಿಟ್‌ನೆಸ್ ಪರೀಕ್ಷೆ', how: 'ಪರದೆ ಹಳದಿಯಾದ ತಕ್ಷಣ ಸ್ಪರ್ಶಿಸಿ', READY: 'ಚಾಲನೆಗೆ ಸಿದ್ಧ', TIRED: 'ಮೊದಲು ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ', REDO: 'ಮತ್ತೆ ಮಾಡಿ', ask: 'ನೀವು ಎಚ್ಚರವಾಗಿದ್ದೀರಾ? ಪರದೆಯನ್ನು ಸ್ಪರ್ಶಿಸಿ.', say: ['ನೀವು ದಣಿದಂತೆ ಕಾಣುತ್ತಿದ್ದೀರಿ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ.', 'ಅಪಾಯ! ತಕ್ಷಣ ಗಾಡಿಯನ್ನು ಸುರಕ್ಷಿತ ಜಾಗದಲ್ಲಿ ನಿಲ್ಲಿಸಿ.'] }
};

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
const voiceFor = (lang: string) => synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));

/** Language of spoken alerts. It follows the interface until another one is picked, and picking one never disturbs a running trip or demo. */
export const getLang = (): Lang => { const l = (localStorage.getItem('voiceLang') ?? localStorage.getItem('lang')) as Lang; return l in PHRASES ? l : 'en'; };
export const saveLang = (l: string) => localStorage.setItem('voiceLang', l);
export const speaking = () => !!synth?.speaking;

/** Uses the device's own voice. Stays silent if it has none for the language; the beep still sounds. */
export const say = (lang: Lang, level: number) => { if (level > 0) speak(lang, PHRASES[lang].say[level - 1]); };
export const speak = (lang: Lang, words: string) => {
  const voice = voiceFor(lang);
  if (!synth || !voice) return;
  const u = new SpeechSynthesisUtterance(words);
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
