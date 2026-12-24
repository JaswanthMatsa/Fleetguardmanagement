let ctx: AudioContext | null = null;
/** Browsers only allow sound after a tap, so call unlock() from a click first. */
export const unlock = () => { ctx ??= new AudioContext(); void ctx.resume(); };
export const chime = (frequency = 760, seconds = 0.2) => {
  if (!ctx || ctx.state !== 'running') return;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.12, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + seconds);
};
