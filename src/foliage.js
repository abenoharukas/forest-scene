import * as THREE from 'three';
import { applyWind, keepAuthoredNormals } from './wind.js';
import { cellSeed, withSeed } from './rng.js';
import { terrainHeight, woodlandDensity } from './terrain.js';
import {
  streamCurve, streamAt, levelAt, halfWidthAt, inWater, inStructureFootprint,
  STREAM_LENGTH, tOfArc,
} from './streamPath.js';

// ============================================================================
// Cozy Country True-3D Sculpted Botanical Undergrowth (`src/foliage.js`)
// Zero 2D cutout sticker cards! Every wildflower, lupine spike, streamside
// golden-catkin reed, and meadow shrub is a true 3D procedural botanical mesh
// with dihedral-folded 3D leaves, 3D bell florets, 6-petal 3D blossoms, and
// rich per-vertex interior ambient occlusion:
//   1. 3D Arching Golden-Catkin Reeds & V-Channel Sedges along rocky banks.
//   2. 3D Pastel Pink-Lavender Lupine/Foxglove Raceme Bouquets in sweeping
//      contour drifts woven through tall meadow grass.
//   3. 3D 6-Petal Creamy-White Meadow Wildflowers with raised golden domes.
//   4. 3D 185-Leaf Phyllotaxis Meadow Shrubs (Deep Olive & Sunlit Chartreuse).
// ============================================================================

const RATE = {
  reedClusters: 0.34,
  spikeDrifts: 0.30,
  whitePatchAttempts: 0.0075,
  bushAttempts: 0.0068,
};

function localRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// Low-level 3D Botanical Mesh Builders (Pure Vertex-Colored Opaque Geometry)
// ============================================================================
function createBotanicalBuffers() {
  return { pos: [], nrm: [], cols: [], idx: [] };
}

function finalizeBotanicalGeo(buf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(buf.nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.cols, 3));
  g.setIndex(buf.idx);
  g.computeBoundingSphere();
  return g;
}

function pushVert(buf, p, n, c) {
  const i = buf.pos.length / 3;
  buf.pos.push(p.x, p.y, p.z);
  buf.nrm.push(n.x, n.y, n.z);
  buf.cols.push(c.r, c.g, c.b);
  return i;
}

// Sweeps a slender 3-sided curved botanical stem along a quadratic Bezier
function append3DStem(buf, p0, pCtrl, p1, r0, r1, colBase, colTop, segs = 4) {
  const radial = 3;
  const baseV = buf.pos.length / 3;
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const n = new THREE.Vector3();
  const vPos = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const alt = new THREE.Vector3(1, 0, 0);

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const omt = 1 - t;
    p.set(
      omt * omt * p0.x + 2 * omt * t * pCtrl.x + t * t * p1.x,
      omt * omt * p0.y + 2 * omt * t * pCtrl.y + t * t * p1.y,
      omt * omt * p0.z + 2 * omt * t * pCtrl.z + t * t * p1.z
    );
    tan.set(
      2 * omt * (pCtrl.x - p0.x) + 2 * t * (p1.x - pCtrl.x),
      2 * omt * (pCtrl.y - p0.y) + 2 * t * (p1.y - pCtrl.y),
      2 * omt * (pCtrl.z - p0.z) + 2 * t * (p1.z - pCtrl.z)
    ).normalize();

    const ref = Math.abs(tan.y) > 0.92 ? alt : up;
    right.crossVectors(ref, tan).normalize();
    fwd.crossVectors(tan, right).normalize();

    const r = THREE.MathUtils.lerp(r0, r1, t);
    c.copy(colBase).lerp(colTop, t);

    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      n.set(
        right.x * ca + fwd.x * sa,
        right.y * ca + fwd.y * sa,
        right.z * ca + fwd.z * sa
      ).normalize();
      vPos.copy(p).addScaledVector(n, r);
      pushVert(buf, vPos, n, c);
    }
  }

  for (let s = 0; s < segs; s++) {
    const rA = baseV + s * radial;
    const rB = rA + radial;
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      buf.idx.push(rA + k, rB + k, rA + k1, rA + k1, rB + k, rB + k1);
    }
  }
}

