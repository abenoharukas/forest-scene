import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepAuthoredNormals } from './wind.js';
import { makeWatercolorStrokeTexture, makeBarkTexture } from './textures.js';
import {
  TREE_CELL,
  SPECIES_META,
  getRawTreeSite,
  getNeighborSites,
} from './forestBake.js';

// ============================================================================
// Mixed-Media Digital Watercolor Woodland (`src/trees.js`)
// Implements `@madebywild`'s 3D-to-2D Painterly Canvas Pipeline:
//   1. `1 BASE MODEL` -> `2 POINTS` -> `3 STROKES`:
//      - Tiered Conical Watercolor Spruces (`spruce`, `tallSpruce`, `sapling`,
//        `farSpruce`): 12-15 drooping horizontal bough whorls sweeping nearly
//        to the ground + upward-flicked painted spire tip (`~270` bold gouache
//        brush-stroke fans = `~540` tris/tree -> effortless 120fps!).
//      - Layered Watercolor Broadleaves (`beech`, `ginkgo`, `mapleOrange`,
//        `farBeech`, `farGold`): slender painted bole & bare inner limbs
//        holding airy clouds of sweeping mop-brush strokes (`~250` strokes/tree).
//   2. `5 FLATTENED` Seamless Wash Fusion:
//      - Stroke vertices carry smooth macro-volume normals (`aMacroCrown` &
//        `normal`) rather than flat card normals, eliminating 3D X-card seams
//        so overlapping brush dabs fuse into continuous hand-painted washes!
// ============================================================================

const treeMaterials = [];

export function updateTreeWind(time) {
  for (let i = 0; i < treeMaterials.length; i++) {
    const u = treeMaterials[i].userData.treeUniforms;
    if (u) u.uTime.value = time;
  }
}

function localRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createTrees(scene, forestBake = null) {
  const sharedSeason = forestBake?.uniforms?.uSeason || { value: new THREE.Vector4(0, 0, 0, 1) };
  const spruceBark = makeBarkTexture({
    base: '#685e56',
    crack: 'rgba(38,33,30,1)',
    ridge: 'rgba(156,146,136,1)',
  });
  const beechBark = makeBarkTexture({
    base: '#7a756c',
    crack: 'rgba(44,40,36,1)',
    ridge: 'rgba(182,176,166,1)',
  });
  const warmBark = makeBarkTexture({
    base: '#7d6f60',
    crack: 'rgba(46,38,31,1)',
    ridge: 'rgba(186,172,154,1)',
  });

  // Translucent mineral watercolor & gouache stroke palettes
  const spruceTex = makeWatercolorStrokeTexture(['#2b4f5e', '#4f7d87', '#8db8b8'], { style: 'spruce' });
  const tallSpruceTex = makeWatercolorStrokeTexture(['#254554', '#46707c', '#82adaf'], { style: 'spruce' });
  const saplingTex = makeWatercolorStrokeTexture(['#335c59', '#5a8a80', '#97c2b3'], { style: 'spruce' });

  const beechTex = makeWatercolorStrokeTexture(['#335c3d', '#5b8858', '#98bd80'], { style: 'broadleaf' });
  const ginkgoTex = makeWatercolorStrokeTexture(['#9e7126', '#d1a33f', '#f3d178'], { style: 'broadleaf' });
  const mapleOrangeTex = makeWatercolorStrokeTexture(['#91422a', '#c66b46', '#eba071'], { style: 'broadleaf' });

  const SPECIES_CONFIG = {
    spruce: {
      meta: SPECIES_META.spruce,
      bark: spruceBark,
      tex: spruceTex,
      variants: 2,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [1.0, 1.0, 1.0],
      warmShift: [0.06, 0.06, 0.08],
    },
    tallSpruce: {
      meta: SPECIES_META.tallSpruce,
      bark: spruceBark,
      tex: tallSpruceTex,
      variants: 2,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [0.97, 0.99, 1.02],
      warmShift: [0.05, 0.06, 0.09],
    },
    sapling: {
      meta: SPECIES_META.sapling,
      bark: spruceBark,
      tex: saplingTex,
      variants: 2,
      detail: 'sapling',
      conifer: true,
      role: 'spruce',
      baseRgb: [1.02, 1.02, 1.0],
      warmShift: [0.06, 0.06, 0.05],
    },
    beech: {
      meta: SPECIES_META.beech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'near',
      conifer: false,
      role: 'beech',
      baseRgb: [1.0, 1.0, 0.98],
      warmShift: [0.09, 0.06, -0.04],
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: warmBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'near',
      conifer: false,
      role: 'ginkgo',
      habit: 'upright',
      baseRgb: [1.02, 1.0, 0.96],
      warmShift: [0.06, 0.04, -0.05],
    },
    mapleOrange: {
      meta: SPECIES_META.mapleOrange,
      bark: warmBark,
      tex: mapleOrangeTex,
      variants: 2,
      detail: 'near',
      conifer: false,
      role: 'maple',
      baseRgb: [1.02, 0.98, 0.96],
      warmShift: [0.07, 0.03, -0.04],
    },
    farSpruce: {
      meta: SPECIES_META.farSpruce,
      bark: spruceBark,
      tex: spruceTex,
      variants: 2,
      detail: 'far',
      conifer: true,
      role: 'spruce',
      baseRgb: [0.96, 0.99, 1.02],
      warmShift: [0.05, 0.05, 0.08],
    },
    farBeech: {
      meta: SPECIES_META.farBeech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'beech',
      baseRgb: [0.97, 0.99, 0.96],
      warmShift: [0.08, 0.05, -0.04],
    },
    farGold: {
      meta: SPECIES_META.farGold,
      bark: warmBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'ginkgo',
      habit: 'upright',
      baseRgb: [1.0, 0.98, 0.94],
      warmShift: [0.06, 0.04, -0.04],
    },
  };

  const materials = [];
  let seedCounter = 204729;

  for (const [name, cfg] of Object.entries(SPECIES_CONFIG)) {
    cfg.trunkMat = makeWoodMaterial(cfg.bark, name);

    const canopyAssets = makeStrokeMaterial(cfg.tex, name, {
      conifer: cfg.conifer,
      role: cfg.role,
      seasonUniform: sharedSeason,
    });
    cfg.canopyMat = canopyAssets.mat;
    cfg.canopyDepthMat = canopyAssets.depthMat;

    cfg.builtVariants = [];
    cfg.midVariants = [];
    for (let v = 0; v < cfg.variants; v++) {
      seedCounter += 7919;
      const growFn = cfg.conifer ? growWatercolorSpruceVariant : growWatercolorBroadleafVariant;
      cfg.builtVariants.push(growFn(cfg.meta, {
        seed: seedCounter,
        detail: cfg.detail,
        habit: cfg.habit || 'spreading',
      }));
      if (cfg.detail === 'near') {
        cfg.midVariants.push(growFn(cfg.meta, {
          seed: seedCounter,
          detail: 'far',
          habit: cfg.habit || 'spreading',
        }));
      }
    }

    materials.push(cfg.trunkMat, cfg.canopyMat);
  }

  const NEAR_NAMES = ['spruce', 'tallSpruce', 'sapling', 'beech', 'ginkgo', 'mapleOrange'];
  const FAR_NAMES = ['farSpruce', 'farBeech', 'farGold'];

  return {
    materials,
    layers: [
      makeTreeLayer(scene, SPECIES_CONFIG, NEAR_NAMES, 'near', 'treesNear', (dist) => (dist > 155 ? 'mid' : 'near')),
      makeTreeLayer(scene, SPECIES_CONFIG, FAR_NAMES, 'far', 'treesFar', null),
    ],
  };
}

