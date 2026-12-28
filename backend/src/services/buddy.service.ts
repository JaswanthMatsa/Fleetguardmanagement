import { prisma } from '../lib/prisma';
import { ContextDoc, fleetContext } from './fleet-context.service';
import { InterventionEngine } from './intervention.engine';
import { TelemetrySimulator } from './telemetry.simulator';

export type BuddyLang = 'en' | 'hi';

const HINGLISH = new Set('hai hain ho hu hoon tha thi raha rahi rahe ka ki ke ko se mein kya kyun kyu kaise kaisa kaisi kab kahan kaun kitna kitni kitne nahi nahin aur yeh ye woh wo mera meri mere apna apni karna karu karun karo kare karein chahiye sakta sakte gaya gayi batao bataiye dikhao gaadi gadi gaadiyan chalak neend thaka thake khatra haal sthiti theek thik abhi aaj sab koi kaunsi kaunsa dhyan zaroorat jaroorat salah sujhav'.split(' '));
/** Same rule as ml/fleetguard_ml/language.py: Devanagari, or at least two Hindi words in Latin letters. */
export const detectLang = (text: string): BuddyLang => {
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const n = words.filter((w) => HINGLISH.has(w)).length;
  return n >= 2 || (n === 1 && words.length <= 3) ? 'hi' : 'en';
};

type Intent = 'status' | 'attention' | 'alerts' | 'tired' | 'advice';
// JavaScript's \b does not know Devanagari, so Hindi words are matched as plain text.
const VEHICLE = /\b(vehicles?|trucks?|drivers?|fleet|gaadi|gadi|gaadiyan|chalak|who)\b|गाड़ी|गाड़ि|ट्रक|ड्राइवर|चालक|फ्लीट|फ़्लीट/i;
const WHICH = /\b(which|who|any|anyone|kaun|kaunsi|kaunsa|koi|kis|kise|kisko)\b|कौन|कोई|किस/i;
const RULES: [Intent, (q: string) => boolean][] = [
  ['tired', (q) => /\b(tired|sleepy|drowsy|thaka|thake|neend|nind|uneenda)\b|थक|नींद|उनींद/i.test(q) && WHICH.test(q) && VEHICLE.test(q)],
  ['attention', (q) => VEHICLE.test(q) && ((WHICH.test(q) && /\b(first|attention|urgent|worst|danger|khatre|khatra|dhyan|pehle|zaroorat|jaroorat)\b|ध्यान|पहले|ख़तर|खतर|ज़रूरत|जरूरत/i.test(q)) || /\bneeds? (attention|help)\b|\bmost at risk\b/i.test(q))],
  ['alerts', (q) => /\b(alerts?|incidents?|alarms?|ghatna|ghatnayen)\b|अलर्ट|घटना|अलार्म/i.test(q) && /\b(how many|any|show|list|open|today|kitne|kitni|koi|aaj|dikhao|batao|khule)\b|कितन|कोई|आज|दिखाओ|बताओ|बताइए|खुल/i.test(q)],
  ['advice', (q) => /\b(recommend(ation)?s?|suggest(ion)?s?|advice|salah|sujhav|what should i do now|ab kya kar\w*)\b|सलाह|सुझाव|अब क्या कर/i.test(q)],
  ['status', (q) => /\b(status|overview|summary|how (is|are) (my|the|everyone|everything|all)|everything (ok|okay|fine)|is everyone (ok|okay|safe)|haal|sthiti|sab (theek|thik)|kaisi hai|kaisa hai|kaise hain)\b|हाल|स्थिति|सब ठीक|सब कुछ ठीक|कैसी है|कैसा है|कैसे हैं/i.test(q)]
];
export const intentOf = (q: string) => RULES.find(([, test]) => test(q))?.[0] ?? null;

