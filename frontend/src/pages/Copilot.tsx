import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Eraser } from 'lucide-react';
import { aboutVehicle, ask, clearChat, useAssistant, type Turn } from '../lib/assistant';
import { calm, useEntrance } from '../lib/motion';
import { Answer, Source } from '../components/Answer';
import { useVehicles } from '../components/VehicleSelect';
import { getLang, t as tr } from '../lib/i18n';
import { Heard, MicButton, VoiceBar } from '../components/VoiceBar';
import { Button, Select } from '../components/ui';
import { BuddyFace } from '../components/BuddyFace';

const STARTERS = [
  ['Brakes', 'The compressor never seems to shut off. What could that mean?'], ['Fatigue', 'A driver just got a drowsiness alarm. What do I do first?'], ['Engine', 'The engine is running hot on the highway. What should the driver do?'],
  ['Rules', 'Why did the siren wait while the driver was turning?'], ['Fleet', 'How is my fleet?'], ['History', 'Has a driver fallen asleep on a night run before?']
];

const Copilot = () => {
  const { turns, thinking, vehicle } = useAssistant();
  const vehicles = useVehicles();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<{ turn: number; n: number } | null>(null);
  const page = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null);
  useEntrance(page);
  const answered = turns.filter((t) => t.reply?.citations.length);
  const shown = answered.find((t) => t.id === picked?.turn) ?? answered[answered.length - 1];
  const count = turns.length, last = turns[count - 1];
  useEffect(() => { if (count) end.current?.scrollIntoView({ block: 'end', behavior: calm() ? 'auto' : 'smooth' }); }, [count, last?.reply, last?.error]);

  const cite = (t: Turn, n: number) => { setPicked({ turn: t.id, n }); requestAnimationFrame(() => document.getElementById(`source-${n}`)?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' })); };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(q); setQ(''); setPicked(null); };

  return (
    <div ref={page} className="mx-auto grid w-full max-w-[1480px] flex-1 gap-6 p-4 md:p-8 lg:h-[100dvh] lg:grid-cols-[minmax(0,1fr)_23rem] lg:pb-8">
      <section className="flex min-h-0 min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <h1 className="text-4xl font-semibold leading-none">{tr('Ask Buddy')}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <VoiceBar />
            <Select label="About" hideLabel value={vehicle} onChange={(e) => aboutVehicle(e.target.value)} className="w-44"><option value="">{tr('Whole fleet')}</option>{vehicles.map((v) => <option key={v.id} value={v.plateNumber}>{v.plateNumber}</option>)}</Select>
            {turns.length > 0 && <Button icon={<Eraser />} aria-label="Clear conversation" title="Clear conversation" disabled={thinking} onClick={() => { clearChat(); setPicked(null); }} />}
          </div>
        </div>
        <div className="min-h-0 flex-1 space-y-6 pb-4 lg:overflow-y-auto lg:pr-2">
          {turns.length === 0 && (
            <div className="py-6">
              <p data-enter className="display max-w-lg text-3xl font-semibold leading-tight">{tr('Ask in Hindi or English, by voice or text.')}</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-2">{STARTERS.map(([topic, text]) => <button key={text} data-enter type="button" onClick={() => void ask(getLang() === 'hi' ? tr(text) : text)} className="lift rounded-3xl bg-surface p-5 text-left shadow-card"><span className="text-sm text-muted">{tr(topic)}</span><span className="mt-1 block text-lg font-medium leading-snug">{tr(text)}</span></button>)}</div>
            </div>
          )}
          {turns.map((t) => <Answer key={t.id} turn={t} onCite={cite} />)}
          <div ref={end} />
        </div>
        <Heard />
        <form onSubmit={submit} className="sticky bottom-4 flex gap-2 lg:bottom-0 rounded-3xl border border-line bg-surface p-2 shadow-lift">
          <MicButton className="size-12 rounded-2xl" />
          <input id="ask" aria-label={tr('Your question')} placeholder={vehicle || tr('Ask in Hindi or English')} value={q} maxLength={600} onChange={(e) => setQ(e.target.value)} className="h-12 min-w-0 flex-1 rounded-2xl bg-transparent px-4 text-lg placeholder:text-muted focus-visible:outline-none" />
          <button type="submit" aria-label={tr('Ask')} disabled={thinking || q.trim().length < 3} className="grid size-12 place-items-center rounded-2xl bg-accent text-on-accent disabled:opacity-40"><ArrowUp className="size-5" /></button>
        </form>
      </section>
      <aside aria-label={tr('Sources')} className="min-h-0 space-y-3 lg:overflow-y-auto">
        <h2 className="pt-1 text-xl font-semibold">{tr('Sources')}</h2>
        {shown ? shown.reply!.citations.map((c) => <Source key={`${shown.id}-${c.n}`} id={`source-${c.n}`} c={c} active={picked?.turn === shown.id && picked.n === c.n} />)
          : <div className="rounded-3xl bg-sand/60 p-6 text-center text-ink-2"><BuddyFace className="mx-auto size-20" /><p className="mt-3">{tr('Where each answer comes from appears here.')}</p></div>}
      </aside>
    </div>
  );
};
export default Copilot;