// Appends a true 3D dihedral V-folded & arched pointed botanical leaf blade (4 tris)
function append3DFoldedLeaf(buf, origin, dir, upHint, len, halfWid, fold, arch, colBase, colTip, domeCenter = null) {
  const fwd = dir.clone().normalize();
  const side = new THREE.Vector3().crossVectors(upHint, fwd);
  if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
  else side.normalize();
  const up = new THREE.Vector3().crossVectors(fwd, side).normalize();

  // 6 vertices of a 3D V-creased cambered ovate leaf:
  // v0: petiole base
  // v1: midrib spine center (arched upward)
  // v2: left margin wing (folded down/up for crisp 3D dihedral volume!)
  // v3: right margin wing
  // v4: upper midrib shoulder
  // v5: pointed leaf apex
  const p0 = origin.clone();
  const p1 = origin.clone().addScaledVector(fwd, len * 0.42).addScaledVector(up, arch * len);
  const p2 = origin.clone().addScaledVector(fwd, len * 0.40).addScaledVector(side, -halfWid).addScaledVector(up, (arch - fold) * len);
  const p3 = origin.clone().addScaledVector(fwd, len * 0.40).addScaledVector(side, halfWid).addScaledVector(up, (arch - fold) * len);
  const p4 = origin.clone().addScaledVector(fwd, len * 0.74).addScaledVector(up, arch * 0.55 * len);
  const p5 = origin.clone().addScaledVector(fwd, len).addScaledVector(up, -arch * 0.25 * len);

  const nL = up.clone().addScaledVector(side, -0.42).normalize();
  const nR = up.clone().addScaledVector(side, 0.42).normalize();
  const nM = up.clone();

  if (domeCenter) {
    const domeN = origin.clone().addScaledVector(fwd, len * 0.5).sub(domeCenter);
    domeN.y = Math.max(0.18, domeN.y * 1.2 + 0.22);
    domeN.normalize();
    nL.lerp(domeN, 0.52).normalize();
    nR.lerp(domeN, 0.52).normalize();
    nM.lerp(domeN, 0.52).normalize();
  }

  const cMid = colBase.clone().lerp(colTip, 0.48);
  const cUpper = colBase.clone().lerp(colTip, 0.78);

  const i0 = pushVert(buf, p0, nM, colBase);
  const i1 = pushVert(buf, p1, nM, cMid);
  const i2 = pushVert(buf, p2, nL, cMid);
  const i3 = pushVert(buf, p3, nR, cMid);
  const i4 = pushVert(buf, p4, nM, cUpper);
  const i5 = pushVert(buf, p5, nM, colTip);

  buf.idx.push(
    i0, i2, i1,
    i0, i1, i3,
    i2, i5, i4,
    i2, i4, i1,
    i1, i4, i3,
    i3, i4, i5
  );
}

// Appends a plump 3D 5-sided lupine/foxglove bell floret or catkin bud (10 tris)
function append3DBellFloret(buf, center, axisDir, radius, length, colBase, colTip) {
  const sides = 5;
  const ax = axisDir.clone().normalize();
  const ref = Math.abs(ax.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(ref, ax).normalize();
  const v = new THREE.Vector3().crossVectors(ax, u).normalize();

  const pBase = center.clone().addScaledVector(ax, -length * 0.42);
  const pTip = center.clone().addScaledVector(ax, length * 0.58);
  const iBase = pushVert(buf, pBase, ax.clone().negate(), colBase);
  const iTip = pushVert(buf, pTip, ax, colTip);

  const ringIdx = [];
  const pRing = new THREE.Vector3();
  const nRing = new THREE.Vector3();
  const cMid = colBase.clone().lerp(colTip, 0.58);

  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    nRing.set(
      u.x * ca + v.x * sa,
      u.y * ca + v.y * sa,
      u.z * ca + v.z * sa
    ).addScaledVector(ax, 0.18).normalize();
    pRing.copy(center).addScaledVector(u, ca * radius).addScaledVector(v, sa * radius);
    ringIdx.push(pushVert(buf, pRing, nRing, cMid));
  }

  for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides;
    buf.idx.push(
      iBase, ringIdx[k1], ringIdx[k],
      ringIdx[k], ringIdx[k1], iTip
    );
  }
}

