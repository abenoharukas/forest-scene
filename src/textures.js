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
// 1. HakimiHamizi Directional Branching Broadleaf Spray (`makeCozyBroadleafTexture`)
//    Matches refs 47 (right), 30 (top), 46 (top), 31:
//    - Grows directionally from a dark-umber twig petiole at bottom (v=0) into
//      7 asymmetric branching twigs clothed in crisp individual pointed gouache
//      leaves & 3-leaf outer tips — real sky pockets, ZERO circular clay balls!
// ============================================================================
export function makeCozyBroadleafTexture(
  palette = ['#1b5a3c', '#2e864c', '#5eb858', '#96d86c']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDeep = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const cTip = new THREE.Color(palette[3] || palette[2]);
  const tmp = new THREE.Color();

  // Expressive dark-umber branching twigs growing upward from petiole base (256, 468)
  ctx.strokeStyle = '#241a12';
  ctx.lineCap = 'round';
  const twigs = [
    { x0: 256, y0: 472, x1: 256, y1: 112, w: 5.5, n: 10 }, // central leader twig
    { x0: 256, y0: 416, x1: 118, y1: 318, w: 3.8, n: 7 },  // lower-left sweeping twig
    { x0: 256, y0: 408, x1: 394, y1: 312, w: 3.8, n: 7 },  // lower-right sweeping twig
    { x0: 256, y0: 342, x1: 102, y1: 214, w: 3.4, n: 8 },  // mid-left wide twig
    { x0: 256, y0: 336, x1: 410, y1: 208, w: 3.4, n: 8 },  // mid-right wide twig
    { x0: 256, y0: 248, x1: 158, y1: 128, w: 2.8, n: 6 },  // upper-left fork
    { x0: 256, y0: 242, x1: 356, y1: 124, w: 2.8, n: 6 },  // upper-right fork
  ];

  for (const tw of twigs) {
    ctx.lineWidth = tw.w;
    ctx.beginPath();
    ctx.moveTo(tw.x0, tw.y0);
    ctx.quadraticCurveTo((tw.x0 + tw.x1) * 0.5, (tw.y0 + tw.y1) * 0.5 + 14, tw.x1, tw.y1);
    ctx.stroke();
  }

  // Pass 1: Deeper shadow-layer leaves tucked closer to twig forks (gives layered depth!)
  for (const tw of twigs) {
    const baseAng = Math.atan2(tw.y1 - tw.y0, tw.x1 - tw.x0);
    for (let i = 1; i < tw.n; i++) {
      const f = i / tw.n;
      const px = tw.x0 + (tw.x1 - tw.x0) * f;
      const py = tw.y0 + (tw.y1 - tw.y0) * f;
      for (const side of [-1, 1]) {
        const ang = baseAng + side * (0.62 + Math.random() * 0.36);
        const len = (36 + Math.random() * 18) * (1.06 - f * 0.24);
        const wid = len * (0.42 + Math.random() * 0.10);
        tmp.copy(cDeep).lerp(cMid, 0.22 + f * 0.34 + Math.random() * 0.18);
        tmp.offsetHSL((Math.random() - 0.5) * 0.014, 0, (Math.random() - 0.5) * 0.03);
        drawPointedLeaf(ctx, px, py, ang, len, wid, `#${tmp.getHexString()}`, null, 0.99);
      }
    }
  }

  // Pass 2: Main vibrant emerald gouache leaves alternating along each twig
  for (const tw of twigs) {
    const baseAng = Math.atan2(tw.y1 - tw.y0, tw.x1 - tw.x0);
    for (let i = 1; i <= tw.n; i++) {
      const f = i / tw.n;
      const px = tw.x0 + (tw.x1 - tw.x0) * f + (Math.random() - 0.5) * 10;
      const py = tw.y0 + (tw.y1 - tw.y0) * f + (Math.random() - 0.5) * 10;
      const side = i % 2 === 0 ? 1 : -1;
      for (let k = 0; k < 2; k++) {
        const sgn = k === 0 ? side : -side;
        const ang = baseAng + sgn * (0.45 + Math.random() * 0.42);
        const len = (34 + Math.random() * 18) * (1.08 - f * 0.22);
        const wid = len * (0.38 + Math.random() * 0.10);
        tmp.copy(cMid).lerp(cLit, 0.24 + f * 0.44 + Math.random() * 0.22);
        tmp.offsetHSL((Math.random() - 0.5) * 0.015, 0, (Math.random() - 0.5) * 0.035);
        drawPointedLeaf(ctx, px, py, ang, len, wid, `#${tmp.getHexString()}`, null, 0.99);
      }
    }

    // Crisp feathery 3-leaf terminal sprig at every twig tip (silhouette detail!)
    for (let j = -1; j <= 1; j++) {
      const ang = baseAng + j * 0.44 + (Math.random() - 0.5) * 0.16;
      const len = (j === 0 ? 38 : 30) + Math.random() * 12;
      const wid = len * 0.36;
      tmp.copy(cLit).lerp(cTip, 0.40 + Math.random() * 0.55);
      drawPointedLeaf(ctx, tw.x1, tw.y1, ang, len, wid, `#${tmp.getHexString()}`, null, 0.99);
    }
  }

  // Pass 3: Sunlit leaf-tip accents scattered along upper half of spray
  for (const tw of twigs) {
    const baseAng = Math.atan2(tw.y1 - tw.y0, tw.x1 - tw.x0);
    for (let k = 0; k < 3; k++) {
      const f = 0.48 + Math.random() * 0.46;
      const px = tw.x0 + (tw.x1 - tw.x0) * f + (Math.random() - 0.5) * 18;
      const py = tw.y0 + (tw.y1 - tw.y0) * f + (Math.random() - 0.5) * 16;
      const ang = baseAng + (Math.random() - 0.5) * 1.1;
      const len = 24 + Math.random() * 13;
      tmp.copy(cLit).lerp(cTip, 0.52 + Math.random() * 0.46);
      drawPointedLeaf(ctx, px, py, ang, len, len * 0.38, `#${tmp.getHexString()}`, null, 0.99);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// ============================================================================
// 2. HakimiHamizi Sweeping Japanese Cedar Bough Frond (`makeCozyPineBoughTexture`)
//    Matches refs 30 (left evergreen spires) & 46 (center evergreen):
//    - Grows directionally from bough attachment (256, 472) into a wide,
//      feathery 7-rib Japanese cedar frond fan with serrated needle tufts!
// ============================================================================
export function makeCozyPineBoughTexture(
  palette = ['#144530', '#247248', '#52aa58']
) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const cDark = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const tmp = new THREE.Color();

  // Central woody bough rib + 6 lateral cedar frond ribs fanning upward/outward
  ctx.strokeStyle = '#231a12';
  ctx.lineCap = 'round';
  const ribs = [
    { x0: 256, y0: 472, x1: 256, y1: 68, w: 5.5, n: 12 },
    { x0: 256, y0: 422, x1: 98, y1: 288, w: 3.6, n: 8 },
    { x0: 256, y0: 416, x1: 414, y1: 282, w: 3.6, n: 8 },
    { x0: 256, y0: 336, x1: 86, y1: 186, w: 3.2, n: 8 },
    { x0: 256, y0: 330, x1: 426, y1: 182, w: 3.2, n: 8 },
    { x0: 256, y0: 236, x1: 142, y1: 108, w: 2.6, n: 6 },
    { x0: 256, y0: 232, x1: 370, y1: 104, w: 2.6, n: 6 },
  ];

  for (const rb of ribs) {
    ctx.lineWidth = rb.w;
    ctx.beginPath();
    ctx.moveTo(rb.x0, rb.y0);
    ctx.lineTo(rb.x1, rb.y1);
    ctx.stroke();
  }

  // Pass 1: Deep forest-emerald dense back needle plumes along every rib (zero thin stick erosion!)
  for (const rb of ribs) {
    const baseAng = Math.atan2(rb.y1 - rb.y0, rb.x1 - rb.x0);
    for (let i = 1; i <= rb.n; i++) {
      const f = i / rb.n;
      const px = rb.x0 + (rb.x1 - rb.x0) * f;
      const py = rb.y0 + (rb.y1 - rb.y0) * f;
      for (const side of [-1, 1]) {
        const ang = baseAng + side * (0.46 + Math.random() * 0.32);
        const len = (54 + Math.random() * 22) * (1.10 - f * 0.26);
        const wid = len * 0.38;
        tmp.copy(cDark).lerp(cMid, 0.18 + f * 0.34 + Math.random() * 0.16);
        drawPointedLeaf(ctx, px, py, ang, len, wid, `#${tmp.getHexString()}`, null, 0.99);
      }
    }
  }

  // Pass 2: Feathery mid-emerald serrated needle bursts fanning outward
  for (const rb of ribs) {
    const baseAng = Math.atan2(rb.y1 - rb.y0, rb.x1 - rb.x0);
    for (let i = 1; i <= rb.n; i++) {
      const f = i / rb.n;
      const px = rb.x0 + (rb.x1 - rb.x0) * f;
      const py = rb.y0 + (rb.y1 - rb.y0) * f;
      for (let j = -1; j <= 1; j++) {
        const ang = baseAng + j * 0.40 + (Math.random() - 0.5) * 0.16;
        const len = (44 + Math.random() * 18) * (1.08 - f * 0.24);
        const wid = len * 0.35;
        tmp.copy(cMid).lerp(cLit, 0.22 + f * 0.48 + Math.random() * 0.18);
        tmp.offsetHSL((Math.random() - 0.5) * 0.012, 0, (Math.random() - 0.5) * 0.025);
        drawPointedLeaf(ctx, px, py, ang, len, wid, `#${tmp.getHexString()}`, null, 0.99);
      }
    }

    // Pointed feathery tip tuft at the end of every cedar rib
    for (let j = -1; j <= 1; j++) {
      const ang = baseAng + j * 0.32;
      const len = (j === 0 ? 44 : 34) + Math.random() * 12;
      tmp.copy(cMid).lerp(cLit, 0.58 + Math.random() * 0.36);
      drawPointedLeaf(ctx, rb.x1, rb.y1, ang, len, len * 0.34, `#${tmp.getHexString()}`, null, 0.99);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, `#${cMid.getHexString()}`);
}

// ============================================================================
// Galad (@im_galad) Style Procedural NPR Gouache Foliage Tuft Textures
//   - makeGouacheTuftTexture(): broad scalloped brushstroke rosette for
//     volumetric deciduous/birch puff clusters (zero thin twig wireframe noise!)
//   - makePineTuftTexture(): asymmetrical feathered evergreen bough tuft with
//     chunky sweeping needle lobes for drooping conifer tiers
//   - makeBirchBarkTexture(): pale silver-cream birch bark with dark horizontal
//     lenticel dashes and root-buttress crevice darkening
// ============================================================================
function drawGouacheDabBlob(ctx, cx, cy, rx, ry, rot, fillStyle) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  const pts = 11;
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wob = 0.80 + 0.28 * Math.sin(a * 3.0 + rot * 2.1) + 0.14 * Math.cos(a * 5.0 - rot * 1.4);
    const px = Math.cos(a) * rx * wob;
    const py = Math.sin(a) * ry * wob;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function makeGouacheTuftTexture(seed = 17) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Layer 1: Softly irregular chunky outer brushstroke lobes (torn-paper gouache silhouette!)
  const nOuter = 16;
  for (let i = 0; i < nOuter; i++) {
    const a = (i / nOuter) * Math.PI * 2 + (rnd() - 0.5) * 0.28;
    const r = 82 + rnd() * 64;
    const cx = 256 + Math.cos(a) * r;
    const cy = 256 + Math.sin(a) * r * 0.92;
    const rx = 56 + rnd() * 34;
    const ry = 38 + rnd() * 26;
    const v = Math.round(118 + rnd() * 34);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, a + (rnd() - 0.5) * 0.65, `rgb(${v},${v + 8},${v})`);
  }

  // Layer 2: Fuller mid-body gouache dabs for cohesive mass with scalloped edge notches
  for (let i = 0; i < 20; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 102;
    const cx = 256 + Math.cos(a) * r;
    const cy = 256 + Math.sin(a) * r * 0.92;
    const rx = 54 + rnd() * 34;
    const ry = 40 + rnd() * 26;
    const v = Math.round(156 + rnd() * 38);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, a + (rnd() - 0.5) * 0.8, `rgb(${v},${v + 6},${v})`);
  }

  // Layer 3: Bright flat sunlit gouache dab crests toward upper half (drives crisp NPR rim steps!)
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2;
    const r = rnd() * 96;
    const cx = 256 + Math.cos(a) * r;
    const cy = 236 + Math.sin(a) * r * 0.86;
    const rx = 38 + rnd() * 28;
    const ry = 28 + rnd() * 20;
    const v = Math.round(196 + rnd() * 44);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, (rnd() - 0.5) * Math.PI, `rgb(${v},${v + 4},${v})`);
  }

  // Layer 4: A few feathery detached micro-dabs just outside main lobe for painted leaf silhouette
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd() * 0.5;
    const r = 152 + rnd() * 34;
    const cx = 256 + Math.cos(a) * r;
    const cy = 256 + Math.sin(a) * r * 0.90;
    const rx = 24 + rnd() * 18;
    const ry = 16 + rnd() * 12;
    const v = Math.round(176 + rnd() * 48);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, a + (rnd() - 0.5) * 0.5, `rgb(${v},${v + 6},${v})`);
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, '#a8b0a8');
}

