import * as THREE from 'three';

// ============================================================================
// Cozy Country Procedural Botanical & Mineral Texture Engine (`src/textures.js`)
//   - Broadleaf Sprig Rosettes: lush inner leaf cushion + crisp individual
//     ovate-pointed rim leaves with dilated alpha-bleed RGB edges for 4x MSAA.
//   - Plush Layered Conifer Needle Pads: solid overlapping pine-frond core +
//     crisp serrated needle-fan perimeter so boughs stay velvety and full at
//     all mipmap distances (zero noisy sub-pixel confetti).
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

// Separates RGB color from alphaMap while dilating foreground colors outward
// across transparent pixels — prevents dark/white mipmap fringes on alpha cutouts.
function splitAlpha(src, bg) {
  const { width: W, height: H } = src;
  const col = canvas(W, H);
  const cx = col.getContext('2d');
  cx.fillStyle = bg;
  cx.fillRect(0, 0, W, H);
  for (const r of [18, 12, 7, 3.5, 1.5]) {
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

function drawPointedLeaf(ctx, x, y, ang, len, wid, fillHex, veinHex = null, alpha = 0.99) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fillHex;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.26, -wid, len * 0.70, -wid * 0.86, len, 0);
  ctx.bezierCurveTo(len * 0.70, wid * 0.86, len * 0.26, wid, 0, 0);
  ctx.closePath();
  ctx.fill();

  if (veinHex) {
    ctx.globalAlpha = alpha * 0.30;
    ctx.strokeStyle = veinHex;
    ctx.lineWidth = Math.max(1.1, wid * 0.11);
    ctx.beginPath();
    ctx.moveTo(len * 0.08, 0);
    ctx.lineTo(len * 0.80, 0);
    ctx.stroke();
  }
  ctx.restore();
}

