import * as THREE from 'three';

// Procedural botanical & mineral textures generated at load — zero external
// art files, calibrated to natural reflectance & tonal histograms (as in
// Yuri Artiukh's 24/Nest: pleated multi-leaf sprays on reddish twigs, grey
// lenticel/lichen/branch-eye beech bark, mineral river stone, and cedar grain).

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

// Dilate opaque leaf colour into transparent background + emit crisp separate
// alphaMap so hardware mipmapping never blends leaf edges toward black.
function splitAlpha(src, bg) {
  const { width: W, height: H } = src;
  const col = canvas(W, H);
  const cx = col.getContext('2d');
  cx.fillStyle = bg;
  cx.fillRect(0, 0, W, H);
  // Multi-offset colour bleed around leaf silhouettes before final crisp stamp
  for (const [ox, oy] of [[-4, 0], [4, 0], [0, -4], [0, 4], [-2, -2], [2, -2], [-2, 2], [2, 2]]) {
    cx.drawImage(src, ox, oy);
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

function shadeTopDown(ctx, W, H, topA = 0.16, botA = 0.28) {
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, `rgba(255,248,218,${topA})`);
  g.addColorStop(0.55, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(12,20,10,${botA})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

// ============================================================================
// 1. Botanical Pleated Leaf-Spray Texture (`makeLeafSprayTexture`)
//    Draws an authentic terminal woody shoot with 6-8 pleated leaves, petioles,
//    straight parallel lateral veins (Fagus sylvatica habit), and natural
//    lamina mottling. Pivot sits near bottom-centre (u=0.5, v=0.05).
// ============================================================================

function drawPleatedBeechLeaf(ctx, x, y, ang, len, palette) {
  const baseCol = new THREE.Color(palette[1]);
  const shadeCol = new THREE.Color(palette[0]);
  const litCol = new THREE.Color(palette[2]);

  // Subtle per-leaf mottling matched to natural foliage spread
  const jitter = (Math.random() - 0.5) * 0.06;
  const cLeft = shadeCol.clone().lerp(baseCol, 0.55 + jitter);
  const cRight = baseCol.clone().lerp(litCol, 0.52 + jitter);

  const w = len * (0.31 + Math.random() * 0.05);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  // Petiole (leaf stalk)
  const pet = len * 0.14;
  ctx.strokeStyle = '#6b4730';
  ctx.lineWidth = Math.max(1.4, len * 0.026);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet, 0);
  const L = len * 0.88;

  // Build ovate beech silhouette with gentle marginal wave (crenate-dentate)
  const sidePath = (sign) => {
    const N = 18;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 1; i <= N; i++) {
      const t = i / N;
      const env = Math.sin(Math.PI * Math.pow(t, 0.76)) * (1 - 0.14 * t * t);
      const wave = 1 + 0.045 * Math.sin(t * Math.PI * 13);
      ctx.lineTo(t * L, sign * w * env * wave);
    }
    ctx.lineTo(L, 0);
    ctx.closePath();
  };

  // Left and right halves shaded across the midrib fold ("pleated")
  sidePath(-1);
  ctx.fillStyle = `#${cLeft.getHexString()}`;
  ctx.fill();

  sidePath(1);
  ctx.fillStyle = `#${cRight.getHexString()}`;
  ctx.fill();

  // Subtle translucent margin glow & mottled sun spot
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const env = Math.sin(Math.PI * Math.pow(t, 0.76)) * (1 - 0.14 * t * t);
    const px = t * L, py = -w * env;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  for (let i = 18; i >= 0; i--) {
    const t = i / 18;
    const env = Math.sin(Math.PI * Math.pow(t, 0.76)) * (1 - 0.14 * t * t);
    ctx.lineTo(t * L, w * env);
  }
  ctx.closePath();
  ctx.clip();

  const grad = ctx.createRadialGradient(L * 0.58, w * 0.25, 2, L * 0.52, 0, L * 0.65);
  grad.addColorStop(0, `rgba(246, 250, 190, 0.22)`);
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(18, 30, 12, 0.20)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, -w * 1.2, L, w * 2.4);

  // Straight parallel lateral veins + pleated alternating vein bands
  const VEINS = 7;
  for (let v = 1; v <= VEINS; v++) {
    const tv = v / (VEINS + 0.8);
    const vx0 = tv * L;
    const vx1 = Math.min(L * 0.98, vx0 + L * 0.16);
    const env = Math.sin(Math.PI * Math.pow(Math.min(1, tv + 0.1), 0.76));
    const vy = w * env * 0.96;

    // Faint pleat shadow beside each lateral vein
    ctx.strokeStyle = 'rgba(24, 38, 16, 0.16)';
    ctx.lineWidth = Math.max(1.0, len * 0.022);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(vx0, 0);
      ctx.lineTo(vx1, s * vy);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(225, 238, 168, 0.26)';
    ctx.lineWidth = Math.max(0.7, len * 0.011);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(vx0 + 1.1, 0);
      ctx.lineTo(vx1 + 1.1, s * vy);
      ctx.stroke();
    }
  }
  ctx.restore();

  // Crisp midrib vein
  ctx.strokeStyle = 'rgba(215, 226, 152, 0.42)';
  ctx.lineWidth = Math.max(1.0, len * 0.016);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(L * 0.96, 0);
  ctx.stroke();

  ctx.restore();
}