export function makePineTuftTexture(seed = 29) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Broad sweeping feathered conifer tuft: wider horizontal mass with jagged drooping brush fingers!
  // Layer 1: Dark cohesive back silhouette with 7 outward sweeping pine lobes
  const lobes = [
    { x: 256, y: 248, rx: 134, ry: 92, rot: 0, v: 112 },
    { x: 146, y: 274, rx: 94, ry: 52, rot: -0.34, v: 108 },
    { x: 366, y: 274, rx: 94, ry: 52, rot: 0.34, v: 108 },
    { x: 116, y: 224, rx: 78, ry: 40, rot: -0.18, v: 124 },
    { x: 396, y: 224, rx: 78, ry: 40, rot: 0.18, v: 124 },
    { x: 196, y: 180, rx: 70, ry: 48, rot: -0.55, v: 132 },
    { x: 316, y: 180, rx: 70, ry: 48, rot: 0.55, v: 132 },
    { x: 256, y: 150, rx: 64, ry: 56, rot: 0, v: 142 },
  ];
  for (const lb of lobes) {
    drawGouacheDabBlob(ctx, lb.x + (rnd() - 0.5) * 14, lb.y + (rnd() - 0.5) * 12, lb.rx, lb.ry, lb.rot, `rgb(${lb.v},${lb.v + 8},${lb.v})`);
  }

  // Layer 2: Serrated outward-sweeping chunky pine needle dabs
  for (let i = 0; i < 24; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const f = rnd();
    const cx = 256 + side * (28 + f * 158);
    const cy = 152 + rnd() * 164 + f * 26;
    const rx = 44 + rnd() * 34;
    const ry = 20 + rnd() * 16;
    const rot = side * (0.14 + f * 0.34) + (rnd() - 0.5) * 0.25;
    const v = Math.round(140 + (1.0 - f * 0.35) * 58 + rnd() * 24);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, rot, `rgb(${v},${v + 8},${v})`);
  }

  // Layer 3: Crisp sunlit upper bristle crests
  for (let i = 0; i < 12; i++) {
    const cx = 148 + rnd() * 216;
    const cy = 144 + rnd() * 110;
    const rx = 34 + rnd() * 24;
    const ry = 18 + rnd() * 13;
    const v = Math.round(196 + rnd() * 44);
    drawGouacheDabBlob(ctx, cx, cy, rx, ry, (rnd() - 0.5) * 0.45, `rgb(${v},${v + 4},${v})`);
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, '#9aa69a');
}

