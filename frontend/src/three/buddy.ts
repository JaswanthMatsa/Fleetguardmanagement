import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clay, createStage, ease, mesh, STATE_COLOR } from './stage';
import { createAccessories, type Want } from './accessories';

export type Mood = 'calm' | 'watch' | 'think' | 'alert' | 'away';
export type Weather = { sky: string; strength: number; windFrom: number } | null;
/** One-off reactions to what the user or the app just did. */
export type Act = 'wave' | 'helmet' | 'steer' | 'notebook' | 'celebrate' | 'poke';

/**
 * Which layer owns the body at this moment. A critical alert outranks everything, and weather
 * never interrupts a warning. Lower numbers win.
 */
const UP = new THREE.Vector3(0, 1, 0);
const HAND = new THREE.Vector3(), TOP = new THREE.Vector3(), SPAN = new THREE.Vector3();

const RANK = { alert: 0, notice: 1, chat: 2, act: 3, weather: 4, idle: 5 };

/** What each sky asks Buddy to carry. */
const KIT: Record<string, Want> = {
  rain: 'leaf', storm: 'leaf', 'after-rain': 'leaf', sunny: 'shades', heat: 'fan',
  snow: 'winter', fog: 'lantern', night: 'star', cloudy: 'cloud', sunrise: 'none',
  sunset: 'shades', wind: 'none'
};
const GLOW: Record<Mood, string> = { calm: STATE_COLOR.good, watch: STATE_COLOR.warn, think: STATE_COLOR.warn, alert: STATE_COLOR.bad, away: STATE_COLOR.mute };

