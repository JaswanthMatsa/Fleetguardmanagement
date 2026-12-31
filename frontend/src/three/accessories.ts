import * as THREE from 'three';
import { clay, mesh } from './stage';

/**
 * What Guard Buddy carries when the weather turns.
 *
 * Everything here is built from geometry at load time, so nothing is downloaded and nothing is
 * licensed from anyone. Each piece is made once, hidden, and scaled in and out when the sky
 * changes, which keeps the draw count flat however often the weather moves.
 *
 * The leaf umbrella is the one that matters. It is a real cupped surface with a midrib and side
 * veins, it tips into the wind, it collects water that runs to the rim and falls, and Buddy shakes
 * it off when it gets heavy.
 */
export type Want = 'none' | 'leaf' | 'shades' | 'winter' | 'lantern' | 'fan' | 'star' | 'cloud';

/** A leaf blade: widest in the middle, pointed at both ends, cupped across so it sheds water. */
const leafBlade = (len: number, wide: number, curl: number) => {
  const nu = 26, nv = 13;
  const pos: number[] = [], norm: number[] = [], idx: number[] = [];
  const widthAt = (u: number) => Math.sin(Math.PI * Math.min(1, Math.max(0, u)) ** 0.82) ** 0.8 * wide;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const halfW = widthAt(u);
    const droop = u * u * 0.18;                       // the tip hangs a little
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1;
      const x = v * halfW;
      const cup = curl * v * v * (0.35 + halfW / wide);   // the cup that makes it an umbrella
      pos.push(x, cup - droop, u * len - len * 0.5);
      norm.push(0, 1, 0);
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j, b = a + nv + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, widthAt };
};