// ============================================================================
// 1. Cozy Country Crisp Multi-Leaf Botanical Sprig (`makeCozyBroadleafTexture`)
//    Compact cluster of ~95 crisp ovate-pointed leaves: dense overlapping inner
//    rosette heart + distinct individual outer leaves for razor-clean rim detail.
// ============================================================================
export function makeCozyBroadleafTexture(
  palette = ['#66782a', '#93a43e', '#c2c858', '#d6da6c']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDeep = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const cTip = new THREE.Color(palette[3] || palette[2]);

  // Subtle short stem petiole tucked cleanly inside the lower cluster base
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#33271a';
  ctx.globalAlpha = 0.68;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(256, 462);
  ctx.quadraticCurveTo(253, 355, 255, 245);
  ctx.stroke();

  const nodes = [
    // Tier 0: Plush overlapping inner cushion (prevents pinholes & anchors deep olive AO)
    { x: 256, y: 336, tier: 0, count: 8, spread: 24, size: 1.06 },
    { x: 206, y: 298, tier: 0, count: 7, spread: 24, size: 1.04 },
    { x: 306, y: 296, tier: 0, count: 7, spread: 24, size: 1.04 },
    { x: 256, y: 256, tier: 0, count: 9, spread: 26, size: 1.08 },
    { x: 208, y: 230, tier: 0, count: 7, spread: 22, size: 1.02 },
    { x: 304, y: 228, tier: 0, count: 7, spread: 22, size: 1.02 },
    // Tier 1: Mid-rosette leaves
    { x: 148, y: 282, tier: 1, count: 6, spread: 20, size: 0.96 },
    { x: 364, y: 278, tier: 1, count: 6, spread: 20, size: 0.96 },
    { x: 162, y: 204, tier: 1, count: 6, spread: 20, size: 0.96 },
    { x: 350, y: 200, tier: 1, count: 6, spread: 20, size: 0.96 },
    { x: 256, y: 184, tier: 1, count: 7, spread: 22, size: 0.98 },
    // Tier 2: Crisp individual outer rim leaves (Cozy Country single-leaf silhouette!)
    { x: 102, y: 246, tier: 2, count: 4, spread: 14, size: 0.84 },
    { x: 410, y: 240, tier: 2, count: 4, spread: 14, size: 0.84 },
    { x: 118, y: 158, tier: 2, count: 4, spread: 15, size: 0.86 },
    { x: 394, y: 154, tier: 2, count: 4, spread: 15, size: 0.86 },
    { x: 186, y: 116, tier: 2, count: 4, spread: 15, size: 0.86 },
    { x: 326, y: 114, tier: 2, count: 4, spread: 15, size: 0.86 },
    { x: 256, y: 94,  tier: 2, count: 5, spread: 16, size: 0.88 },
  ];

  const tmp = new THREE.Color();
  for (const nd of nodes) {
    const baseAngle = Math.atan2(nd.y - 282, nd.x - 256);
    for (let k = 0; k < nd.count; k++) {
      const fan = ((k / Math.max(1, nd.count - 1)) - 0.5) * 2.15 + (Math.random() - 0.5) * 0.36;
      const ang = baseAngle + fan;
      const ox = nd.x + (Math.random() - 0.5) * nd.spread;
      const oy = nd.y + (Math.random() - 0.5) * nd.spread;
      const len = (40 + Math.random() * 18) * nd.size;
      const wid = len * (0.40 + Math.random() * 0.07);

      if (nd.tier === 0) tmp.copy(cDeep).lerp(cMid, Math.random() * 0.42);
      else if (nd.tier === 1) tmp.copy(cMid).lerp(cLit, 0.25 + Math.random() * 0.55);
      else tmp.copy(cLit).lerp(cTip, 0.32 + Math.random() * 0.65);

      tmp.offsetHSL((Math.random() - 0.5) * 0.016, (Math.random() - 0.5) * 0.035, (Math.random() - 0.5) * 0.04);
      const vein = tmp.clone().offsetHSL(0, -0.04, 0.08);
      drawPointedLeaf(ctx, ox, oy, ang, len, wid, `#${tmp.getHexString()}`, `#${vein.getHexString()}`, 0.995);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// ============================================================================
// 2. Cozy Country Plush Layered Pine-Needle Bough Pad (`makeCozyPineBoughTexture`)
//    Dense overlapping conifer frond sweeps along an arched bough spine:
//    velvety solid interior core + crisp serrated pine-needle fans at the rim
//    so boughs never dissolve into sparse noisy dots at mipmap levels!
// ============================================================================
export function makeCozyPineBoughTexture(
  palette = ['#243818', '#48662c', '#769448']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDark = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);

  // Central woody twig spine (completely enveloped by dense needle fans above)
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#2c2016';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(256, 476);
  ctx.quadraticCurveTo(254, 280, 256, 76);
  ctx.stroke();

  // Helper: draws a plush fan of 7 overlapping pine needles from a twig bud
  const drawNeedleFan = (bx, by, centerAng, spreadAng, len, wid, hex) => {
    const N = 7;
    for (let i = 0; i < N; i++) {
      const f = (i / (N - 1)) - 0.5;
      const a = centerAng + f * spreadAng + (Math.random() - 0.5) * 0.08;
      const l = len * (1.0 - Math.abs(f) * 0.24) * (0.92 + Math.random() * 0.16);
      drawPointedLeaf(ctx, bx, by, a, l, wid, hex, null, 0.99);
    }
  };

  // 3-pass layered conifer bough pads from base (y=446) to terminal tip (y=72)
  const tmp = new THREE.Color();

  // Pass 1: Deep shaded underside conifer cushion (solidifies the bough body!)
  for (let row = 0; row < 11; row++) {
    const t = row / 10; // 0 = base, 1 = tip
    const cy = 442 - t * 336;
    const spanW = 148 * Math.sin(Math.pow(t, 0.58) * Math.PI * 0.88) + 42;
    for (const side of [-1, 0, 1]) {
      const bx = 256 + side * spanW * (0.34 + Math.random() * 0.22);
      const by = cy + (Math.random() - 0.5) * 14;
      const ang = -Math.PI * 0.5 + side * (0.58 + (1 - t) * 0.28);
      tmp.copy(cDark).lerp(cMid, 0.18 + t * 0.15);
      drawNeedleFan(bx, by, ang, 1.35, 68 + (1 - t) * 18, 9.8, `#${tmp.getHexString()}`);
    }
  }

  // Pass 2: Rich mid-tone overlapping side & upper conifer fans (serrated pine silhouette!)
  for (let row = 0; row < 13; row++) {
    const t = row / 12;
    const cy = 434 - t * 344;
    const spanW = 162 * Math.sin(Math.pow(t, 0.56) * Math.PI * 0.90) + 34;
    for (const side of [-1, -0.45, 0.45, 1]) {
      const bx = 256 + side * spanW * (0.48 + Math.random() * 0.18);
      const by = cy + Math.abs(side) * 10 + (Math.random() - 0.5) * 10;
      const ang = -Math.PI * 0.5 + side * (0.72 + (1 - t) * 0.22);
      tmp.copy(cMid).lerp(cLit, 0.15 + Math.max(0, 1 - Math.abs(side) * 0.5) * 0.28 + t * 0.20);
      tmp.offsetHSL((Math.random() - 0.5) * 0.014, 0, (Math.random() - 0.5) * 0.03);
      drawNeedleFan(bx, by, ang, 1.18, 60 + (1 - t) * 14, 8.2, `#${tmp.getHexString()}`);
    }
  }

  // Pass 3: Sunlit top crest needle tufts along the crown ridge & tip rosette
  for (let row = 0; row < 10; row++) {
    const t = row / 9;
    const cy = 408 - t * 324;
    const ridgeSpread = (1 - t * 0.55) * 58;
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? -1 : 1;
      const bx = 256 + s * ridgeSpread * (0.25 + Math.random() * 0.55);
      const by = cy + (Math.random() - 0.5) * 12;
      const ang = -Math.PI * 0.5 + s * (0.36 + Math.random() * 0.26);
      tmp.copy(cMid).lerp(cLit, 0.58 + t * 0.34);
      tmp.offsetHSL((Math.random() - 0.5) * 0.014, 0, (Math.random() - 0.5) * 0.03);
      drawNeedleFan(bx, by, ang, 1.05, 50 + (1 - t) * 10, 7.2, `#${tmp.getHexString()}`);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// ============================================================================
// 3. Cozy Country Fluffy Meadow Shrub Spray (Kept for backwards compatibility)
// ============================================================================
export function makeCozyShrubTexture(
  palette = ['#2e4414', '#557424', '#86a236']
) {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDark = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);

  const tmp = new THREE.Color();
  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 18 : pass === 1 ? 22 : 18;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI * (0.08 + 0.84 * Math.random());
      const r = (pass === 0 ? 16 : pass === 1 ? 34 : 56) + Math.random() * 44;
      const lx = 128 + Math.cos(a) * r;
      const ly = 188 + Math.sin(a) * r * 0.92;
      const len = 20 + Math.random() * 14;
      const wid = len * (0.36 + Math.random() * 0.08);
      const lAng = a + (Math.random() - 0.5) * 0.95;

      if (pass === 0) tmp.copy(cDark).lerp(cMid, Math.random() * 0.35);
      else if (pass === 1) tmp.copy(cMid).lerp(cLit, Math.random() * 0.45);
      else tmp.copy(cLit).offsetHSL((Math.random() - 0.5) * 0.02, 0, (Math.random() - 0.5) * 0.04);

      drawPointedLeaf(ctx, lx, ly, lAng, len, wid, `#${tmp.getHexString()}`, null, 0.98);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// Legacy texture wrappers kept for full module compatibility
export function makeWatercolorStrokeTexture(palette, { style = 'spruce' } = {}) {
  return style === 'spruce' ? makeCozyPineBoughTexture(palette) : makeCozyBroadleafTexture(palette);
}
export function makeLeafSprayTexture(palette, { leaf = 'beech' } = {}) {
  return leaf === 'spruce' ? makeCozyPineBoughTexture(palette) : makeCozyBroadleafTexture(palette);
}
export function makeLeafClumpTexture(colors) {
  return makeCozyBroadleafTexture(colors);
}
export function makePaperTexture() {
  const rgba = new Uint8Array([128, 128, 128, 128]);
  const tex = new THREE.DataTexture(rgba, 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.needsUpdate = true;
  return tex;
}
export function makeBrushDabTexture() {
  return makePaperTexture();
}

// ============================================================================
// 4. Bark, Turf, Cool Limestone Rock & Riverbed Cobble Textures
// ============================================================================
export function makeBarkTexture({
  base = '#32261a',
  crack = 'rgba(18,13,9,1)',
  ridge = 'rgba(78,62,46,1)',
} = {}) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 48; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const h = 70 + Math.random() * 180;
    const w = 4 + Math.random() * 12;
    ctx.globalAlpha = 0.16 + Math.random() * 0.16;
    ctx.fillStyle = Math.random() < 0.55 ? crack : ridge;
    ctx.fillRect(x, y, w, h);
  }

  for (let i = 0; i < 18; i++) {
    let x = Math.random() * W;
    ctx.strokeStyle = crack;
    ctx.globalAlpha = 0.24 + Math.random() * 0.18;
    ctx.lineWidth = 1.2 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= H; y += 36) {
      x += (Math.random() - 0.5) * 6;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeBirchTexture() {
  return makeBarkTexture({ base: '#cfc8ba', crack: 'rgba(46,42,36,1)', ridge: 'rgba(240,236,226,1)' });
}

export function makeWoodTexture({ base = '#6f4e37', grain = '#462e1e', highlight = '#8f6a4e' } = {}) {
  const W = 256, H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 70; i++) {
    const y = Math.random() * H;
    ctx.strokeStyle = Math.random() < 0.6 ? grain : highlight;
    ctx.globalAlpha = 0.14 + Math.random() * 0.18;
    ctx.lineWidth = 1.8 + Math.random() * 4.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.33, y + (Math.random() - 0.5) * 7, W * 0.66, y + (Math.random() - 0.5) * 7, W, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeGroundTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7b9934';
  ctx.fillRect(0, 0, S, S);

  const washes = ['#6d8b2c', '#87a53b', '#93b043', '#668328', '#8da83c'];
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 24 + Math.random() * 72;
    const col = washes[(Math.random() * washes.length) | 0];
    const xs = x < r ? [0, S] : x > S - r ? [0, -S] : [0];
    const ys = y < r ? [0, S] : y > S - r ? [0, -S] : [0];
    for (const ox of xs) {
      for (const oy of ys) {
        const g = ctx.createRadialGradient(x + ox, y + oy, r * 0.1, x + ox, y + oy, r);
        g.addColorStop(0, col);
        g.addColorStop(0.7, col);
        g.addColorStop(1, 'rgba(123,153,52,0)');
        ctx.globalAlpha = 0.24;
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

// Cool-neutral weathered limestone / slate rock texture matching Cozy Country boulders
export function makeRockTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a4aaae';
  ctx.fillRect(0, 0, S, S);

  const strata = ['#b6bcbf', '#90989e', '#aeb4b7', '#808991', '#c2c7c9'];
  for (let i = 0; i < 110; i++) {
    const y = Math.random() * S;
    const x = Math.random() * S;
    const w = 60 + Math.random() * 180;
    const h = 10 + Math.random() * 34;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((Math.random() - 0.5) * 0.30);
    ctx.globalAlpha = 0.16 + Math.random() * 0.15;
    ctx.fillStyle = strata[(Math.random() * strata.length) | 0];
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp mineral cleavage fracture lines
  for (let i = 0; i < 42; i++) {
    const y = Math.random() * S;
    ctx.strokeStyle = Math.random() < 0.62 ? '#727b83' : '#cbd0d2';
    ctx.globalAlpha = 0.15 + Math.random() * 0.13;
    ctx.lineWidth = 1.0 + Math.random() * 2.0;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 32; x <= S; x += 32) {
      ctx.lineTo(x, y + (Math.random() - 0.5) * 9);
    }
    ctx.stroke();
  }

  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeBedTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#868e92';
  ctx.fillRect(0, 0, S, S);

  const tones = ['#aeb5b8', '#9aa2a6', '#858e94', '#bcc2c4', '#768086', '#a4acb0'];
  for (let i = 0; i < 1100; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 4.5 + Math.pow(Math.random(), 1.5) * 15.5;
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
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#4e5860';
        ctx.beginPath();
        ctx.ellipse(1.2, 1.5, r * 1.06, ry * 1.06, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.88;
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

// Legacy flower/reed texture exports preserved for full compatibility
export function makeFlowerSpikeTexture(base = '#b86ea2', tip = '#f3bedf') {
  const c = canvas(64, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = tip;
  ctx.beginPath();
  ctx.ellipse(32, 54, 14, 42, 0, 0, Math.PI * 2);
  ctx.fill();
  return splitAlpha(c, base);
}
export function makeMeadowFlowerTexture() {
  const c = canvas(64, 64);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f8f9f0';
  ctx.beginPath();
  ctx.arc(32, 32, 18, 0, Math.PI * 2);
  ctx.fill();
  return splitAlpha(c, '#a8b874');
}
export function makeCatkinReedTexture() {
  return makeCozyShrubTexture(['#6c842c', '#98ae3e', '#e2d06e']);
}
export function makeFlowerBushTexture(petal = '#e49ec8') {
  return makeCozyShrubTexture(['#344c16', '#5e7e28', petal]);
}
export function makeSedgeTexture() {
  return makeCozyShrubTexture(['#4a6820', '#698a2e', '#8eab3c']);
}
export function makeLeafFillTexture(colors = ['#4e6c22', '#739232', '#9db646']) {
  const S = 128;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = colors[1];
  ctx.fillRect(0, 0, S, S);
  return toTexture(c);
}
export function makeLeafClusterTexture() { return makeCozyBroadleafTexture().map; }
export function makePagodaBranchTexture(colors) { return makeCozyBroadleafTexture(colors).map; }
export function makeGinkgoBranchTexture(colors) { return makeCozyBroadleafTexture(colors).map; }
export function makeLeafBlobTexture(colors) { return makeLeafFillTexture(colors); }
export function makeNeedleBranchTexture(colors) { return makeCozyPineBoughTexture(colors).map; }
export function makeSpruceTopTexture(colors) { return makeCozyPineBoughTexture(colors).map; }
export function makeFoamStreakTexture() {
  const W = 256, H = 128;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(244,248,250,0.85)';
  ctx.beginPath();
  ctx.ellipse(128, 64, 98, 28, 0, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}
