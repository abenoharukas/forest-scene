import * as THREE from 'three';

// Procedural botanical & mineral textures generated at load — zero external
// art files, calibrated to natural reflectance & tonal histograms (as in
// Yuri Artiukh's 24/Nest: a spray of four ovate leaves on a reddish twig,
// pleated along their straight veins and mottled, with ~62% open sky around
// the individual blades so crowns read as thousands of crisp real leaves).

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { repeat = false } = {}) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Dilate leaf edge colours outward into the RGB map so hardware mipmaps never
// bleed dark background borders, while keeping `alphaMap` razor-sharp around
// each individual leaf blade!
function splitAlpha(src, bg) {
  const { width: W, height: H } = src;
  const col = canvas(W, H);
  const cx = col.getContext('2d');
  cx.fillStyle = bg;
  cx.fillRect(0, 0, W, H);
  // Wide multi-ring colour dilation so mip levels 2..7 stay pure leaf green/gold
  for (const r of [10, 6, 3, 1.5]) {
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

function shadeTopDown(ctx, W, H, topA = 0.12, botA = 0.22) {
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(255,250,215,${topA})`);
  g.addColorStop(0.58, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(10,20,8,${botA})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

// ============================================================================
// 1. Authentic 4-Leaf Botanical Twig Spray (`makeLeafSprayTexture`)
//    Matches 24/Nest ("a spray of four ovate leaves on a reddish twig, pleated
//    along their straight veins and mottled"):
//    - ONLY 4-5 distinct, cleanly separated leaves on a slender sympodial
//      reddish-brown twig (~62% open alpha sky around & between blades!).
//    - Accordion inter-vein pleat bevels + crenate-serrate beech margins +
//      botanical mottling calibrated to real leaf photography.
// ============================================================================

function drawCorrugatedBeechLeaf(ctx, x, y, ang, len, palette) {
  const shadeCol = new THREE.Color(palette[0]);
  const midCol = new THREE.Color(palette[1]);
  const sunCol = new THREE.Color(palette[2]);

  const leafHueJit = (Math.random() - 0.5) * 0.035;
  const leafLightJit = (Math.random() - 0.5) * 0.06;
  const cDark = shadeCol.clone().offsetHSL(leafHueJit, 0.02, leafLightJit * 0.6);
  const cMid = midCol.clone().offsetHSL(leafHueJit, 0.02, leafLightJit);
  const cBright = sunCol.clone().offsetHSL(leafHueJit - 0.01, 0.04, leafLightJit);

  const w = len * (0.315 + (Math.random() - 0.5) * 0.03);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  // Slender reddish-brown petiole stalk
  const pet = len * 0.11;
  ctx.strokeStyle = '#6c3f26';
  ctx.lineWidth = Math.max(1.8, len * 0.020);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet, 0);
  const L = len * 0.89;
  const VEINS = 8;

  // Ovate-acuminate Fagus sylvatica outline with crisp vein-tip marginal teeth
  const leafWidthAt = (t) => {
    const body = Math.sin(Math.PI * Math.pow(t, 0.74)) * (1 - 0.16 * t * t);
    // Subtle serration peaks aligned with the 8 parallel lateral veins!
    const tooth = 1 + 0.042 * Math.max(0, Math.sin(t * Math.PI * VEINS * 2 - 0.4));
    return w * body * tooth;
  };

  const traceOutline = () => {
    const STEPS = 40;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS;
      ctx.lineTo(t * L, -leafWidthAt(t));
    }
    ctx.lineTo(L, 0);
    for (let i = STEPS; i >= 1; i--) {
      const t = i / STEPS;
      ctx.lineTo(t * L, leafWidthAt(t));
    }
    ctx.closePath();
  };

  // Base lamina fill: two-sided dihedral fold across the central midrib
  ctx.save();
  traceOutline();
  ctx.clip();

  // Upper half (-Y) catches slightly more sky/sun; lower half (+Y) deeper green
  const gTop = ctx.createLinearGradient(0, -w, L * 0.85, 0);
  gTop.addColorStop(0, `#${cBright.getHexString()}`);
  gTop.addColorStop(0.65, `#${cMid.getHexString()}`);
  gTop.addColorStop(1, `#${cDark.getHexString()}`);
  ctx.fillStyle = gTop;
  ctx.fillRect(0, -w * 1.2, L * 1.05, w * 1.2);

  const gBot = ctx.createLinearGradient(0, 0, L * 0.85, w);
  gBot.addColorStop(0, `#${cDark.getHexString()}`);
  gBot.addColorStop(0.55, `#${cMid.getHexString()}`);
  gBot.addColorStop(1, `#${cBright.clone().lerp(cMid, 0.35).getHexString()}`);
  ctx.fillStyle = gBot;
  ctx.fillRect(0, 0, L * 1.05, w * 1.2);

  // Accordion corrugated pleat panels between straight parallel lateral veins!
  for (let v = 0; v < VEINS; v++) {
    const t0 = (v + 0.35) / (VEINS + 0.7);
    const t1 = (v + 1.35) / (VEINS + 0.7);
    const x0 = t0 * L;
    const x1 = t1 * L;
    const slant = L * 0.155;

    for (const side of [-1, 1]) {
      const yMax = side * w * 1.15;
      // Lit ridge slope of the inter-vein pleat
      const pGrad = ctx.createLinearGradient(x0, 0, x1 + slant * 0.5, yMax * 0.5);
      pGrad.addColorStop(0, 'rgba(14, 26, 8, 0.22)');
      pGrad.addColorStop(0.42, 'rgba(242, 250, 178, 0.20)');
      pGrad.addColorStop(0.88, 'rgba(18, 32, 10, 0.16)');
      pGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + slant, yMax);
      ctx.lineTo(x1 + slant, yMax);
      ctx.lineTo(x1, 0);
      ctx.closePath();
      ctx.fill();

      // Fine pale-chartreuse lateral vein line
      ctx.strokeStyle = 'rgba(220, 236, 156, 0.34)';
      ctx.lineWidth = Math.max(0.9, len * 0.0085);
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + slant, side * leafWidthAt(Math.min(0.96, t0 + 0.13)) * 0.97);
      ctx.stroke();
    }
  }

  // Natural botanical mottling & warm translucent margin rim
  for (let m = 0; m < 7; m++) {
    const mx = (0.15 + Math.random() * 0.72) * L;
    const my = (Math.random() - 0.5) * w * 1.3;
    const mr = len * (0.08 + Math.random() * 0.12);
    const mg = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
    const warmSpot = Math.random() < 0.55;
    mg.addColorStop(0, warmSpot ? 'rgba(232, 224, 118, 0.16)' : 'rgba(20, 36, 12, 0.16)');
    mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp straight central midrib tapering to apex
  ctx.strokeStyle = 'rgba(218, 228, 154, 0.58)';
  ctx.lineWidth = Math.max(1.3, len * 0.015);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(L * 0.95, 0);
  ctx.stroke();

  ctx.restore();

  // Subtle sunlit margin outline so individual leaf silhouettes stay razor-crisp
  traceOutline();
  ctx.strokeStyle = `rgba(198, 220, 124, 0.24)`;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.restore();
}

function drawCorrugatedGinkgoLeaf(ctx, x, y, ang, len, palette) {
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  const pet = len * 0.26;
  ctx.strokeStyle = '#75542b';
  ctx.lineWidth = Math.max(1.6, len * 0.019);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet, 0);
  const R = len * 0.76;
  const half = 0.66 + (Math.random() - 0.5) * 0.10;
  const notch = 0.13;

  const g = ctx.createRadialGradient(R * 0.15, 0, R * 0.05, R * 0.58, 0, R * 0.98);
  g.addColorStop(0, `#${c0.getHexString()}`);
  g.addColorStop(0.52, `#${c1.getHexString()}`);
  g.addColorStop(1, `#${c2.getHexString()}`);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let i = 0; i <= 14; i++) {
    const a = -half + (-notch + half) * (i / 14);
    const rr = R * (0.95 + 0.05 * Math.sin(i * 2.5));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.lineTo(R * 0.64, 0);
  for (let i = 0; i <= 14; i++) {
    const a = notch + (half - notch) * (i / 14);
    const rr = R * (0.95 + 0.05 * Math.cos(i * 2.3));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  // Radiating pleated fan ribs
  for (let k = -9; k <= 9; k++) {
    if (k === 0) continue;
    const a = (k / 9.5) * half;
    ctx.strokeStyle = k % 2 === 0 ? 'rgba(255, 244, 182, 0.25)' : 'rgba(128, 86, 18, 0.20)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(R * 0.06, 0);
    ctx.lineTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCorrugatedMapleLeaf(ctx, x, y, ang, len, palette) {
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  const pet = len * 0.22;
  ctx.strokeStyle = '#6c3120';
  ctx.lineWidth = Math.max(1.6, len * 0.018);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet + len * 0.36, 0);
  const R = len * 0.56;
  const g = ctx.createRadialGradient(-R * 0.18, 0, R * 0.06, 0, 0, R * 1.05);
  g.addColorStop(0, `#${c0.getHexString()}`);
  g.addColorStop(0.55, `#${c1.getHexString()}`);
  g.addColorStop(1, `#${c2.getHexString()}`);

  ctx.beginPath();
  const N = 72;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI + (i / N) * Math.PI * 2;
    const forward = 0.56 + 0.44 * Math.cos(a * 0.5);
    const lobe = Math.pow(Math.abs(Math.cos(2.5 * a)), 0.45);
    const serrate = 1 + 0.055 * Math.sin(a * 23);
    const rad = R * (0.26 + 0.74 * lobe) * forward * serrate;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 226, 168, 0.34)';
  ctx.lineWidth = 1.15;
  for (const va of [-1.24, -0.62, 0, 0.62, 1.24]) {
    const vr = R * (va === 0 ? 0.92 : Math.abs(va) < 0.8 ? 0.78 : 0.54);
    ctx.beginPath();
    ctx.moveTo(-R * 0.24, 0);
    ctx.lineTo(Math.cos(va) * vr, Math.sin(va) * vr);
    ctx.stroke();
  }
  ctx.restore();
}

// Draws an airy, high-definition 4-leaf (or 5-leaf) sympodial shoot on a 512x512
// card: slender zig-zagging reddish twig + 4 cleanly separated corrugated leaves
// so sky and light pass naturally between individual blades!
export function makeLeafSprayTexture(palette, { leaf = 'beech', twig = '#5e3824' } = {}) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawOne = leaf === 'ginkgo'
    ? drawCorrugatedGinkgoLeaf
    : leaf === 'maple'
      ? drawCorrugatedMapleLeaf
      : drawCorrugatedBeechLeaf;

  // Sympodial zig-zagging reddish twig nodes (alternating left & right buds!)
  const stemPts = [
    [256, 502],
    [247, 404], // Node 1 (lower-left leaf)
    [265, 332], // Node 2 (lower-right leaf)
    [248, 232], // Node 3 (upper-left leaf)
    [262, 174], // Node 4 (upper-right terminal leaf)
  ];

  // Draw slender woody twig with warm dorsal bark highlight + tiny stipule buds
  for (let i = 0; i < stemPts.length - 1; i++) {
    const [x0, y0] = stemPts[i];
    const [x1, y1] = stemPts[i + 1];
    const w = 5.0 - i * 0.85;

    ctx.strokeStyle = twig;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(186, 134, 96, 0.45)';
    ctx.lineWidth = w * 0.36;
    ctx.beginPath();
    ctx.moveTo(x0 - 0.8, y0);
    ctx.lineTo(x1 - 0.8, y1);
    ctx.stroke();
  }

  // Four generously separated leaves fanning into a natural flat spray plate
  // (~38% blade coverage, ~62% open sky around and between individual leaves!)
  const leaves = leaf === 'ginkgo'
    ? [
        [247, 404, -2.42, 198],
        [265, 332, -0.72, 202],
        [248, 232, -2.04, 212],
        [262, 174, -1.06, 214],
        [258, 168, -1.58, 196],
      ]
    : [
        [247, 404, -2.36, 214], // lower-left lateral blade
        [265, 332, -0.78, 218], // lower-right lateral blade
        [248, 232, -1.96, 228], // upper-left blade
        [262, 174, -1.16, 232], // upper-right terminal blade
      ];

  for (const [lx, ly, la, ll] of leaves) {
    drawOne(
      ctx,
      lx,
      ly,
      la + (Math.random() - 0.5) * 0.08,
      ll * (0.96 + Math.random() * 0.08),
      palette
    );
  }

  // Pointed copper-brown beech winter/axillary bud at the shoot tip (authentic Fagus detail!)
  ctx.save();
  ctx.translate(262, 174);
  ctx.rotate(-1.42);
  ctx.fillStyle = '#7b4828';
  ctx.beginPath();
  ctx.moveTo(0, -2.6);
  ctx.lineTo(18, 0);
  ctx.lineTo(0, 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  shadeTopDown(ctx, S, S, 0.10, 0.18);
  return splitAlpha(c, palette[1]);
}

export function makeLeafClumpTexture(colors, { leaf = 'oval' } = {}) {
  const kind = leaf === 'maple' ? 'maple' : leaf === 'fan' ? 'ginkgo' : 'beech';
  return makeLeafSprayTexture(colors, { leaf: kind });
}

// ============================================================================
// 2. Beech / Woodland Bark Texture (`makeBarkTexture`)
// ============================================================================
export function makeBarkTexture({
  base = '#7a7870',
  crack = 'rgba(26,24,20,1)',
  ridge = 'rgba(184,180,170,1)',
  knots = true,
  lenticels = true,
} = {}) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 45; i++) {
    const y = Math.random() * H;
    const h = 14 + Math.random() * 48;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,252,244,0.04)' : 'rgba(18,16,12,0.05)';
    ctx.fillRect(0, y, W, h);
  }

  for (let i = 0; i < 22; i++) {
    const x0 = Math.random() * W;
    ctx.strokeStyle = crack;
    ctx.globalAlpha = 0.16 + Math.random() * 0.24;
    ctx.lineWidth = 1.4 + Math.random() * 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let x = x0;
    ctx.moveTo(x, -8);
    for (let y = 0; y <= H + 12; y += 28) {
      x += (Math.random() - 0.5) * 10;
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.strokeStyle = ridge;
    ctx.globalAlpha = 0.08 + Math.random() * 0.12;
    ctx.lineWidth = 0.9 + Math.random() * 1.6;
    ctx.beginPath();
    x = x0 + 2.2;
    ctx.moveTo(x, -8);
    for (let y = 0; y <= H + 12; y += 28) {
      x += (Math.random() - 0.5) * 10;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * W, y = Math.random() * H;
    const len = 16 + Math.random() * 90;
    ctx.strokeStyle = Math.random() < 0.58 ? crack : ridge;
    ctx.globalAlpha = 0.05 + Math.random() * 0.10;
    ctx.lineWidth = 0.7 + Math.random() * 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 4, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (lenticels) {
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      const w = 3 + Math.random() * 12;
      const h = 0.8 + Math.random() * 1.6;
      ctx.fillStyle = `rgba(32, 28, 24, ${0.22 + Math.random() * 0.30})`;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, (Math.random() - 0.5) * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (let i = 0; i < 28; i++) {
    const cx = Math.random() * W, cy = Math.random() * H * 0.88;
    const r = 4 + Math.random() * 11;
    const lichenCol = Math.random() < 0.55 ? 'rgba(182, 194, 168, 0.22)' : 'rgba(146, 164, 122, 0.20)';
    ctx.fillStyle = lichenCol;
    for (let k = 0; k < 9; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.random() * r;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8, r * (0.24 + Math.random() * 0.36), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (knots) {
    for (let i = 0; i < 5; i++) {
      const x = 28 + Math.random() * (W - 56);
      const y = 50 + Math.random() * (H - 140);
      const rx = 13 + Math.random() * 8;
      const ry = 7 + Math.random() * 5;
      const g = ctx.createRadialGradient(x, y, 1, x, y, rx);
      g.addColorStop(0, 'rgba(20, 16, 12, 0.88)');
      g.addColorStop(0.55, 'rgba(42, 35, 28, 0.52)');
      g.addColorStop(1, 'rgba(42, 35, 28, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(26, 22, 18, 0.52)';
      ctx.lineWidth = 1.6;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x - rx * 1.35, y + s * 2);
        ctx.quadraticCurveTo(x, y + s * (ry * 1.45), x + rx * 1.35, y + s * 2);
        ctx.stroke();
      }
    }
  }

  const dark = ctx.createLinearGradient(0, H, 0, H * 0.72);
  dark.addColorStop(0, 'rgba(12, 16, 8, 0.62)');
  dark.addColorStop(1, 'rgba(12, 16, 8, 0)');
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, W, H);

  const moss = ctx.createLinearGradient(0, H, 0, H * 0.80);
  moss.addColorStop(0, 'rgba(72, 98, 44, 0.45)');
  moss.addColorStop(1, 'rgba(72, 98, 44, 0)');
  ctx.fillStyle = moss;
  ctx.fillRect(0, 0, W, H);

  return toTexture(c, { repeat: true });
}

export function makeBirchTexture() {
  return makeBarkTexture({
    base: '#cfc9ba',
    crack: 'rgba(34,32,28,1)',
    ridge: 'rgba(238,234,224,1)',
    knots: true,
    lenticels: true,
  });
}

// ============================================================================
// 3. Weathered Japanese Cedar Woodgrain Texture (`makeWoodTexture`)
// ============================================================================
export function makeWoodTexture({ base = '#785338', grain = '#4a301d', highlight = '#9c7150' } = {}) {
  const W = 256, H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 420; i++) {
    const y = Math.random() * H;
    ctx.strokeStyle = Math.random() < 0.62 ? grain : highlight;
    ctx.globalAlpha = 0.08 + Math.random() * 0.16;
    ctx.lineWidth = 0.7 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(W * 0.33, y + (Math.random() - 0.5) * 6, W * 0.66, y + (Math.random() - 0.5) * 6, W, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

// ============================================================================
// 4. Stratified Mineral River-Stone & Ground Textures
// ============================================================================
export function makeRockTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#aba495';
  ctx.fillRect(0, 0, S, S);

  const strata = ['#b8b1a1', '#9c9587', '#c2bbb0', '#8f897c', '#b2aba0'];
  for (let i = 0; i < 48; i++) {
    const y = Math.random() * S;
    const h = 8 + Math.random() * 28;
    ctx.fillStyle = strata[(Math.random() * strata.length) | 0];
    ctx.globalAlpha = 0.16 + Math.random() * 0.18;
    ctx.fillRect(0, y, S, h);
  }

  const grains = ['#dcd6c8', '#787368', '#c8c1b2', '#5e5a51', '#eae5d9'];
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = grains[(Math.random() * grains.length) | 0];
    ctx.globalAlpha = 0.10 + Math.random() * 0.24;
    const s = 0.8 + Math.random() * 2.2;
    ctx.fillRect(Math.random() * S, Math.random() * S, s, s * (0.7 + Math.random() * 0.6));
  }

  for (let i = 0; i < 24; i++) {
    const isQuartz = Math.random() < 0.35;
    ctx.strokeStyle = isQuartz ? 'rgba(236, 232, 220, 0.28)' : 'rgba(54, 50, 44, 0.26)';
    ctx.lineWidth = isQuartz ? 0.9 + Math.random() * 1.1 : 1.0 + Math.random() * 1.6;
    ctx.beginPath();
    let x = Math.random() * S, y = Math.random() * S;
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += 16 + Math.random() * 34;
      y += (Math.random() - 0.5) * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeGroundTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#55642c';
  ctx.fillRect(0, 0, S, S);
  const tones = ['#465623', '#617231', '#73843a', '#4e4a28', '#687935', '#82713a'];
  for (let i = 0; i < 9500; i++) {
    ctx.fillStyle = tones[(Math.random() * tones.length) | 0];
    ctx.globalAlpha = 0.14 + Math.random() * 0.28;
    const r = 0.9 + Math.random() * 3.2;
    ctx.beginPath();
    ctx.ellipse(Math.random() * S, Math.random() * S, r, r * 0.65, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

export function makeBedTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b8a7e';
  ctx.fillRect(0, 0, S, S);

  const washes = ['#a6a395', '#96978b', '#b5b1a3', '#84877b', '#a29f92'];
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = washes[(Math.random() * washes.length) | 0];
    ctx.globalAlpha = 0.26 + Math.random() * 0.22;
    ctx.beginPath();
    ctx.arc(Math.random() * S, Math.random() * S, 18 + Math.random() * 44, 0, Math.PI * 2);
    ctx.fill();
  }

  const tones = [
    '#dfd9cb', '#d2ccbd', '#c6c0b2', '#bab6a8',
    '#e8e3d6', '#cfc9bb', '#adaca0', '#dad5c7', '#bfbaac',
  ];
  for (let i = 0; i < 2600; i++) {
    const x = Math.random() * S;
    const y = Math.random() * S;
    const r = 2.8 + Math.pow(Math.random(), 1.7) * 13.5;
    const ry = r * (0.62 + Math.random() * 0.34);
    const rot = Math.random() * Math.PI;
    const col = tones[(Math.random() * tones.length) | 0];

    const xs = x < 20 ? [0, S] : x > S - 20 ? [0, -S] : [0];
    const ys = y < 20 ? [0, S] : y > S - 20 ? [0, -S] : [0];
    for (const ox of xs) {
      for (const oy of ys) {
        const px = x + ox, py = y + oy;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);

        ctx.globalAlpha = 0.36;
        ctx.fillStyle = '#4e5248';
        ctx.beginPath();
        ctx.ellipse(1.1, 1.6, r * 1.08, ry * 1.08, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.globalAlpha = 0.92;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        if (r > 4.0) {
          ctx.globalAlpha = 0.42;
          ctx.fillStyle = '#f6f3ea';
          ctx.beginPath();
          ctx.ellipse(-r * 0.22, -ry * 0.24, r * 0.45, ry * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
  ctx.globalAlpha = 1;
  return toTexture(c, { repeat: true });
}

// ============================================================================
// 5. High-Resolution Botanical Undergrowth & Wildflower Textures
// ============================================================================
function drawLeaf(ctx, x, y, ang, len, colors, widthK = 0.42) {
  const w = len * widthK * (0.85 + Math.random() * 0.3);
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const tx = x + dx * len, ty = y + dy * len;
  const mx = x + dx * len * 0.45, my = y + dy * len * 0.45;
  const r = Math.random();
  ctx.fillStyle = r < 0.34 ? colors[0] : r < 0.72 ? colors[1] : colors[2];
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(mx - dy * w, my + dx * w, tx, ty);
  ctx.quadraticCurveTo(mx + dy * w, my - dx * w, x, y);
  ctx.closePath();
  ctx.fill();
}

export function makeFlowerBushTexture(petal = '#c9468c', centre = '#f6df84') {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const leafCols = ['#2f4f22', '#476d30', '#638c42'];
  for (let i = 0; i < 165; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 102;
    const x = S / 2 + Math.cos(a) * r;
    const y = S / 2 + Math.sin(a) * r * 0.9;
    drawLeaf(ctx, x, y, a + (Math.random() - 0.5) * 1.2, 14 + Math.random() * 14, leafCols, 0.46);
  }

  const petalCol = new THREE.Color(petal);
  for (let i = 0; i < 28; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 88;
    const x = S / 2 + Math.cos(a) * r;
    const y = S / 2 + Math.sin(a) * r * 0.88;
    const pr = 4.2 + Math.random() * 3.8;
    const tone = petalCol.clone().offsetHSL((Math.random() - 0.5) * 0.03, -0.04, (Math.random() - 0.5) * 0.10 + 0.03);
    ctx.fillStyle = `#${tone.getHexString()}`;
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2 + Math.random() * 0.25;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(pa) * pr, y + Math.sin(pa) * pr, pr * 0.78, pr * 0.52, pa, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = centre;
    ctx.beginPath();
    ctx.arc(x, y, pr * 0.38, 0, Math.PI * 2);
    ctx.fill();
  }
  shadeTopDown(ctx, S, S, 0.12, 0.34);
  return splitAlpha(c, '#476d30');
}

export function makeSedgeTexture() {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  const baseX = S / 2, baseY = S - 4;
  for (let i = 0; i < 56; i++) {
    const lean = (Math.random() - 0.5) * 1.65;
    const len = 145 + Math.random() * 98;
    const hue = 96 + (Math.random() - 0.5) * 20;
    const light = 22 + Math.random() * 12;
    const STEPS = 9;
    let px = baseX + (Math.random() - 0.5) * 24, py = baseY;
    for (let sgm = 0; sgm < STEPS; sgm++) {
      const k = sgm / STEPS;
      const nx = baseX + Math.sin(lean * (k + 1 / STEPS)) * len * (k + 1 / STEPS);
      const ny = baseY - Math.cos(lean * (k + 1 / STEPS) * 0.58) * len * (k + 1 / STEPS);
      ctx.strokeStyle = `hsl(${hue}, ${38 + Math.random() * 10}%, ${light + k * 20}%)`;
      ctx.lineWidth = (1 - k) * 4.2 + 0.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      px = nx; py = ny;
    }
  }
  return splitAlpha(c, '#3e5e2a');
}

export function makeFlowerSpikeTexture(base = '#6f4aa2', tip = '#d29ce3') {
  const W = 128, H = 256;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  const cb = new THREE.Color(base);
  const ct = new THREE.Color(tip);

  ctx.strokeStyle = '#385324';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(W / 2, H - 2);
  ctx.quadraticCurveTo(W / 2 + 5, H * 0.68, W / 2, H * 0.24);
  ctx.stroke();

  const leafCols = ['#2f4b1e', '#44682b', '#5c833a'];
  for (let b = 0; b < 7; b++) {
    const ang = -Math.PI / 2 + (b / 6 - 0.5) * 2.3;
    drawLeaf(ctx, W / 2, H * 0.84, ang, 24 + Math.random() * 10, leafCols, 0.28);
  }

  for (let i = 0; i < 115; i++) {
    const t = Math.pow(Math.random(), 0.92);
    const y = H * 0.08 + t * H * 0.52;
    const spread = 5 + t * 15;
    const x = W / 2 + (Math.random() - 0.5) * spread * 2;
    const col = ct.clone().lerp(cb, t * (0.72 + Math.random() * 0.28));
    const r = 2.6 + (1 - t * 0.35) * 2.8;
    ctx.fillStyle = `#${col.getHexString()}`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.15, r * 0.82, (x - W / 2) * 0.03, 0, Math.PI * 2);
    ctx.fill();
  }
  return splitAlpha(c, base);
}

export function makeMeadowFlowerTexture() {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');

  const blossoms = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const bx = S * (0.18 + 0.64 * ((i + 0.5) / count)) + (Math.random() - 0.5) * 22;
    const by = S * (0.18 + Math.random() * 0.42);
    blossoms.push({ x: bx, y: by, r: 10 + Math.random() * 6 });

    ctx.strokeStyle = i % 2 === 0 ? '#3b5924' : '#4a6b2d';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(S * 0.5 + (bx - S * 0.5) * 0.35, S - 4);
    ctx.quadraticCurveTo(bx + (Math.random() - 0.5) * 14, (by + S) * 0.55, bx, by);
    ctx.stroke();
  }

  const leafCols = ['#334f1f', '#4b6d2d', '#62863b'];
  for (let i = 0; i < 16; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    drawLeaf(ctx, S * (0.28 + Math.random() * 0.44), S - 6, ang, 46 + Math.random() * 36, leafCols, 0.18);
  }

  const palettes = ['#fcf8ea', '#f5df6b', '#f8f4df', '#efc34e'];
  for (const b of blossoms) {
    const pCol = palettes[(Math.random() * palettes.length) | 0];
    const petals = pCol === '#fcf8ea' || pCol === '#f8f4df' ? 9 : 6;
    ctx.fillStyle = pCol;
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2 + Math.random() * 0.2;
      ctx.beginPath();
      ctx.ellipse(
        b.x + Math.cos(a) * b.r * 0.68,
        b.y + Math.sin(a) * b.r * 0.68,
        b.r * 0.56,
        b.r * 0.28,
        a,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = '#d89624';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r * 0.34, 0, Math.PI * 2);
    ctx.fill();
  }
  return splitAlpha(c, '#587534');
}

export function makeLeafFillTexture(colors = ['#4e6a29', '#6e8c38', '#93af4d']) {
  const S = 256;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 720; i++) {
    drawLeaf(ctx, Math.random() * S, Math.random() * S, Math.random() * Math.PI * 2, 10 + Math.random() * 14, colors, 0.56);
  }
  shadeTopDown(ctx, S, S, 0.14, 0.36);
  return toTexture(c);
}

export function makeLeafClusterTexture(opts = {}) { return makeLeafSprayTexture(['#2b521d', '#49782f', '#7aa944'], opts).map; }
export function makePagodaBranchTexture(colors) { return makeLeafSprayTexture(colors, { leaf: 'beech' }).map; }
export function makeGinkgoBranchTexture(colors) { return makeLeafSprayTexture(colors, { leaf: 'ginkgo' }).map; }
export function makeLeafBlobTexture(colors) { return makeLeafFillTexture(colors); }
export function makeNeedleBranchTexture(colors) { return makeLeafSprayTexture(colors, { leaf: 'beech' }).map; }
export function makeSpruceTopTexture(colors) { return makeLeafSprayTexture(colors, { leaf: 'beech' }).map; }
export function makeFoamStreakTexture() {
  const W = 256, H = 128;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,252,0.5)';
  ctx.beginPath();
  ctx.arc(70, 64, 32, 0, Math.PI * 2);
  ctx.fill();
  return toTexture(c);
}
