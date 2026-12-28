/**
 * Are the eyes closed? The same model and rules as the in-cab camera (ml/shared/eye_state.py and feature_primitives.py),
 * so a driver gets the same answer from a browser. ml/tests/test_web_eyes.py compares the two.
 */
export type Point = { x: number; y: number }; // pixels
export interface Gray { data: Float32Array; width: number; height: number; left: number; top: number }

const SIZE = 32;
const CORNERS = [[33, 133], [362, 263]] as const; // outer and inner corner of each eye
const LEFT = [362, 385, 387, 263, 373, 380], RIGHT = [33, 160, 158, 133, 153, 144], MOUTH = [61, 291, 0, 17];

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const oneEar = (p: Point[], [a, b, c, d, e, f]: number[]) => { const h = dist(p[a], p[d]); return h > 1e-6 ? (dist(p[b], p[f]) + dist(p[c], p[e])) / (2 * h) : 0; };
/** Eye aspect ratio: how open the eyes are. */
export const earOf = (p: Point[]) => { const l = oneEar(p, LEFT), r = oneEar(p, RIGHT); return l > 0 && r > 0 ? (l + r) / 2 : l || r; };
/** Mouth aspect ratio: how open the mouth is. */
export const marOf = (p: Point[]) => { const w = dist(p[MOUTH[0]], p[MOUTH[1]]); return w > 1e-6 ? dist(p[MOUTH[2]], p[MOUTH[3]]) / w : 0; };

/** The rectangle that eyeCrop reads, so that only those pixels are copied out of the video. */
export const eyesBox = (p: Point[], width: number, height: number) => {
  const reach = CORNERS.map(([i, j]) => ({ x: (p[i].x + p[j].x) / 2, y: (p[i].y + p[j].y) / 2, r: dist(p[i], p[j]) * 1.7 * 0.75 + 3 }));
  const left = Math.max(0, Math.floor(Math.min(...reach.map((e) => e.x - e.r)))), top = Math.max(0, Math.floor(Math.min(...reach.map((e) => e.y - e.r))));
  const right = Math.min(width, Math.ceil(Math.max(...reach.map((e) => e.x + e.r)))), bottom = Math.min(height, Math.ceil(Math.max(...reach.map((e) => e.y + e.r))));
  return { left, top, width: right - left, height: bottom - top };
};

export const toGray = ({ data, width, height }: ImageData, left: number, top: number): Gray => {
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
  return { data: out, width, height, left, top };
};