function makeTreeLayer(scene, SPECIES_CONFIG, names, tierFilter, id, lodFn = null) {
  const allowed = new Set(names);
  return {
    id,
    lod: lodFn,
    build(cell) {
      const useMid = cell.lod === 'mid';
      const buckets = {};
      for (const n of names) buckets[n] = [];

      const x0 = cell.cx - cell.size / 2;
      const z0 = cell.cz - cell.size / 2;
      const x1 = x0 + cell.size;
      const z1 = z0 + cell.size;

      const gx0 = Math.floor(x0 / TREE_CELL) - 1;
      const gx1 = Math.ceil(x1 / TREE_CELL) + 1;
      const gz0 = Math.floor(z0 / TREE_CELL) - 1;
      const gz1 = Math.ceil(z1 / TREE_CELL) + 1;

      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const site = getRawTreeSite(gx, gz);
          if (!site || site.tier !== tierFilter || !allowed.has(site.species)) continue;
          if (site.x < x0 || site.x >= x1 || site.z < z0 || site.z >= z1) continue;

          let leanX = 0;
          let leanZ = 0;
          let squeeze = 1.0;
          if (tierFilter === 'near' && !useMid) {
            const neighbors = getNeighborSites(gx, gz, site.x, site.z, site.crownRadius * 2.4);
            for (let ni = 0; ni < neighbors.length; ni++) {
              const nb = neighbors[ni];
              const dx = site.x - nb.x;
              const dz = site.z - nb.z;
              const d = Math.hypot(dx, dz) || 1;
              const overlap = (site.crownRadius + nb.crownRadius + 0.85) - d;
              if (overlap > 0) {
                const push = Math.min(0.055, (overlap / (site.crownRadius * 2.0)) * 0.048);
                leanX += (dx / d) * push;
                leanZ += (dz / d) * push;
                squeeze = Math.min(squeeze, Math.max(0.84, 1.0 - overlap * 0.038));
              }
            }
          }

          buckets[site.species].push({
            site,
            leanX: THREE.MathUtils.clamp(leanX, -0.075, 0.075),
            leanZ: THREE.MathUtils.clamp(leanZ, -0.075, 0.075),
            squeeze,
          });
        }
      }

      const meshes = [];
      for (const name of names) {
        const list = buckets[name];
        if (!list.length) continue;
        const cfg = SPECIES_CONFIG[name];
        const variants = (useMid && cfg.midVariants?.length) ? cfg.midVariants : cfg.builtVariants;
        spawnSpeciesInstances(scene, meshes, list, cfg, variants);
      }
      return meshes;
    },
    dispose(meshes) {
      for (const m of meshes) {
        scene.remove(m);
        m.dispose();
      }
    },
  };
}