// ============================================================================
// Diverse Watercolor-Gouache Foliage Tuft Textures:
//   - makeGinkgoFanTexture(): clustered bilobed fan-shaped ginkgo leaves
//   - makeWillowCurtainTexture(): long graceful vertical hanging willow fronds
//   - makeMaplePalmateTexture(): delicate star-lobed Japanese maple spray
// ============================================================================
function drawGinkgoFanLeaf(ctx, x, y, ang, r, fillStyle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-r * 0.74, -r * 0.62);
  ctx.quadraticCurveTo(-r * 0.52, -r * 1.12, -r * 0.06, -r * 0.96);
  // Characteristic bilobed central notch of Ginkgo biloba
  ctx.lineTo(0, -r * 0.66);
  ctx.lineTo(r * 0.06, -r * 0.96);
  ctx.quadraticCurveTo(r * 0.52, -r * 1.12, r * 0.74, -r * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function makeGinkgoFanTexture(seed = 53) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Pass 1: Back layer of wider golden-toned fan leaves forming cohesive horizontal tier
  for (let i = 0; i < 34; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = Math.sqrt(rnd()) * 135;
    const cx = 256 + Math.cos(a) * dist * 1.18;
    const cy = 266 + Math.sin(a) * dist * 0.76;
    const rad = 42 + rnd() * 26;
    const ang = (rnd() - 0.5) * 1.65;
    const v = Math.round(132 + rnd() * 34);
    drawGinkgoFanLeaf(ctx, cx, cy, ang, rad, `rgb(${v},${v},${v - 8})`);
  }

  // Pass 2: Mid-layer overlapping fan clusters with crisp bilobed rims
  for (let i = 0; i < 36; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = 24 + rnd() * 145;
    const cx = 256 + Math.cos(a) * dist * 1.15;
    const cy = 252 + Math.sin(a) * dist * 0.78;
    const rad = 36 + rnd() * 24;
    const ang = a * 0.25 + (rnd() - 0.5) * 1.15;
    const v = Math.round(176 + rnd() * 36);
    drawGinkgoFanLeaf(ctx, cx, cy, ang, rad, `rgb(${v},${v},${v - 6})`);
  }

  // Pass 3: Sunlit upper fan tips catching warm rim light
  for (let i = 0; i < 20; i++) {
    const cx = 110 + rnd() * 292;
    const cy = 128 + rnd() * 165;
    const rad = 30 + rnd() * 20;
    const ang = (rnd() - 0.5) * 0.95;
    const v = Math.round(216 + rnd() * 36);
    drawGinkgoFanLeaf(ctx, cx, cy, ang, rad, `rgb(${v},${v},${v - 4})`);
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, '#bcb69e');
}