// ============================================================================
// 1. True 3D Pastel-Pink Lupine / Foxglove Raceme Bouquet (`build3DLupineGeo`)
// ============================================================================
function build3DLupineGeo(seed, hexLow, hexMid, hexTip) {
  const rand = localRng(seed);
  const buf = createBotanicalBuffers();

  const stemBaseCol = new THREE.Color('#3c5618');
  const stemTopCol = new THREE.Color('#6c8d2d');
  const leafBaseCol = new THREE.Color('#395216');
  const leafTipCol = new THREE.Color('#779632');

  const cLow = new THREE.Color(hexLow);
  const cMid = new THREE.Color(hexMid);
  const cTip = new THREE.Color(hexTip);
  const up = new THREE.Vector3(0, 1, 0);

  // Basal rosette of 5 3D lance leaves nestled into the grass
  for (let l = 0; l < 5; l++) {
    const a = (l / 5) * Math.PI * 2 + rand() * 0.5;
    const elev = 0.48 + rand() * 0.28;
    const dir = new THREE.Vector3(Math.cos(a), elev, Math.sin(a)).normalize();
    append3DFoldedLeaf(
      buf,
      new THREE.Vector3(Math.cos(a) * 0.03, 0.02, Math.sin(a) * 0.03),
      dir,
      up,
      0.34 + rand() * 0.12,
      0.036,
      0.08,
      0.14,
      leafBaseCol,
      leafTipCol
    );
  }

  // 3 graceful upright flower spike racemes per bouquet instance (rising clearly above tall grass!)
  const stems = [
    { ox: -0.05, oz: 0.02,  leanX: -0.07, leanZ: 0.04,  h: 1.18, florets: 20 },
    { ox: 0.06,  oz: -0.04, leanX: 0.10,  leanZ: -0.05, h: 0.98, florets: 16 },
    { ox: 0.01,  oz: 0.07,  leanX: 0.03,  leanZ: 0.09,  h: 0.86, florets: 14 },
  ];

  for (const st of stems) {
    const p0 = new THREE.Vector3(st.ox, 0, st.oz);
    const pCtrl = new THREE.Vector3(st.ox + st.leanX * 0.45, st.h * 0.50, st.oz + st.leanZ * 0.45);
    const p1 = new THREE.Vector3(st.ox + st.leanX, st.h, st.oz + st.leanZ);

    append3DStem(buf, p0, pCtrl, p1, 0.019, 0.007, stemBaseCol, stemTopCol, 4);

    // Spiral raceme of plump 3D pastel-pink bell florets tapering toward the bud tip
    for (let f = 0; f < st.florets; f++) {
      const frac = f / (st.florets - 1); // 0 = bottom bell, 1 = top apex bud
      const tStem = 0.34 + frac * 0.64;
      const omt = 1 - tStem;
      const sx = omt * omt * p0.x + 2 * omt * tStem * pCtrl.x + tStem * tStem * p1.x;
      const sy = omt * omt * p0.y + 2 * omt * tStem * pCtrl.y + tStem * tStem * p1.y;
      const sz = omt * omt * p0.z + 2 * omt * tStem * pCtrl.z + tStem * tStem * p1.z;

      const az = f * 2.39996 + rand() * 0.25;
      const cone = 1.0 - 0.62 * Math.pow(frac, 1.12);
      const outR = (0.056 * cone + 0.012) * (st.h / 1.12);
      const bellR = (0.048 * cone + 0.015) * (st.h / 1.12);
      const bellL = bellR * 2.35;

      const center = new THREE.Vector3(
        sx + Math.cos(az) * outR,
        sy,
        sz + Math.sin(az) * outR
      );
      const axisDir = new THREE.Vector3(
        Math.cos(az) * 0.82,
        THREE.MathUtils.lerp(-0.26, 0.55, frac),
        Math.sin(az) * 0.82
      ).normalize();

      const cB = cLow.clone().lerp(cMid, frac * 0.78);
      const cT = cMid.clone().lerp(cTip, Math.pow(frac, 0.75));
      cB.offsetHSL((rand() - 0.5) * 0.014, 0, (rand() - 0.5) * 0.03);
      cT.offsetHSL((rand() - 0.5) * 0.014, 0, (rand() - 0.5) * 0.03);

      append3DBellFloret(buf, center, axisDir, bellR, bellL, cB, cT);
    }
  }

  return finalizeBotanicalGeo(buf);
}

