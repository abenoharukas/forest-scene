import * as THREE from 'three';

// ============================================================================
// Mixed-Media Digital Watercolor & Cold-Press Paper Texture Engine
// (`src/textures.js`)
// Implements `https://tree.by.wild.builders/` (`@madebywild`) procedural assets:
//   1. `makePaperTexture` (`Kc` shader port): seamless 512x512 RGBA linear
//      300gsm cold-press cotton sheet:
//        - `R` (`fibre`): directional cellulose fibre grain
//        - `G` (`height`): dual-scale Worley cellular pockets + tileable FBM
//          (`b1^2 * 0.55 + b2^2 * 0.25 + fbmHi * 0.22 + (fbmLo - 0.5) * 0.24`)
//        - `B` (`shade`): top-left raking relief illumination `L = (-0.55, 0.6, 0.6)`
//        - `A` (`absorb`): capillary sizing mottling for wet-wash edge wobble
//   2. `makeBrushDabTexture` (`wo` shader port): constant-line-integral flat
//      watercolor brush cross-section `body = (1 - smoothstep(0.93, 1, q)) /
//      (PI * sqrt(max(1 - q^2, 0.04)))` with dry-brush tooth & edge pooling.
// ============================================================================

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { repeat = false, linear = false } = {}) {
  const tex = new THREE.CanvasTexture(c);
  if (!linear) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function splitAlpha(src, bg) {
  const { width: W, height: H } = src;
  const col = canvas(W, H);
  const cx = col.getContext('2d');
  cx.fillStyle = bg;
  cx.fillRect(0, 0, W, H);
  for (const r of [14, 9, 5, 2.5, 1]) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      cx.drawImage(src, Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  cx.drawImage(src, 0, 0);

  const a = canvas(W, H);
  const ax = a.getContext('2d');
  ax.drawImage(src, 0, 0);
  ax.globalCompositeOperation = 'source-in';
  ax.fillStyle = '#ffffff';
  ax.fillRect(0, 0, W, H);
  ax.globalCompositeOperation = 'destination-over';
  ax.fillStyle = '#000000';
  ax.fillRect(0, 0, W, H);
  const alphaMap = new THREE.CanvasTexture(a);
  alphaMap.anisotropy = 8;
  return { map: toTexture(col), alphaMap };
}

// ============================================================================
// Deterministic Tileable Worley + Value FBM Helpers (for `Kc` & `wo`)
// ============================================================================
function hash2i(ix, iy, seed) {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ Math.imul(seed, 0x9e3779b9);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

function tileValueNoise(u, v, period, seed) {
  const gx = u * period;
  const gy = v * period;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (k) => ((k % period) + period) % period;
  const x0 = wrap(ix), x1 = wrap(ix + 1);
  const y0 = wrap(iy), y1 = wrap(iy + 1);
  const a = hash2i(x0, y0, seed);
  const b = hash2i(x1, y0, seed);
  const c = hash2i(x0, y1, seed);
  const d = hash2i(x1, y1, seed);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}

function tileFbm(u, v, basePeriod, seed) {
  const p1 = Math.max(1, Math.round(basePeriod));
  const p2 = p1 * 2;
  const p3 = p1 * 4;
  return (
    0.54 * tileValueNoise(u, v, p1, seed) +
    0.30 * tileValueNoise(u, v, p2, seed + 17) +
    0.16 * tileValueNoise(u, v, p3, seed + 43)
  );
}

// Seamless periodic Worley cellular distance (`0` at cell center -> `~1` at ridge)
function tileWorley(u, v, cells, seed) {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  let minD2 = 8.0;
  for (let dy = -1; dy <= 1; dy++) {
    const wy = (((iy + dy) % cells) + cells) % cells;
    for (let dx = -1; dx <= 1; dx++) {
      const wx = (((ix + dx) % cells) + cells) % cells;
      const ox = hash2i(wx, wy, seed);
      const oy = hash2i(wx, wy, seed + 311);
      const rx = dx + ox - fx;
      const ry = dy + oy - fy;
      const d2 = rx * rx + ry * ry;
      if (d2 < minD2) minD2 = d2;
    }
  }
  return Math.min(1.0, Math.sqrt(minD2));
}

// ============================================================================
// 1. Authentic WILD Cold-Press Watercolor Paper (`Kc` 4-Channel DataTexture)
//    RGBA channels:
//      R = `fibre`  (directional cotton fibres)
//      G = `height` (Worley cellular pockets + FBM bump height)
//      B = `shade`  (raking top-left light L = normalize(-0.55, 0.60, 0.60))
//      A = `absorb` (capillary sizing mottling)
// ============================================================================
let cachedPaperTex = null;

export function makePaperTexture() {
  if (cachedPaperTex) return cachedPaperTex;

  const S = 512;
  const heightBuf = new Float32Array(S * S);
  const fibreBuf = new Float32Array(S * S);
  const absorbBuf = new Float32Array(S * S);

  const CELLS_1 = 84;
  const CELLS_2 = 168;

  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S;
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S;
      const idx = y * S + x;

      // Fine tactile cold-press cotton grain (~2-3px scale, zero coarse circular spots!)
      const b1 = 1.0 - tileWorley(u, v, CELLS_1, 19);
      const b2 = 1.0 - tileWorley((u + 0.37) % 1.0, (v + 0.37) % 1.0, CELLS_2, 73);
      const fHi = tileFbm(u, v, 96, 109);
      const fMid = tileFbm(u, v, 32, 137);
      const fLo = tileFbm(u, v, 8, 151);

      const h = Math.max(0, Math.min(1,
        b1 * b1 * 0.28 +
        b2 * b2 * 0.22 +
        fHi * 0.28 +
        fMid * 0.16 +
        (fLo - 0.5) * 0.12 + 0.06
      ));
      heightBuf[idx] = h;

      // Directional cotton fibres (`paper.r`)
      const fibA = tileValueNoise(u * 2.0 % 1.0, v, 96, 211);
      const fibB = tileValueNoise(u, v * 2.0 % 1.0, 96, 263);
      const fibFine = hash2i(x, y, 307);
      fibreBuf[idx] = Math.max(0, Math.min(1, 0.44 * fibA + 0.38 * fibB + 0.18 * fibFine));

      // Capillary sizing & absorbency (`paper.a`)
      absorbBuf[idx] = Math.max(0, Math.min(1,
        0.58 * tileFbm(u, v, 10, 353) + 0.42 * tileFbm(u, v, 24, 401)
      ));
    }
  }

  // Raking top-left illumination `L = normalize(-0.55, 0.60, 0.60)` (`paper.b`)
  const lx = -0.55, ly = 0.60, lz = 0.60;
  const lLen = Math.hypot(lx, ly, lz);
  const Lx = lx / lLen, Ly = ly / lLen, Lz = lz / lLen;
  const BUMP_SCALE = 2.65;

  const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const ym = ((y - 1) + S) % S;
    const yp = (y + 1) % S;
    for (let x = 0; x < S; x++) {
      const xm = ((x - 1) + S) % S;
      const xp = (x + 1) % S;
      const idx = y * S + x;

      const dhdx = (heightBuf[y * S + xp] - heightBuf[y * S + xm]) * BUMP_SCALE;
      const dhdy = (heightBuf[yp * S + x] - heightBuf[ym * S + x]) * BUMP_SCALE;
      const nx = -dhdx;
      const ny = dhdy; // screen +Y up convention
      const nz = 1.0;
      const nLen = Math.hypot(nx, ny, nz) || 1.0;
      const ndotl = Math.max(0, Math.min(1, (nx * Lx + ny * Ly + nz * Lz) / nLen));

      const o = idx * 4;
      rgba[o]     = Math.round(fibreBuf[idx] * 255);  // R: fibre
      rgba[o + 1] = Math.round(heightBuf[idx] * 255); // G: height (bump tops -> 1, valleys -> 0)
      rgba[o + 2] = Math.round(ndotl * 255);          // B: raking relief shade
      rgba[o + 3] = Math.round(absorbBuf[idx] * 255); // A: capillary absorbency
    }
  }

  const tex = new THREE.DataTexture(rgba, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cachedPaperTex = tex;
  return tex;
}

// ============================================================================
// 2. Constant-Line-Integral Dry-Brush Dab Texture (`wo` shader port)
//    Used by post-process Step-7 LIC Brush Overlay & surface brush modulation:
//      R = constant-line-integral brush body density
//      G = pooled outer edge rim (`uEdge`)
//      B = dry-brush bristle streak modulation
//      A = soft feathered dab mask
// ============================================================================
let cachedBrushDabTex = null;

export function makeBrushDabTexture() {
  if (cachedBrushDabTex) return cachedBrushDabTex;

  const S = 128;
  const rgba = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = (y + 0.5) / S * 2.0 - 1.0; // across stroke [-1..1]
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S * 2.0 - 1.0; // along stroke [-1..1]
      const nu = (x + 0.5) / S;
      const nv = (y + 0.5) / S;

      const wobble = (tileFbm(nu, nv, 8, 509) - 0.5) * 0.22;
      const bristle = 0.78 + 0.22 * Math.sin(v * 26.0 + tileValueNoise(nu, nv, 6, 541) * 4.0);
      const qCross = Math.abs(v) * (1.0 + wobble);
      const qAlong = Math.abs(u) * (1.0 + wobble * 0.6);
      const q = Math.hypot(qCross * 0.92, Math.max(0, qAlong - 0.35) * 1.45);

      // WILD `wo` constant-line-integral cylinder projection:
      // 1 / (PI * sqrt(max(1 - q^2, 0.04))) normalized to [0..1]
      const mask = 1.0 - THREE.MathUtils.smoothstep(q, 0.88, 1.0);
      const invChord = 1.0 / (Math.PI * Math.sqrt(Math.max(1.0 - Math.min(q * q, 0.99), 0.06)));
      const body = Math.min(1.0, mask * invChord * 0.62);
      const rim = mask * THREE.MathUtils.smoothstep(q, 0.62, 0.92) * 0.85;

      const o = (y * S + x) * 4;
      rgba[o]     = Math.round(body * 255);
      rgba[o + 1] = Math.round(rim * 255);
      rgba[o + 2] = Math.round(Math.max(0, Math.min(1, bristle)) * 255);
      rgba[o + 3] = Math.round(mask * 255);
    }
  }

  const tex = new THREE.DataTexture(rgba, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  cachedBrushDabTex = tex;
  return tex;
}

