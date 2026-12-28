import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clay, createStage, ease, mesh, STATE_COLOR } from './stage';

export type Mood = 'calm' | 'watch' | 'think' | 'alert' | 'away';
const GLOW: Record<Mood, string> = { calm: STATE_COLOR.good, watch: STATE_COLOR.warn, think: STATE_COLOR.warn, alert: STATE_COLOR.bad, away: STATE_COLOR.mute };

/** Guard Buddy: a clay road-safety mascot built from a few primitives, so there is nothing to download. */
export const createBuddy = (box: HTMLElement, still: boolean, lost: () => void) => {
  let mood: Mood = 'calm', hop = 0, talking = false;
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

  let blinkAt = 2;
  const stage = createStage(box, {
    fov: 28, fps: 40, dpr: 2, still, lost,
    frame: (t, dt) => {
      const quick = mood === 'alert' ? 5 : 1;
      const breathe = Math.sin(t * 1.9 * (mood === 'alert' ? 1.6 : 1));
      body.scale.set(1 - breathe * 0.012, 1 + breathe * 0.018, 1 - breathe * 0.012);
      head.position.y = 1.86 + breathe * 0.035;
      hop = ease(hop, 0, 3, dt);
      const bounce = mood === 'alert' ? Math.abs(Math.sin(t * 5)) * 0.16 * (0.5 + 0.5 * Math.sin(t * 0.9)) : 0;
      root.position.y = bounce + Math.abs(Math.sin(hop * 9)) * hop * 0.35;

      const gaze = mood === 'think' ? { x: 0.35 + Math.sin(t * 0.8) * 0.1, y: 0.42 } : mood === 'away' ? { x: 0, y: -0.35 } : look;
      head.rotation.y = ease(head.rotation.y, gaze.x * 0.55, 6, dt);
      head.rotation.x = ease(head.rotation.x, -gaze.y * 0.32, 6, dt);
      head.rotation.z = ease(head.rotation.z, mood === 'think' ? 0.2 + Math.sin(t * 2.2) * 0.03 : 0, 5, dt);
      body.rotation.y = ease(body.rotation.y, gaze.x * 0.18, 4, dt);

      if (t > blinkAt + 0.16) blinkAt = t + 2 + Math.random() * 3.5;
      const shut = t > blinkAt ? 0.1 : mood === 'away' ? 0.3 : mood === 'alert' ? 1.18 : 1;
      eyes.forEach((e, i) => {
        e.scale.y = ease(e.scale.y, shut, 28, dt);
        e.position.x = (i ? 0.3 : -0.3) + head.rotation.y * 0.09;
        e.position.y = 0.02 - head.rotation.x * 0.12;
      });
      const open = talking ? 0.7 + 0.9 * Math.abs(Math.sin(t * 9) * Math.sin(t * 5.3)) : 1; // the mouth moves while the voice speaks
      mouth.scale.set(ease(mouth.scale.x, mood === 'alert' ? 0.62 : 1, 8, dt), ease(mouth.scale.y, (mood === 'alert' ? 0.62 : 1) * open, 20, dt), 1);
      mouth.rotation.z = ease(mouth.rotation.z, mood === 'alert' ? 0 : Math.PI, 8, dt);

      arms.forEach((a, i) => {
        const side = i ? 1 : -1;
        const to = mood === 'alert' ? side * (2.35 + Math.sin(t * 9) * 0.22) : mood === 'think' && i ? 2.2 : side * (0.32 + breathe * 0.04);
        a.rotation.z = ease(a.rotation.z, to, 7, dt);
      });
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
  return {
    setMood: (m: Mood) => { if (m === 'alert' && mood !== 'alert') hop = 1; mood = m; target.set(GLOW[m]); if (still) { glow.color.copy(target); stage.wake(); } },
    greet: () => { hop = 1; },
    talk: (on: boolean) => { talking = on; },
    dispose: () => { window.removeEventListener('pointermove', point); stage.dispose(); for (const m of [sage, sageDark, cream, terracotta, ink, white, glow]) m.dispose(); }
  };
};
