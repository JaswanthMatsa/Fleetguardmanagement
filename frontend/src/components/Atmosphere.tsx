import { useEffect, useRef } from 'react';
import { useSky, type Sky } from '../lib/weather';
import { calm } from '../lib/motion';

/**
 * The weather, drawn behind the interface on one canvas.
 *
 * It sits under every card at z-0 with pointer events off, so it can never take a click or hide an
 * alert. Particle counts follow the window's area and the chosen strength, the loop stops when the
 * tab is hidden, and with reduced motion the canvas paints one still frame instead of animating.
 * When the mode is off the component renders nothing at all: no canvas, no loop, no listeners.
 */
type Drop = { x: number; y: number; z: number; len: number; speed: number; spin: number; life: number };

const TINT: Record<Sky, [string, number]> = {
  sunny: ['#ffd9a0', 0.16], cloudy: ['#9fb0c4', 0.14], rain: ['#6f90b8', 0.2], storm: ['#4a5a73', 0.3],
  snow: ['#cfe0f0', 0.18], fog: ['#c3c9d2', 0.3], wind: ['#bcd2c4', 0.12], sunrise: ['#ffc7a1', 0.22],
  sunset: ['#ff9e7d', 0.24], night: ['#2b3a57', 0.26], 'after-rain': ['#bfe0d6', 0.16], heat: ['#ffb774', 0.18]
};