// ============================================================================
// 2. True 3D 6-Petal Creamy-White Meadow Wildflower Bouquet (`build3DDaisyGeo`)
// ============================================================================
function build3DDaisyGeo(seed = 7717) {
  const rand = localRng(seed);
  const buf = createBotanicalBuffers();

  const stemBase = new THREE.Color('#1d4b26');
  const stemTop = new THREE.Color('#4d8e36');
  const petalBase = new THREE.Color('#e4ece6');
  const petalTip = new THREE.Color('#ffffff');
  const discBase = new THREE.Color('#cf7a14');
  const discTop = new THREE.Color('#f5a62c');
  const up = new THREE.Vector3(0, 1, 0);

  // 4 Basal small leaves
  for (let l = 0; l < 4; l++) {
    const a = (l / 4) * Math.PI * 2 + 0.4;
    append3DFoldedLeaf(
      buf,
      new THREE.Vector3(0, 0.02, 0),
      new THREE.Vector3(Math.cos(a), 0.55, Math.sin(a)).normalize(),
      up,
      0.22 + rand() * 0.06,
      0.026,
      0.06,
      0.12,
      stemBase,
      stemTop
    );
  }

  // 4 Slender curved wildflower stems topped with 3D 6-petal cupped blossoms
  for (let b = 0; b < 4; b++) {
    const az = (b / 4) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const spread = 0.09 + rand() * 0.11;
    const h = 0.44 + rand() * 0.18;
    const p0 = new THREE.Vector3(Math.cos(az) * 0.02, 0, Math.sin(az) * 0.02);
    const pCtrl = new THREE.Vector3(Math.cos(az) * spread * 0.55, h * 0.55, Math.sin(az) * spread * 0.55);
    const headPos = new THREE.Vector3(Math.cos(az) * spread, h, Math.sin(az) * spread);

    append3DStem(buf, p0, pCtrl, headPos, 0.011, 0.006, stemBase, stemTop, 3);

    // Slight natural tilt toward the sky
    const headNormal = new THREE.Vector3(Math.cos(az) * 0.22, 0.96, Math.sin(az) * 0.22).normalize();
    const ref = new THREE.Vector3(1, 0, 0);
    const tangU = new THREE.Vector3().crossVectors(headNormal, ref).normalize();
    const tangV = new THREE.Vector3().crossVectors(headNormal, tangU).normalize();

    // Raised 3D golden pollen dome center
    append3DBellFloret(
      buf,
      headPos.clone().addScaledVector(headNormal, 0.008),
      headNormal,
      0.024,
      0.024,
      discBase,
      discTop
    );

    // 6 true 3D cupped creamy-white petals fanning around the golden center
    const PETALS = 6;
    const petalLen = 0.064 + rand() * 0.014;
    for (let k = 0; k < PETALS; k++) {
      const pa = (k / PETALS) * Math.PI * 2 + b * 0.4;
      const pDir = tangU.clone().multiplyScalar(Math.cos(pa))
        .addScaledVector(tangV, Math.sin(pa))
        .addScaledVector(headNormal, 0.22)
        .normalize();
      const origin = headPos.clone().addScaledVector(pDir, 0.016);
      append3DFoldedLeaf(
        buf,
        origin,
        pDir,
        headNormal,
        petalLen,
        petalLen * 0.34,
        -0.06,
        0.10,
        petalBase,
        petalTip
      );
    }
  }

  return finalizeBotanicalGeo(buf);
}

// ============================================================================
// 3. True 3D Streamside Arching Golden-Catkin Reeds & Sedges
// ============================================================================
function build3DCatkinReedGeo(seed = 8831) {
  const rand = localRng(seed);
  const buf = createBotanicalBuffers();

  const stalkBase = new THREE.Color('#1e4a20');
  const stalkTip = new THREE.Color('#5a9c32');
  const leafBase = new THREE.Color('#245a24');
  const leafTip = new THREE.Color('#7cc23c');
  const budBase = new THREE.Color('#b69e38');
  const budTip = new THREE.Color('#e8d86c');
  const up = new THREE.Vector3(0, 1, 0);

  for (let s = 0; s < 5; s++) {
    const az = (s / 5) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const reach = 0.36 + rand() * 0.26;
    const h = 0.78 + rand() * 0.34;
    const p0 = new THREE.Vector3(Math.cos(az) * 0.03, 0, Math.sin(az) * 0.03);
    const pCtrl = new THREE.Vector3(Math.cos(az) * reach * 0.42, h * 0.74, Math.sin(az) * reach * 0.42);
    const p1 = new THREE.Vector3(Math.cos(az) * reach, h * 0.92, Math.sin(az) * reach);

    append3DStem(buf, p0, pCtrl, p1, 0.013, 0.005, stalkBase, stalkTip, 4);

    // Alternating 3D willow-lance leaves on lower/mid stalk
    for (let k = 0; k < 4; k++) {
      const t = 0.22 + k * 0.14;
      const omt = 1 - t;
      const pos = new THREE.Vector3(
        omt * omt * p0.x + 2 * omt * t * pCtrl.x + t * t * p1.x,
        omt * omt * p0.y + 2 * omt * t * pCtrl.y + t * t * p1.y,
        omt * omt * p0.z + 2 * omt * t * pCtrl.z + t * t * p1.z
      );
      const lAz = az + (k % 2 === 0 ? 0.95 : -0.95);
      const lDir = new THREE.Vector3(Math.cos(lAz), 0.34, Math.sin(lAz)).normalize();
      append3DFoldedLeaf(buf, pos, lDir, up, 0.18, 0.024, 0.06, 0.10, leafBase, leafTip);
    }

    // 4 plump 3D golden-ochre catkin buds near the arching tip
    for (let k = 0; k < 4; k++) {
      const t = 0.68 + k * 0.10;
      const omt = 1 - t;
      const pos = new THREE.Vector3(
        omt * omt * p0.x + 2 * omt * t * pCtrl.x + t * t * p1.x,
        omt * omt * p0.y + 2 * omt * t * pCtrl.y + t * t * p1.y,
        omt * omt * p0.z + 2 * omt * t * pCtrl.z + t * t * p1.z
      );
      const tan = new THREE.Vector3(
        2 * omt * (pCtrl.x - p0.x) + 2 * t * (p1.x - pCtrl.x),
        2 * omt * (pCtrl.y - p0.y) + 2 * t * (p1.y - pCtrl.y),
        2 * omt * (pCtrl.z - p0.z) + 2 * t * (p1.z - pCtrl.z)
      ).normalize();
      const sideOff = k % 2 === 0 ? 1 : -1;
      pos.x += -Math.sin(az) * 0.018 * sideOff;
      pos.z += Math.cos(az) * 0.018 * sideOff;
      append3DBellFloret(buf, pos, tan, 0.022, 0.072, budBase, budTip);
    }
  }

  return finalizeBotanicalGeo(buf);
}

