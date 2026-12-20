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
// 1. HakimiHamizi / Ghibli Chunky Gouache Broadleaf Cluster (`makeCozyBroadleafTexture`)
//    Lush, opaque-centered billowing foliage cushion built from broad flat-brush
//    rounded gouache leaf-dabs (refs 30, 31, 46 — zero sparse spiky twig holes!).
// ============================================================================
function drawGouacheDab(ctx, x, y, ang, rx, ry, fillHex, alpha = 0.995) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fillHex;
  ctx.beginPath();
  ctx.moveTo(-rx, 0);
  ctx.bezierCurveTo(-rx * 0.85, -ry * 1.05, rx * 0.55, -ry * 1.02, rx, 0);
  ctx.bezierCurveTo(rx * 0.55, ry * 1.02, -rx * 0.85, ry * 1.05, -rx, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function makeCozyBroadleafTexture(
  palette = ['#1b4d34', '#2c7844', '#56a64c', '#82c45e']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDeep = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const cTip = new THREE.Color(palette[3] || palette[2]);
  const tmp = new THREE.Color();

  // Pass 1: Plush, solid opaque billowing cloud-dome heart (eliminates sparse noisy holes!)
  const heartLobes = [
    { x: 256, y: 276, r: 122 },
    { x: 178, y: 266, r: 96 },
    { x: 334, y: 264, r: 96 },
    { x: 214, y: 194, r: 92 },
    { x: 298, y: 192, r: 92 },
    { x: 256, y: 162, r: 86 },
  ];
  for (const lb of heartLobes) {
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * lb.r * 0.56;
      const rx = 38 + Math.random() * 24;
      const ry = rx * (0.64 + Math.random() * 0.18);
      tmp.copy(cDeep).lerp(cMid, 0.25 + Math.random() * 0.45);
      tmp.offsetHSL((Math.random() - 0.5) * 0.012, 0, (Math.random() - 0.5) * 0.03);
      drawGouacheDab(ctx, lb.x + Math.cos(a) * d, lb.y + Math.sin(a) * d, a + (Math.random() - 0.5) * 0.8, rx, ry, `#${tmp.getHexString()}`);
    }
  }

  // Pass 2: Mid-layer chunky flat-brush gouache dabs sculpting billowing sub-clusters (ref 31!)
  const midClusters = [
    { x: 140, y: 292, count: 9, rad: 46 },
    { x: 372, y: 288, count: 9, rad: 46 },
    { x: 136, y: 204, count: 9, rad: 44 },
    { x: 376, y: 200, count: 9, rad: 44 },
    { x: 192, y: 132, count: 9, rad: 42 },
    { x: 320, y: 130, count: 9, rad: 42 },
    { x: 256, y: 112, count: 10, rad: 44 },
    { x: 256, y: 220, count: 12, rad: 62 },
  ];
  for (const cl of midClusters) {
    const outAng = Math.atan2(cl.y - 260, cl.x - 256);
    for (let k = 0; k < cl.count; k++) {
      const a = outAng + (Math.random() - 0.5) * 2.2;
      const d = Math.random() * cl.rad;
      const rx = 32 + Math.random() * 20;
      const ry = rx * (0.58 + Math.random() * 0.16);
      tmp.copy(cMid).lerp(cLit, 0.25 + Math.random() * 0.55);
      tmp.offsetHSL((Math.random() - 0.5) * 0.014, 0, (Math.random() - 0.5) * 0.035);
      drawGouacheDab(ctx, cl.x + Math.cos(a) * d, cl.y + Math.sin(a) * d, a, rx, ry, `#${tmp.getHexString()}`);
    }
  }

  // Pass 3: Scalloped outer rim clusters of chunky 3-4 leaf gouache bursts (ref 31 crisp painterly silhouette!)
  const rimCount = 26;
  for (let i = 0; i < rimCount; i++) {
    const t = i / rimCount;
    const ang = -Math.PI * 1.18 + t * Math.PI * 1.36;
    const rxHull = 178 + Math.sin(i * 3.1) * 18;
    const ryHull = 166 + Math.cos(i * 2.7) * 16;
    const cx = 256 + Math.cos(ang) * rxHull;
    const cy = 248 + Math.sin(ang) * ryHull;
    for (let j = 0; j < 3; j++) {
      const la = ang + (j - 1) * 0.52 + (Math.random() - 0.5) * 0.22;
      const rx = 24 + Math.random() * 14;
      const ry = rx * (0.52 + Math.random() * 0.14);
      tmp.copy(cLit).lerp(cTip, 0.30 + Math.random() * 0.65);
      tmp.offsetHSL((Math.random() - 0.5) * 0.015, 0, (Math.random() - 0.5) * 0.035);
      drawGouacheDab(ctx, cx + Math.cos(la) * 14, cy + Math.sin(la) * 14, la, rx, ry, `#${tmp.getHexString()}`);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// ============================================================================
// 2. HakimiHamizi Lush Billowing Evergreen Foliage Tuft (`makeCozyPineBoughTexture`)
//    Plush, full-bodied Ghibli cypress/cedar painterly tuft (refs 30 left & 46
//    center — dense billowing viridian clusters, ZERO bare horizontal sticks!).
// ============================================================================
export function makeCozyPineBoughTexture(
  palette = ['#133828', '#226240', '#489452']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDark = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const tmp = new THREE.Color();

  // Pass 1: Solid opaque tapered evergreen puff body (bottom broad -> top pointed flame)
  for (let row = 0; row < 10; row++) {
    const t = row / 9;
    const cy = 415 - t * 305;
    const halfW = (1.0 - Math.pow(t, 1.15) * 0.78) * 142 + 24;
    const nDabs = Math.max(4, Math.round(9 - t * 4));
    for (let k = 0; k < nDabs; k++) {
      const f = nDabs === 1 ? 0 : (k / (nDabs - 1)) * 2 - 1;
      const bx = 256 + f * halfW * (0.85 + Math.random() * 0.20);
      const by = cy + (Math.random() - 0.5) * 26;
      const ang = -Math.PI * 0.5 + f * 0.55 + (Math.random() - 0.5) * 0.35;
      const rx = (38 + Math.random() * 18) * (1.05 - t * 0.32);
      const ry = rx * (0.64 + Math.random() * 0.16);
      tmp.copy(cDark).lerp(cMid, 0.22 + t * 0.35 + Math.random() * 0.22);
      drawGouacheDab(ctx, bx, by, ang, rx, ry, `#${tmp.getHexString()}`);
    }
  }

  // Pass 2: Layered billowing mid-viridian gouache tufts with scalloped evergreen silhouette
  for (let row = 0; row < 12; row++) {
    const t = row / 11;
    const cy = 402 - t * 316;
    const halfW = (1.0 - Math.pow(t, 1.12) * 0.80) * 158 + 18;
    const nDabs = Math.max(3, Math.round(8 - t * 4));
    for (let k = 0; k < nDabs; k++) {
      const f = nDabs === 1 ? 0 : (k / (nDabs - 1)) * 2 - 1;
      const bx = 256 + f * halfW * (0.88 + Math.random() * 0.18);
      const by = cy + Math.abs(f) * 16 + (Math.random() - 0.5) * 18;
      const ang = -Math.PI * 0.5 + f * 0.68 + (Math.random() - 0.5) * 0.28;
      const rx = (32 + Math.random() * 15) * (1.02 - t * 0.30);
      const ry = rx * (0.58 + Math.random() * 0.15);
      tmp.copy(cMid).lerp(cLit, 0.20 + t * 0.45 + (1 - Math.abs(f)) * 0.22);
      tmp.offsetHSL((Math.random() - 0.5) * 0.012, 0, (Math.random() - 0.5) * 0.03);
      drawGouacheDab(ctx, bx, by, ang, rx, ry, `#${tmp.getHexString()}`);
    }
  }

  // Pass 3: Sunlit top-crest painterly leaf bursts along the central spine & outer tips
  for (let row = 0; row < 9; row++) {
    const t = row / 8;
    const cy = 370 - t * 295;
    const halfW = (1.0 - t * 0.78) * 95;
    for (let k = 0; k < 3; k++) {
      const f = (k - 1) * (0.55 + Math.random() * 0.40);
      const bx = 256 + f * halfW;
      const by = cy + (Math.random() - 0.5) * 18;
      const ang = -Math.PI * 0.5 + f * 0.45 + (Math.random() - 0.5) * 0.25;
      const rx = (25 + Math.random() * 12) * (1.0 - t * 0.28);
      const ry = rx * 0.58;
      tmp.copy(cMid).lerp(cLit, 0.55 + t * 0.38);
      drawGouacheDab(ctx, bx, by, ang, rx, ry, `#${tmp.getHexString()}`);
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