function spawnSpeciesInstances(scene, out, placements, cfg, variants = cfg.builtVariants) {
  const groups = variants.map(() => []);
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    groups[p.site.variant % variants.length].push(p);
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const qYaw = new THREE.Quaternion();
  const qLean = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const tiltAxis = new THREE.Vector3();

  variants.forEach((vGeo, vi) => {
    const list = groups[vi];
    if (!list.length) return;

    const woodMesh = new THREE.InstancedMesh(vGeo.woodGeo, cfg.trunkMat, list.length);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;

    const sprayMesh = new THREE.InstancedMesh(vGeo.sprayGeo, cfg.canopyMat, list.length);
    sprayMesh.castShadow = true;
    sprayMesh.receiveShadow = false;
    sprayMesh.customDepthMaterial = cfg.canopyDepthMat;

    for (let i = 0; i < list.length; i++) {
      const { site, leanX, leanZ, squeeze } = list[i];
      dummy.position.set(site.x, site.y - 0.16, site.z);

      euler.set(0, site.rot, 0);
      qYaw.setFromEuler(euler);
      const leanMag = Math.hypot(leanX, leanZ);
      if (leanMag > 1e-4) {
        tiltAxis.set(-leanZ / leanMag, 0, leanX / leanMag);
        qLean.setFromAxisAngle(tiltAxis, leanMag);
        dummy.quaternion.multiplyQuaternions(qLean, qYaw);
      } else {
        dummy.quaternion.copy(qYaw);
      }

      dummy.scale.set(site.scale * squeeze, site.scale, site.scale * squeeze);
      dummy.updateMatrix();

      woodMesh.setMatrixAt(i, dummy.matrix);
      sprayMesh.setMatrixAt(i, dummy.matrix);

      const hJit = (((site.gx * 73856093) ^ (site.gz * 19349663)) & 1023) / 1023 - 0.5;
      const lJit = (((site.gx * 83492791) ^ (site.gz * 297121507)) & 1023) / 1023 - 0.5;
      const lum = 0.94 + lJit * 0.14;
      col.setRGB(
        THREE.MathUtils.clamp((cfg.baseRgb[0] + hJit * cfg.warmShift[0]) * lum, 0.78, 1.15),
        THREE.MathUtils.clamp((cfg.baseRgb[1] + hJit * cfg.warmShift[1]) * lum, 0.78, 1.15),
        THREE.MathUtils.clamp((cfg.baseRgb[2] + hJit * cfg.warmShift[2]) * lum, 0.76, 1.15),
        THREE.SRGBColorSpace
      );
      sprayMesh.setColorAt(i, col);
    }

    woodMesh.instanceMatrix.needsUpdate = true;
    woodMesh.computeBoundingSphere();
    scene.add(woodMesh);
    out.push(woodMesh);

    sprayMesh.instanceMatrix.needsUpdate = true;
    if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
    sprayMesh.computeBoundingSphere();
    scene.add(sprayMesh);
    out.push(sprayMesh);
  });
}