function build3DSedgeClumpGeo(seed = 9923) {
  const rand = localRng(seed);
  const buf = createBotanicalBuffers();
  const cBase = new THREE.Color('#1a4a20');
  const cTip = new THREE.Color('#78c038');
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < 14; i++) {
    const az = (i / 14) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const elev = 0.42 + rand() * 0.52;
    const dir = new THREE.Vector3(Math.cos(az), elev, Math.sin(az)).normalize();
    const len = 0.54 + rand() * 0.36;
    append3DFoldedLeaf(
      buf,
      new THREE.Vector3(Math.cos(az) * 0.04, 0.0, Math.sin(az) * 0.04),
      dir,
      up,
      len,
      0.032,
      0.10,
      0.22,
      cBase,
      cTip
    );
  }
  return finalizeBotanicalGeo(buf);
}

// ============================================================================
// 4. True 3D 180-Leaf Phyllotaxis Botanical Meadow Shrub (`build3DLeafyShrubGeo`)
//    6 woody dark-umber stems + 180 individual 3D dihedral-folded pointed leaves
//    across 7 organic sub-rosettes with rich dark-olive interior self-occlusion!
// ============================================================================
function build3DLeafyShrubGeo(seed, palette) {
  const rand = localRng(seed);
  const buf = createBotanicalBuffers();

  const cCore = new THREE.Color(palette[0]);
  const cMid = new THREE.Color(palette[1]);
  const cLit = new THREE.Color(palette[2]);
  const woodBase = new THREE.Color('#2c2116');
  const woodTip = new THREE.Color('#473726');
  const shrubCenter = new THREE.Vector3(0, 0.48, 0);
  const up = new THREE.Vector3(0, 1, 0);

  // 7 organic sub-cluster nodes forming an irregular Cozy Country leafy bush mound
  const subClusters = [
    { x: 0.0, y: 0.62, z: 0.0, r: 0.44, leaves: 30 },
  ];
  for (let b = 0; b < 6; b++) {
    const az = (b / 6) * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const dist = 0.36 + rand() * 0.16;
    const hy = 0.36 + (b % 2) * 0.14 + rand() * 0.10;
    const pEnd = new THREE.Vector3(Math.cos(az) * dist, hy, Math.sin(az) * dist);
    const pCtrl = new THREE.Vector3(Math.cos(az) * dist * 0.55, hy * 0.48, Math.sin(az) * dist * 0.55);

    append3DStem(buf, new THREE.Vector3(0, 0.02, 0), pCtrl, pEnd, 0.024, 0.010, woodBase, woodTip, 3);
    subClusters.push({
      x: pEnd.x,
      y: pEnd.y + 0.04,
      z: pEnd.z,
      r: 0.36 + rand() * 0.08,
      leaves: 25,
    });
  }

  const cLeafBase = new THREE.Color();
  const cLeafTip = new THREE.Color();

  for (let ci = 0; ci < subClusters.length; ci++) {
    const cl = subClusters[ci];
    for (let k = 0; k < cl.leaves; k++) {
      const u = (k + 0.5) / cl.leaves;
      const ySph = 1.0 - u * 1.72;
      const rH = Math.sqrt(Math.max(0.05, 1.0 - ySph * ySph));
      const th = k * 2.39996 + ci * 1.9 + (rand() - 0.5) * 0.32;

      const shell = 0.32 + 0.68 * Math.pow(rand(), 0.62);
      const out = new THREE.Vector3(Math.cos(th) * rH, ySph, Math.sin(th) * rH).normalize();
      const origin = new THREE.Vector3(
        cl.x + out.x * cl.r * shell * 0.85,
        Math.max(0.06, cl.y + out.y * cl.r * shell * 0.78),
        cl.z + out.z * cl.r * shell * 0.85
      );

      const leafDir = out.clone();
      leafDir.x += (rand() - 0.5) * 0.55;
      leafDir.y = THREE.MathUtils.clamp(leafDir.y + 0.18 + (rand() - 0.5) * 0.45, -0.35, 0.92);
      leafDir.z += (rand() - 0.5) * 0.55;
      leafDir.normalize();

      const distFromCore = origin.distanceTo(shrubCenter);
      const exposure = THREE.MathUtils.clamp((distFromCore - 0.20) / 0.58 + origin.y * 0.32, 0, 1);

      cLeafBase.copy(cCore).lerp(cMid, exposure * 0.75);
      cLeafTip.copy(cMid).lerp(cLit, Math.pow(exposure, 0.80));
      cLeafTip.offsetHSL((rand() - 0.5) * 0.018, 0, (rand() - 0.5) * 0.04);

      const leafLen = (0.15 + rand() * 0.08) * (1.08 - exposure * 0.16);
      append3DFoldedLeaf(
        buf,
        origin,
        leafDir,
        up,
        leafLen,
        leafLen * (0.36 + rand() * 0.08),
        0.08,
        0.13,
        cLeafBase,
        cLeafTip,
        shrubCenter
      );
    }
  }

  return finalizeBotanicalGeo(buf);
}

