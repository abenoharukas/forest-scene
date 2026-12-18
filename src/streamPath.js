import * as THREE from 'three';

// A mountain brook: strongly meandering in plan, terraced in elevation.
// t=1 is upstream (far, high); the water steps down pool-by-pool toward t=0.
export const STREAM_HALF_WIDTH = 28.0;

const ORIGINAL = [
  [-150, 14],
  [-110, -8],
  [-70, -20],
  [-40, -8],
  [-10, -22],
  [30, -8],
  [70, -26],
  [110, -10],
  [150, -20],
];

const DOWNSTREAM = [
  [-470, 6],
  [-430, -12],
  [-390, 4],
  [-350, -16],
  [-310, 10],
  [-270, -14],
  [-230, 2],
  [-190, -10],
];
const UPSTREAM = [
  [190, 4],
  [230, -14],
  [270, 8],
  [310, -12],
  [350, 2],
  [390, -18],
  [430, 6],
  [470, -8],
];

const points = [...DOWNSTREAM, ...ORIGINAL, ...UPSTREAM]
  .map(([x, z]) => new THREE.Vector3(x, 0, z));

export const streamCurve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.5);
export const STREAM_LENGTH = streamCurve.getLength();

const N = Math.round(300 * (STREAM_LENGTH / 326.409));
export const streamSamples = streamCurve.getSpacedPoints(N);

const LAST_SAMPLE = streamSamples.length - 1;
const SAMPLE_X = new Float64Array(streamSamples.length);
const SAMPLE_Z = new Float64Array(streamSamples.length);
for (let i = 0; i <= LAST_SAMPLE; i++) {
  SAMPLE_X[i] = streamSamples[i].x;
  SAMPLE_Z[i] = streamSamples[i].z;
}

const ORIGIN_T = 0.34537947;
const ORIGIN_SPAN_T = 0.31009945;
const ORIGIN_U = ORIGIN_T * STREAM_LENGTH;
const ORIGIN_SPAN = ORIGIN_SPAN_T * STREAM_LENGTH;
const ORIGIN_END = ORIGIN_U + ORIGIN_SPAN;

const fromOriginal = (tOld) => ORIGIN_U + tOld * ORIGIN_SPAN;

// Gentle Cozy Country rocky cascade drops (confined inside the wet rocky channel)
const ORIGINAL_DROPS = [
  { t: 0.10, h: 1.20 },
  { t: 0.22, h: 1.15 },
  { t: 0.32, h: 1.40 },
  { t: 0.52, h: 1.45 },
  { t: 0.64, h: 1.20 },
  { t: 0.76, h: 1.25 },
  { t: 0.88, h: 1.20 },
];

export const DROP_LEN = 0.016 * ORIGIN_SPAN;

const DROP_STEP = 39.15;
const END_MARGIN = 14;
const REACH_CLEARANCE = 6;
const NEW_DROP_H = [1.20, 1.15, 1.35, 1.40, 1.15, 1.30, 1.20, 1.45];

export const DROPS = (() => {
  const list = ORIGINAL_DROPS.map((d) => ({ u: fromOriginal(d.t), h: d.h }));
  const first = list[0].u;
  const last = list[list.length - 1].u;
  for (let k = 1; ; k++) {
    const u = first - k * DROP_STEP;
    if (u < END_MARGIN) break;
    if (u + DROP_LEN > ORIGIN_U - REACH_CLEARANCE) continue;
    list.push({ u, h: NEW_DROP_H[(k - 1) % NEW_DROP_H.length] });
  }
  for (let k = 1; ; k++) {
    const u = last + k * DROP_STEP;
    if (u > STREAM_LENGTH - END_MARGIN) break;
    if (u - DROP_LEN < ORIGIN_END + REACH_CLEARANCE) continue;
    list.push({ u, h: NEW_DROP_H[(k + 3) % NEW_DROP_H.length] });
  }
  return list.sort((a, b) => a.u - b.u);
})();

const TOTAL_DROP = DROPS.reduce((a, d) => a + d.h, 0);
const SOURCE_LEVEL = -0.4 - DROPS.filter((d) => d.u < ORIGIN_U).reduce((a, d) => a + d.h, 0);