export const Atmosphere = () => {
  const now = useSky();
  const box = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!now) return;
    const canvas = box.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const still = calm();
    const { sky, strength, wind, windFrom } = now;
    // Wind blows from windFrom, so it pushes towards the opposite bearing.
    const push = Math.sin(((windFrom + 180) * Math.PI) / 180) * Math.min(wind, 60) / 60;

    let w = 0, h = 0, dpr = 1;
    const size = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();

    // Fewer particles on a small screen, and fewer again on a slow one.
    const cores = navigator.hardwareConcurrency ?? 4;
    const budget = (w * h) / 16000 * strength * (cores <= 4 ? 0.55 : 1);
    const counts: Partial<Record<Sky, number>> = {
      rain: budget * 1.6, storm: budget * 2.2, snow: budget * 0.9, wind: budget * 0.5,
      fog: 14, night: budget * 0.5, sunny: budget * 0.22, heat: budget * 0.18, 'after-rain': budget * 0.5,
      cloudy: 9, sunrise: budget * 0.2, sunset: budget * 0.2
    };
    const n = Math.round(Math.max(0, Math.min(counts[sky] ?? 0, 420)));

    const rand = (a: number, b: number) => a + Math.random() * (b - a);
    const make = (): Drop => ({
      x: rand(-0.1 * w, 1.1 * w), y: rand(-h, h), z: rand(0.35, 1),
      len: rand(8, 22), speed: rand(0.6, 1.4), spin: rand(0, Math.PI * 2), life: rand(0, 1)
    });
    const bits: Drop[] = Array.from({ length: n }, make);

    let flash = 0, nextFlash = 4 + Math.random() * 7, raf = 0, last = performance.now(), t = 0;

    const draw = (dt: number) => {
      ctx.clearRect(0, 0, w, h);
      const [tint, alpha] = TINT[sky];

      // A wash of colour for the mood, kept light enough to read through.
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, tint); g.addColorStop(1, 'transparent');
      ctx.globalAlpha = alpha * strength;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      if (sky === 'storm') {
        flash -= dt;
        nextFlash -= dt;
        if (nextFlash <= 0) { flash = 0.5; nextFlash = 5 + Math.random() * 9; }
        if (flash > 0) {
          // A slow swell of light, never a strobe.
          ctx.globalAlpha = Math.sin((1 - flash / 0.5) * Math.PI) * 0.1 * strength;
          ctx.fillStyle = '#eaf0ff';
          ctx.fillRect(0, 0, w, h);
          ctx.globalAlpha = 1;
        }
      }

      if (sky === 'fog' || sky === 'cloudy') {
        for (let i = 0; i < bits.length; i++) {
          const b = bits[i];
          const x = ((b.x + t * 9 * b.z * (1 + push)) % (w + 400)) - 200;
          const r = 120 + b.z * 190;
          const blob = ctx.createRadialGradient(x, b.y % h, 0, x, b.y % h, r);
          blob.addColorStop(0, sky === 'fog' ? 'rgba(226,230,236,0.5)' : 'rgba(228,234,242,0.4)');
          blob.addColorStop(1, 'rgba(226,230,236,0)');
          ctx.globalAlpha = (sky === 'fog' ? 0.5 : 0.34) * strength * b.z;
          ctx.fillStyle = blob;
          ctx.beginPath(); ctx.arc(x, b.y % h, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (sky === 'rain' || sky === 'storm' || sky === 'after-rain') {
        const fade = sky === 'after-rain' ? Math.max(0, 1 - t / 14) : 1;   // the rain thins out and stops
        const lean = push * 0.5 + (sky === 'storm' ? 0.22 : 0.1);
        ctx.lineCap = 'round';
        const drawing = Math.min(bits.length, Math.ceil(bits.length * fade));
        for (let i = 0; i < drawing; i++) {
          const b = bits[i];
          const fall = (sky === 'storm' ? 1500 : 1150) * b.speed * b.z;
          b.y += fall * dt;
          b.x += fall * lean * dt;
          if (b.y > h + 20) { b.y = -20; b.x = rand(-0.1 * w, 1.1 * w); }
          if (b.x > 1.15 * w) b.x = -0.1 * w;
          ctx.globalAlpha = 0.34 * b.z * strength * fade;
          ctx.strokeStyle = sky === 'storm' ? '#cfe0ff' : '#bcd4f0';
          ctx.lineWidth = 0.8 + b.z * 1.1;
          ctx.beginPath();
          ctx.moveTo(b.x, b.y);
          ctx.lineTo(b.x - b.len * lean * b.z, b.y - b.len * b.z);
          ctx.stroke();
        }
        if (sky === 'after-rain' && fade < 0.55) {
          // A band of colour low on the screen, once the rain has nearly gone.
          const arc = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.72);
          for (const [stop, c] of [[0, '#ff9e8a'], [0.3, '#ffd98a'], [0.6, '#9fe0a8'], [1, '#9fc4f0']] as const) arc.addColorStop(stop, c);
          ctx.globalAlpha = (0.55 - fade) * 0.24;
          ctx.fillStyle = arc;
          ctx.fillRect(0, h * 0.42, w, h * 0.3);
        }
        ctx.globalAlpha = 1;
      } else if (sky === 'snow') {
        for (const b of bits) {
          b.y += 46 * b.speed * b.z * dt * 2.2;
          b.spin += dt * b.speed;
          b.x += (Math.sin(b.spin) * 16 + push * 60) * b.z * dt;
          if (b.y > h + 8) { b.y = -8; b.x = rand(-0.1 * w, 1.1 * w); }
          if (b.x > 1.15 * w) b.x = -0.1 * w; else if (b.x < -0.15 * w) b.x = 1.1 * w;
          ctx.globalAlpha = 0.5 * b.z * strength;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(b.x, b.y, 0.9 + b.z * 2.1, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (sky === 'wind') {
        for (const b of bits) {
          b.spin += dt * 1.6 * b.speed;
          b.x += (150 + push * 220) * b.z * dt;
          b.y += Math.sin(b.spin) * 26 * dt;
          if (b.x > 1.15 * w) { b.x = -0.1 * w; b.y = rand(0, h); }
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.spin);
          ctx.globalAlpha = 0.4 * b.z * strength;
          ctx.fillStyle = '#8fae7f';
          ctx.beginPath();
          ctx.ellipse(0, 0, 4.5 * b.z, 2.2 * b.z, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      } else if (sky === 'night') {
        for (const b of bits) {
          const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.7 + b.spin));
          ctx.globalAlpha = tw * 0.7 * b.z * strength;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.arc(b.x % w, (b.y + h) % (h * 0.75), 0.6 + b.z, 0, Math.PI * 2); ctx.fill();
        }
        // One shooting star every so often, crossing in about a second.
        const shoot = (t % 11) / 1.1;
        if (shoot < 1) {
          const sx = w * 0.15 + shoot * w * 0.6, sy = h * 0.1 + shoot * h * 0.22;
          const tail = ctx.createLinearGradient(sx, sy, sx - 90, sy - 34);
          tail.addColorStop(0, 'rgba(255,255,255,0.85)'); tail.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = Math.sin(shoot * Math.PI) * strength;
          ctx.strokeStyle = tail; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - 90, sy - 34); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        // Sunny, sunrise, sunset and heat: slow motes and a soft shaft of light.
        const warm = sky === 'heat' ? '#ffcf96' : sky === 'sunset' ? '#ffb48a' : '#fff0cf';
        const beam = ctx.createLinearGradient(w * 0.78, 0, w * 0.3, h);
        beam.addColorStop(0, warm); beam.addColorStop(1, 'transparent');
        ctx.globalAlpha = (0.17 + Math.sin(t * 0.35) * 0.04) * strength;
        ctx.fillStyle = beam;
        ctx.beginPath(); ctx.moveTo(w * 0.55, 0); ctx.lineTo(w * 1.02, 0); ctx.lineTo(w * 0.62, h); ctx.lineTo(w * 0.12, h); ctx.closePath(); ctx.fill();
        for (const b of bits) {
          b.spin += dt * 0.5;
          b.y -= 9 * b.z * dt;
          b.x += Math.sin(b.spin) * 9 * dt;
          if (b.y < -6) b.y = h + 6;
          ctx.globalAlpha = (0.18 + 0.2 * Math.abs(Math.sin(b.spin))) * b.z * strength;
          ctx.fillStyle = warm;
          ctx.beginPath(); ctx.arc(b.x % w, b.y, 1 + b.z * 1.8, 0, Math.PI * 2); ctx.fill();
        }
        if (sky === 'heat') {
          // A shimmer along the lower edge only, where no text sits.
          ctx.globalAlpha = 0.1 * strength;
          ctx.strokeStyle = warm;
          ctx.lineWidth = 1;
          for (let y = h * 0.82; y < h; y += 7) {
            ctx.beginPath();
            for (let x = 0; x <= w; x += 18) ctx.lineTo(x, y + Math.sin(x / 42 + t * 2.4 + y) * 2.2);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
    };

    const loop = (at: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.max(0, Math.min(0.05, (at - last) / 1000));
      last = at; t += dt;
      draw(dt);
    };

    const go = () => {
      cancelAnimationFrame(raf);
      if (document.hidden) return;
      if (still) { draw(0); return; }       // reduced motion: one frame, no loop
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const resize = new ResizeObserver(() => { size(); if (still) draw(0); });
    resize.observe(canvas);
    document.addEventListener('visibilitychange', go);
    go();
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      document.removeEventListener('visibilitychange', go);
    };
  }, [now]);

  if (!now) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <canvas ref={box} className="size-full" />
    </div>
  );
};