export function makeWillowCurtainTexture(seed = 71) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Organic arched-dome willow plume: center strands start high, outer strands cascade lower
  // (eliminates any flat rectangular top edge!)
  const strands = [
    { x0: 44,  y0: 152, len: 255, sway: -16, thick: 1.9 },
    { x0: 70,  y0: 102, len: 335, sway: -11, thick: 2.2 },
    { x0: 98,  y0: 64,  len: 400, sway: -5,  thick: 2.4 },
    { x0: 128, y0: 42,  len: 442, sway: 0,   thick: 2.6 },
    { x0: 158, y0: 66,  len: 392, sway: 6,   thick: 2.4 },
    { x0: 186, y0: 108, len: 325, sway: 12,  thick: 2.2 },
    { x0: 212, y0: 158, len: 245, sway: 17,  thick: 1.9 },
  ];

  // Soft arched leafy shoulder at the top of the plume so transitions are round & organic
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI * (0.12 + 0.76 * (i / 15));
    const cx = 128 + Math.cos(a) * (36 + rnd() * 44);
    const cy = 126 + Math.sin(a) * (44 + rnd() * 34);
    const v = Math.round(168 + rnd() * 52);
    drawGouacheDabBlob(ctx, cx, cy, 24 + rnd() * 14, 18 + rnd() * 12, a * 0.4, `rgb(${v},${v + 8},${v})`);
  }

  // Slender hanging willow stems + feathery lanceolate leaves tapering to wispy tips
  ctx.lineCap = 'round';
  for (const st of strands) {
    ctx.strokeStyle = 'rgb(112,126,104)';
    ctx.lineWidth = st.thick;
    ctx.beginPath();
    ctx.moveTo(st.x0, st.y0);
    ctx.quadraticCurveTo(st.x0 + st.sway * 0.55, st.y0 + st.len * 0.48, st.x0 + st.sway, st.y0 + st.len);
    ctx.stroke();

    const nLeaves = Math.floor(st.len / 13);
    for (let i = 0; i < nLeaves; i++) {
      const f = i / Math.max(1, nLeaves - 1);
      const lx = st.x0 + st.sway * f + (rnd() - 0.5) * 4;
      const ly = st.y0 + f * st.len;
      const v = Math.round(138 + (1.0 - f * 0.34) * 76 + rnd() * 26);
      for (const side of [-1, 1]) {
        const ang = Math.PI * 0.5 + side * (0.20 + rnd() * 0.26);
        const lLen = (24 + rnd() * 15) * (1.10 - f * 0.36);
        const lWid = lLen * (0.19 + rnd() * 0.06);
        drawPointedLeaf(ctx, lx, ly, ang, lLen, lWid, `rgb(${v},${v + 8},${v})`, null, 0.98);
      }
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, '#a8b6a4');
}