// ============================================================================
// A. `@madebywild` Tiered Conical Watercolor Spruce (`1 BASE -> 2 POINTS -> 3 STROKES`)
//    Sweeping outward & drooping horizontal bough brush-strokes arranged in
//    organic scalloped tiers from near ground up to a pointed spire tip!
// ============================================================================
function growWatercolorSpruceVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';

  // 1. Slender central painted trunk hidden mostly inside drooping boughs
  const nodes = [];
  const addNode = (parent, pos, radius) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: pos.clone(), order: 0, isBole: true, children: [], radius });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  const trunkSteps = isFar ? 4 : 6;
  const wobbleAng = rand() * Math.PI * 2;
  let prev = addNode(-1, new THREE.Vector3(0, -0.18, 0), meta.trunkR * 1.25);
  for (let s = 1; s <= trunkSteps; s++) {
    const t = s / trunkSteps;
    const y = (H * 0.88) * t;
    const r = meta.trunkR * Math.pow(1 - t * 0.90, 0.85);
    const sway = Math.sin(t * Math.PI) * 0.14;
    prev = addNode(prev, new THREE.Vector3(Math.cos(wobbleAng) * sway, y, Math.sin(wobbleAng) * sway), Math.max(0.02, r));
  }
  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);

  // 2. Sample bough stroke anchor points (`2 POINTS` -> `3 STROKES`)
  const strokes = [];
  const nTiers = isFar ? 9 : isSapling ? 10 : 15;

  for (let ti = 0; ti < nTiers; ti++) {
    const tFrac = ti / (nTiers - 1); // 0 = sweeping ground skirt -> 1 = upper crown
    const tierY = crownBase + crownSpan * (0.04 + 0.84 * Math.pow(tFrac, 0.96));
    // Concave-conical spruce silhouette with natural hand-painted tier irregularity
    const tierAsym = 0.88 + 0.24 * rand();
    const tierR = R * Math.pow(1.0 - tFrac * 0.86, 0.82) * tierAsym;

    const whorlCount = isFar
      ? Math.max(4, Math.round(9 - tFrac * 5))
      : isSapling
        ? Math.max(5, Math.round(11 - tFrac * 6))
        : Math.max(6, Math.round(16 - tFrac * 9));

    const tierTwist = ti * 1.18 + rand() * 0.65;

    for (let k = 0; k < whorlCount; k++) {
      const az = tierTwist + (k / whorlCount) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const ca = Math.cos(az);
      const sa = Math.sin(az);

      // Asymmetrical bough reach creates the ragged painted side scallops in @madebywild!
      const reachJit = 0.78 + rand() * 0.42;
      const boughLen = tierR * reachJit;

      // Inner core wash stroke (fills the painted silhouette body so sky doesn't punch holes)
      if (!isFar && k % 2 === 0 && tFrac < 0.82) {
        const inR = boughLen * 0.22;
        const inDir = new THREE.Vector3(ca * 0.92, -0.18 + 0.35 * tFrac, sa * 0.92).normalize();
        const macroN = new THREE.Vector3(ca * 0.82, 0.36 + 0.30 * tFrac, sa * 0.82).normalize();
        strokes.push({
          pos: new THREE.Vector3(ca * inR, tierY + 0.15, sa * inR),
          dir: inDir,
          macroN,
          len: Math.max(1.05, boughLen * 0.72),
          aspect: 0.76,
          roll: (rand() - 0.5) * 0.45,
          heightFrac: tFrac,
          innerShade: 0.84,
        });
      }

      // Primary sweeping outer bough brush stroke (`3 STROKES`: sweeps outward & slightly
      // downward at lower tiers, flicking horizontally/upward near the upper crown!)
      const startR = boughLen * 0.30;
      const pitch = THREE.MathUtils.lerp(-0.24, 0.36, Math.pow(tFrac, 1.25)) + (rand() - 0.5) * 0.12;
      const sDir = new THREE.Vector3(ca, pitch, sa).normalize();
      const macroN = new THREE.Vector3(ca * 0.86, 0.34 + 0.38 * tFrac, sa * 0.86).normalize();

      const strokeLen = Math.max(isSapling ? 0.85 : 1.15, boughLen * 0.86 + 0.38);
      strokes.push({
        pos: new THREE.Vector3(ca * startR, tierY - startR * 0.08, sa * startR),
        dir: sDir,
        macroN,
        len: strokeLen,
        aspect: 0.64 + rand() * 0.14,
        roll: (rand() - 0.5) * 0.38,
        heightFrac: tFrac,
        innerShade: 0.94 + 0.08 * rand(),
      });

      // Expressive secondary side-flick brush tip on prominent lower/mid boughs
      if (!isFar && !isSapling && tFrac < 0.70 && k % 3 === 0) {
        const flickAz = az + (rand() < 0.5 ? 1 : -1) * 0.24;
        const cf = Math.cos(flickAz), sf = Math.sin(flickAz);
        const fDir = new THREE.Vector3(cf, pitch - 0.06, sf).normalize();
        strokes.push({
          pos: new THREE.Vector3(ca * (boughLen * 0.48), tierY - 0.12, sa * (boughLen * 0.48)),
          dir: fDir,
          macroN,
          len: strokeLen * 0.72,
          aspect: 0.56,
          roll: (rand() - 0.5) * 0.52,
          heightFrac: tFrac,
          innerShade: 1.0,
        });
      }
    }
  }

  // 3. Pointed Hand-Painted Spire Apex (exact vertical brush flicks at top of @madebywild's spruce!)
  const spireBaseY = crownBase + crownSpan * 0.84;
  const spireSpan = H - spireBaseY;
  const nSpire = isFar ? 6 : 11;
  for (let s = 0; s < nSpire; s++) {
    const sf = s / (nSpire - 1);
    const az = s * 2.39996 + rand() * 0.4;
    const y = spireBaseY + spireSpan * sf * 0.72;
    const tiltOut = (1 - sf) * 0.44 + 0.08;
    const dir = new THREE.Vector3(Math.cos(az) * tiltOut, 0.94, Math.sin(az) * tiltOut).normalize();
    const macroN = new THREE.Vector3(Math.cos(az) * 0.65, 0.76, Math.sin(az) * 0.65).normalize();
    strokes.push({
      pos: new THREE.Vector3(Math.cos(az) * 0.08 * (1 - sf), y, Math.sin(az) * 0.08 * (1 - sf)),
      dir,
      macroN,
      len: Math.max(0.75, (spireSpan * 0.56) * (1 - sf * 0.42)),
      aspect: 0.50,
      roll: (rand() - 0.5) * 0.5,
      heightFrac: 0.88 + 0.12 * sf,
      innerShade: 1.04,
    });
  }

  const sprayGeo = buildWatercolorStrokesGeo(strokes, isFar, rand);
  return { woodGeo, sprayGeo };
}