// ============================================================================
// Main Foliage Streaming Layer (`createFoliage`)
// ============================================================================
export function createFoliage(scene) {
  const dummy = new THREE.Object3D();

  function bankPoint(t, side, extra = 0) {
    const p = streamCurve.getPointAt(t);
    const tan = streamCurve.getTangentAt(t);
    const bx = -tan.z, bz = tan.x;
    const bl = Math.hypot(bx, bz) || 1;
    const hw = halfWidthAt(t);
    const lvl = levelAt(t);
    for (let off = Math.max(2.0, hw - 1.5); off < hw + 15.0; off += 0.35) {
      const x = p.x + (bx / bl) * off * side;
      const z = p.z + (bz / bl) * off * side;
      if (terrainHeight(x, z) > lvl + 0.06) {
        const o = off + extra;
        return { x: p.x + (bx / bl) * o * side, z: p.z + (bz / bl) * o * side };
      }
    }
    return null;
  }

  function arcSpans(cell) {
    const half = cell.size / 2;
    const spans = [];
    const STRIDE = 2;
    let open = null;
    for (let u = 0; u <= STREAM_LENGTH; u += STRIDE) {
      const p = streamCurve.getPointAt(tOfArc(u));
      const inside = p.x >= cell.cx - half && p.x < cell.cx + half
                  && p.z >= cell.cz - half && p.z < cell.cz + half;
      if (inside && open === null) open = u;
      else if (!inside && open !== null) { spans.push([open, u]); open = null; }
    }
    if (open !== null) spans.push([open, STREAM_LENGTH]);
    return spans;
  }

  function overSpans(cell, rate, fn) {
    for (const [u0, u1] of arcSpans(cell)) {
      const want = (u1 - u0) * rate;
      const n = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
      for (let k = 0; k < n; k++) fn(tOfArc(u0 + Math.random() * (u1 - u0)));
    }
  }

  // Shared helper for crisp 3D vertex-colored botanical materials
  function make3DBotanicalMat({ windStrength = 0.16, windFreq = 1.85, heightFactor = 0.45 } = {}) {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0.0,
    });
    applyWind(mat, { strength: windStrength, freq: windFreq, heightFactor });
    keepAuthoredNormals(mat);
    return mat;
  }

  // --- 1. 3D Streamside Golden-Catkin Reeds & V-Channel Sedges ---
  const bankReeds = (() => {
    const species = [
      { geo: build3DCatkinReedGeo(8831), mat: make3DBotanicalMat({ windStrength: 0.22, windFreq: 1.85, heightFactor: 0.50 }), s: [0.85, 1.35] },
      { geo: build3DSedgeClumpGeo(9923), mat: make3DBotanicalMat({ windStrength: 0.20, windFreq: 1.95, heightFactor: 0.55 }), s: [0.85, 1.38] },
    ];

    function build(cell, out) {
      const placements = species.map(() => []);
      overSpans(cell, RATE.reedClusters, (t) => {
        const side = Math.random() < 0.5 ? 1 : -1;
        const si = Math.random() < 0.58 ? 0 : 1;
        const centre = bankPoint(t, side, Math.random() * 1.1);
        if (!centre) return;
        const n = 2 + ((Math.random() * 4) | 0);
        for (let k = 0; k < n; k++) {
          const x = centre.x + (Math.random() - 0.5) * 2.5;
          const z = centre.z + (Math.random() - 0.5) * 2.5;
          const h = terrainHeight(x, z);
          if (h < levelAt(streamAt(x, z).t) + 0.02) continue;
          placements[si].push({ x, z, h });
        }
      });

      species.forEach((sp, si) => {
        const list = placements[si];
        if (!list.length) return;
        const mesh = new THREE.InstancedMesh(sp.geo, sp.mat, list.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        list.forEach((f, i) => {
          const s = sp.s[0] + Math.random() * (sp.s[1] - sp.s[0]);
          dummy.position.set(f.x, f.h - 0.05, f.z);
          dummy.rotation.set((Math.random() - 0.5) * 0.16, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.16);
          dummy.scale.set(s, s * (0.90 + Math.random() * 0.25), s);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        scene.add(mesh);
        out.push(mesh);
      });
    }

    return { build, materials: species.map((s) => s.mat) };
  })();

  // --- 2. 3D Cozy Country Pastel Pink-Lavender Lupine Raceme Drifts ---
  const spikes = (() => {
    const mat = make3DBotanicalMat({ windStrength: 0.20, windFreq: 2.0, heightFactor: 0.52 });
    const variants = [
      // Soft periwinkle-lavender wildflowers (ref 36) + warm tangerine-marigold blossoms (refs 31, 36, 46)
      { geo: build3DLupineGeo(4101, '#6868a6', '#a8a6de', '#e8e6fa'), mat },
      { geo: build3DLupineGeo(5203, '#c65014', '#f08624', '#ffc048'), mat },
    ];

    function build(cell, out) {
      const buckets = variants.map(() => []);

      overSpans(cell, RATE.spikeDrifts, (t) => {
        const p = streamCurve.getPointAt(t);
        const tan = streamCurve.getTangentAt(t);
        const bx = -tan.z, bz = tan.x;
        const bl = Math.hypot(bx, bz) || 1;
        const side = Math.random() < 0.5 ? 1 : -1;
        const off = halfWidthAt(t) + 1.0 + Math.random() * 14.5;
        const cx = p.x + (bx / bl) * off * side;
        const cz = p.z + (bz / bl) * off * side;

        const driftAng = Math.atan2(tan.z, tan.x) + (Math.random() - 0.5) * 0.75;
        const dx = Math.cos(driftAng), dz = Math.sin(driftAng);
        const driftLen = 5.5 + Math.random() * 8.0;
        const driftWid = 2.2 + Math.random() * 3.4;
        const n = 28 + ((Math.random() * 26) | 0);
        const vPrimary = Math.random() < 0.55 ? 0 : 1;

        for (let k = 0; k < n; k++) {
          const along = (Math.random() - 0.5) * driftLen;
          const across = (Math.random() - 0.5) * driftWid;
          const x = cx + dx * along - dz * across;
          const z = cz + dz * along + dx * across;
          if (inStructureFootprint(x, z)) continue;
          const h = terrainHeight(x, z);
          if (h < levelAt(streamAt(x, z).t) + 0.12) continue;
          if (inWater(x, z, -1.4)) continue;
          const vi = Math.random() < 0.78 ? vPrimary : (1 - vPrimary);
          buckets[vi].push({ x, z, h });
        }
      });

      variants.forEach((v, vi) => {
        const positions = buckets[vi];
        if (!positions.length) return;
        const mesh = new THREE.InstancedMesh(v.geo, v.mat, positions.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        for (let i = 0; i < positions.length; i++) {
          const f = positions[i];
          const s = 0.86 + Math.random() * 0.48;
          dummy.position.set(f.x, f.h - 0.05, f.z);
          dummy.rotation.set((Math.random() - 0.5) * 0.12, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.12);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        scene.add(mesh);
        out.push(mesh);
      });
    }

    return { build, materials: [mat] };
  })();

  // --- 3. 3D 6-Petal Creamy-White Meadow Wildflower Bouquets ---
  const meadow = (() => {
    const geo = build3DDaisyGeo(7717);
    const mat = make3DBotanicalMat({ windStrength: 0.16, windFreq: 1.9, heightFactor: 0.58 });

    function build(cell, out) {
      const size = cell.size;
      const x0 = cell.cx - size / 2, z0 = cell.cz - size / 2;
      const patchCount = Math.round(RATE.whitePatchAttempts * size * size);
      const mats = [];

      for (let p = 0; p < patchCount; p++) {
        const px = x0 + Math.random() * size;
        const pz = z0 + Math.random() * size;
        const { d: sd, t } = streamAt(px, pz);
        const bankDist = Math.max(0, sd - halfWidthAt(t));
        if (bankDist < 2.2) continue;
        const glade = THREE.MathUtils.clamp(1.32 - woodlandDensity(px, pz) * 0.62, 0.28, 1.0);
        if (Math.random() > glade * 0.88) continue;

        const count = 7 + ((Math.random() * 11) | 0);
        const spread = 2.5 + Math.random() * 3.8;
        for (let k = 0; k < count; k++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * spread;
          const x = px + Math.cos(a) * r;
          const z = pz + Math.sin(a) * r;
          if (inStructureFootprint(x, z)) continue;
          const h = terrainHeight(x, z);
          if (h < levelAt(t) + 0.22 || inWater(x, z, 0.1)) continue;

          dummy.position.set(x, h - 0.04, z);
          dummy.rotation.set((Math.random() - 0.5) * 0.10, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.10);
          dummy.scale.setScalar(0.56 + Math.random() * 0.34);
          dummy.updateMatrix();
          mats.push(dummy.matrix.clone());
        }
      }

      if (!mats.length) return;
      const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
      mesh.receiveShadow = true;
      for (let i = 0; i < mats.length; i++) mesh.setMatrixAt(i, mats[i]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      out.push(mesh);
    }

    return { build, materials: [mat] };
  })();

  // --- 4. True 3D 180-Leaf Phyllotaxis Meadow Shrubs (Deep Olive & Sunlit Chartreuse) ---
  const bushes = (() => {
    const mat = make3DBotanicalMat({ windStrength: 0.07, windFreq: 1.45, heightFactor: 0.35 });
    const variants = [
      // Deep viridian-emerald Ghibli streamside shrubs (refs 31, 33, 46)
      { geo: build3DLeafyShrubGeo(3109, ['#0c261e', '#1e6440', '#5aa44e']), mat },
      // Sunlit vibrant meadow-emerald hillside shrubs
      { geo: build3DLeafyShrubGeo(6217, ['#143424', '#347c42', '#82bc50']), mat },
    ];

    function build(cell, out) {
      const size = cell.size;
      const x0 = cell.cx - size / 2, z0 = cell.cz - size / 2;
      const attempts = Math.round(RATE.bushAttempts * size * size);
      const buckets = variants.map(() => []);

      for (let a = 0; a < attempts; a++) {
        const x = x0 + Math.random() * size;
        const z = z0 + Math.random() * size;
        const { d: sd, t } = streamAt(x, z);
        const bankDist = sd - halfWidthAt(t);
        if (bankDist < 0.8) continue;

        const bushKeep = bankDist < 52
          ? 0.96
          : THREE.MathUtils.clamp(0.35 + 0.50 * woodlandDensity(x, z), 0.35, 0.88);
        if (Math.random() > bushKeep) continue;

        const h = terrainHeight(x, z);
        if (h < levelAt(t) + 0.16 || inWater(x, z, -0.6)) continue;

        const clumpN = Math.random() < 0.48 ? (2 + ((Math.random() * 2) | 0)) : 1;
        const vi = Math.random() < 0.54 ? 0 : 1;
        for (let c = 0; c < clumpN; c++) {
          const cx = x + (c === 0 ? 0 : (Math.random() - 0.5) * 2.3);
          const cz = z + (c === 0 ? 0 : (Math.random() - 0.5) * 2.3);
          if (inStructureFootprint(cx, cz)) continue;
          const ch = c === 0 ? h : terrainHeight(cx, cz);
          if (ch < levelAt(t) + 0.15) continue;
          buckets[vi].push({
            x: cx,
            z: cz,
            h: ch,
            s: (0.78 + Math.random() * 0.72) * (c === 0 ? 1.0 : 0.80),
          });
        }
      }

      variants.forEach((v, vi) => {
        const list = buckets[vi];
        if (!list.length) return;
        const mesh = new THREE.InstancedMesh(v.geo, v.mat, list.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          dummy.position.set(f.x, f.h - 0.08, f.z);
          dummy.rotation.set(
            (Math.random() - 0.5) * 0.10,
            Math.random() * Math.PI * 2,
            (Math.random() - 0.5) * 0.10
          );
          dummy.scale.set(
            f.s * (0.96 + Math.random() * 0.24),
            f.s * (0.82 + Math.random() * 0.24),
            f.s * (0.96 + Math.random() * 0.24)
          );
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        scene.add(mesh);
        out.push(mesh);
      });
    }

    return { build, materials: [mat] };
  })();

  const sections = [bankReeds, spikes, meadow, bushes];
  const allMaterials = [...new Set(sections.flatMap((s) => s.materials))];
  for (const m of allMaterials) m.userData.isFoliage = true;

  return {
    materials: allMaterials,
    layer: {
      id: 'foliage',
      build(cell) {
        const out = [];
        sections.forEach((s, k) => {
          withSeed(cellSeed(cell.i, cell.j, 6100 + k * 613), () => s.build(cell, out));
        });
        return out;
      },
      dispose(meshes) {
        for (const m of meshes) {
          scene.remove(m);
          m.dispose();
        }
      },
    },
  };
}