// ============================================================================
// 3. Expressive Watercolor / Gouache Brush-Stroke Sprites (for foliage/accents)
// ============================================================================
function drawSingleWatercolorDab(ctx, x0, y0, ang, len, width, baseHex, edgeHex, alpha = 0.88) {
  const ph1 = Math.random() * 6.28;
  const ph2 = Math.random() * 6.28;
  const curve = (Math.random() - 0.5) * 0.24;

  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);

  const traceDab = (inset = 0, jitterX = 0, jitterY = 0) => {
    const N = 34;
    ctx.beginPath();
    ctx.moveTo(jitterX, jitterY);
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const archY = Math.sin(t * Math.PI) * len * curve;
      const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.72);
      const puddleWobble = 1
        + 0.16 * Math.sin(t * 13.0 + ph1)
        + 0.10 * Math.cos(t * 27.0 + ph2);
      const tipBristle = t > 0.70 ? 0.82 + 0.28 * Math.sin(t * 48.0 + ph1 * 2.0) : 1.0;
      const w = Math.max(0, width * env * puddleWobble * tipBristle - inset);
      ctx.lineTo(t * len + jitterX, archY - w + jitterY);
    }
    for (let i = N; i >= 1; i--) {
      const t = i / N;
      const archY = Math.sin(t * Math.PI) * len * curve;
      const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.72);
      const puddleWobble = 1
        + 0.16 * Math.cos(t * 11.0 + ph2)
        + 0.11 * Math.sin(t * 25.0 + ph1);
      const tipBristle = t > 0.70 ? 0.82 + 0.28 * Math.cos(t * 44.0 + ph2 * 2.0) : 1.0;
      const w = Math.max(0, width * env * puddleWobble * tipBristle - inset);
      ctx.lineTo(t * len + jitterX, archY + w + jitterY);
    }
    ctx.closePath();
  };

  ctx.fillStyle = baseHex;
  for (let pass = 0; pass < 3; pass++) {
    ctx.globalAlpha = (alpha * 0.46) + pass * 0.12;
    traceDab(pass * 2.2, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    ctx.fill();
  }

  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = edgeHex;
  ctx.lineWidth = Math.max(2.0, width * 0.09);
  ctx.lineJoin = 'round';
  traceDab(1.0, 0, 0);
  ctx.stroke();

  const BRISTLES = 9;
  for (let b = 0; b < BRISTLES; b++) {
    const bt = (b / (BRISTLES - 1)) * 2 - 1;
    const startT = 0.52 + Math.random() * 0.22;
    const endT = 0.92 + Math.random() * 0.16;
    const yOff = bt * width * 0.52;
    ctx.globalAlpha = 0.45 + Math.random() * 0.35;
    ctx.strokeStyle = b % 3 === 0 ? edgeHex : baseHex;
    ctx.lineWidth = 1.6 + Math.random() * 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startT * len, yOff * 0.75);
    ctx.quadraticCurveTo(
      ((startT + endT) * 0.5) * len,
      yOff * 0.85 + Math.sin(ph1) * 4,
      endT * len,
      yOff * 0.48 + (Math.random() - 0.5) * 8
    );
    ctx.stroke();
  }

  ctx.save();
  traceDab(0, 0, 0);
  ctx.clip();
  for (let g = 0; g < 6; g++) {
    const gx = (0.18 + Math.random() * 0.65) * len;
    const gy = (Math.random() - 0.5) * width * 1.1;
    const gr = width * (0.35 + Math.random() * 0.45);
    const rad = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
    const lighter = Math.random() < 0.55;
    rad.addColorStop(0, lighter ? 'rgba(252, 249, 240, 0.18)' : 'rgba(22, 38, 48, 0.14)');
    rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = 1.0;
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(gx, gy, gr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.restore();
}

export function makeWatercolorStrokeTexture(palette, { style = 'spruce' } = {}) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDark = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLight = new THREE.Color(palette[2]);

  const hexDark = `#${cDark.getHexString()}`;
  const hexMid = `#${cMid.getHexString()}`;
  const hexLight = `#${cLight.getHexString()}`;
  const hexRim = `#${cDark.clone().multiplyScalar(0.82).getHexString()}`;

  if (style === 'spruce') {
    const strokes = [
      [256, 476, -2.02, 355, 62, hexDark, hexRim, 0.92],
      [256, 476, -1.12, 355, 62, hexDark, hexRim, 0.92],
      [246, 456, -1.80, 395, 68, hexMid, hexDark, 0.95],
      [266, 456, -1.34, 395, 68, hexMid, hexDark, 0.95],
      [256, 444, -1.57, 422, 72, hexLight, hexMid, 0.96],
    ];
    for (const [x, y, a, l, w, col, edge, al] of strokes) {
      drawSingleWatercolorDab(
        ctx,
        x + (Math.random() - 0.5) * 10,
        y + (Math.random() - 0.5) * 8,
        a + (Math.random() - 0.5) * 0.08,
        l,
        w,
        col,
        edge,
        al
      );
    }
  } else {
    const dabs = [
      [226, 430, -2.14, 310, 82, hexDark, hexRim, 0.92],
      [286, 430, -1.00, 310, 82, hexDark, hexRim, 0.92],
      [236, 405, -1.86, 350, 88, hexMid, hexDark, 0.95],
      [276, 405, -1.28, 350, 88, hexMid, hexDark, 0.95],
      [256, 390, -1.57, 368, 92, hexLight, hexMid, 0.96],
    ];
    for (const [x, y, a, l, w, col, edge, al] of dabs) {
      drawSingleWatercolorDab(
        ctx,
        x + (Math.random() - 0.5) * 14,
        y + (Math.random() - 0.5) * 12,
        a + (Math.random() - 0.5) * 0.12,
        l,
        w,
        col,
        edge,
        al
      );
    }
  }

  return splitAlpha(c, hexMid);
}