// ============================================================================
// B. Painterly Layered Broadleaf (`beech`, `ginkgo`, `mapleOrange`)
//    Graceful Pipe-Model painted trunk & limbs + airy sub-crown clouds of
//    bold sweeping mop-brush watercolor strokes!
// ============================================================================
function growWatercolorBroadleafVariant(meta, { seed, detail = 'near', habit = 'spreading' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';

  const nodes = [];
  const addNode = (parent, pos, order, isBole = false) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: pos.clone(), order, isBole, children: [], area: 0, radius: 0.025 });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  const forkHeight = crownBase + crownSpan * (habit === 'upright' ? 0.44 : 0.30);
  const boleSteps = isFar ? 4 : 6;
  const sweepDir = rand() * Math.PI * 2;
  const sweepAmp = 0.18 + rand() * 0.22;
  let prevId = addNode(-1, new THREE.Vector3(0, -0.16, 0), 0, true);

  for (let s = 1; s <= boleSteps; s++) {
    const t = s / boleSteps;
    const bend = Math.sin(t * Math.PI * 0.85) * sweepAmp;
    prevId = addNode(
      prevId,
      new THREE.Vector3(Math.cos(sweepDir) * bend, forkHeight * t, Math.sin(sweepDir) * bend),
      0,
      true
    );
  }
  const topForkId = prevId;

  const cloudCenters = [];
  const nLimbs = isFar ? 5 : 7;

  for (let k = 0; k < nLimbs; k++) {
    const frac = k / Math.max(1, nLimbs - 1);
    const az = k * 2.39996 + (rand() - 0.5) * 0.32;
    const attachY = crownBase + crownSpan * (0.06 + 0.38 * frac);

    let attachId = topForkId;
    let bestDy = Infinity;
    for (let i = 1; i < nodes.length; i++) {
      if (!nodes[i].isBole) continue;
      const dy = Math.abs(nodes[i].pos.y - attachY);
      if (dy < bestDy) { bestDy = dy; attachId = i; }
    }

    const startP = nodes[attachId].pos.clone();
    const elev = habit === 'upright' ? 0.48 + 0.34 * frac : 0.24 + 0.44 * frac;
    const horiz = Math.sqrt(Math.max(0.08, 1 - elev * elev));
    const dir = new THREE.Vector3(Math.cos(az) * horiz, elev, Math.sin(az) * horiz).normalize();
    const reach = R * (0.64 + 0.26 * Math.sin(Math.PI * (0.2 + 0.7 * frac)));

    const midP = startP.clone().addScaledVector(dir, reach * 0.52);
    const midId = addNode(attachId, midP, 1, false);

    // Fork into 2 sub-limbs holding airy watercolor foliage clouds at their tips
    for (const fSign of [-1, 1]) {
      const fAz = az + fSign * (0.34 + rand() * 0.18);
      const subElev = habit === 'upright' ? elev * 0.85 : elev * 0.58;
      const subH = Math.sqrt(Math.max(0.08, 1 - subElev * subElev));
      const subDir = new THREE.Vector3(Math.cos(fAz) * subH, subElev, Math.sin(fAz) * subH).normalize();
      const endP = midP.clone().addScaledVector(subDir, reach * 0.52);
      addNode(midId, endP, 2, false);

      cloudCenters.push({
        center: endP.clone().add(new THREE.Vector3(0, 0.28, 0)),
        radX: R * (0.38 + rand() * 0.12),
        radY: R * (habit === 'upright' ? 0.34 : 0.24),
        heightFrac: THREE.MathUtils.clamp((endP.y - crownBase) / crownSpan, 0, 1),
      });
    }
  }

  // Crown-apex cloud
  const apexPos = new THREE.Vector3(
    (rand() - 0.5) * 0.4,
    crownBase + crownSpan * 0.84,
    (rand() - 0.5) * 0.4
  );
  addNode(topForkId, apexPos.clone().add(new THREE.Vector3(0, -0.5, 0)), 1, false);
  cloudCenters.push({
    center: apexPos,
    radX: R * 0.44,
    radY: R * 0.30,
    heightFrac: 0.92,
  });

  // Pipe-model taper for clean sculptural painted wood
  const TIP_AREA = 0.032 * 0.032;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i];
    if (!nd.children.length) nd.area = TIP_AREA;
    else {
      let s = 0;
      for (const cid of nd.children) s += nodes[cid].area;
      nd.area = s * 1.06;
    }
  }
  const rScale = meta.trunkR / Math.max(Math.sqrt(nodes[0].area), 0.03);
  for (let i = 0; i < nodes.length; i++) {
    let r = Math.sqrt(nodes[i].area) * rScale;
    if (nodes[i].pos.y < 0.9) {
      const ft = Math.max(0, 1 - Math.max(0, nodes[i].pos.y) / 0.9);
      r *= 1 + ft * ft * 0.48;
    }
    nodes[i].radius = Math.max(0.025, r);
  }
  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);

  // Populate sweeping mop-brush watercolor strokes around each cloud (`~230` strokes/tree)
  const strokes = [];
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.52, 0);
  const perCloud = isFar ? 9 : 16;

  for (let ci = 0; ci < cloudCenters.length; ci++) {
    const cl = cloudCenters[ci];
    for (let s = 0; s < perCloud; s++) {
      // Fibonacci-ish golden spiral distribution around the sub-cloud shell
      const u = (s + 0.5) / perCloud;
      const yLocal = 1 - 2 * u * 0.82; // bias slightly toward upper/outer dome
      const ringR = Math.sqrt(Math.max(0.05, 1 - yLocal * yLocal));
      const phi = s * 2.39996 + ci * 1.3 + (rand() - 0.5) * 0.35;

      const ox = Math.cos(phi) * ringR * cl.radX * (0.45 + 0.55 * rand());
      const oy = yLocal * cl.radY * (0.55 + 0.45 * rand());
      const oz = Math.sin(phi) * ringR * cl.radX * (0.45 + 0.55 * rand());

      const p = new THREE.Vector3(cl.center.x + ox, cl.center.y + oy, cl.center.z + oz);

      // Brush stroke sweeps outward & slightly upward/sideways like loose Ghibli/watercolor dabs
      const outDir = new THREE.Vector3(ox, oy * 0.65 + 0.35, oz);
      if (outDir.lengthSq() < 1e-4) outDir.set(Math.cos(phi), 0.35, Math.sin(phi));
      outDir.normalize();

      // `5 FLATTENED` macro normal blends sub-cloud normal + overall crown normal
      const globalN = p.clone().sub(crownCenter);
      globalN.y *= 1.15;
      if (globalN.lengthSq() < 1e-4) globalN.set(0, 1, 0);
      globalN.normalize();

      const macroN = outDir.clone().multiplyScalar(0.55).addScaledVector(globalN, 0.45).normalize();
      const strokeLen = (isFar ? 1.85 : 1.48) + rand() * 0.68;

      strokes.push({
        pos: p.clone().addScaledVector(outDir, -strokeLen * 0.28),
        dir: outDir,
        macroN,
        len: strokeLen,
        aspect: 0.82 + rand() * 0.18,
        roll: (rand() - 0.5) * 0.85,
        heightFrac: THREE.MathUtils.clamp((p.y - crownBase) / crownSpan, 0, 1),
        innerShade: 0.86 + 0.16 * THREE.MathUtils.clamp(yLocal * 0.5 + 0.5, 0, 1),
      });
    }
  }

  const sprayGeo = buildWatercolorStrokesGeo(strokes, isFar, rand);
  return { woodGeo, sprayGeo };
}

