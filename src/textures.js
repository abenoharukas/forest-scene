import * as THREE from 'three';

// ============================================================================
// Mixed-Media Digital Watercolor & Gouache Texture Engine (`src/textures.js`)
// Implements `@madebywild`'s painterly brush-stroke & cold-press paper assets:
//   - `makeWatercolorStrokeTexture`: sweeping wet-on-dry watercolor & gouache
//     brush dabs with feathered dry-brush bristle tips, irregular puddle
//     silhouettes, pigment granulation, and wet-edge meniscus darkening.
//   - `makePaperTexture`: seamless 512x512 300gsm cold-press cotton paper
//     dimples (R), directional cellulose tooth for broken pencil lines (G),
//     and warm sizing mottling (B).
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

// Wide colour dilation into RGB background + crisp separate alphaMap + wet-edge
// rim channel so overlapping brush strokes never show dark fringes at any mip!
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
// 1. 300gsm Cold-Press Cotton Watercolor Paper Texture (`makePaperTexture`)
// ============================================================================
export function makePaperTexture() {
  const S = 512;
  const c = canvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(128, 128, 128)';
  ctx.fillRect(0, 0, S, S);

  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;

  // Deterministic tileable multi-octave paper heightfield + directional fibers
  const hash = (ix, iy, seed) => {
    const x = ((ix % S) + S) % S;
    const y = ((iy % S) + S) % S;
    let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(seed, 0x9e3779b9);
    h ^= h >>> 15;
    h = Math.imul(h, 0x85ebca6b);
    h ^= h >>> 13;
    return ((h >>> 0) / 4294967296);
  };

  const tileNoise = (px, py, cell, seed) => {
    const gx = px / cell, gy = py / cell;
    const ix = Math.floor(gx), iy = Math.floor(gy);
    const fx = gx - ix, fy = gy - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const period = Math.max(1, Math.round(S / cell));
    const wrap = (v) => ((v % period) + period) % period;
    const a = hash(wrap(ix), wrap(iy), seed);
    const b = hash(wrap(ix + 1), wrap(iy), seed);
    const c0 = hash(wrap(ix), wrap(iy + 1), seed);
    const d0 = hash(wrap(ix + 1), wrap(iy + 1), seed);
    return (a + (b - a) * ux) + ((c0 + (d0 - c0) * ux) - (a + (b - a) * ux)) * uy;
  };

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      // R: Cold-press dimple valleys & hills (~6px-16px cotton press pockets)
      const n1 = tileNoise(x, y, 16, 11);
      const n2 = tileNoise(x, y, 8, 23);
      const n3 = tileNoise(x, y, 4, 37);
      // Inverted cellular-like dimple feel
      const dimple = 0.50 * n1 + 0.32 * n2 + 0.18 * n3;

      // G: Fine crisp cellulose fiber tooth (~1.5px-3px) to break pencil lines!
      const f1 = tileNoise(x * 2, y, 4, 53);
      const f2 = tileNoise(x, y * 2, 4, 71);
      const fine = hash(x, y, 97);
      const tooth = 0.44 * f1 + 0.36 * f2 + 0.20 * fine;

      // B: Broad warm sizing & wash mottling (~64px)
      const sizing = 0.6 * tileNoise(x, y, 64, 109) + 0.4 * tileNoise(x, y, 32, 131);

      const o = (y * S + x) * 4;
      d[o] = Math.max(0, Math.min(255, Math.round(dimple * 255)));
      d[o + 1] = Math.max(0, Math.min(255, Math.round(tooth * 255)));
      d[o + 2] = Math.max(0, Math.min(255, Math.round(sizing * 255)));
      d[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c, { repeat: true, linear: true });
}

// ============================================================================
// 2. Expressive Watercolor / Gouache Brush-Stroke Sprites (`3 STROKES`)
//    Draws layered wet-wash brush sweeps with:
//      - Ragged organic watercolor puddle boundaries;
//      - Feathered dry-brush bristle splits at the outer tip;
//      - Subtle wet-edge pigment meniscus ring (`4 WET COLOR`) where pigment
//        pools slightly darker along drying stroke edges!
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
      // Blunt-rounded loaded brush belly, tapering to irregular dry-brush tip
      const env = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.65)), 0.72);
      const puddleWobble = 1
        + 0.16 * Math.sin(t * 13.0 + ph1)
        + 0.10 * Math.cos(t * 27.0 + ph2);
      // Bristle notch splits near tip (t > 0.72)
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

  // Multi-glaze translucent watercolor wash buildup (gives authentic hand-painted transparency!)
  ctx.fillStyle = baseHex;
  for (let pass = 0; pass < 3; pass++) {
    ctx.globalAlpha = (alpha * 0.46) + pass * 0.12;
    traceDab(pass * 2.2, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
    ctx.fill();
  }

  // Wet-edge meniscus pigment ring (`4 WET COLOR`: subtle darker edge where water dries!)
  ctx.globalAlpha = 0.34;
  ctx.strokeStyle = edgeHex;
  ctx.lineWidth = Math.max(2.0, width * 0.09);
  ctx.lineJoin = 'round';
  traceDab(1.0, 0, 0);
  ctx.stroke();

  // Dry-brush bristle streaks extending out the tip (`3 STROKES` expressive flicks!)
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

  // Subtle internal water-bloom / pigment granulation spots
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

// Builds a painterly fan of 4-5 overlapping gouache/watercolor brush sweeps
// (`style: 'spruce'` for sweeping conifer bough strokes like `@madebywild`,
//  `style: 'broadleaf'` for lush rounded-brush foliage strokes).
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
    // Sweeping bough brush-fan (base at bottom-centre `256, 482` sweeping up/out
    // with layered tapered brush tips — exact silhouette of @madebywild's spruce!)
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
    // Broad mop-brush foliage cluster (loose Ghibli / watercolor wash dabs
    // with airy negative-space sky notches around the outer brushstroke rim!)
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
// 3. Painterly Watercolor Bark, Ground, Stone & Woodgrain Wash Textures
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

  // Broad vertical dry-brush watercolor bark washes (not noisy high-freq grit!)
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

  // Subtle sketchy graphite bark fissures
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

// Soft wet-on-wet watercolor meadow wash texture (zero noisy pixel salt-and-pepper!)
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

  // Soft watercolor wash puddles on river stone (warm grey, slate blue, raw umber)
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

// ============================================================================
// 4. Painterly Watercolor Wildflower & Undergrowth Brush Dabs
// ============================================================================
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