export function makeLeafSprayTexture(palette, { leaf = 'beech' } = {}) {
  return makeWatercolorStrokeTexture(palette, { style: leaf === 'spruce' ? 'spruce' : 'broadleaf' });
}

export function makeLeafClumpTexture(colors) {
  return makeWatercolorStrokeTexture(colors, { style: 'broadleaf' });
}

// ============================================================================
// 4. Painterly Watercolor Bark, Ground, Stone & Woodgrain Wash Textures
// ============================================================================
export function makeBarkTexture({
  base = '#6f665d',
  crack = 'rgba(42,36,32,1)',
  ridge = 'rgba(168,158,144,1)',
} = {}) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 42; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    drawSingleWatercolorDab(
      ctx,
      x,
      y,
      -Math.PI / 2 + (Math.random() - 0.5) * 0.08,
      90 + Math.random() * 180,
      8 + Math.random() * 18,
      Math.random() < 0.55 ? crack : ridge,
      crack,
      0.16 + Math.random() * 0.14
    );
  }

  for (let i = 0; i < 16; i++) {
    let x = Math.random() * W;
    ctx.strokeStyle = crack;
    ctx.globalAlpha = 0.22 + Math.random() * 0.18;
    ctx.lineWidth = 1.2 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= H; y += 36) {
      x += (Math.random() - 0.5) * 8;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeBirchTexture() {
  return makeBarkTexture({ base: '#d6d0c4', crack: 'rgba(54,50,46,1)', ridge: 'rgba(244,240,232,1)' });
}

export function makeWoodTexture({ base = '#8a6548', grain = '#5c3e28', highlight = '#ad8666' } = {}) {
  const W = 256, H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 65; i++) {
    const y = Math.random() * H;
    ctx.strokeStyle = Math.random() < 0.58 ? grain : highlight;
    ctx.globalAlpha = 0.12 + Math.random() * 0.16;
    ctx.lineWidth = 2.0 + Math.random() * 5.0;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.33, y + (Math.random() - 0.5) * 8, W * 0.66, y + (Math.random() - 0.5) * 8, W, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeGroundTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6c8549';
  ctx.fillRect(0, 0, S, S);

  const washes = ['#5c7640', '#799252', '#869c5b', '#637c48', '#7d8c50'];
  for (let i = 0; i < 140; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 24 + Math.random() * 68;
    const col = washes[(Math.random() * washes.length) | 0];
    const xs = x < r ? [0, S] : x > S - r ? [0, -S] : [0];
    const ys = y < r ? [0, S] : y > S - r ? [0, -S] : [0];
    for (const ox of xs) {
      for (const oy of ys) {
        const g = ctx.createRadialGradient(x + ox, y + oy, r * 0.1, x + ox, y + oy, r);
        g.addColorStop(0, col);
        g.addColorStop(0.75, col);
        g.addColorStop(1, 'rgba(108,133,73,0)');
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeRockTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b9b4a8';
  ctx.fillRect(0, 0, S, S);

  const washes = ['#c8c3b6', '#9ea6b2', '#aba598', '#cfcabe', '#8e96a2'];
  for (let i = 0; i < 95; i++) {
    const col = washes[(Math.random() * washes.length) | 0];
    drawSingleWatercolorDab(
      ctx,
      Math.random() * S,
      Math.random() * S,
      Math.random() * Math.PI * 2,
      55 + Math.random() * 120,
      22 + Math.random() * 44,
      col,
      '#7d828a',
      0.24
    );
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeBedTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a8a69a';
  ctx.fillRect(0, 0, S, S);

  const tones = ['#dfd9cb', '#d0cbbd', '#c2beb2', '#eae5d8', '#b5b4a8', '#c8d0cc'];
  for (let i = 0; i < 1100; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 4.5 + Math.pow(Math.random(), 1.5) * 16.0;
    const ry = r * (0.65 + Math.random() * 0.30);
    const rot = Math.random() * Math.PI;
    const col = tones[(Math.random() * tones.length) | 0];

    const xs = x < 24 ? [0, S] : x > S - 24 ? [0, -S] : [0];
    const ys = y < 24 ? [0, S] : y > S - 24 ? [0, -S] : [0];
    for (const ox of xs) {
      for (const oy of ys) {
        ctx.save();
        ctx.translate(x + ox, y + oy);
        ctx.rotate(rot);
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = '#68726e';
        ctx.beginPath();
        ctx.ellipse(1.2, 1.6, r * 1.06, ry * 1.06, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.85;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeFlowerBushTexture(petal = '#d4689a', centre = '#f8e69c') {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const greens = ['#486b42', '#5f8550', '#7ca165'];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    drawSingleWatercolorDab(
      ctx,
      128 + Math.cos(a) * 14,
      134 + Math.sin(a) * 14,
      a,
      78 + Math.random() * 34,
      24 + Math.random() * 12,
      greens[i % 3],
      '#395734',
      0.88
    );
  }

  const pCol = new THREE.Color(petal);
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 82;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r * 0.88;
    const pr = 6.5 + Math.random() * 5.0;
    const tone = pCol.clone().offsetHSL((Math.random() - 0.5) * 0.03, -0.05, (Math.random() - 0.5) * 0.10);
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = `#${tone.getHexString()}`;
    ctx.beginPath();
    ctx.arc(x, y, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = centre;
    ctx.beginPath();
    ctx.arc(x, y, pr * 0.36, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return splitAlpha(c, '#5f8550');
}

export function makeSedgeTexture() {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const cols = ['#466b45', '#5d8456', '#7ba16c'];
  for (let i = 0; i < 22; i++) {
    const lean = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
    drawSingleWatercolorDab(
      ctx,
      128 + (Math.random() - 0.5) * 28,
      248,
      lean,
      140 + Math.random() * 92,
      7 + Math.random() * 6,
      cols[i % 3],
      '#355436',
      0.88
    );
  }
  return splitAlpha(c, '#5d8456');
}

export function makeFlowerSpikeTexture(base = '#755aa8', tip = '#d2aee6') {
  const W = 128, H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const cb = new THREE.Color(base);
  const ct = new THREE.Color(tip);

  drawSingleWatercolorDab(ctx, 64, 250, -Math.PI / 2, 185, 6, '#4c6e3d', '#36522b', 0.9);
  for (const s of [-1, 1]) {
    drawSingleWatercolorDab(ctx, 64, 224, -Math.PI / 2 + s * 0.72, 48, 11, '#587c46', '#3d5930', 0.88);
  }

  for (let i = 0; i < 42; i++) {
    const t = Math.pow(Math.random(), 0.9);
    const y = H * 0.08 + t * H * 0.54;
    const spread = 6 + t * 15;
    const x = W / 2 + (Math.random() - 0.5) * spread * 2;
    const col = ct.clone().lerp(cb, t * 0.85);
    const r = 4.5 + (1 - t * 0.3) * 4.5;
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = `#${col.getHexString()}`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.2, r * 0.9, (Math.random() - 0.5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return splitAlpha(c, base);
}

export function makeMeadowFlowerTexture() {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
    drawSingleWatercolorDab(ctx, 128 + (Math.random() - 0.5) * 54, 248, a, 120 + Math.random() * 70, 5.5, '#547840', '#3d592d', 0.88);
  }

  const cols = ['#faf5e4', '#f4dc78', '#f8f2dc', '#eab95c'];
  for (let i = 0; i < 7; i++) {
    const bx = 46 + Math.random() * 164;
    const by = 48 + Math.random() * 116;
    const br = 12 + Math.random() * 7;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = cols[i % cols.length];
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + Math.random() * 0.25;
      ctx.beginPath();
      ctx.arc(bx + Math.cos(a) * br * 0.55, by + Math.sin(a) * br * 0.55, br * 0.52, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#d99834';
    ctx.beginPath();
    ctx.arc(bx, by, br * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return splitAlpha(c, '#6c8a4c');
}

export function makeLeafFillTexture(colors = ['#587a46', '#739658', '#96b572']) {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = colors[1];
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 55; i++) {
    drawSingleWatercolorDab(
      ctx,
      Math.random() * S,
      Math.random() * S,
      Math.random() * Math.PI * 2,
      48 + Math.random() * 64,
      18 + Math.random() * 22,
      colors[i % 3],
      colors[0],
      0.45
    );
  }
  ctx.globalAlpha = 1;
  return toTexture(c);
}

export function makeLeafClusterTexture(opts = {}) { return makeWatercolorStrokeTexture(['#486e4a', '#689162', '#90b580'], opts).map; }
export function makePagodaBranchTexture(colors) { return makeWatercolorStrokeTexture(colors, { style: 'broadleaf' }).map; }
export function makeGinkgoBranchTexture(colors) { return makeWatercolorStrokeTexture(colors, { style: 'broadleaf' }).map; }
export function makeLeafBlobTexture(colors) { return makeLeafFillTexture(colors); }
export function makeNeedleBranchTexture(colors) { return makeWatercolorStrokeTexture(colors, { style: 'spruce' }).map; }
export function makeSpruceTopTexture(colors) { return makeWatercolorStrokeTexture(colors, { style: 'spruce' }).map; }
export function makeFoamStreakTexture() {
  const W = 256, H = 128;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  drawSingleWatercolorDab(ctx, 24, 64, 0, 190, 36, '#ffffff', '#dce6e8', 0.7);
  return toTexture(c);
}