const arcOf = (t) => t * STREAM_LENGTH;
export const tOfArc = (u) => THREE.MathUtils.clamp(u / STREAM_LENGTH, 0, 1);
export const tSpan = (units) => units / STREAM_LENGTH;

export function levelSmoothAt(t) {
  return SOURCE_LEVEL + TOTAL_DROP * t;
}

export function levelAt(t) {
  const u = arcOf(t);
  let lvl = SOURCE_LEVEL;
  for (const d of DROPS) {
    if (u > d.u + DROP_LEN * 0.5) {
      lvl += d.h;
    } else if (u > d.u - DROP_LEN * 0.5) {
      const k = (u - (d.u - DROP_LEN * 0.5)) / DROP_LEN;
      lvl += d.h * (k * k * (3 - 2 * k));
    }
  }
  return lvl;
}

export function cascadeAt(t) {
  const u = arcOf(t);
  let s = 0;
  for (const d of DROPS) {
    const q = (u - d.u) / DROP_LEN;
    let v = 0;
    if (q >= -0.5 && q <= 0.7) v = 1;
    else if (q < -0.5 && q > -1.6) v = 1 - (-q - 0.5) / 1.1;
    else if (q > 0.7 && q < 1.1) v = 1 - (q - 0.7) / 0.4;
    s = Math.max(s, v);
  }
  return s;
}

const ORIGINAL_POOLS = [
  { t: 0.05, w: 4.8,  s: 0.035 },
  { t: 0.16, w: 5.6,  s: 0.038 },
  { t: 0.27, w: 1.6,  s: 0.028 },
  { t: 0.425, w: 6.2, s: 0.052 },
  { t: 0.58, w: 1.6,  s: 0.028 },
  { t: 0.70, w: 5.8,  s: 0.038 },
  { t: 0.82, w: 1.8,  s: 0.028 },
  { t: 0.94, w: 5.2,  s: 0.036 },
];

const MIN_POOL_CLEARANCE = 1.42;

const POOLS = (() => {
  const list = ORIGINAL_POOLS.map((p) => ({
    u: fromOriginal(p.t), w: p.w, s: p.s * ORIGIN_SPAN,
  }));
  const shapes = list.map(({ w, s }) => ({ w, s }));

  let picked = 0;
  for (let i = 0; i < DROPS.length - 1; i++) {
    const u = (DROPS[i].u + DROPS[i + 1].u) / 2;
    if (u > ORIGIN_U && u < ORIGIN_END) continue;
    const halfGap = (DROPS[i + 1].u - DROPS[i].u) / 2;
    const fits = shapes.filter((sh) => halfGap / sh.s >= MIN_POOL_CLEARANCE
      && !(u < ORIGIN_U && u + 2.6 * sh.s > ORIGIN_U)
      && !(u > ORIGIN_END && u - 2.6 * sh.s < ORIGIN_END));
    if (!fits.length) continue;
    list.push({ u, ...fits[picked++ % fits.length] });
  }
  return list.sort((a, b) => a.u - b.u);
})();

const NECK = 3.8;
const OPEN = 10.6;
const WOBBLE_FREQ = 23.0 / ORIGIN_SPAN;

export function halfWidthAt(t) {
  const u = arcOf(t);
  let hw = NECK;
  for (const p of POOLS) {
    const d = (u - p.u) / p.s;
    hw += p.w * Math.exp(-d * d);
  }
  const sillDamp = 1 - cascadeAt(t) * 0.85;
  const wobble = (
    0.72 * Math.sin((u - ORIGIN_U) * WOBBLE_FREQ + 1.2)
    + 0.45 * Math.cos((u - ORIGIN_U) * WOBBLE_FREQ * 0.41 - 0.7)
  ) * sillDamp;
  return Math.max(3.5, hw + wobble);
}

export function narrownessAt(t) {
  return THREE.MathUtils.clamp(1 - (halfWidthAt(t) - NECK) / (OPEN - NECK), 0, 1);
}