function drawMapleStarLeaf(ctx, x, y, ang, r, fillStyle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.fillStyle = fillStyle;
  // 5-lobed Japanese maple palmate star silhouette
  const lobes = [-1.45, -0.72, 0.0, 0.72, 1.45];
  const lens = [0.68, 0.88, 1.05, 0.88, 0.68];
  for (let i = 0; i < lobes.length; i++) {
    const la = lobes[i] - Math.PI * 0.5;
    const ll = r * lens[i];
    drawPointedLeaf(ctx, 0, 0, la, ll, ll * 0.27, fillStyle, null, 0.98);
  }
  ctx.restore();
}

export function makeMaplePalmateTexture(seed = 89) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  let s = (seed * 2654435761) >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  // Wide feathery horizontal Japanese maple pad made of layered 5-lobed palmate stars
  for (let pass = 0; pass < 3; pass++) {
    const count = pass === 0 ? 24 : pass === 1 ? 28 : 18;
    for (let i = 0; i < count; i++) {
      const a = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd()) * (pass === 2 ? 128 : 158);
      const cx = 256 + Math.cos(a) * dist * 1.24;
      const cy = (pass === 2 ? 228 : 256) + Math.sin(a) * dist * 0.66;
      const rad = (pass === 0 ? 44 : pass === 1 ? 38 : 30) + rnd() * 20;
      const v = Math.round((pass === 0 ? 124 : pass === 1 ? 168 : 212) + rnd() * 36);
      drawMapleStarLeaf(ctx, cx, cy, (rnd() - 0.5) * 1.4, rad, `rgb(${v},${v},${v})`);
    }
  }

  ctx.globalAlpha = 1;
  return splitAlpha(c, '#b4a6a2');
}