function buildWoodMeshFromGraph(nodes, isFar) {
  const pos = [];
  const nrm = [];
  const uvs = [];
  const idx = [];

  const tmpDir = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const altAxis = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i < nodes.length; i++) {
    const pNode = nodes[i];
    for (const cid of pNode.children) {
      const cNode = nodes[cid];
      const radialSegs = pNode.isBole ? (isFar ? 5 : 8) : (isFar ? 4 : 5);

      tmpDir.subVectors(cNode.pos, pNode.pos);
      const segLen = tmpDir.length();
      if (segLen < 1e-3) continue;
      tmpDir.divideScalar(segLen);

      const ref = Math.abs(tmpDir.y) > 0.92 ? altAxis : worldUp;
      tmpRight.crossVectors(ref, tmpDir).normalize();
      tmpForward.crossVectors(tmpDir, tmpRight).normalize();

      const baseVert = pos.length / 3;
      const v0 = pNode.pos.y * 0.34;
      const v1 = v0 + segLen * 0.34;

      for (let ring = 0; ring <= 1; ring++) {
        const center = ring === 0 ? pNode.pos : cNode.pos;
        const r = ring === 0 ? pNode.radius : cNode.radius;
        const vv = ring === 0 ? v0 : v1;
        const isGroundBase = ring === 0 && pNode.parent < 0;

        for (let k = 0; k <= radialSegs; k++) {
          const a = (k / radialSegs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const flute = isGroundBase ? 1 + 0.18 * Math.sin(a * 5 + 0.7) : 1;
          const nx = tmpRight.x * ca + tmpForward.x * sa;
          const ny = tmpRight.y * ca + tmpForward.y * sa;
          const nz = tmpRight.z * ca + tmpForward.z * sa;

          pos.push(center.x + nx * r * flute, center.y + ny * r * flute, center.z + nz * r * flute);
          nrm.push(nx, ny, nz);
          uvs.push(k / radialSegs, vv);
        }
      }

      const stride = radialSegs + 1;
      for (let k = 0; k < radialSegs; k++) {
        const a0 = baseVert + k;
        const a1 = a0 + 1;
        const b0 = a0 + stride;
        const b1 = b0 + 1;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// Builds bold, expressive watercolor brush-stroke cards (`2` tris/stroke) with
// smooth `aMacroCrown` volume normals for `5 FLATTENED` seam-free wash shading!
function buildWatercolorStrokesGeo(strokes, isFar, rand) {
  const pos = [];
  const nrm = [];
  const col = [];
  const uvs = [];
  const pivots = [];
  const lodAttr = [];
  const macroCrown = [];
  const idx = [];

  const up = new THREE.Vector3(0, 1, 0);
  const fAxis = new THREE.Vector3();
  const rAxis = new THREE.Vector3();
  const uAxis = new THREE.Vector3();

  // Base of brush fan sits at `v = 0` (`y = 0` on card), sweeping out to `v = 1` (`y = 1`)
  const CORNERS = [
    [-1.0, 0.0, 0.04, 0.0, 0.0, 0.12],
    [ 1.0, 0.0, 0.04, 1.0, 0.0, 0.12],
    [ 1.0, 1.0, 0.00, 1.0, 1.0, 1.00],
    [-1.0, 1.0, 0.00, 0.0, 1.0, 1.00],
  ];

  for (let si = 0; si < strokes.length; si++) {
    const st = strokes[si];
    fAxis.copy(st.dir).normalize();

    rAxis.crossVectors(up, fAxis);
    if (rAxis.lengthSq() < 1e-4) rAxis.set(1, 0, 0);
    rAxis.normalize();
    uAxis.crossVectors(fAxis, rAxis).normalize();

    const cr = Math.cos(st.roll), sr = Math.sin(st.roll);
    const rx = rAxis.x * cr + uAxis.x * sr;
    const ry = rAxis.y * cr + uAxis.y * sr;
    const rz = rAxis.z * cr + uAxis.z * sr;
    uAxis.set(-rAxis.x * sr + uAxis.x * cr, -rAxis.y * sr + uAxis.y * cr, -rAxis.z * sr + uAxis.z * cr).normalize();
    rAxis.set(rx, ry, rz).normalize();

    const cardLen = st.len;
    const cardHalfW = cardLen * st.aspect * 0.52;
    const px = st.pos.x, py = st.pos.y, pz = st.pos.z;
    const keepRank = isFar ? rand() * 0.35 : rand();
    const mn = st.macroN;

    const base = pos.length / 3;
    for (let vi = 0; vi < 4; vi++) {
      const [lx, ly, lz, u, v, flutter] = CORNERS[vi];
      const vx = px + rAxis.x * (lx * cardHalfW) + fAxis.x * (ly * cardLen) + uAxis.x * (lz * cardHalfW);
      const vy = py + rAxis.y * (lx * cardHalfW) + fAxis.y * (ly * cardLen) + uAxis.y * (lz * cardHalfW);
      const vz = pz + rAxis.z * (lx * cardHalfW) + fAxis.z * (ly * cardLen) + uAxis.z * (lz * cardHalfW);

      const shade = st.innerShade * (0.92 + 0.12 * v);
      pos.push(vx, vy, vz);
      // Smooth macro crown normal -> zero 3D card seams (`5 FLATTENED`)!
      nrm.push(mn.x, mn.y, mn.z);
      col.push(shade, shade, shade);
      uvs.push(u, v);
      pivots.push(px, py, pz);
      lodAttr.push(flutter, keepRank);
      macroCrown.push(mn.x, mn.y, mn.z, st.heightFrac);
    }

    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('aSprayPivot', new THREE.Float32BufferAttribute(pivots, 3));
  g.setAttribute('aSprayLod', new THREE.Float32BufferAttribute(lodAttr, 2));
  g.setAttribute('aMacroCrown', new THREE.Float32BufferAttribute(macroCrown, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 2.0;
  return g;
}

function makeWoodMaterial(barkTex, keyTag) {
  const mat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.95,
    metalness: 0.0,
  });
  mat.userData.isBark = true;

  const treeUniforms = { uTime: { value: 0 } };
  mat.userData.treeUniforms = treeUniforms;
  treeMaterials.push(mat);

  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    shader.uniforms.uTime = treeUniforms.uTime;

    shader.vertexShader = `
      uniform float uTime;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       {
         vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
         float instScale = 1.0;
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
           instScale = max(length(instanceMatrix[0].xyz), 1e-3);
         #endif
         vec3 worldBase = (modelMatrix * instOrigin).xyz;

         if (transformed.y > 1.8) {
           float gustPhase = dot(worldBase.xz, vec2(0.05, 0.035)) - uTime * 1.1;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.33 + worldBase.z * 0.27 + transformed.y * 0.35;
           float sway = sin(uTime * 1.05 + limbPh) * 0.075 * gust
                      * clamp((transformed.y - 1.8) * 0.12, 0.0, 1.3) / instScale;
           transformed.x += sway;
           transformed.z += sway * 0.65;
         }
       }`
    );
  };

  mat.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-wcwood-${keyTag}`;
  };
  return mat;
}

function applyStrokeShader(material, keyTag, { isDepth = false, conifer = true, seasonUniform } = {}) {
  const treeUniforms = { uTime: { value: 0 } };
  material.userData.treeUniforms = treeUniforms;
  treeMaterials.push(material);

  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;

  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    shader.uniforms.uTime = treeUniforms.uTime;
    if (!conifer && seasonUniform) {
      shader.uniforms.uTreeSeason = seasonUniform;
    }

    shader.vertexShader = `
      attribute vec3 aSprayPivot;
      attribute vec2 aSprayLod;
      uniform float uTime;
      ${!conifer ? 'uniform vec4 uTreeSeason;' : ''}
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       {
         float tipFlutter = aSprayLod.x;
         float keepRank = aSprayLod.y;

         vec4 instOrigin = vec4(0.0, 0.0, 0.0, 1.0);
         float instScale = 1.0;
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
           instScale = max(length(instanceMatrix[0].xyz), 1e-3);
         #endif
         vec3 worldBase = (modelMatrix * instOrigin).xyz;

         ${isDepth ? 'float camDist = 32.0;' : 'float camDist = length(worldBase - cameraPosition);'}
         float farLod = smoothstep(55.0, 135.0, camDist);

         float morphScale = 1.0;
         if (keepRank > 0.52) {
           float drop = (keepRank - 0.52) * 0.85;
           morphScale = 1.0 - smoothstep(drop, drop + 0.50, farLod);
         } else {
           morphScale = mix(1.0, 1.34, farLod);
         }
         ${!conifer ? 'morphScale *= mix(1.0, 0.72, uTreeSeason.w);' : ''}

         vec3 relFromPivot = transformed - aSprayPivot;
         if (morphScale < 0.02) {
           transformed = aSprayPivot;
         } else {
           transformed = aSprayPivot + relFromPivot * morphScale;

           float gustPhase = dot(worldBase.xz, vec2(0.05, 0.035)) - uTime * 1.1;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.33 + worldBase.z * 0.27 + aSprayPivot.y * 0.35;
           float boughSway = sin(uTime * 1.05 + limbPh) * 0.075 * gust
                           * clamp((aSprayPivot.y - 1.2) * 0.12, 0.05, 1.3) / instScale;
           float brushBreathe = sin(uTime * 2.2 + dot(aSprayPivot, vec3(1.9, 1.5, 2.1)))
                              * 0.035 * gust * tipFlutter / instScale;

           transformed.x += boughSway + brushBreathe;
           transformed.z += boughSway * 0.65 - brushBreathe * 0.5;
           transformed.y += brushBreathe * 0.35;
         }
       }`
    );

    if (!isDepth) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphamap_fragment>',
        `#include <alphamap_fragment>
         {
           vec2 tx = vAlphaMapUv * vec2(textureSize(alphaMap, 0));
           vec2 ddx = dFdx(tx), ddy = dFdy(tx);
           float lod = max(0.0, 0.5 * log2(max(dot(ddx, ddx), dot(ddy, ddy))));
           diffuseColor.a = clamp(diffuseColor.a * (1.0 + lod * 0.24), 0.0, 1.0);
         }`
      );
    }
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-wcstroke2-${keyTag}-${isDepth ? 'd' : 'c'}`;
  };
  return material;
}

function makeStrokeMaterial(tex, keyTag, { conifer = true, role = 'spruce', seasonUniform } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    alphaMap: tex.alphaMap,
    vertexColors: true,
    alphaTest: 0.36,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });
  keepAuthoredNormals(mat);
  applyStrokeShader(mat, keyTag, { isDepth: false, conifer, seasonUniform });
  mat.userData.canopy = true;
  mat.userData.speciesRole = role;

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap: tex.alphaMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
  });
  applyStrokeShader(depthMat, keyTag, { isDepth: true, conifer, seasonUniform });

  return { mat, depthMat };
}

export function makeBlobGeo() {
  const raw = new THREE.IcosahedronGeometry(0.55, 2);
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = Math.sin(v.x * 4.2 + 9 + v.y * 4.2 + v.z * 3.2) * 0.5 + Math.sin(v.y * 7.5 + v.x * 5.5) * 0.5;
    const f = 1 + n * 0.30;
    pos.setXYZ(i, v.x * f, v.y * f * 0.82, v.z * f);
    uvs[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = v.y / 1.1 + 0.5;
  }
  pos.needsUpdate = true;
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