/** The midrib and the side veins, drawn as lines just above the blade so they catch the light. */
const leafVeins = (len: number, wide: number, curl: number, widthAt: (u: number) => number) => {
  const pts: number[] = [];
  const lift = 0.012;
  const at = (u: number, v: number) => {
    const halfW = widthAt(u);
    return [v * halfW, curl * v * v * (0.35 + halfW / wide) - u * u * 0.18 + lift, u * len - len * 0.5];
  };
  let prev = at(0.02, 0);
  for (let i = 1; i <= 24; i++) {                      // midrib
    const p = at(0.02 + (i / 24) * 0.96, 0);
    pts.push(...prev, ...p);
    prev = p;
  }
  for (let k = 1; k <= 7; k++) {                       // side veins, angled towards the tip
    const base = 0.1 + (k / 8) * 0.78;
    for (const side of [-1, 1]) {
      let a = at(base, 0);
      for (let i = 1; i <= 6; i++) {
        const s = i / 6;
        const b = at(base + s * 0.17, side * s * 0.92);
        pts.push(...a, ...b);
        a = b;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
};

export const createAccessories = (head: THREE.Group, arms: THREE.Group[], root: THREE.Group) => {
  const kit: THREE.Object3D[] = [];
  const mats: THREE.Material[] = [];
  const keep = <T extends THREE.Material>(m: T) => { mats.push(m); return m; };

  // ---- the leaf umbrella -------------------------------------------------------------------
  const LEN = 2.6, WIDE = 1.12, CURL = 0.34;
  const blade = leafBlade(LEN, WIDE, CURL);
  const leafGreen = keep(clay('#5f9e52', { roughness: 0.52 }));
  leafGreen.side = THREE.DoubleSide;
  const leaf = new THREE.Group();
  const bladeMesh = mesh(blade.geometry, leafGreen, [0, 0, 0]);
  const veins = new THREE.LineSegments(leafVeins(LEN, WIDE, CURL, blade.widthAt), keep(new THREE.LineBasicMaterial({ color: '#3f7a39', transparent: true, opacity: 0.55 })));
  // The blade is built with its base at -z. Turned round, the base - and the stalk hanging from
  // it - comes down in front of Buddy where his hand is, instead of disappearing behind his back.
  const canopy = new THREE.Group();
  canopy.rotation.y = Math.PI;
  canopy.add(bladeMesh, veins);
  leaf.add(canopy);

  // The stalk is not part of the leaf: it is drawn between the canopy and whichever hand is
  // holding it, every frame, so it always reaches the hand instead of lying across his head.
  // A unit-height cylinder standing on the origin, so it can be stretched and aimed.
  const stemGeo = new THREE.CylinderGeometry(0.05, 0.08, 1, 10);
  const stem = mesh(stemGeo, keep(clay('#5d8544')), [0, 0, 0]);
  stem.visible = false;
  root.add(stem);
  kit.push(stem);
  const hand = arms[0].children[1];   // the ball at the end of the raised arm
  leaf.position.set(0.15, 1.1, 0.1);
  leaf.visible = false;
  root.add(leaf);
  kit.push(leaf);

  // Water that gathers on the leaf and runs off the rim.
  const dropMat = keep(new THREE.MeshPhysicalMaterial({ color: '#cfe6ff', transmission: 0.6, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.85 }));
  const drops = Array.from({ length: 7 }, () => {
    const d = mesh(new THREE.SphereGeometry(0.055, 10, 8), dropMat, [0, 0, 0]);
    d.visible = false;
    leaf.add(d);
    return { o: d, t: 0, from: new THREE.Vector3(), falling: false };
  });

  // ---- the rest of the kit -----------------------------------------------------------------
  const shades = new THREE.Group();                      // sunglasses
  const lensMat = keep(clay('#2d3340', { roughness: 0.2 }));
  for (const x of [-0.3, 0.3]) {
    const lens = mesh(new THREE.CircleGeometry(0.2, 20), lensMat, [x, 0, 0]);
    shades.add(lens);
  }
  shades.add(mesh(new THREE.BoxGeometry(0.22, 0.035, 0.03), lensMat, [0, 0, 0]));
  for (const x of [-0.5, 0.5]) shades.add(mesh(new THREE.BoxGeometry(0.28, 0.035, 0.03), lensMat, [x, 0.04, -0.1]));
  shades.position.set(0, 0.02, 0.9);
  shades.visible = false;
  head.add(shades);
  kit.push(shades);

  const winter = new THREE.Group();                      // scarf and cap
  const woolMat = keep(clay('#c2543f'));
  const scarf = mesh(new THREE.TorusGeometry(0.5, 0.14, 8, 22), woolMat, [0, 1.42, 0.02]);
  scarf.rotation.x = Math.PI / 2;
  const tail = mesh(new THREE.BoxGeometry(0.18, 0.5, 0.1), woolMat, [0.34, 1.16, 0.3]);
  const cap = new THREE.Group();                         // pulled on over the hard hat
  cap.add(mesh(new THREE.SphereGeometry(0.93, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2.1), woolMat, [0, 0.2, 0]));
  const brim = mesh(new THREE.TorusGeometry(0.9, 0.12, 8, 26), woolMat, [0, 0.22, 0]);
  brim.rotation.x = Math.PI / 2;
  cap.add(brim);
  cap.add(mesh(new THREE.SphereGeometry(0.17, 12, 10), keep(clay('#fff2e2')), [0, 1.0, 0]));
  cap.visible = false;
  head.add(cap);
  winter.add(scarf, tail);
  winter.visible = false;
  root.add(winter);
  kit.push(winter, cap);

  // Snow that settles on the cap and is shaken off.
  const snowCap = mesh(new THREE.SphereGeometry(0.74, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.6), keep(clay('#ffffff', { roughness: 0.9 })), [0, 0.34, 0]);
  snowCap.visible = false;
  head.add(snowCap);
  kit.push(snowCap);

  const lantern = new THREE.Group();                     // fog lantern
  const flame = keep(clay('#ffce6b', { emissive: '#ffb433', emissiveIntensity: 1.4 }));
  lantern.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 12), keep(new THREE.MeshPhysicalMaterial({ color: '#fff3d0', transmission: 0.7, roughness: 0.25, transparent: true, opacity: 0.8 })), [0, 0, 0]));
  lantern.add(mesh(new THREE.SphereGeometry(0.1, 12, 10), flame, [0, 0, 0]));
  lantern.add(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 12), keep(clay('#7a6652')), [0, 0.17, 0]));
  lantern.add(mesh(new THREE.TorusGeometry(0.1, 0.018, 6, 14), keep(clay('#7a6652')), [0, 0.27, 0]));
  const lampLight = new THREE.PointLight('#ffc066', 0, 4, 2);
  lantern.add(lampLight);
  lantern.visible = false;
  lantern.position.set(0, -0.72, 0.12);
  arms[0].add(lantern);
  kit.push(lantern);

  const fan = new THREE.Group();                         // hand fan for the heat
  const blades = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = mesh(new THREE.BoxGeometry(0.46, 0.03, 0.15), keep(clay('#8fc4e8')), [0, 0, 0]);
    b.rotation.y = (i * Math.PI) / 2;
    b.position.set(Math.cos((i * Math.PI) / 2) * 0.22, 0, Math.sin((i * Math.PI) / 2) * 0.22);
    blades.add(b);
  }
  fan.add(blades, mesh(new THREE.SphereGeometry(0.09, 12, 10), keep(clay('#4a6880')), [0, 0, 0]));
  fan.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.44, 10), keep(clay('#4a6880')), [0, -0.3, 0]));
  fan.visible = false;
  fan.position.set(0, -0.8, 0.2);
  arms[1].add(fan);
  kit.push(fan);

  // A five-pointed star for the night, extruded from a shape so it reads from any angle.
  const star = new THREE.Group();
  const starMat = keep(clay('#ffc62e', { emissive: '#ffa400', emissiveIntensity: 1.8, roughness: 0.35 }));
  const spike = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.13 : 0.31;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) spike.moveTo(x, y); else spike.lineTo(x, y);
  }
  spike.closePath();
  star.add(mesh(new THREE.ExtrudeGeometry(spike, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), starMat, [0, 0, 0]));
  const starLight = new THREE.PointLight('#ffc44d', 0, 3.4, 2);
  star.add(starLight);
  star.visible = false;
  star.position.set(0, -0.8, 0.22);
  arms[1].add(star);
  kit.push(star);

  const cloud = new THREE.Group();                       // the overcast, sitting over his head
  const cloudMat = keep(clay('#dce7f4', { roughness: 0.95 }));
  for (const [x, y, z, r] of [[0, 0, 0, 0.58], [0.5, -0.08, 0.06, 0.43], [-0.48, -0.09, -0.03, 0.41], [0.14, 0.23, -0.09, 0.37], [-0.2, 0.2, 0.07, 0.33]] as const) {
    cloud.add(mesh(new THREE.SphereGeometry(r, 14, 10), cloudMat, [x, y, z]));
  }
  cloud.position.set(0.05, 3.05, -0.55);
  cloud.visible = false;
  root.add(cloud);
  kit.push(cloud);

  return { leaf, stem, hand, shades, winter, cap, snowCap, lantern, fan, star, cloud, drops, lampLight, starLight, blades, flame, mats, kit };
};
