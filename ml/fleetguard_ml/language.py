"""Hindi, English and Hinglish: which one a question is in, and the English words that find its answer."""
import re

# Romanised and Devanagari words, by the English words they stand for. "" marks everyday words that carry no topic.
_WORDS = """
: hai hain ho tha thi the hoga hogi raha rahi rahe ka ki ke ko se mein me main par pe aur ya kya kyun kyu kyon kaise kaisa kaisi kab kahan kaun kitna kitni kitne nahi nahin na mat to toh bhi hi ye yeh wo woh is us iska uska isko usko mera meri mere apna apni hum aap tum tumhara koi kuch sab sabse bahut thoda jab tab agar lekin phir ab abhi kar karna karo kare karein karta karti karte kiya kijiye chahiye sakta sakte sakti jata jati jaate gaya gayi gaye jaye lagta lag laga lage batao bataiye bata dikhao wala wali wale liye saath dena do de lena hua hui hue rehna rehta
: है हैं हो था थी थे होगा होगी रहा रही रहे का की के को से में मैं पर और या क्या क्यों कैसे कैसा कैसी कब कहाँ कहां कौन कितना कितनी कितने नहीं न मत तो भी ही यह ये वह वो इस उस इसका उसका इसको मेरा मेरी मेरे अपना अपनी हम आप तुम कोई कुछ सब सबसे बहुत थोड़ा जब तब अगर लेकिन फिर अब अभी कर करना करो करें करे करूं करूँ करता करती करते किया कीजिए चाहिए सकता सकते सकती जाता जाती जाते गया गई गए जाए लगता लगे बताओ बताइए बताएं दिखाओ वाला वाली वाले लिए साथ देना लेना हुआ हुई हुए रहता रहती
truck vehicle: gaadi gadi gaari gadiyan truck गाड़ी गाड़ियां गाड़ियाँ गाड़ियों गाडी ट्रक वाहन वाहनों
driver: driver chalak ड्राइवर ड्राइवरों चालक चालकों
brake: brake brakes break ब्रेक
air pressure: hawa dabav pressure हवा दबाव प्रेशर
leak losing: leak risav leakage लीक रिसाव
compressor: compressor कंप्रेसर कम्प्रेसर
warning light: warning light batti चेतावनी लाइट बत्ती वार्निंग
engine: engine injan इंजन
overheating hot temperature: garam garmi heat overheat taapman tapman temperature गरम गर्म गर्मी तापमान ओवरहीट
coolant: coolant paani pani कूलेंट पानी
radiator: radiator रेडिएटर
battery: battery batri बैटरी
voltage: voltage वोल्टेज
start starting: start chalu स्टार्ट चालू शुरू
morning: subah सुबह
tyre: tyre tire tayar टायर टायरों पहिया पहिये
burst blowout: phat phata phatna phatne burst puncture फट फटना फटने फटा पंचर
nut: nut nuts नट
fuel: diesel tel fuel indhan ईंधन डीजल डीज़ल तेल
consumption rise: kharch khapat mileage average zyada jyada खर्च खपत माइलेज ज्यादा ज़्यादा बढ़ बढ़ा
smoke: dhuan dhua dhuwan smoke धुआं धुआँ धुंआ
black: kala kaala काला
power: takat taakat power pickup ताकत पावर
steering: steering स्टीयरिंग स्टेयरिंग
pulling side: khinchti khichti khinch side taraf खिंचती खींचती तरफ साइड
sleepy tired drowsy fatigue: neend nind thaka thaki thake thakan thakaan jhapki soya sota sone so uneenda नींद थका थकी थके थकान झपकी सो सोया सोता सोने उनींदा
rest sleep: aaram aram rest araam आराम विश्राम
awake: jaaga jaag jagna jagta jaagna jagaye जाग जागा जागना जागता जगाए
alert alarm: alert alarm siren khatra अलर्ट अलार्म सायरन खतरा
stop: rok roko rokna rukna ruk band रोक रोको रोकना रोकें रुक रुकना बंद
first: pehle pahle पहले पहला
do action: karun karoon kadam उपाय कदम
night: raat raat रात
hours: ghante ghanta घंटे घंटा
coffee: coffee chai kofi कॉफी कॉफ़ी चाय
music: gaana gana sangeet music गाना गाने संगीत
eyes: aankh aankhen ankh aankhein आंख आँख आंखें आँखें आँखे
closed: बंद
yawn: ubasi jamhai उबासी जम्हाई
incident: ghatna haadsa hadsa accident incident घटना हादसा दुर्घटना
report record: likhna likhu likhun report रिपोर्ट लिखना लिखूं दर्ज
breakdown roadside: kharab kharaab kharabi breakdown खराब ख़राब खराबी
workshop: workshop garage mistri गैरेज वर्कशॉप मिस्त्री
check inspect: jaanch janch check dekhna जांच जाँच चेक देखना
service: service sarvis सर्विस
replace change: badal badalna badle बदल बदलना बदलें
headroom index: headroom satarkata सतर्कता हेडरूम
reaction time: reaction pratikriya रिएक्शन प्रतिक्रिया
glasses: chashma चश्मा
camera: camera कैमरा
triangle: triangle tikona त्रिकोण तिकोना
tow: tow khinchna kheenchna टो
safe: surakshit safe सुरक्षित
trip: trip safar yatra ट्रिप सफर यात्रा
before: पूर्व
"""
LEXICON: dict[str, str] = {}
for _line in _WORDS.strip().splitlines():
    _en, _, _forms = _line.partition(":")
    for _w in _forms.split():
        LEXICON.setdefault(_w, _en.strip())
_ENGLISH_TOO = set("the to do so main me is us par pe na hi band side rest break brake truck driver engine battery power light start alert alarm report check service music camera tow safe trip coffee nut nuts leak coolant radiator voltage smoke fuel steering siren pressure compressor temperature diesel first black hum tab ab average burst puncture heat accident incident workshop garage reaction triangle headroom warning change replace mat".split())
_HINGLISH = {w for w in LEXICON if w.isascii()} - _ENGLISH_TOO
_TOKEN = re.compile(r"[\u0900-\u097F]+|[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*")


def tokens(text: str) -> list[str]:
    return _TOKEN.findall(text.lower())


def detect(text: str) -> str:
    """'hi' for Devanagari or Hinglish, else 'en'. Hinglish needs two Hindi words, or one in a very short question."""
    if re.search(r"[\u0900-\u097F]", text):
        return "hi"
    words = tokens(text)
    n = sum(w in _HINGLISH for w in words)
    return "hi" if n >= 2 or (n == 1 and len(words) <= 3) else "en"


def to_english(text: str) -> str:
    """Search words, not a translation: enough for retrieval, and unknown words stay as they are."""
    return " ".join(filter(None, (LEXICON.get(w, w) for w in tokens(text))))
