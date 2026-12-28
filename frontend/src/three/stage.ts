import * as THREE from 'three';

/** Can this device draw 3D comfortably? If not, callers show a flat drawing. */
export const can3d = () => {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if ((n.hardwareConcurrency ?? 8) <= 2 || (n.deviceMemory ?? 8) <= 2 || n.connection?.saveData) return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
};

export interface Stage { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; canvas: HTMLCanvasElement; wake: () => void; dispose: () => void }

/**
 * A canvas that looks after itself: it follows its box's size, sleeps when hidden or scrolled away, keeps to `fps`,
 * and frees every GPU resource when it is disposed. With reduced motion it draws single frames, on wake().
 */
export const createStage = (box: HTMLElement, opts: { fov: number; fps: number; dpr: number; still: boolean; frame: (t: number, dt: number) => void; lost: () => void }): Stage => {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.dpr));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  canvas.setAttribute('aria-hidden', 'true');
  box.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(opts.fov, 1, 0.1, 100);

  // Soft clay lighting: warm sky, sandy bounce, one low sun.
  scene.add(new THREE.HemisphereLight('#ffffff', '#efe4d3', 2.7));
  const sun = new THREE.DirectionalLight('#fff1de', 1.7);
  sun.position.set(-5, 9, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 6;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7 });
  scene.add(sun);

  let raf = 0, last = 0, seen = true, dead = false;
  const start = performance.now();
  const draw = (now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; opts.frame((now - start) / 1000, dt); renderer.render(scene, camera); };
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (now - last >= 1000 / opts.fps - 2) draw(now);
  };
  const sync = () => {
    cancelAnimationFrame(raf);
    if (dead || !seen || document.hidden) return;
    if (opts.still) raf = requestAnimationFrame(draw); else raf = requestAnimationFrame(loop);
  };
  const size = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sync();
  });
  size.observe(box);
  const view = new IntersectionObserver(([e]) => { seen = e.isIntersecting; sync(); });
  view.observe(box);
  document.addEventListener('visibilitychange', sync);
  const lost = (e: Event) => { e.preventDefault(); if (!dead) opts.lost(); };
  canvas.addEventListener('webglcontextlost', lost);

  return {
    scene, camera, renderer, canvas, wake: sync,
    dispose: () => {
      dead = true;
      cancelAnimationFrame(raf);
      size.disconnect();
      view.disconnect();
      document.removeEventListener('visibilitychange', sync);
      canvas.removeEventListener('webglcontextlost', lost);
      scene.traverse((o) => {
        if (o instanceof THREE.Light) o.dispose();
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as THREE.Material[]) m.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
};

export const clay = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0, ...extra });
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, at: [number, number, number] = [0, 0, 0], shadow = true) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(...at);
  o.castShadow = o.receiveShadow = shadow;
  return o;
};
/** Smooth approach that does not depend on the frame rate. */
export const ease = (from: number, to: number, speed: number, dt: number) => to + (from - to) * Math.exp(-speed * dt);
export const STATE_COLOR = { good: '#8fae7f', warn: '#e0a63f', bad: '#cf6643', mute: '#c9bda9' } as const;