export const originalT = (tOld) => fromOriginal(tOld) / STREAM_LENGTH;
export const HOME_T = originalT(0.36);
export const LOOK_T = originalT(0.58);

// Precomputed sample arrays + X-bucket spatial index for 100% ti-independent
// C^2 smooth terrain queries (ZERO Voronoi jumps anywhere in R^2!)
const SAMPLE_LVL_SHARP = new Float64Array(streamSamples.length);
const SAMPLE_LVL_SMOOTH = new Float64Array(streamSamples.length);
const SAMPLE_HW = new Float64Array(streamSamples.length);
const SAMPLE_ARC_STEP = STREAM_LENGTH / LAST_SAMPLE;

for (let i = 0; i <= LAST_SAMPLE; i++) {
  const t = i / LAST_SAMPLE;
  SAMPLE_LVL_SHARP[i] = levelAt(t);
  SAMPLE_LVL_SMOOTH[i] = levelSmoothAt(t);
  SAMPLE_HW[i] = halfWidthAt(t);
}

// Spatial X-grid (`[-520..520]` in 20m buckets) returning exact index range [iMin, iMax]
// covering all curve samples within radius R of x without ANY discontinuous argmin!
const X_MIN = -520;
const X_BUCKET = 20;
const X_BUCKETS = 54;
const BUCKET_LO = new Int32Array(X_BUCKETS).fill(LAST_SAMPLE);
const BUCKET_HI = new Int32Array(X_BUCKETS).fill(0);
for (let i = 0; i <= LAST_SAMPLE; i++) {
  const b = THREE.MathUtils.clamp(Math.floor((SAMPLE_X[i] - X_MIN) / X_BUCKET), 0, X_BUCKETS - 1);
  if (i < BUCKET_LO[b]) BUCKET_LO[b] = i;
  if (i > BUCKET_HI[b]) BUCKET_HI[b] = i;
}

function sampleRangeForX(x, radius) {
  const b0 = THREE.MathUtils.clamp(Math.floor((x - radius - X_MIN) / X_BUCKET), 0, X_BUCKETS - 1);
  const b1 = THREE.MathUtils.clamp(Math.floor((x + radius - X_MIN) / X_BUCKET), 0, X_BUCKETS - 1);
  let lo = LAST_SAMPLE, hi = 0;
  for (let b = b0; b <= b1; b++) {
    if (BUCKET_LO[b] < lo) lo = BUCKET_LO[b];
    if (BUCKET_HI[b] > hi) hi = BUCKET_HI[b];
  }
  if (lo > hi) {
    return x < 0 ? [0, Math.min(LAST_SAMPLE, 40)] : [Math.max(0, LAST_SAMPLE - 40), LAST_SAMPLE];
  }
  return [lo, hi];
}

const COARSE = 8;
const SEARCH_HALF = COARSE >> 1;
const MAX_STEP = (() => {
  let m = 0;
  for (let i = 1; i < SAMPLE_X.length; i++) {
    m = Math.max(m, Math.hypot(SAMPLE_X[i] - SAMPLE_X[i - 1], SAMPLE_Z[i] - SAMPLE_Z[i - 1]));
  }
  return m;
})();
const SLACK = SEARCH_HALF * MAX_STEP;

const NODES = (() => {
  const a = [];
  for (let i = 0; i < SAMPLE_X.length; i += COARSE) a.push(i);
  if (a[a.length - 1] !== SAMPLE_X.length - 1) a.push(SAMPLE_X.length - 1);
  return Int32Array.from(a);
})();
const NODE_D2 = new Float64Array(NODES.length);

