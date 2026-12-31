import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clay, createStage, ease, mesh, STATE_COLOR } from './stage';

export interface Rig { id: string; label: string; tone: keyof typeof STATE_COLOR; speed: number }
interface Truck extends Rig { group: THREE.Group; at: number; pace: number; halo: THREE.Mesh; tint: THREE.MeshStandardMaterial; link: THREE.Line; dot: THREE.Mesh }

/** A flat road that follows a closed curve. */
const ribbon = (curve: THREE.Curve<THREE.Vector3>, width: number, y: number, steps = 220) => {
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = curve.getPointAt((i / steps) % 1), t = curve.getTangentAt((i / steps) % 1), n = new THREE.Vector3(-t.z, 0, t.x).normalize().multiplyScalar(width / 2);
    pos.push(p.x + n.x, y, p.z + n.z, p.x - n.x, y, p.z - n.z);
    if (i < steps) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

/** The fleet as a clay model: one truck per real vehicle, ringed in its live state and linked to the depot. */
export const createDiorama = (box: HTMLElement, still: boolean, on: { hover: (r: Rig | null, x: number, y: number) => void; pick: (r: Rig) => void; lost: () => void }) => {
  const world = new THREE.Group();
  const trucks = new Map<string, Truck>();
  const curve = new THREE.CatmullRomCurve3([[3.5, 0.4], [2.6, 2.3], [0.5, 2.5], [-1.5, 3.1], [-3.4, 1.7], [-3.1, -0.6], [-3.6, -2.2], [-1.4, -3.1], [0.7, -2.3], [2.7, -2.7]].map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.6);
  const depot = new THREE.Vector3(0, 1.25, -0.1);

  // Island
  const top = mesh(new THREE.CylinderGeometry(4.75, 4.6, 0.36, 72), clay('#f4ecdc'), [0, -0.2, 0]);
  const base = mesh(new THREE.CylinderGeometry(4.55, 4.1, 0.42, 72), clay('#dcb79d'), [0, -0.58, 0]);
  world.add(top, base);
  world.add(mesh(ribbon(curve, 0.98, 0.0), clay('#fffaf0', { side: THREE.DoubleSide })), mesh(ribbon(curve, 0.8, 0.012), clay('#c3beb3', { side: THREE.DoubleSide })));
  const dash = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.01, 0.045), clay('#fffaf0'), 40);
  const o = new THREE.Object3D();
  for (let i = 0; i < 40; i++) { const p = curve.getPointAt(i / 40), t = curve.getTangentAt(i / 40); o.position.set(p.x, 0.024, p.z); o.rotation.y = Math.atan2(-t.z, t.x); o.updateMatrix(); dash.setMatrixAt(i, o.matrix); }
  world.add(dash);

  // Hills and trees
  const sage = clay('#c0cfb1'), deep = clay('#a3b893');
  for (const [x, z, r] of [[-1.7, 0.9, 0.7], [-2.2, 0.35, 0.46], [1.75, -0.95, 0.62], [4.05, -1.3, 0.42], [-4.0, 0.4, 0.34]]) { const h = mesh(new THREE.SphereGeometry(r, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), sage, [x, -0.02, z]); h.scale.y = 0.62; world.add(h); }
  for (const [x, z, s] of [[-1.0, 1.55, 1], [-1.35, 1.9, 0.8], [1.9, 0.9, 1], [2.25, 0.5, 0.75], [1.3, -1.6, 0.85], [-2.2, -1.0, 1], [-1.9, -1.45, 0.75], [3.9, 1.7, 0.9], [-0.6, -3.95, 0.8], [1.6, 3.7, 0.9], [-3.1, 3.0, 0.8], [3.8, -2.3, 0.7]]) {
    const tree = new THREE.Group();
    tree.add(mesh(new THREE.CylinderGeometry(0.05, 0.065, 0.25, 8), clay('#b88a66'), [0, 0.1, 0]), mesh(new THREE.SphereGeometry(0.24, 18, 14), deep, [0, 0.4, 0]), mesh(new THREE.SphereGeometry(0.17, 16, 12), sage, [0.09, 0.58, 0.03]));
    tree.position.set(x, 0, z);
    tree.scale.setScalar(s);
    world.add(tree);
  }
  // Depot with a beacon that sends and receives
  const cream = clay('#fffaf1'), roofing = clay('#d58a69');
  world.add(mesh(new RoundedBoxGeometry(1.3, 0.62, 0.9, 5, 0.07), cream, [0, 0.31, -0.1]), mesh(new RoundedBoxGeometry(1.42, 0.14, 1.02, 4, 0.06), roofing, [0, 0.67, -0.1]));
  for (const x of [-0.36, 0, 0.36]) world.add(mesh(new RoundedBoxGeometry(0.26, 0.36, 0.05, 3, 0.02), clay('#8896a0'), [x, 0.2, 0.36]));
  world.add(mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.45, 10), clay('#8896a0'), [0, 0.95, -0.1]));
  const beaconMat = clay(STATE_COLOR.good, { emissive: STATE_COLOR.good, emissiveIntensity: 0.6 });
  const beacon = mesh(new THREE.SphereGeometry(0.13, 20, 16), beaconMat, [0, 1.25, -0.1]);
  world.add(beacon);

  const build = (rig: Rig, at: number): Truck => {
    const group = new THREE.Group(), tint = clay(STATE_COLOR[rig.tone], { emissive: STATE_COLOR[rig.tone], emissiveIntensity: 0.15 });
    const wheel = clay('#4a5258');
    group.add(mesh(new RoundedBoxGeometry(0.72, 0.4, 0.38, 4, 0.05), cream, [-0.14, 0.33, 0]), mesh(new RoundedBoxGeometry(0.3, 0.32, 0.36, 4, 0.07), tint, [0.42, 0.28, 0]), mesh(new RoundedBoxGeometry(0.08, 0.13, 0.3, 3, 0.03), clay('#9fb4bd', { roughness: 0.4 }), [0.54, 0.34, 0]), mesh(new THREE.BoxGeometry(0.735, 0.07, 0.387), tint, [-0.14, 0.27, 0]));
    for (const x of [-0.36, -0.08, 0.4]) for (const z of [-0.17, 0.17]) { const w = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), wheel, [x, 0.09, z]); w.rotation.x = Math.PI / 2; group.add(w); }
    const halo = mesh(new THREE.TorusGeometry(0.58, 0.035, 8, 40), tint, [0, 0.05, 0], false);
    halo.rotation.x = Math.PI / 2;
    group.add(halo);
    group.scale.setScalar(1.12);
    group.traverse((c) => { c.userData.id = rig.id; });
    const link = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(25 * 3), 3)), new THREE.LineBasicMaterial({ color: '#b59f84', transparent: true, opacity: 0.55 }));
    link.frustumCulled = false;
    const dot = mesh(new THREE.SphereGeometry(0.055, 12, 10), tint, [0, 0, 0], false);
    world.add(group, link, dot);
    return { ...rig, group, at, pace: 0, halo, tint, link, dot };
  };

  const pointer = { x: 0, y: 0, inside: false, px: 0, py: 0 };
  const ray = new THREE.Raycaster();
  let hovered: string | null = null;
  const mid = new THREE.Vector3(), arc = new THREE.QuadraticBezierCurve3();
  const place = (k: Truck, t: number, dt: number) => {
    k.pace = ease(k.pace, k.speed, 1.5, dt);
    if (!still) k.at = (k.at + (k.pace / 80) * 0.02 * dt + 1) % 1;
    const p = curve.getPointAt(k.at), d = curve.getTangentAt(k.at);
    k.group.position.set(p.x, 0.02 + (k.pace > 1 && !still ? Math.sin(t * 14 + k.at * 40) * 0.006 : 0), p.z);
    k.group.rotation.y = Math.atan2(-d.z, d.x);
    const loud = k.tone === 'bad' ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
    k.halo.scale.setScalar(ease(k.halo.scale.x, hovered === k.id ? 1.25 : 1 + loud * 0.16, 10, dt || 1));
    k.tint.emissiveIntensity = 0.15 + loud * 0.5;
    mid.set(p.x / 2, 2.0, p.z / 2);
    arc.v0.copy(depot); arc.v1.copy(mid); arc.v2.set(p.x, 0.62, p.z);
    const a = k.link.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < 25; i++) { arc.getPoint(i / 24, mid); a.setXYZ(i, mid.x, mid.y, mid.z); }
    a.needsUpdate = true;
    arc.getPoint(1 - ((t * 0.45 + k.at) % 1), k.dot.position);
  };
  const stage = createStage(box, {
    fov: 30, fps: 60, dpr: 1.75, still, lost: on.lost,
    frame: (t, dt) => {
      // Weather first, so the island below is lit and veiled before anything else moves.
      const wet = sky === 'rain' || sky === 'storm';
      const snowing = sky === 'snow';
      const dark = sky === 'night' || sky === 'storm';
      const want = wet || snowing ? 0.5 * power : 0;
      fallMat.opacity = ease(fallMat.opacity, want, 4, dt || 1);
      weatherBits.visible = fallMat.opacity > 0.01;
      if (weatherBits.visible) {
        fallMat.color.set(snowing ? '#ffffff' : '#bcd6f5');
        fallMat.size = snowing ? 0.075 : 0.05;
        const at = fall.getAttribute('position') as THREE.BufferAttribute;
        const speed = snowing ? 0.9 : 7.5;
        for (let i = 0; i < FALL; i++) {
          let y = at.getY(i) - speed * (dt || 0.016);
          let x = at.getX(i) + lean * (snowing ? 0.6 : 1.4) * (dt || 0.016);
          if (y < -0.2) { y = 7; x = (Math.random() - 0.5) * 11; }
          if (x > 5.5) x = -5.5;
          at.setXY(i, x, y);
        }
        at.needsUpdate = true;
      }
      // Distance fog for mist and storms, and lamps on the trucks after dark.
      const haze = sky === 'fog' ? 0.085 * power : sky === 'storm' ? 0.05 * power : dark ? 0.03 * power : 0;
      if (haze > 0 || stage.scene.fog) {
        const f = (stage.scene.fog ??= new THREE.FogExp2('#dfe6ee', 0));
        (f as THREE.FogExp2).density = ease((f as THREE.FogExp2).density, haze, 3, dt || 1);
        (f as THREE.FogExp2).color.lerp(new THREE.Color(dark ? '#5a6478' : '#dfe6ee'), 0.05);
        if ((f as THREE.FogExp2).density < 0.002 && haze === 0) stage.scene.fog = null;
      }
      headlamps.intensity = ease(headlamps.intensity, dark ? 2.4 * power : sky === 'fog' ? 1.4 * power : 0, 3, dt || 1);

      world.rotation.y = ease(world.rotation.y, -0.35 + pointer.x * 0.22 + (still ? 0 : Math.sin(t * 0.12) * 0.06), 3, dt || 1);
      world.rotation.x = ease(world.rotation.x, pointer.y * 0.07, 3, dt || 1);
      beacon.scale.setScalar(1 + (still ? 0 : Math.sin(t * 2.4) * 0.08));
      trucks.forEach((k) => place(k, t, dt));
      if (pointer.inside) {
        ray.setFromCamera(new THREE.Vector2(pointer.x, -pointer.y), stage.camera);
        const id = (ray.intersectObjects([...trucks.values()].map((k) => k.group), true)[0]?.object.userData.id as string) ?? null;
        if (id !== hovered || id) on.hover(id ? trucks.get(id)! : null, pointer.px, pointer.py);
        hovered = id;
        stage.canvas.style.cursor = id ? 'pointer' : '';
      } else if (hovered) { hovered = null; on.hover(null, 0, 0); }
    }
  });
  // ---- weather over the island ------------------------------------------------------------
  // Added to the existing scene rather than replacing anything: the island, the road, the trucks
  // and the camera are untouched, and with no weather the scene draws exactly as it did before.
  const fall = new THREE.BufferGeometry();
  const FALL = 260;
  const seed = new Float32Array(FALL * 3);
  for (let i = 0; i < FALL; i++) seed.set([(Math.random() - 0.5) * 11, Math.random() * 7, (Math.random() - 0.5) * 11], i * 3);
  fall.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  const fallMat = new THREE.PointsMaterial({ color: '#cfe0f5', size: 0.055, transparent: true, opacity: 0, depthWrite: false });
  const weatherBits = new THREE.Points(fall, fallMat);
  weatherBits.visible = false;
  world.add(weatherBits);
  const headlamps = new THREE.PointLight('#ffe0ad', 0, 9, 2);
  headlamps.position.set(0, 1.4, 0);
  world.add(headlamps);
  let sky: string | null = null, power = 0.7, lean = 0;

  stage.scene.add(world);
  const frameUp = () => { const wide = box.clientWidth / Math.max(1, box.clientHeight); const d = wide > 1.15 ? 1 : 1.15 / wide; stage.camera.position.set(0, 8.2 * d, 13.6 * d); stage.camera.lookAt(0, -0.15, 0); };
  frameUp();
  const fit = new ResizeObserver(frameUp);
  fit.observe(box);

  const move = (e: PointerEvent) => { const r = box.getBoundingClientRect(); pointer.px = e.clientX - r.left; pointer.py = e.clientY - r.top; pointer.x = (pointer.px / r.width) * 2 - 1; pointer.y = (pointer.py / r.height) * 2 - 1; pointer.inside = true; if (still) stage.wake(); };
  const leave = () => { pointer.inside = false; pointer.x = pointer.y = 0; };
  const click = () => { if (hovered) on.pick(trucks.get(hovered)!); };
  box.addEventListener('pointermove', move);
  box.addEventListener('pointerleave', leave);
  box.addEventListener('click', click);
  const drop = (k: Truck) => { world.remove(k.group, k.link, k.dot); for (const x of [k.group, k.link, k.dot]) x.traverse((c) => { if (c instanceof THREE.Mesh || c instanceof THREE.Line) { c.geometry.dispose(); [c.material].flat().forEach((m) => { if (m !== cream) m.dispose(); }); } }); };

  /** Called when the sky changes. With null the scene goes back to the way it was. */
  const setWeather = (w: { sky: string; strength: number; windFrom: number } | null) => {
    sky = w?.sky ?? null;
    power = w?.strength ?? 0.7;
    lean = w ? Math.sin(((w.windFrom + 180) * Math.PI) / 180) * 2.4 : 0;
    if (still) stage.wake();
  };

  return {
    setWeather,
    update: (rigs: Rig[]) => {
      const some = rigs.slice(0, 8), ids = new Set(some.map((r) => r.id));
      trucks.forEach((k, id) => { if (!ids.has(id)) { drop(k); trucks.delete(id); } });
      some.forEach((r, i) => {
        const k = trucks.get(r.id);
        if (!k) return void trucks.set(r.id, build(r, (0.04 + i / Math.max(3, some.length)) % 1));
        if (k.tone !== r.tone) { k.tint.color.set(STATE_COLOR[r.tone]); k.tint.emissive.set(STATE_COLOR[r.tone]); }
        Object.assign(k, r);
      });
      const worst = some.some((r) => r.tone === 'bad') ? 'bad' : some.some((r) => r.tone === 'warn') ? 'warn' : 'good';
      beaconMat.color.set(STATE_COLOR[worst]);
      beaconMat.emissive.set(STATE_COLOR[worst]);
      if (still) stage.wake();
    },
    dispose: () => { fit.disconnect(); box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', leave); box.removeEventListener('click', click); stage.dispose(); }
  };
};