function drawPleatedGinkgoLeaf(ctx, x, y, ang, len, palette) {
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  const pet = len * 0.24;
  ctx.strokeStyle = '#75582e';
  ctx.lineWidth = Math.max(1.3, len * 0.024);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet, 0);
  const R = len * 0.76;
  const half = 0.68 + (Math.random() - 0.5) * 0.12;
  const notch = 0.13;

  const g = ctx.createRadialGradient(R * 0.2, 0, R * 0.05, R * 0.55, 0, R * 0.95);
  g.addColorStop(0, `#${c0.getHexString()}`);
  g.addColorStop(0.58, `#${c1.getHexString()}`);
  g.addColorStop(1, `#${c2.getHexString()}`);

  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (let i = 0; i <= 12; i++) {
    const a = -half + (-notch + half) * (i / 12);
    const rr = R * (0.96 + 0.04 * Math.sin(i * 2.3));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.lineTo(R * 0.68, 0); // characteristic bilobed central cleft
  for (let i = 0; i <= 12; i++) {
    const a = notch + (half - notch) * (i / 12);
    const rr = R * (0.96 + 0.04 * Math.cos(i * 2.1));
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  // Dichotomous radiating fan veins
  ctx.strokeStyle = 'rgba(135, 95, 22, 0.18)';
  ctx.lineWidth = 0.9;
  for (let k = -7; k <= 7; k++) {
    if (k === 0) continue;
    const a = (k / 7.5) * half;
    ctx.beginPath();
    ctx.moveTo(R * 0.08, 0);
    ctx.lineTo(Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPleatedMapleLeaf(ctx, x, y, ang, len, palette) {
  const c0 = new THREE.Color(palette[0]);
  const c1 = new THREE.Color(palette[1]);
  const c2 = new THREE.Color(palette[2]);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);

  const pet = len * 0.2;
  ctx.strokeStyle = '#6c3424';
  ctx.lineWidth = Math.max(1.3, len * 0.022);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(pet, 0);
  ctx.stroke();

  ctx.translate(pet + len * 0.36, 0);
  const R = len * 0.54;
  const g = ctx.createRadialGradient(-R * 0.2, 0, R * 0.08, 0, 0, R * 1.05);
  g.addColorStop(0, `#${c0.getHexString()}`);
  g.addColorStop(0.55, `#${c1.getHexString()}`);
  g.addColorStop(1, `#${c2.getHexString()}`);

  ctx.beginPath();
  const N = 60;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI + (i / N) * Math.PI * 2;
    const forward = 0.58 + 0.42 * Math.cos(a * 0.5);
    const lobe = Math.pow(Math.abs(Math.cos(2.5 * a)), 0.48);
    const serrate = 1 + 0.05 * Math.sin(a * 19);
    const rad = R * (0.28 + 0.72 * lobe) * forward * serrate;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();

  // Palmate 5-vein star
  ctx.strokeStyle = 'rgba(255, 224, 170, 0.28)';
  ctx.lineWidth = 1.0;
  for (const va of [-1.25, -0.62, 0, 0.62, 1.25]) {
    const vr = R * (va === 0 ? 0.92 : Math.abs(va) < 0.8 ? 0.78 : 0.55);
    ctx.beginPath();
    ctx.moveTo(-R * 0.25, 0);
    ctx.lineTo(Math.cos(va) * vr, Math.sin(va) * vr);
    ctx.stroke();
  }
  ctx.restore();
}

// Botanical multi-leaf branchlet spray (`512x512`, stem base at bottom-centre
// `(256, 492)` growing toward `(256, 36)`): forked reddish-brown twig holding
// two overlapping sub-sprays of pleated leaves so crowns look airy and layered
// close up while retaining solid silhouette coverage at distance.
export function makeLeafSprayTexture(palette, { leaf = 'beech', twig = '#5d3d28' } = {}) {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.lineCap = 'round';

  const drawOne = leaf === 'ginkgo'
    ? drawPleatedGinkgoLeaf
    : leaf === 'maple'
      ? drawPleatedMapleLeaf
      : drawPleatedBeechLeaf;

  // Draw woody forked shoot skeleton first, then lay alternating leaf sprays
  const shoots = [
    { x0: 256, y0: 494, x1: 248, y1: 290, x2: 254, y2: 112, w: 6.2 },
    { x0: 252, y0: 382, x1: 182, y1: 298, x2: 116, y2: 206, w: 4.2 },
    { x0: 251, y0: 342, x1: 326, y1: 262, x2: 396, y2: 176, w: 4.2 },
    { x0: 251, y0: 228, x1: 192, y1: 162, x2: 146, y2: 108, w: 3.1 },
    { x0: 253, y0: 206, x1: 314, y1: 148, x2: 364, y2: 96, w: 3.1 },
  ];

  // Under-layer softer shadow leaves to give lush natural volume without coin discs
  const underPalette = [
    `#${new THREE.Color(palette[0]).multiplyScalar(0.78).getHexString()}`,
    palette[0],
    palette[1],
  ];
  const underNodes = [
    [214, 340, -2.35, 134], [298, 326, -0.78, 134],
    [168, 256, -2.48, 138], [344, 240, -0.66, 138],
    [216, 198, -2.10, 136], [296, 192, -1.04, 136],
  ];
  for (const [lx, ly, la, ll] of underNodes) {
    drawOne(ctx, lx, ly, la + (Math.random() - 0.5) * 0.16, ll, underPalette);
  }

  // Reddish-brown woody twigs with pale dorsal bark highlight
  for (const sh of shoots) {
    ctx.strokeStyle = twig;
    ctx.lineWidth = sh.w;
    ctx.beginPath();
    ctx.moveTo(sh.x0, sh.y0);
    ctx.quadraticCurveTo(sh.x1, sh.y1, sh.x2, sh.y2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(182, 142, 106, 0.38)';
    ctx.lineWidth = sh.w * 0.35;
    ctx.beginPath();
    ctx.moveTo(sh.x0 - 1, sh.y0);
    ctx.quadraticCurveTo(sh.x1 - 1, sh.y1, sh.x2 - 1, sh.y2);
    ctx.stroke();
  }

  // Primary alternating sunlit leaf nodes along main shoot & lateral forks
  const nodes = [
    // Lower lateral shoots
    [164, 276, -2.62, 142],
    [132, 224, -2.18, 146],
    [116, 206, -1.68, 138],
    [348, 248, -0.52, 142],
    [382, 196, -0.96, 146],
    [396, 176, -1.44, 138],
    // Upper lateral shoots
    [184, 158, -2.36, 144],
    [146, 108, -1.78, 140],
    [322, 142, -0.78, 144],
    [364, 96, -1.36, 140],
    // Central axis alternating sprays + terminal pair
    [248, 304, -2.24, 148],
    [254, 276, -0.90, 148],
    [250, 184, -2.02, 150],
    [254, 166, -1.12, 150],
    [252, 118, -1.82, 148],
    [256, 114, -1.32, 148],
  ];

  for (const [lx, ly, la, ll] of nodes) {
    drawOne(
      ctx,
      lx + (Math.random() - 0.5) * 6,
      ly + (Math.random() - 0.5) * 6,
      la + (Math.random() - 0.5) * 0.14,
      ll * (0.92 + Math.random() * 0.16),
      palette
    );
  }

  shadeTopDown(ctx, S, S, 0.14, 0.22);
  return splitAlpha(c, palette[1]);
}

// Retain makeLeafClumpTexture mapped to botanical spray / needle spray for compatibility
export function makeLeafClumpTexture(colors, { leaf = 'oval' } = {}) {
  const kind = leaf === 'maple' ? 'maple' : leaf === 'fan' ? 'ginkgo' : 'beech';
  return makeLeafSprayTexture(colors, { leaf: kind });
}

// ============================================================================
// 2. Beech / Woodland Bark Texture (`makeBarkTexture`)
//    Smooth silver-grey / warm-grey woodland bark with horizontal lenticels,
//    pale crustose lichen patches, dark branch-scar eyes (where old lower limbs
//    shed), fine vertical grain, and mossy root collar.
// ============================================================================
export function makeBarkTexture({
  base = '#7d7a72',
  crack = 'rgba(28,25,20,1)',
  ridge = 'rgba(186,180,168,1)',
  knots = true,
  lenticels = true,
} = {}) {
  const W = 256, H = 512;
  const c = canvas(W, H);
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Broad cylindrical mottling bands
  for (let i = 0; i < 45; i++) {
    const y = Math.random() * H;
    const h = 14 + Math.random() * 48;
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,252,244,0.04)' : 'rgba(18,16,12,0.05)';
    ctx.fillRect(0, y, W, h);
  }

  // Subtle vertical bark fissures & lit ridges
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

  // Fine vertical grain fibres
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

  // Beech lenticels (fine horizontal dark dashes)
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

  // Pale sage-grey crustose lichen patches (signature real woodland bark cue)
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

  // Branch-scar "eyes" left by shed lower limbs (as in 24/Nest)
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

      // Arched callus brow wrinkles above & below the branch scar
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

  // Root-collar moss & soil grounding gradient at bottom (v = 0)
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

  // Subtle sedimentary mineral bands (wrap-safe horizontal wash)
  const strata = ['#b8b1a1', '#9c9587', '#c2bbb0', '#8f897c', '#b2aba0'];
  for (let i = 0; i < 48; i++) {
    const y = Math.random() * S;
    const h = 8 + Math.random() * 28;
    ctx.fillStyle = strata[(Math.random() * strata.length) | 0];
    ctx.globalAlpha = 0.16 + Math.random() * 0.18;
    ctx.fillRect(0, y, S, h);
  }

  // Fine granite / river-greywacke mineral crystalline speckle (not giant blobs!)
  const grains = ['#dcd6c8', '#787368', '#c8c1b2', '#5e5a51', '#eae5d9'];
  for (let i = 0; i < 14000; i++) {
    ctx.fillStyle = grains[(Math.random() * grains.length) | 0];
    ctx.globalAlpha = 0.10 + Math.random() * 0.24;
    const s = 0.8 + Math.random() * 2.2;
    ctx.fillRect(Math.random() * S, Math.random() * S, s, s * (0.7 + Math.random() * 0.6));
  }

  // Crisp natural fracture hairlines & faint quartz veins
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
  // Rich woodland humus, clover, fallen leaf flecks & fine mossy turf grain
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
//    (Replaces blurry 64x64 dot sprites with crisp 256px florets, stems & leaves)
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

  // Crisp stalk + palmate lupine basal leaves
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

  // Whorled pea-like lupine florets tapering toward apex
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

  // Slender green stems rising from bottom root cluster so flowers never float!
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

  // Basal foliage blades
  const leafCols = ['#334f1f', '#4b6d2d', '#62863b'];
  for (let i = 0; i < 16; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    drawLeaf(ctx, S * (0.28 + Math.random() * 0.44), S - 6, ang, 46 + Math.random() * 36, leafCols, 0.18);
  }

  // Crisp multi-petal daisies & buttercups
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

// Legacy exports kept intact for compatibility
export function makeLeafClusterTexture(opts = {}) { return makeLeafSprayTexture(['#4a7c38', '#689c4c', '#8dc065'], opts).map; }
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
