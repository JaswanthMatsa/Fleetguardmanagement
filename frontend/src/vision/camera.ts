/**
 * Driver monitoring inside the browser. The video is read on this device and goes nowhere else: only the numbers in
 * `Reading` may leave, and only for someone who signed in. Loaded when the camera is first switched on.
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import loader from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import binary from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import { BlinkMeter, closedChance, ClosureTimer, earOf, eyesBox, marOf, readModel, stageOf, toGray, type EyeModel, type Point } from './eyes';

export interface Reading { face: boolean; ear: number; mar: number; stage: number; closure: number; closed: boolean; test: boolean; blinks: { total: number; recent: number[] } }

let ready: Promise<{ face: FaceLandmarker; eyes: EyeModel }> | null = null;
const load = () => {
  ready ??= (async () => {
    const get = async (file: string) => { const r = await fetch(`/vision/${file}`); if (!r.ok) throw new Error(file); return r; };
    const [config, weights, task] = await Promise.all([get('eye_state.json').then((r) => r.json()), get('eye_state.bin').then((r) => r.arrayBuffer()), get('face_landmarker.task').then((r) => r.arrayBuffer())]);
    // On the processor, like the in-cab camera, so that results do not depend on a graphics driver.
    const face = await FaceLandmarker.createFromOptions({ wasmLoaderPath: loader, wasmBinaryPath: binary }, {
      baseOptions: { modelAssetBuffer: new Uint8Array(task), delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4, minTrackingConfidence: 0.4
    });
    return { face, eyes: readModel(config, weights) };
  })().catch((e) => { ready = null; throw e; });
  return ready;
};

/** Why the camera could not start, in words the person can act on. */
export const cameraProblem = (e: unknown) => {
  const name = e instanceof DOMException ? e.name : '';
  if (!navigator.mediaDevices) return 'This browser cannot use a camera here';
  if (name === 'NotAllowedError') return 'Camera blocked. Allow it in the address bar, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found on this device';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Another app is using the camera';
  return 'The camera could not start. Check your connection.';
};

export interface Session { stop: () => void; test: (sec: number) => void }

export const startCamera = async (video: HTMLVideoElement, overlay: HTMLCanvasElement, onReading: (r: Reading) => void, onEnd: () => void, cancelled: () => boolean): Promise<Session | null> => {
  if (!navigator.mediaDevices) throw new Error('no camera');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user', frameRate: { ideal: 30 } }, audio: false });
  const release = () => { stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  if (cancelled()) { release(); return null; }
  video.srcObject = stream;
  let models: Awaited<ReturnType<typeof load>>;
  try { [models] = await Promise.all([load(), video.play()]); } catch (e) { release(); throw e; }
  if (cancelled()) { release(); return null; }

  const pixels = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, draw = overlay.getContext('2d')!;
  const timer = new ClosureTimer(), blinks = new BlinkMeter();
  let ear = 0.32, mar = 0.12, testUntil = 0, seen = -1, frame = 0, over = false;

  const read = () => {
    const now = performance.now(), sec = now / 1000, width = video.videoWidth, height = video.videoHeight;
    if (!width || video.currentTime === seen) return;
    seen = video.currentTime;
    const found = models.face.detectForVideo(video, now), raw = found.faceLandmarks[0], test = now < testUntil;
    let closed = false;
    if (overlay.width !== width || overlay.height !== height) { overlay.width = width; overlay.height = height; }
    draw.clearRect(0, 0, width, height);
    if (raw) {
      const p: Point[] = raw.map((q) => ({ x: q.x * width, y: q.y * height })), nowEar = earOf(p);
      const shapes = found.faceBlendshapes[0]?.categories ?? [], score = (n: string) => shapes.find((c) => c.categoryName === n)?.score ?? 0;
      const box = eyesBox(p, width, height);
      let chance = nowEar < 0.22 ? 1 : 0; // eyes outside the picture: fall back to the shape alone
      if (box.width > 8 && box.height > 8) {
        pixels.canvas.width = box.width; pixels.canvas.height = box.height;
        pixels.drawImage(video, box.left, box.top, box.width, box.height, 0, 0, box.width, box.height);
        chance = closedChance(models.eyes, toGray(pixels.getImageData(0, 0, box.width, box.height), box.left, box.top), p, nowEar, (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2);
      }
      closed = chance > 0.5;
      ear = ear * 0.35 + nowEar * 0.65;
      mar = mar * 0.45 + marOf(p) * 0.55;
      if (!test) blinks.update(sec, closed);
      draw.fillStyle = closed || test ? '#f0906e' : '#a9c79b';
      for (const i of [33, 160, 158, 133, 153, 144, 362, 385, 387, 263, 373, 380]) { draw.beginPath(); draw.arc(p[i].x, p[i].y, Math.max(2, width / 260), 0, 7); draw.fill(); }
    } else { blinks.skip(); ear = 0.3; mar = 0.14; }
    if (test) { closed = true; blinks.skip(); }
    if (!raw && !test) timer.reset();
    const closure = raw || test ? timer.update(sec, closed) : 0;
    onReading({ face: !!raw, ear: test ? 0.11 : ear, mar: test ? 0.16 : mar, stage: test ? 3 : stageOf(closure, mar), closure, closed, test, blinks: { total: blinks.total, recent: blinks.recent } });
  };
  const loop = () => { if (over) return; try { read(); } catch (e) { console.error('[Camera]', e); } frame = requestAnimationFrame(loop); };
  const stop = () => { if (over) return; over = true; cancelAnimationFrame(frame); release(); draw.clearRect(0, 0, overlay.width, overlay.height); };
  stream.getVideoTracks()[0].addEventListener('ended', () => { stop(); onEnd(); }); // unplugged, or permission withdrawn
  frame = requestAnimationFrame(loop);
  return { stop, test: (n) => { testUntil = performance.now() + n * 1000; } };
};