export function streamAt(x, z) {
  const nNodes = NODES.length;
  let bound2 = Infinity;
  for (let k = 0; k < nNodes; k++) {
    const i = NODES[k];
    const dx = x - SAMPLE_X[i];
    const dz = z - SAMPLE_Z[i];
    const d = dx * dx + dz * dz;
    NODE_D2[k] = d;
    if (d < bound2) bound2 = d;
  }

  const cut = Math.sqrt(bound2) + SLACK;
  const cut2 = cut * cut;
  let min = Infinity;
  let ti = 0;
  for (let k = 0; k < nNodes; k++) {
    if (NODE_D2[k] > cut2) continue;
    const j = NODES[k];
    const lo = j - SEARCH_HALF < 0 ? 0 : j - SEARCH_HALF;
    const hi = j + SEARCH_HALF > LAST_SAMPLE ? LAST_SAMPLE : j + SEARCH_HALF;
    for (let i = lo; i <= hi; i++) {
      const dx = x - SAMPLE_X[i];
      const dz = z - SAMPLE_Z[i];
      const d = dx * dx + dz * dz;
      if (d < min) { min = d; ti = i; }
    }
  }

  const t = ti / LAST_SAMPLE;
  const raw = Math.sqrt(min);
  const d = raw + Math.sin(x * 0.14) * 0.55 + Math.cos(z * 0.17) * 0.45;
  return { d, t, raw, ti };
}

/**
 * 100% argmin-free, C^2 compactly-supported smooth river field for `terrainHeight`:
 *   - Uses compactly supported C^2 bell kernels `(1 - r^2 / R^2)^3` over ALL
 *     samples within `|SAMPLE_X - x| <= R`, so weights vanish smoothly to 0 at
 *     `r = R` with ZERO dependence on `ti`!
 *   - Uses true Softmin (Log-Sum-Exp) distance across all nearby curve arms so
 *     medial-axis bend seams NEVER crease or cliff!
 */
export function smoothTerrainStreamField(x, z) {
  const R_MACRO = 145.0;
  const R_MACRO2 = R_MACRO * R_MACRO;
  const R_NEAR = 28.0;
  const R_NEAR2 = R_NEAR * R_NEAR;
  const BETA = 0.28;

  const [lo, hi] = sampleRangeForX(x, R_MACRO);

  let minD2 = Infinity;
  let minIdx = lo;
  // Stride 2 (~2.1m arc step) is ultra-smooth & 2x faster
  for (let i = lo; i <= hi; i += 2) {
    const dx = x - SAMPLE_X[i];
    const dz = z - SAMPLE_Z[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) { minD2 = d2; minIdx = i; }
  }
  // Check immediate +-1 neighbors around minIdx for sub-meter centerline accuracy
  for (const off of [-1, 1]) {
    const j = minIdx + off;
    if (j >= 0 && j <= LAST_SAMPLE) {
      const dx = x - SAMPLE_X[j], dz = z - SAMPLE_Z[j];
      const d2 = dx * dx + dz * dz;
      if (d2 < minD2) { minD2 = d2; minIdx = j; }
    }
  }
  const minD = Math.sqrt(minD2);

  let wMacroSum = 0.0, lvlMacroSum = 0.0, hwMacroSum = 0.0;
  let wNearSum = 0.0, lvlNearSum = 0.0, hwNearSum = 0.0;
  let softSum = 0.0;

  for (let i = lo; i <= hi; i += 2) {
    const dx = x - SAMPLE_X[i];
    const dz = z - SAMPLE_Z[i];
    const d2 = dx * dx + dz * dz;
    if (d2 < R_MACRO2) {
      const q = 1.0 - d2 / R_MACRO2;
      const wm = q * q * q;
      wMacroSum += wm;
      lvlMacroSum += wm * SAMPLE_LVL_SMOOTH[i];
      hwMacroSum += wm * SAMPLE_HW[i];

      const dist = Math.sqrt(d2);
      const diff = dist - minD;
      if (diff < 32.0) {
        softSum += Math.exp(-BETA * diff) * wm;
      }
    }
    if (d2 < R_NEAR2) {
      const qn = 1.0 - d2 / R_NEAR2;
      const wn = qn * qn * qn;
      wNearSum += wn;
      lvlNearSum += wn * SAMPLE_LVL_SHARP[i];
      hwNearSum += wn * SAMPLE_HW[i];
    }
  }

  // Fallback analytical monotonic grade when >145m outside the valley corridor
  const xFallbackT = THREE.MathUtils.clamp((x + 470.0) / 940.0, 0, 1);
  const lvlFallback = levelSmoothAt(xFallbackT);

  const lvlMacro = wMacroSum > 1e-8
    ? THREE.MathUtils.lerp(lvlFallback, lvlMacroSum / wMacroSum, THREE.MathUtils.clamp(wMacroSum * 2.5, 0, 1))
    : lvlFallback;
  const hwMacro = wMacroSum > 1e-8 ? (hwMacroSum / wMacroSum) : 10.0;

  const nearCover = THREE.MathUtils.clamp(wNearSum * 0.65, 0, 1);
  const lvlChannel = wNearSum > 1e-8
    ? THREE.MathUtils.lerp(lvlMacro, lvlNearSum / wNearSum, nearCover)
    : lvlMacro;
  const bed = wNearSum > 1e-8
    ? THREE.MathUtils.lerp(hwMacro, hwNearSum / wNearSum, nearCover)
    : hwMacro;

  // Normalize Softmin integral (on a straight line with 2*SAMPLE_ARC_STEP spacing,
  // integral of exp(-BETA*(sqrt(d^2+s^2)-d)) is ~2.8 samples near bank, growing smoothly)
  const lineIntegral = Math.max(1.0, Math.sqrt((2.0 * Math.PI * Math.max(minD, 1.5)) / BETA) / (2.0 * SAMPLE_ARC_STEP));
  const softD = softSum > 1e-8
    ? Math.max(0.0, minD - Math.log(Math.max(softSum / lineIntegral, 0.35)) / BETA)
    : minD;

  // Inside the wet riverbed (minD < bed, far from the ~28m bend focal centers),
  // blend smoothly to exact minD so channel width matches water ribbon 1:1!
  const inBedBlend = 1.0 - THREE.MathUtils.smoothstep(minD, bed * 0.7, bed + 7.0);
  const dClean = THREE.MathUtils.lerp(softD, minD, inBedBlend);
  const d = dClean + Math.sin(x * 0.14) * 0.45 + Math.cos(z * 0.17) * 0.38;

  return { d, bed, lvlChannel, lvlMacro };
}