/** The eye, turned level and scaled so its corners always land in the same place, with even brightness and contrast. */
export const eyeCrop = (g: Gray, a: Point, b: Point) => {
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const step = Math.max(len * 1.7, 1) / SIZE, cos = (dx / len) * step, sin = (dy / len) * step;
  const out = new Float32Array(SIZE * SIZE);
  const at = (x: number, y: number) => g.data[Math.min(g.height - 1, Math.max(0, y)) * g.width + Math.min(g.width - 1, Math.max(0, x))];
  let sum = 0;
  for (let v = 0; v < SIZE; v++) for (let u = 0; u < SIZE; u++) {
    const du = u - SIZE / 2, dv = v - SIZE / 2;
    const x = cx + cos * du - sin * dv - g.left, y = cy + sin * du + cos * dv - g.top;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const value = Math.round((at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy);
    out[v * SIZE + u] = value;
    sum += value;
  }
  const mean = sum / out.length;
  let square = 0;
  for (const v of out) square += (v - mean) ** 2;
  const spread = Math.sqrt(square / out.length) + 4;
  return out.map((v) => (v - mean) / spread);
};

export interface EyeModel { weights: number[]; bias: number; layers: Float32Array[]; shapes: number[][] }
export const readModel = (config: { weights: number[]; bias: number; shapes: number[][] }, file: ArrayBuffer): EyeModel => {
  const all = new Float32Array(file);
  let at = 0;
  const layers = config.shapes.map((s) => { const n = s.reduce((a, b) => a * b, 1); return all.subarray(at, (at += n)); });
  if (at !== all.length) throw new Error('Eye model is incomplete');
  return { ...config, layers };
};

/** 3x3 convolution with a border of zeros, then ReLU, then the largest of each 2x2. */
const block = (x: Float32Array, size: number, inputs: number, w: Float32Array, bias: Float32Array) => {
  const outputs = bias.length, half = size / 2, wide = size + 2;
  const pad = new Float32Array(inputs * wide * wide);
  for (let c = 0; c < inputs; c++) for (let y = 0; y < size; y++) pad.set(x.subarray((c * size + y) * size, (c * size + y + 1) * size), (c * wide + y + 1) * wide + 1);
  const out = new Float32Array(outputs * half * half), map = new Float32Array(size * size);
  for (let o = 0; o < outputs; o++) {
    map.fill(bias[o]);
    for (let c = 0; c < inputs; c++) {
      const k = (o * inputs + c) * 9, base = c * wide * wide;
      const a = w[k], b = w[k + 1], d = w[k + 2], e = w[k + 3], f = w[k + 4], g = w[k + 5], h = w[k + 6], i = w[k + 7], j = w[k + 8];
      for (let y = 0; y < size; y++) for (let r = base + y * wide, m = y * size, end = m + size; m < end; r++, m++) {
        map[m] += a * pad[r] + b * pad[r + 1] + d * pad[r + 2] + e * pad[r + wide] + f * pad[r + wide + 1] + g * pad[r + wide + 2] + h * pad[r + 2 * wide] + i * pad[r + 2 * wide + 1] + j * pad[r + 2 * wide + 2];
      }
    }
    for (let y = 0; y < half; y++) for (let v = 0; v < half; v++) {
      const m = y * 2 * size + v * 2;
      out[(o * half + y) * half + v] = Math.max(0, map[m], map[m + 1], map[m + size], map[m + size + 1]);
    }
  }
  return out;
};
const dense = (x: Float32Array, w: Float32Array, bias: Float32Array) => bias.map((b, o) => { let s = b; for (let i = 0, k = o * x.length; i < x.length; i++) s += w[k + i] * x[i]; return s; });

/** The network's raw score for one eye. */
export const look = ({ layers: l }: EyeModel, crop: Float32Array) => {
  const a = block(crop, 32, 1, l[0], l[1]), b = block(a, 16, l[1].length, l[2], l[3]), c = block(b, 8, l[3].length, l[4], l[5]);
  return dense(dense(c, l[6], l[7]).map((v) => Math.max(0, v)), l[8], l[9])[0];
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** From 0 (open) to 1 (closed). `blink` is the face tracker's own blink score. */
export const closedChance = (m: EyeModel, g: Gray, p: Point[], ear: number, blink: number) => {
  const looks = CORNERS.reduce((s, [a, b]) => s + look(m, eyeCrop(g, p[a], p[b])), 0) / 2;
  const z = Math.log(clamp(ear, 0.01, 1)) * m.weights[0] + clamp(blink, 0, 1) * m.weights[1] + clamp(looks, -8, 8) * m.weights[2] + m.bias;
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
};

/** How long the eyes have been shut, in seconds. One misread frame neither starts nor resets it. */
export class ClosureTimer {
  private started: number | null = null;
  private last = 0;
  update(now: number, closed: boolean) {
    if (closed) {
      // A gap between frames long enough to hide an open eye is not proof of one long closure.
      if (this.started === null || now - this.last > 1) this.started = now;
      this.last = now;
    } else if (this.started !== null && now - this.last > 0.2) this.reset();
    return this.started === null ? 0 : this.last - this.started;
  }
  reset() { this.started = null; }
}

/** Times each blink. The server compares the last 30 with the person's own usual. */
export class BlinkMeter {
  total = 0;
  recent: number[] = [];
  private started: number | null = null;
  private last: number | null = null;
  update(now: number, closed: boolean) {
    if (this.last !== null && now - this.last > 0.1) this.started = null; // too few frames to time a blink
    else if (closed && this.started === null && this.last !== null) this.started = now;
    else if (!closed && this.started !== null) {
      const sec = now - this.started;
      if (sec >= 0.07 && sec <= 2) { this.total++; this.recent = [...this.recent.slice(-29), Math.round(sec * 1000)]; }
      this.started = null;
    }
    this.last = now;
  }
  skip() { this.started = this.last = null; }
}

const WARN_SEC = 1.5;
/** 3 asleep, 2 drowsy, 1 yawning, 0 attentive. */
export const stageOf = (closureSec: number, mar: number) => (closureSec >= WARN_SEC + 1 ? 3 : closureSec >= WARN_SEC ? 2 : mar >= 0.6 ? 1 : 0);