interface Row { plate: string; driving: boolean; alertness: number | null; urgent: boolean; watch: boolean; slowBlinks: boolean; open: number; critical: number; speed: number; temp: number }
const rows = async (vehicleId?: string): Promise<Row[]> => {
  const vehicles = await prisma.vehicle.findMany({ where: vehicleId ? { id: vehicleId } : {}, take: 50, select: { id: true, plateNumber: true, driverSafetyEvents: { where: { status: 'OPEN' }, select: { severity: true } } } });
  return vehicles.map((v) => {
    const s = TelemetrySimulator.getVehicleState(v.id), a = InterventionEngine.latest(v.id), h = a?.cognitiveHeadroom;
    const driving = s?.status === 'RUNNING';
    const alertness = driving && h ? h.cognitiveHeadroomIndex : null;
    const urgent = driving && !!h && (h.headroomLevel === 'CRITICAL_STRAIN' || h.recommendedIntervention === 'LEVEL_3_ACOUSTIC_EMERGENCY');
    const slowBlinks = driving && a?.blinks?.state === 'slow';
    return {
      plate: v.plateNumber, driving, alertness, urgent, slowBlinks, watch: driving && !!h && (h.headroomLevel === 'LOW' || h.recommendedIntervention !== 'NONE' || slowBlinks),
      open: v.driverSafetyEvents.length, critical: v.driverSafetyEvents.filter((e) => e.severity === 'CRITICAL').length, speed: Math.round(s?.speed ?? 0), temp: Math.round(s?.engineTemp ?? 0)
    };
  }).sort((a, b) => score(b) - score(a));
};
const score = (r: Row) => (r.urgent ? 1000 : 0) + (r.watch ? 100 : 0) + r.critical * 10 + r.open + (r.alertness === null ? 0 : 1 - r.alertness);
const pct = (v: number) => Math.round(v * 100);

const SAY = {
  en: {
    none: 'There are no vehicles yet.', idle: 'Nobody is driving right now.',
    driving: (n: number, all: number) => `${n} of ${all} vehicles are driving.`, steady: 'Every driver looks alert.',
    urgent: (p: string) => `${p} needs you now: the driver is close to falling asleep.`, watch: (p: string) => `${p} is worth watching: the driver is getting tired.`,
    slow: (p: string) => `Blinks on ${p} are slower than that driver's usual.`,
    row: (r: Row) => (r.driving ? `${r.plate} is driving at ${r.speed} km/h with driver alertness at ${pct(r.alertness ?? 0)} percent.` : `${r.plate} is not driving.`),
    open: (n: number) => (n === 0 ? 'There are no open incidents.' : n === 1 ? 'There is 1 open incident.' : `There are ${n} open incidents.`), critical: (n: number) => `${n} of them ${n === 1 ? 'is' : 'are'} critical.`,
    has: (r: Row) => `${r.plate} has ${r.open} open.`, first: (r: Row) => `Look at ${r.plate} first.`, nobody: 'No driver looks tired right now.', hot: (r: Row) => `The engine of ${r.plate} is too hot at ${r.temp} °C.`,
    do: { stop: (p: string) => `Ask the driver of ${p} to stop at the next safe place`, plan: (p: string) => `Plan a rest stop for ${p} soon`, handle: 'Open Incidents and mark the ones you are handling', fit: 'Do a fit check before the next trip', engine: (p: string) => `Have ${p} stop and let the engine cool` }
  },
  hi: {
    none: 'अभी कोई गाड़ी नहीं है।', idle: 'अभी कोई गाड़ी नहीं चल रही है।',
    driving: (n: number, all: number) => `${all} में से ${n} गाड़ियाँ चल रही हैं।`, steady: 'सभी ड्राइवर सतर्क लग रहे हैं।',
    urgent: (p: string) => `${p} पर तुरंत ध्यान दें: ड्राइवर को नींद आने वाली है।`, watch: (p: string) => `${p} पर नज़र रखें: ड्राइवर थक रहा है।`,
    slow: (p: string) => `${p} के ड्राइवर की पलकें अपनी आदत से धीमी झपक रही हैं।`,
    row: (r: Row) => (r.driving ? `${r.plate} ${r.speed} किलोमीटर प्रति घंटे से चल रही है और ड्राइवर की सतर्कता ${pct(r.alertness ?? 0)} प्रतिशत है।` : `${r.plate} अभी नहीं चल रही है।`),
    open: (n: number) => (n === 0 ? 'कोई घटना खुली नहीं है।' : `${n} ${n === 1 ? 'घटना खुली है' : 'घटनाएँ खुली हैं'}।`), critical: (n: number) => `इनमें से ${n} गंभीर ${n === 1 ? 'है' : 'हैं'}।`,
    has: (r: Row) => `${r.plate} की ${r.open} खुली ${r.open === 1 ? 'है' : 'हैं'}।`, first: (r: Row) => `सबसे पहले ${r.plate} को देखें।`, nobody: 'अभी कोई ड्राइवर थका हुआ नहीं लग रहा है।', hot: (r: Row) => `${r.plate} का इंजन ${r.temp} डिग्री पर बहुत गरम है।`,
    do: { stop: (p: string) => `${p} के ड्राइवर को अगली सुरक्षित जगह पर रुकने को कहें`, plan: (p: string) => `${p} के लिए जल्दी आराम का समय तय करें`, handle: 'घटनाएँ खोलें और जिन पर काम कर रहे हैं, उन्हें चिह्नित करें', fit: 'अगली यात्रा से पहले फ़िटनेस जाँच करें', engine: (p: string) => `${p} को रोककर इंजन ठंडा होने दें` }
  }
};