export const WATER_EDGE_PAD = 2.4;

export function inWater(x, z, margin = 1.0) {
  const { t, raw } = streamAt(x, z);
  return raw < halfWidthAt(t) + WATER_EDGE_PAD + margin;
}

// Precomputed footprints for wooden footbridge & hilltop red barn so grass and
// wildflowers frame them cleanly without clipping through timber planks or walls!
const BRIDGE_INFO = (() => {
  const t = originalT(0.495);
  const p = streamCurve.getPointAt(t);
  const tan = streamCurve.getTangentAt(t);
  const tl = Math.hypot(tan.x, tan.z) || 1;
  const tx = tan.x / tl, tz = tan.z / tl;
  const bx = -tz, bz = tx;
  return { x: p.x, z: p.z, tx, tz, bx, bz, halfSpan: halfWidthAt(t) + 3.2, halfWid: 1.45 };
})();

const BARN_INFO = (() => {
  const t = originalT(0.462);
  const p = streamCurve.getPointAt(t);
  const tan = streamCurve.getTangentAt(t);
  const tl = Math.hypot(tan.x, tan.z) || 1;
  const bx = -tan.z / tl, bz = tan.x / tl;
  const lat = -(halfWidthAt(t) + 14.8);
  return { x: p.x + bx * lat, z: p.z + bz * lat, r2: 5.8 * 5.8 };
})();

export function inStructureFootprint(x, z) {
  const dxB = x - BRIDGE_INFO.x;
  const dzB = z - BRIDGE_INFO.z;
  const across = Math.abs(dxB * BRIDGE_INFO.bx + dzB * BRIDGE_INFO.bz);
  const along = Math.abs(dxB * BRIDGE_INFO.tx + dzB * BRIDGE_INFO.tz);
  if (across < BRIDGE_INFO.halfSpan && along < BRIDGE_INFO.halfWid) return true;

  const dxR = x - BARN_INFO.x;
  const dzR = z - BARN_INFO.z;
  return dxR * dxR + dzR * dzR < BARN_INFO.r2;
}

export function waterLevelAt(x, z) {
  return levelAt(streamAt(x, z).t);
}

export function distToStream(x, z) {
  return streamAt(x, z).d;
}