export function makeBirchBarkTexture() {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');

  // Pale cool silver-cream birch bark base (Galad ref birch!)
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, '#cfc9c4');
  grad.addColorStop(0.45, '#e6e0db');
  grad.addColorStop(0.75, '#d9d2cd');
  grad.addColorStop(1, '#c8c1bc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle vertical painterly streaks
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * W;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,245,0.22)' : 'rgba(128,118,112,0.12)';
    ctx.fillRect(x, 0, 2 + Math.random() * 5, H);
  }

  // Iconic dark horizontal birch lenticel dashes & bark knots
  for (let i = 0; i < 95; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const len = 10 + Math.random() * 44;
    const thick = 1.6 + Math.random() * 3.4;
    ctx.fillStyle = Math.random() > 0.35 ? 'rgba(42,34,30,0.88)' : 'rgba(72,62,56,0.68)';
    ctx.beginPath();
    ctx.ellipse(x, y, len * 0.5, thick * 0.5, (Math.random() - 0.5) * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dark fissured root scars near bottom (v repeats, so light band at ends)
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * W;
    ctx.fillStyle = 'rgba(34,26,22,0.62)';
    ctx.fillRect(x, H - 56 - Math.random() * 36, 4 + Math.random() * 8, 56 + Math.random() * 36);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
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