/** Guard Buddy: a clay road-safety mascot built from a few primitives, so there is nothing to download. */
export const createBuddy = (box: HTMLElement, still: boolean, lost: () => void) => {
  let mood: Mood = 'calm', hop = 0, talking = false;
  let weather: Weather = null;
  let act: Act | null = null, actUntil = 0, lastAct = -99, lastActName: Act | null = null;
  const started = performance.now();
  let wet = 0, shakeUntil = 0, nextShake = 9, snow = 0, noticeUntil = 0;
  const look = { x: 0, y: 0 };
  const sage = clay('#aec29f'), sageDark = clay('#94ab85'), cream = clay('#fff8ec'), terracotta = clay('#d8835f'), ink = clay('#39434a', { roughness: 0.35 }), white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const glow = clay(GLOW.calm, { emissive: GLOW.calm, emissiveIntensity: 0.35 });
  const ball = (r: number, m: THREE.Material, at: [number, number, number], scale: [number, number, number] = [1, 1, 1], detail = 28) => { const o = mesh(new THREE.SphereGeometry(r, detail, detail), m, at); o.scale.set(...scale); return o; };

  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  body.add(ball(0.78, sage, [0, 0.72, 0], [1, 1.02, 0.86]), ball(0.6, cream, [0, 0.66, 0.24], [0.9, 0.98, 0.82]));

  // Shield badge
  const s = new THREE.Shape();
  s.moveTo(0, 0.2); s.quadraticCurveTo(0.09, 0.15, 0.17, 0.15); s.lineTo(0.17, 0.0); s.quadraticCurveTo(0.15, -0.14, 0, -0.21); s.quadraticCurveTo(-0.15, -0.14, -0.17, 0); s.lineTo(-0.17, 0.15); s.quadraticCurveTo(-0.09, 0.15, 0, 0.2);
  const badge = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 3 }), glow, [0, 0.72, 0.7]);
  badge.rotation.x = -0.1;
  body.add(badge);
  for (const x of [-0.34, 0.34]) body.add(ball(0.25, sageDark, [x, 0.03, 0.14], [1, 0.55, 1.3]));
  const arms = [-1, 1].map((side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.7, 0.98, 0.05);
    const arm = mesh(new THREE.CapsuleGeometry(0.13, 0.3, 6, 14), sage, [0, -0.24, 0]);
    shoulder.add(arm, ball(0.15, cream, [0, -0.46, 0]));
    body.add(shoulder);
    return shoulder;
  });

  head.position.y = 1.86;
  head.add(ball(0.86, sage, [0, 0, 0], [1.08, 0.94, 0.94]));
  const face = mesh(new RoundedBoxGeometry(1.32, 0.86, 0.5, 8, 0.25), cream, [0, -0.06, 0.61]);
  head.add(face);
  const eyes = [-0.3, 0.3].map((x) => {
    const eye = new THREE.Group();
    eye.position.set(x, 0.02, 0.86);
    const pupil = ball(0.12, ink, [0, 0, 0], [0.86, 1.15, 0.5]);
    const glint = ball(0.036, white, [0.035, 0.055, 0.06], [1, 1, 0.5], 10);
    eye.add(pupil, glint);
    head.add(eye);
    return eye;
  });
  for (const x of [-0.48, 0.48]) head.add(ball(0.09, clay('#eaa78c'), [x, -0.2, 0.835], [1.2, 0.75, 0.3], 14));
  const mouth = mesh(new THREE.TorusGeometry(0.1, 0.026, 8, 20, Math.PI), ink, [0, -0.17, 0.865], false);
  mouth.rotation.z = Math.PI;
  head.add(mouth);
  // Hard hat with a ridge, and a lamp that carries the state
  const hat = new THREE.Group();
  hat.position.set(0, 0.36, 0);
  hat.add(mesh(new THREE.SphereGeometry(0.8, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), terracotta), mesh(new THREE.CylinderGeometry(0.98, 1.0, 0.09, 36), terracotta, [0, 0, 0.1]), mesh(new RoundedBoxGeometry(0.2, 0.16, 1.2, 4, 0.07), clay('#c86f4c'), [0, 0.74, 0]));
  hat.children[0].scale.set(1.04, 0.92, 1);
  const lamp = ball(0.13, glow, [0, 0.42, 0.78], [1, 1, 0.6], 18);
  hat.add(lamp);
  hat.rotation.x = -0.08;
  head.add(hat);
  root.add(body, head);

  // Ring on the ground, and the thinking dots
  const ring = mesh(new THREE.TorusGeometry(1.05, 0.055, 10, 48), glow, [0, -0.1, 0.05], false);
  ring.rotation.x = Math.PI / 2;
  const dots = new THREE.Group();
  dots.position.set(0, 3.25, 0);
  for (let i = 0; i < 3; i++) dots.add(ball(0.1, glow, [0, 0, 0], [1, 1, 1], 12));

  const kit = createAccessories(head, arms, root);
  const want = (): Want => (mood === 'alert' ? 'none' : KIT[weather?.sky ?? ''] ?? 'none');
  /** Scale a piece in or out, and hide it once it has shrunk away, so nothing is drawn for nothing. */
  const fade = (o: THREE.Object3D, on: boolean, dt: number, full = 1) => {
    const to = on ? full : 0.001;
    const k = ease(o.scale.x, to, 9, dt);
    o.scale.setScalar(k);
    o.visible = k > 0.02;
    return k;
  };

  let blinkAt = 2;
  const stage = createStage(box, {
    fov: 28, fps: 40, dpr: 2, still, lost,
    frame: (t, dt) => {
      const quick = mood === 'alert' ? 5 : 1;
      const layerIdle = mood === 'calm' && !talking && !act;
      const breathe = Math.sin(t * 1.9 * (mood === 'alert' ? 1.6 : 1));
      body.scale.set(1 - breathe * 0.012, 1 + breathe * 0.018, 1 - breathe * 0.012);
      head.position.y = 1.86 + breathe * 0.035;
      hop = ease(hop, 0, 3, dt);
      const bounce = mood === 'alert' ? Math.abs(Math.sin(t * 5)) * 0.16 * (0.5 + 0.5 * Math.sin(t * 0.9)) : 0;
      root.position.y = bounce + Math.abs(Math.sin(hop * 9)) * hop * 0.35;

      const skyward = t < noticeUntil || (weather?.sky === 'cloudy' && Math.sin(t * 0.33) > 0.86) || (weather?.sky === 'night' && Math.sin(t * 0.27) > 0.9);
      const gaze = mood === 'think' ? { x: 0.35 + Math.sin(t * 0.8) * 0.1, y: 0.42 }
        : mood === 'away' ? { x: 0, y: -0.35 }
        : skyward ? { x: Math.sin(t * 0.6) * 0.12, y: 0.85 }
        : look;
      head.rotation.y = ease(head.rotation.y, gaze.x * 0.55, 6, dt);
      head.rotation.x = ease(head.rotation.x, -gaze.y * 0.32, 6, dt);
      head.rotation.z = ease(head.rotation.z, mood === 'think' ? 0.2 + Math.sin(t * 2.2) * 0.03 : 0, 5, dt);
      body.rotation.y = ease(body.rotation.y, gaze.x * 0.18, 4, dt);

      if (t > blinkAt + 0.16) blinkAt = t + (weather?.sky === 'night' && layerIdle ? 1.2 : 2) + Math.random() * 3.5;
      const sleepy = weather?.sky === 'night' && layerIdle ? 0.55 : 1;
      const shut = t > blinkAt ? 0.1 : mood === 'away' ? 0.3 : mood === 'alert' ? 1.18 : sleepy;
      eyes.forEach((e, i) => {
        e.scale.y = ease(e.scale.y, shut, 28, dt);
        e.position.x = (i ? 0.3 : -0.3) + head.rotation.y * 0.09;
        e.position.y = 0.02 - head.rotation.x * 0.12;
      });
      const open = talking ? 0.7 + 0.9 * Math.abs(Math.sin(t * 9) * Math.sin(t * 5.3)) : 1; // the mouth moves while the voice speaks
      mouth.scale.set(ease(mouth.scale.x, mood === 'alert' ? 0.62 : 1, 8, dt), ease(mouth.scale.y, (mood === 'alert' ? 0.62 : 1) * open, 20, dt), 1);
      mouth.rotation.z = ease(mouth.rotation.z, mood === 'alert' ? 0 : Math.PI, 8, dt);

      // ---- which layer owns the body ------------------------------------------------------
      if (act && t > actUntil) act = null;
      const layer = mood === 'alert' ? RANK.alert : mood === 'away' ? RANK.notice
        : mood === 'think' || talking ? RANK.chat : act ? RANK.act
        : weather ? RANK.weather : RANK.idle;
      const carry = want();
      const holding = layer >= RANK.act ? carry : 'none';   // a warning empties Buddy's hands

      // ---- arms ----------------------------------------------------------------------------
      arms.forEach((a, i) => {
        const side = i ? 1 : -1;
        let to = side * (0.32 + breathe * 0.04);
        if (mood === 'alert') to = side * (2.35 + Math.sin(t * 9) * 0.22);
        else if (mood === 'think' && i) to = 2.2;
        else if (act === 'wave' && i) to = 2.5 + Math.sin(t * 11) * 0.38;
        else if (act === 'steer') to = side * 1.25;
        else if (act === 'notebook' && i) to = 1.5;
        else if (act === 'celebrate') to = side * (2.4 + Math.sin(t * 8 + i) * 0.3);
        else if (holding === 'leaf' && !i) to = -2.55 + Math.sin(t * 1.3) * 0.05;   // the arm that holds the leaf up
        else if (holding === 'lantern' && !i) to = -0.95;
        else if ((holding === 'fan' || holding === 'star') && i) to = 0.95;
        else if (weather?.sky === 'wind') to = side * (0.32 + Math.sin(t * 2.4 + i) * 0.22);
        a.rotation.z = ease(a.rotation.z, to, 7, dt);
      });

      // ---- the leaf umbrella -----------------------------------------------------------------
      const leafOn = holding === 'leaf' && t >= noticeUntil;
      const grown = fade(kit.leaf, leafOn, dt);
      fade(kit.stem, leafOn, dt);
      if (leafOn) {
        // Both ends in root space: just under the middle of the canopy, and the hand itself.
        kit.hand.getWorldPosition(HAND);
        root.worldToLocal(HAND);
        HAND.z += 0.16;                       // in front of the hand, as if gripped
        // The top end is taken from the canopy's near edge on the hand's side, and well forward,
        // so the stalk runs in front of his head rather than disappearing behind it.
        TOP.set(kit.leaf.position.x - 0.5, kit.leaf.position.y - 0.25, kit.leaf.position.z + 0.85);
        SPAN.subVectors(HAND, TOP);
        const reach = SPAN.length();
        kit.stem.position.copy(TOP).addScaledVector(SPAN, 0.5);
        kit.stem.quaternion.setFromUnitVectors(UP, SPAN.normalize());
        kit.stem.scale.set(1, reach, 1);
      }
      if (grown > 0.02) {
        // It rides above the head, tipped into the wind and angled a little more in a storm.
        const gust = weather?.sky === 'storm' ? Math.sin(t * 3.1) * 0.12 : Math.sin(t * 1.1) * 0.04;
        const lean = Math.sin(((weather?.windFrom ?? 220) + 180) * Math.PI / 180) * 0.45;
        kit.leaf.position.set(ease(kit.leaf.position.x, -0.08, 6, dt), ease(kit.leaf.position.y, 2.94, 6, dt), ease(kit.leaf.position.z, 0.24, 6, dt));
        const shaking = t < shakeUntil;
        kit.leaf.rotation.set(
          ease(kit.leaf.rotation.x, -0.12 + gust, 6, dt),
          ease(kit.leaf.rotation.y, 0.5 + (shaking ? Math.sin(t * 34) * 0.42 : 0), 14, dt),
          ease(kit.leaf.rotation.z, lean + gust * 0.5, 6, dt)
        );
        // Water gathers while it rains, then runs off the rim.
        const raining = weather?.sky === 'rain' || weather?.sky === 'storm';
        wet = Math.min(1, wet + (raining ? dt * 0.32 * (weather?.strength ?? 0.7) : -dt * 0.5));
        if (t > nextShake && wet > 0.5 && !shaking) { shakeUntil = t + 0.55; nextShake = t + 8 + Math.random() * 7; wet = 0.1; }
        kit.drops.forEach((d, i) => {
          if (!d.falling && wet > 0.3 && Math.random() < dt * (raining ? 1.1 : 0.3)) {
            // Start at a point on the rim and fall from there.
            const side = i % 2 ? 1 : -1;
            d.from.set(side * 0.74, -0.12, (i / kit.drops.length - 0.5) * 1.5);
            d.falling = true; d.t = 0;
          }
          if (d.falling) {
            d.t += dt;
            d.o.visible = true;
            d.o.position.set(d.from.x, d.from.y - 4.9 * d.t * d.t, d.from.z);
            d.o.scale.setScalar(Math.max(0.2, 1 - d.t * 0.5));
            if (d.t > 0.85) { d.falling = false; d.o.visible = false; }
          } else if (!shaking) {
            d.o.visible = false;
          }
        });
      } else {
        wet = 0;
        kit.drops.forEach((d) => { d.o.visible = false; d.falling = false; });
      }

      // ---- the rest of the kit ----------------------------------------------------------------
      fade(kit.shades, holding === 'shades', dt);
      if (kit.shades.visible) kit.shades.rotation.x = ease(kit.shades.rotation.x, act === 'poke' ? -0.5 : 0, 9, dt);
      fade(kit.winter, holding === 'winter', dt);
      fade(kit.cap, holding === 'winter', dt);
      fade(kit.cloud, holding === 'cloud', dt);
      if (kit.cloud.visible) kit.cloud.position.y = 3.05 + Math.sin(t * 0.9) * 0.09;   // drifting overhead

      const lanternOn = fade(kit.lantern, holding === 'lantern', dt);
      kit.lampLight.intensity = lanternOn * (1.6 + Math.sin(t * 2.4) * 0.3);
      const starOn = fade(kit.star, holding === 'star', dt);
      kit.starLight.intensity = starOn * 1.1;
      if (kit.star.visible) kit.star.rotation.z += dt * 0.7;
      const fanOn = fade(kit.fan, holding === 'fan', dt);
      if (fanOn > 0.1) kit.blades.rotation.y += dt * 13;

      // Snow settles on the cap and is shaken off with the leaf shake.
      snow = weather?.sky === 'snow' && holding === 'winter'
        ? Math.min(1, snow + dt * 0.09) : Math.max(0, snow - dt * 0.8);
      if (t > nextShake && snow > 0.75) { shakeUntil = t + 0.5; nextShake = t + 9 + Math.random() * 6; snow = 0; }
      kit.snowCap.visible = snow > 0.05;
      kit.snowCap.scale.setScalar(0.55 + snow * 0.5);

      // Leaning into the wind, and the small moves that make each sky feel different.
      const sway = weather?.sky === 'wind' || weather?.sky === 'storm'
        ? Math.sin(((weather.windFrom + 180) * Math.PI) / 180) * 0.1 * (weather.strength ?? 0.7) : 0;
      root.rotation.z = ease(root.rotation.z, layer >= RANK.weather ? sway : 0, 4, dt);
      if (t > shakeUntil && layer >= RANK.weather && weather?.sky === 'snow') {
        head.rotation.y += Math.sin(t * 0.8) * 0.004;      // looking about for snowflakes
      }
      const pulse = mood === 'think' ? 0.5 + 0.5 * Math.sin(t * 5) : mood === 'alert' ? 0.5 + 0.5 * Math.sin(t * 7) : 0.5 + 0.5 * Math.sin(t * 1.5) * 0.4;
      glow.color.lerp(target, 1 - Math.exp(-5 * quick * dt));
      glow.emissive.copy(glow.color);
      glow.emissiveIntensity = 0.2 + pulse * 0.55;
      ring.scale.setScalar(1 + pulse * 0.04);
      dots.visible = mood === 'think';
      dots.children.forEach((d, i) => { const a = t * 2.6 + (i * Math.PI * 2) / 3; d.position.set(Math.cos(a) * 0.36, Math.sin(a * 1.5) * 0.06, Math.sin(a) * 0.36); });
    }
  });
  const target = new THREE.Color(GLOW.calm);
  stage.scene.add(root, ring, dots);
  stage.camera.position.set(0, 2.05, 8.4);
  stage.camera.lookAt(0, 1.62, 0);
  if (still) glow.color.copy(target);

  const point = (e: PointerEvent) => {
    const r = box.getBoundingClientRect();
    look.x = THREE.MathUtils.clamp((e.clientX - r.left - r.width / 2) / 420, -1, 1);
    look.y = THREE.MathUtils.clamp(-(e.clientY - r.top - r.height / 2) / 420, -1, 1);
  };
  if (!still) window.addEventListener('pointermove', point, { passive: true });
  const now = () => (performance.now() - started) / 1000;
  return {
    setMood: (m: Mood) => { if (m === 'alert' && mood !== 'alert') hop = 1; mood = m; target.set(GLOW[m]); if (still) { glow.color.copy(target); stage.wake(); } },
    greet: () => { hop = 1; },
    talk: (on: boolean) => { talking = on; },
    /** The sky changed. Rain gets a beat of noticing it before the leaf comes out. */
    setWeather: (w: Weather) => {
      const was = weather?.sky;
      weather = w;
      if (w && w.sky !== was && KIT[w.sky] === 'leaf') noticeUntil = now() + 1.3;
      if (w && w.sky !== was && (w.sky === 'sunrise' || w.sky === 'after-rain')) { hop = 1; }
      if (still) stage.wake();
    },
    /** A one-off reaction. Repeats are ignored while one is already running, and each has a cooldown. */
    act: (a: Act, seconds = 2.2) => {
      const at = now();
      if (act && at < actUntil) return;
      if (a === lastActName && at - lastAct < 6) return;
      act = a; actUntil = at + seconds; lastAct = at; lastActName = a;
      if (a === 'wave' || a === 'celebrate' || a === 'poke') hop = 1;
      if (still) stage.wake();
    },
    dispose: () => {
      window.removeEventListener('pointermove', point);
      stage.dispose();
      for (const m of [sage, sageDark, cream, terracotta, ink, white, glow, ...kit.mats]) m.dispose();
      for (const o of kit.kit) o.traverse((c) => { if ((c as THREE.Mesh).geometry) (c as THREE.Mesh).geometry.dispose(); });
    }
  };
};