/**
 * Questions about the fleet itself are answered here from live data: exact, instant, and with no language model.
 * Everything else returns null and goes to the copilot.
 */
export const answerLive = async (question: string, lang: BuddyLang, vehicle: { id: string; plateNumber: string } | null) => {
  let intent = intentOf(question);
  // A question that only names a vehicle ("KA-01-EQ-9821 kaisi hai?") asks how it is doing.
  const rest = vehicle ? question.toUpperCase().replace(vehicle.plateNumber, '').replace(/[^\p{L}\p{M}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean) : null;
  if (!intent && rest && rest.length <= 1) intent = 'status';
  if (!intent) return null;
  const s = SAY[lang], list = await rows(vehicle?.id), top = list[0];
  const said: string[] = [], actions: string[] = [];
  let alert = '';
  const driving = list.filter((r) => r.driving), open = list.reduce((n, r) => n + r.open, 0), critical = list.reduce((n, r) => n + r.critical, 0);
  const trouble = driving.filter((r) => r.urgent || r.watch);
  const states = () => trouble.slice(0, 3).map((r) => (r.urgent ? s.urgent(r.plate) : s.watch(r.plate)));
  const steps = () => {
    for (const r of trouble.slice(0, 3)) actions.push(r.urgent ? s.do.stop(r.plate) : s.do.plan(r.plate));
    for (const r of driving) if (r.temp > 105) { said.push(s.hot(r)); actions.push(s.do.engine(r.plate)); }
    if (open) actions.push(s.do.handle);
  };
  if (!top) said.push(s.none);
  else if (vehicle) {
    said.push(s.row(top), ...states(), ...(top.slowBlinks ? [s.slow(top.plate)] : []), s.open(open));
    if (top.driving && !trouble.length) said.splice(1, 0, s.steady.replace('Every driver looks', 'The driver looks').replace('सभी ड्राइवर सतर्क लग रहे हैं', 'ड्राइवर सतर्क लग रहा है'));
    steps();
  } else if (intent === 'alerts') {
    said.push(s.open(open), ...(critical ? [s.critical(critical)] : []), ...list.filter((r) => r.open).slice(0, 3).map(s.has));
    if (open) actions.push(s.do.handle);
  } else if (intent === 'tired') {
    said.push(...(trouble.length ? states() : [driving.length ? s.nobody : s.idle]), ...driving.filter((r) => r.slowBlinks).map((r) => s.slow(r.plate)));
    for (const r of trouble) actions.push(r.urgent ? s.do.stop(r.plate) : s.do.plan(r.plate));
  } else {
    if (intent !== 'advice') said.push(driving.length ? s.driving(driving.length, list.length) : s.idle);
    said.push(...(trouble.length ? states() : driving.length ? [s.steady] : []));
    if (intent === 'attention' && !trouble.length && score(top) >= 1) said.push(s.first(top), s.has(top));
    else said.push(s.open(open));
    steps();
    if (intent === 'advice' && !actions.length) actions.push(s.do.fit);
  }
  if (trouble.some((r) => r.urgent)) alert = said.splice(said.indexOf(s.urgent(trouble[0].plate)), 1)[0] ?? '';
  const docs: ContextDoc[] = (await fleetContext(vehicle?.id)).slice(0, 4);
  return {
    answer: { summary: said.join(' '), root_cause: '', actions, risk_alert: alert }, lang, generator: { mode: 'live' as const }, cached: false, vehicle: vehicle?.plateNumber ?? null,
    citations: docs.map((d, i) => ({ n: i + 1, chunk_id: `LIVE-${i + 1}`, doc_id: 'LIVE', title: d.title, section: d.section, type: d.type, provenance: d.provenance, snippet: d.text, similarity: 1, bm25: 0, used: true })),
    retrieval: { method: 'live records', backend: 'none', top_k: docs.length, searched: docs.length, coverage: 1, latency_ms: 0 }
  };
};
