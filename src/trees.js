import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepAuthoredNormals } from './wind.js';
import {
  makeBarkTexture,
  makeBirchBarkTexture,
  makeGouacheTuftTexture,
  makePineTuftTexture,
  makeGinkgoFanTexture,
  makeWillowCurtainTexture,
  makeMaplePalmateTexture,
} from './textures.js';
import {
  TREE_CELL,
  SPECIES_META,
  getRawTreeSite,
  getNeighborSites,
} from './forestBake.js';

// ============================================================================
// Anime Watercolor-Gouache Multi-Species 3D Botanical Tree Engine (`src/trees.js`)
//   6 Distinct Non-Spherical Silhouettes:
//   1. `ginkgo` / `farGold`: Tall stately columnar-pyramidal Golden Ginkgo
//      with ascending 45° V-limbs & horizontal bilobed fan-leaf shelves.
//   2. `willow`: Streamside Weeping Willow with leaning gnarled trunk, high
//      arching umbrella boughs, and long vertical hanging willow curtains.
//   3. `birch`: Multi-stem (2-3) curving white-barked Silver Birch with high,
//      airy, delicate painterly leaf clusters and visible negative space.
//   4. `mapleOrange` / `farMaple`: Sculptural low-forking Japanese Maple with
//      sinuous dark limbs and wide, flat horizontal cascading palmate shelves.
//   5. `beech` / `farBeech`: Wide-canopy spreading Zelkova/Beech with layered
//      non-spherical umbrella pads.
//   6. `spruce` / `tallSpruce` / `farSpruce`: Sparse tall Japanese Cedar spire
//      accents on upper ridges.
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
  const sharedSeason = forestBake?.uniforms?.uSeason || { value: new THREE.Vector4(0, 1, 0, 0) };

  const darkUmberBark = makeBarkTexture({
    base: '#3b2c20',
    crack: 'rgba(18,12,8,1)',
    ridge: 'rgba(88,68,48,1)',
  });
  const ginkgoBark = makeBarkTexture({
    base: '#5a4e42',
    crack: 'rgba(30,24,18,1)',
    ridge: 'rgba(118,104,88,1)',
  });
  const pineBark = makeBarkTexture({
    base: '#3a271b',
    crack: 'rgba(16,10,7,1)',
    ridge: 'rgba(92,64,44,1)',
  });
  const birchBark = makeBirchBarkTexture();

  const broadleafTuft = makeGouacheTuftTexture(17);
  const birchTuft = makeGouacheTuftTexture(41);
  const pineTuft = makePineTuftTexture(29);
  const ginkgoTuft = makeGinkgoFanTexture(53);
  const willowTuft = makeWillowCurtainTexture(71);
  const mapleTuft = makeMaplePalmateTexture(89);

  const SPECIES_CONFIG = {
    spruce: {
      meta: SPECIES_META.spruce,
      bark: pineBark,
      tex: pineTuft,
      variants: 3,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      habit: 'pine',
      baseRgb: [1.0, 1.0, 1.0],
      warmShift: [0.05, 0.05, 0.04],
    },
    tallSpruce: {
      meta: SPECIES_META.tallSpruce,
      bark: pineBark,
      tex: pineTuft,
      variants: 3,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      habit: 'pine',
      baseRgb: [0.96, 0.99, 0.97],
      warmShift: [0.05, 0.05, 0.04],
    },
    birch: {
      meta: SPECIES_META.birch,
      bark: birchBark,
      tex: birchTuft,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'birch',
      habit: 'birch',
      baseRgb: [1.02, 1.02, 0.97],
      warmShift: [0.06, 0.05, -0.03],
    },
    beech: {
      meta: SPECIES_META.beech,
      bark: darkUmberBark,
      tex: broadleafTuft,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'beech',
      habit: 'beech',
      baseRgb: [1.01, 1.01, 0.97],
      warmShift: [0.07, 0.05, -0.04],
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: ginkgoBark,
      tex: ginkgoTuft,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'ginkgo',
      habit: 'ginkgo',
      baseRgb: [1.04, 1.02, 0.94],
      warmShift: [0.07, 0.05, -0.05],
    },
    willow: {
      meta: SPECIES_META.willow,
      bark: darkUmberBark,
      tex: willowTuft,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'willow',
      habit: 'willow',
      baseRgb: [1.01, 1.03, 0.99],
      warmShift: [0.05, 0.05, -0.02],
    },
    mapleOrange: {
      meta: SPECIES_META.mapleOrange,
      bark: darkUmberBark,
      tex: mapleTuft,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'maple',
      habit: 'maple',
      baseRgb: [1.03, 0.99, 0.97],
      warmShift: [0.07, 0.04, -0.03],
    },
    farSpruce: {
      meta: SPECIES_META.farSpruce,
      bark: pineBark,
      tex: pineTuft,
      variants: 2,
      detail: 'far',
      conifer: true,
      role: 'spruce',
      habit: 'pine',
      baseRgb: [0.97, 0.99, 0.98],
      warmShift: [0.05, 0.05, 0.04],
    },
    farBeech: {
      meta: SPECIES_META.farBeech,
      bark: darkUmberBark,
      tex: broadleafTuft,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'beech',
      habit: 'beech',
      baseRgb: [1.0, 1.0, 0.96],
      warmShift: [0.07, 0.05, -0.04],
    },
    farGold: {
      meta: SPECIES_META.farGold,
      bark: ginkgoBark,
      tex: ginkgoTuft,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'ginkgo',
      habit: 'ginkgo',
      baseRgb: [1.04, 1.01, 0.94],
      warmShift: [0.07, 0.05, -0.04],
    },
    farMaple: {
      meta: SPECIES_META.farMaple,
      bark: darkUmberBark,
      tex: mapleTuft,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'maple',
      habit: 'maple',
      baseRgb: [1.02, 0.99, 0.96],
      warmShift: [0.06, 0.04, -0.03],
    },
  };

  const GROW_DISPATCH = {
    pine: growCozyPineVariant,
    beech: growCozyBroadleafVariant,
    ginkgo: growGinkgoVariant,
    willow: growWeepingWillowVariant,
    birch: growSilverBirchVariant,
    maple: growJapaneseMapleVariant,
  };

  const materials = [];
  let seedCounter = 314159;

  for (const [name, cfg] of Object.entries(SPECIES_CONFIG)) {
    cfg.trunkMat = makeWoodMaterial(cfg.bark, name);

    const canopyAssets = makeCanopyCutoutMaterial(name, {
      tex: cfg.tex,
      conifer: cfg.conifer,
      role: cfg.role,
      seasonUniform: sharedSeason,
    });
    cfg.canopyMat = canopyAssets.mat;
    cfg.canopyDepthMat = canopyAssets.depthMat;

    cfg.builtVariants = [];
    cfg.midVariants = [];
    const growFn = GROW_DISPATCH[cfg.habit] || growCozyBroadleafVariant;
    for (let v = 0; v < cfg.variants; v++) {
      seedCounter += 7919;
      cfg.builtVariants.push(growFn(cfg.meta, {
        seed: seedCounter,
        detail: cfg.detail,
        habit: cfg.habit || 'beech',
      }));
      if (cfg.detail === 'near') {
        cfg.midVariants.push(growFn(cfg.meta, {
          seed: seedCounter,
          detail: 'far',
          habit: cfg.habit || 'beech',
        }));
      }
    }

    materials.push(cfg.trunkMat, cfg.canopyMat);
  }

  const NEAR_NAMES = ['spruce', 'tallSpruce', 'birch', 'beech', 'ginkgo', 'willow', 'mapleOrange'];
  const FAR_NAMES = ['farSpruce', 'farBeech', 'farGold', 'farMaple'];

  return {
    materials,
    layers: [
      makeTreeLayer(scene, SPECIES_CONFIG, NEAR_NAMES, 'near', 'treesNear', (dist) => (dist > 165 ? 'mid' : 'near')),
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
            const neighbors = getNeighborSites(gx, gz, site.x, site.z, site.crownRadius * 2.3);
            for (let ni = 0; ni < neighbors.length; ni++) {
              const nb = neighbors[ni];
              const dx = site.x - nb.x;
              const dz = site.z - nb.z;
              const d = Math.hypot(dx, dz) || 1;
              const overlap = (site.crownRadius + nb.crownRadius + 0.65) - d;
              if (overlap > 0) {
                const push = Math.min(0.055, (overlap / (site.crownRadius * 2.0)) * 0.045);
                leanX += (dx / d) * push;
                leanZ += (dz / d) * push;
                squeeze = Math.min(squeeze, Math.max(0.86, 1.0 - overlap * 0.035));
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
    sprayMesh.receiveShadow = true;
    sprayMesh.customDepthMaterial = cfg.canopyDepthMat;

    for (let i = 0; i < list.length; i++) {
      const { site, leanX, leanZ, squeeze } = list[i];
      dummy.position.set(site.x, site.y - 0.14, site.z);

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
      const lum = 0.96 + lJit * 0.10;
      col.setRGB(
        THREE.MathUtils.clamp((cfg.baseRgb[0] + hJit * cfg.warmShift[0]) * lum, 0.84, 1.14),
        THREE.MathUtils.clamp((cfg.baseRgb[1] + hJit * cfg.warmShift[1]) * lum, 0.84, 1.14),
        THREE.MathUtils.clamp((cfg.baseRgb[2] + hJit * cfg.warmShift[2]) * lum, 0.82, 1.12),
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
// Smooth Catmull-Rom Spline Tube Builder (`appendSplineBranch`)
// Sweeps a continuous tapered cylindrical branch with Bishop parallel-transport
// frames so trunks and curved branches have zero polygonal kinks or elbow seams!
// ============================================================================
function createEmptyWoodBuffers() {
  return { pos: [], nrm: [], uvs: [], idx: [] };
}

function appendSplineBranch(wood, pts, rStart, rEnd, {
  tubularSegs = 8,
  radialSegs = 6,
  rootFlare = false,
  power = 0.85,
} = {}) {
  if (pts.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
  const { pos, nrm, uvs, idx } = wood;
  const baseVert = pos.length / 3;

  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const prevTan = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const rotAxis = new THREE.Vector3();
  const qTransport = new THREE.Quaternion();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const altAxis = new THREE.Vector3(1, 0, 0);

  let vCoord = Math.max(0, pts[0].y) * 0.4;
  const prevP = pts[0].clone();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPoint(t, p);
    curve.getTangent(t, tan).normalize();

    if (i === 0) {
      const ref = Math.abs(tan.y) > 0.92 ? altAxis : worldUp;
      normal.crossVectors(ref, tan).normalize();
      binormal.crossVectors(tan, normal).normalize();
    } else {
      vCoord += p.distanceTo(prevP) * 0.42;
      rotAxis.crossVectors(prevTan, tan);
      const sinA = rotAxis.length();
      if (sinA > 1e-5) {
        rotAxis.divideScalar(sinA);
        const angle = Math.atan2(sinA, THREE.MathUtils.clamp(prevTan.dot(tan), -1, 1));
        qTransport.setFromAxisAngle(rotAxis, angle);
        normal.applyQuaternion(qTransport).normalize();
      }
      binormal.crossVectors(tan, normal).normalize();
    }
    prevTan.copy(tan);
    prevP.copy(p);

    let r = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, power));
    const isRoot = rootFlare && p.y < 0.55;
    const flare = isRoot ? 1.0 + Math.pow(1.0 - THREE.MathUtils.clamp((p.y + 0.12) / 0.67, 0, 1), 2.1) * 0.34 : 1.0;
    r *= flare;

    for (let k = 0; k <= radialSegs; k++) {
      const a = (k / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const flute = isRoot ? (1.0 + 0.11 * Math.sin(a * 5.0 + 0.6)) : 1.0;
      const nx = normal.x * ca + binormal.x * sa;
      const ny = normal.y * ca + binormal.y * sa;
      const nz = normal.z * ca + binormal.z * sa;

      pos.push(p.x + nx * r * flute, p.y + ny * r * flute, p.z + nz * r * flute);
      nrm.push(nx, ny, nz);
      uvs.push(k / radialSegs, vCoord);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    const rowA = baseVert + i * stride;
    const rowB = rowA + stride;
    for (let k = 0; k < radialSegs; k++) {
      const a0 = rowA + k;
      const a1 = a0 + 1;
      const b0 = rowB + k;
      const b1 = b0 + 1;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
}

function buildWoodGeometry(wood) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(wood.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(wood.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(wood.uvs, 2));
  g.setIndex(wood.idx);
  g.computeBoundingSphere();
  return g;
}

// ============================================================================
// Galad (@im_galad) Normal-Transferred Volumetric Tuft-Billboard Builder
//   - Each tuft is a camera-facing quad anchored at its 3D cluster position
//     (expanded along cameraRight/cameraUp in vertex shader via `aCardOffset`)
//   - Zero paper-thin edge-on planes from ANY camera angle!
//   - Shading normal (`aMacroCrown`) comes from the volumetric sub-crown or
//     tiered bough center, giving crisp multi-band sculptural painterly volume
//     with feathery torn-gouache silhouettes!
// ============================================================================
function appendTuftBillboard(meshData, {
  anchor,
  pivot,
  normal,
  crownBase,
  crownSpan,
  maxCrownR,
  width,
  height,
  rollAngle = 0.0,
  hollowBase = 0.14,
  keepRank = 0.25,
  tierJitter = 0.0,
  tipMask = 0.65,
}) {
  const { pos, nrm, uvs, cols, idx, pivots, offsets, lodAttr, macroAttr, washAttr } = meshData;
  const baseIdx = pos.length / 3;

  const fn = normal.clone().normalize();
  const hFrac = THREE.MathUtils.clamp((anchor.y - crownBase) / Math.max(crownSpan, 0.5), 0, 1);
  const radFrac = THREE.MathUtils.clamp(Math.hypot(anchor.x, anchor.z) / Math.max(maxCrownR, 0.5), 0, 1.4);
  const vShade = 1.0 - THREE.MathUtils.clamp(hollowBase, 0, 0.9) * 0.10;

  // 4 corners: bottom-left, bottom-right, top-left, top-right
  const corners = [
    [-0.5, -0.5, 0, 0, 0.32],
    [0.5, -0.5, 1, 0, 0.32],
    [-0.5, 0.5, 0, 1, 1.0],
    [0.5, 0.5, 1, 1, 1.0],
  ];

  for (let i = 0; i < 4; i++) {
    const [cx, cy, u, v, flutter] = corners[i];
    pos.push(anchor.x, anchor.y, anchor.z);
    nrm.push(fn.x, fn.y, fn.z);
    uvs.push(u, v);
    cols.push(vShade, vShade, vShade);
    pivots.push(pivot.x, pivot.y, pivot.z);
    offsets.push(cx * width, cy * height, rollAngle);
    lodAttr.push(flutter, keepRank);
    // Subtle corner normal nudge so each tuft catches light slightly rounded on top
    const nx = fn.x + cx * 0.18;
    const ny = fn.y + cy * 0.24;
    const nz = fn.z;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    macroAttr.push(nx / nLen, ny / nLen, nz / nLen, hFrac);
    washAttr.push(
      THREE.MathUtils.clamp(hollowBase + (cy < 0 ? 0.10 : -0.06), 0.0, 0.92),
      radFrac,
      tierJitter,
      THREE.MathUtils.clamp(tipMask + (cy > 0 ? 0.16 : -0.14), 0.0, 1.0)
    );
  }

  idx.push(baseIdx, baseIdx + 1, baseIdx + 3, baseIdx, baseIdx + 3, baseIdx + 2);
}

function createEmptySprayBuffers() {
  return {
    pos: [],
    nrm: [],
    uvs: [],
    cols: [],
    idx: [],
    pivots: [],
    offsets: [],
    lodAttr: [],
    macroAttr: [],
    washAttr: [],
  };
}

function buildSprayGeometry(meshData) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(meshData.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(meshData.cols, 3));
  geo.setAttribute('aSprayPivot', new THREE.Float32BufferAttribute(meshData.pivots, 3));
  geo.setAttribute('aCardOffset', new THREE.Float32BufferAttribute(meshData.offsets, 3));
  geo.setAttribute('aSprayLod', new THREE.Float32BufferAttribute(meshData.lodAttr, 2));
  geo.setAttribute('aMacroCrown', new THREE.Float32BufferAttribute(meshData.macroAttr, 4));
  geo.setAttribute('aCrownWash', new THREE.Float32BufferAttribute(meshData.washAttr, 4));
  geo.setIndex(meshData.idx);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 2.6;
  return geo;
}

// ============================================================================
// A. Galad (@im_galad) Sculptural Birch & Broadleaf Tree
//    - Slender slightly curved visible trunk (pale birch bark with dark
//      lenticels on `ginkgo`, `sapling`, `mapleOrange`, dark umber on `beech`)
//    - Clear Y-forking into visible secondary & tertiary branches
//    - Separated, airy, asymmetrically stacked volumetric foliage sub-crowns
//      built from camera-facing gouache tufts with cluster-transferred normals
// ============================================================================
function growCozyBroadleafVariant(meta, { seed, detail = 'near', habit = 'oval' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius * (habit === 'spreading' ? 1.16 : 1.02);
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';
  const isBirch = habit === 'birch';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.56, 0);

  // Volumetric puff sub-crown of overlapping gouache tuft billboards
  const addPuffSubCrown = (center, pivot, rx, ry, rz, isLower = false, isInner = false) => {
    const nTufts = isFar ? 7 : isSapling ? 10 : (isInner ? 10 : 14);
    const tierJit = (rand() - 0.5) * 0.45;
    const baseHollow = isInner ? 0.48 : (isLower ? 0.24 : 0.08);

    // Inner dark anchor core tuft so sky doesn't punch awkward holes through center of a single clump
    const coreDir = center.clone().sub(crownCenter).normalize();
    appendTuftBillboard(meshData, {
      anchor: center.clone().add(new THREE.Vector3(0, -ry * 0.14, 0)),
      pivot,
      normal: new THREE.Vector3(coreDir.x * 0.45, -0.35, coreDir.z * 0.45).normalize(),
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: rx * 1.48,
      height: ry * 1.38,
      rollAngle: (rand() - 0.5) * Math.PI,
      hollowBase: THREE.MathUtils.clamp(baseHollow + 0.34, 0.0, 0.85),
      keepRank: 0.08,
      tierJitter: tierJit,
      tipMask: 0.18,
    });

    // Shell of overlapping painterly tufts distributed on flattened ellipsoid using golden angle
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < nTufts; i++) {
      const f = (i + 0.5) / nTufts;
      const yUnit = 1.0 - f * 1.92; // biased slightly toward top dome
      const ring = Math.sqrt(Math.max(0.0, 1.0 - yUnit * yUnit));
      const az = i * golden + (rand() - 0.5) * 0.45;
      const radMult = 0.52 + rand() * 0.46;

      const ox = Math.cos(az) * ring * rx * radMult;
      const oy = yUnit * ry * (0.58 + rand() * 0.36);
      const oz = Math.sin(az) * ring * rz * radMult;

      const anchor = new THREE.Vector3(center.x + ox, center.y + oy, center.z + oz);

      // Blend local puff normal with overall crown normal so the whole tree reads as sculpted volume!
      const localN = new THREE.Vector3(ox / Math.max(rx, 0.2), oy / Math.max(ry, 0.2) + 0.35, oz / Math.max(rz, 0.2)).normalize();
      const globalN = anchor.clone().sub(crownCenter).normalize();
      const nrm = localN.lerp(globalN, 0.42).add(new THREE.Vector3(0, 0.22, 0)).normalize();

      const sz = Math.max(rx, rz) * (0.98 + rand() * 0.42) * (isFar ? 1.24 : 1.06);
      const hollow = THREE.MathUtils.clamp(
        baseHollow + (1.0 - radMult) * 0.38 + (yUnit < -0.15 ? 0.28 : -0.06),
        0.0,
        0.86
      );
      const tip = THREE.MathUtils.clamp(0.32 + yUnit * 0.50 + radMult * 0.22, 0.05, 1.0);

      appendTuftBillboard(meshData, {
        anchor,
        pivot,
        normal: nrm,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: sz * (1.0 + (rand() - 0.5) * 0.24),
        height: sz * (0.86 + (rand() - 0.5) * 0.20),
        rollAngle: (rand() - 0.5) * Math.PI * 2,
        hollowBase: hollow,
        keepRank: i / nTufts,
        tierJitter: tierJit + (rand() - 0.5) * 0.16,
        tipMask: tip,
      });
    }
  };

  // 1. Slender, slightly sinuous visible trunk rising to main fork (clear lower bole!)
  const forkHeight = crownBase + crownSpan * (isBirch ? 0.28 : 0.22);
  const leanAng = rand() * Math.PI * 2;
  const leanAmp = (isSapling ? 0.16 : isBirch ? 0.30 : 0.24) + rand() * 0.18;
  const trunkPts = [];
  for (let s = 0; s <= 4; s++) {
    const t = s / 4;
    const bend = Math.sin(t * Math.PI * 0.9) * leanAmp;
    trunkPts.push(new THREE.Vector3(
      Math.cos(leanAng) * bend + (rand() - 0.5) * 0.06 * t,
      -0.16 + (forkHeight + 0.16) * t,
      Math.sin(leanAng) * bend + (rand() - 0.5) * 0.06 * t
    ));
  }
  const forkPos = trunkPts[trunkPts.length - 1].clone();
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.24, meta.trunkR * 0.72, {
    tubularSegs: isFar ? 5 : 8,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.76,
  });

  // 2. Clean Y-forking visible secondary & tertiary branches -> separated asymmetric sub-crowns!
  const nLeaders = isSapling ? 3 : (isBirch ? 4 : 4);
  const baseAz = rand() * Math.PI * 2;

  for (let li = 0; li < nLeaders; li++) {
    const laz = baseAz + (li / nLeaders) * Math.PI * 2 + (rand() - 0.5) * 0.58;
    // Deliberate height asymmetry (Galad birch has a taller crown lobe on one side, lower lobe on the other!)
    const hBias = li === 0 ? 1.12 : (li === 1 ? 0.96 : (li === 2 ? 0.80 : 0.68));
    const spread = (isBirch ? 0.44 : 0.54) * (0.76 + rand() * 0.42);
    const leaderLen = crownSpan * (0.56 + rand() * 0.16) * hBias;

    const lPts = [forkPos.clone()];
    const curP = forkPos.clone();
    const curDir = new THREE.Vector3(Math.cos(laz) * spread, 0.86, Math.sin(laz) * spread).normalize();

    for (let s = 1; s <= 3; s++) {
      curDir.x += Math.cos(laz) * 0.12 + (rand() - 0.5) * 0.24;
      curDir.z += Math.sin(laz) * 0.12 + (rand() - 0.5) * 0.24;
      curDir.y = Math.max(0.36, curDir.y - 0.08);
      curDir.normalize();
      curP.addScaledVector(curDir, leaderLen / 3);
      lPts.push(curP.clone());

      // Visible secondary fork branch with its own separated puff clump
      if (s === 1 || (s === 2 && !isSapling)) {
        const sideAz = laz + (s === 1 ? 1.05 : -1.02) + (rand() - 0.5) * 0.36;
        const sideReach = R * (0.48 + rand() * 0.20) * (1.0 - s * 0.12);
        const sDir = new THREE.Vector3(Math.cos(sideAz), 0.26 + s * 0.16, Math.sin(sideAz)).normalize();
        const bStart = curP.clone().lerp(lPts[s - 1], 0.32);
        const bMid = bStart.clone().addScaledVector(sDir, sideReach * 0.55);
        const bTip = bMid.clone().addScaledVector(
          new THREE.Vector3(Math.cos(sideAz + (rand() - 0.5) * 0.3), 0.34, Math.sin(sideAz + (rand() - 0.5) * 0.3)).normalize(),
          sideReach * 0.45
        );

        appendSplineBranch(wood, [bStart, bMid, bTip], meta.trunkR * (0.38 - 0.06 * s), 0.015, {
          tubularSegs: isFar ? 3 : 6,
          radialSegs: isFar ? 4 : 5,
        });

        const puffR = R * (0.34 + rand() * 0.10);
        addPuffSubCrown(bTip, bMid, puffR * 1.14, puffR * 0.62, puffR * 1.06, s === 1, false);
      }
    }

    appendSplineBranch(wood, lPts, meta.trunkR * 0.54, 0.018, {
      tubularSegs: isFar ? 5 : 8,
      radialSegs: isFar ? 4 : 6,
    });

    const topTip = lPts[lPts.length - 1];
    const topMid = lPts[lPts.length - 2];
    const topR = R * (0.40 + rand() * 0.12) * (li === 0 ? 1.14 : 0.96);
    addPuffSubCrown(topTip, topMid, topR * 1.18, topR * 0.64, topR * 1.08, false, false);
  }

  // 3. One bold low offset limb for iconic asymmetrical silhouette with negative space under main crown!
  if (!isFar) {
    const lowAz = baseAz + 2.15 + (rand() - 0.5) * 0.5;
    const bStart = trunkPts[3].clone().lerp(forkPos, 0.65);
    const reach = R * (0.64 + rand() * 0.22);
    const bMid = bStart.clone().add(new THREE.Vector3(Math.cos(lowAz) * reach * 0.52, reach * 0.14, Math.sin(lowAz) * reach * 0.52));
    const bTip = bMid.clone().add(new THREE.Vector3(Math.cos(lowAz) * reach * 0.48, reach * 0.08, Math.sin(lowAz) * reach * 0.48));
    appendSplineBranch(wood, [bStart, bMid, bTip], meta.trunkR * 0.34, 0.014, {
      tubularSegs: 5,
      radialSegs: 5,
    });
    const lr = R * (0.36 + rand() * 0.08);
    addPuffSubCrown(bTip, bMid, lr * 1.18, lr * 0.58, lr * 1.04, true, false);
  }

  const woodGeo = buildWoodGeometry(wood);
  const sprayGeo = buildSprayGeometry(meshData);
  return { woodGeo, sprayGeo };
}

// ============================================================================
// A2. Golden Ginkgo (`growGinkgoVariant` — 银杏树)
//     - Tall, stately straight-to-slightly-sinuous columnar trunk rising 88% of H
//     - 6 tiered whorls of characteristic ascending 40°–55° V-shaped boughs
//     - Layered horizontal-to-angled golden fan-leaf shelves with crisp sky gaps
//       between tiers (unmistakable upright pyramidal-tiered Ginkgo silhouette!)
// ============================================================================
function growGinkgoVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius * 1.05;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const swayAng = rand() * Math.PI * 2;

  const trunkAtY = (y) => {
    const t = THREE.MathUtils.clamp(y / H, 0, 1);
    const sway = Math.sin(t * Math.PI * 0.85) * 0.14;
    return new THREE.Vector3(Math.cos(swayAng) * sway, y, Math.sin(swayAng) * sway);
  };

  // 1. Tall, straight stately Ginkgo main stem
  const trunkPts = [];
  for (let s = 0; s <= 6; s++) {
    trunkPts.push(trunkAtY(-0.18 + (H * 0.88 + 0.18) * (s / 6)));
  }
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.32, 0.026, {
    tubularSegs: isFar ? 6 : 9,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.80,
  });

  // 2. Ascending 42°–55° V-shaped boughs in 6 irregular pyramidal tiers
  const nTiers = isFar ? 5 : 6;
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.50, 0);

  for (let ti = 0; ti < nTiers; ti++) {
    const tf = ti / (nTiers - 1);
    const yTier = crownBase + crownSpan * (0.06 + 0.74 * tf) + (rand() - 0.5) * 0.22;
    // Classic Ginkgo profile: widest around lower-mid tier (tf ~ 0.25), tapering to airy spire
    const profile = tf < 0.28 ? (0.86 + tf * 0.55) : Math.pow(1.0 - (tf - 0.28) * 0.82, 0.78);
    const tierR = R * profile * (0.90 + rand() * 0.22);
    const nLimbs = tf > 0.75 ? 3 : (isFar ? 4 : 5);
    const baseAz = ti * 2.28 + rand() * 0.55;
    const origin = trunkAtY(yTier);

    for (let li = 0; li < nLimbs; li++) {
      const az = baseAz + (li / nLimbs) * Math.PI * 2 + (rand() - 0.5) * 0.38;
      const bLen = tierR * (0.84 + rand() * 0.34);
      const lift = bLen * (0.58 + tf * 0.24 + (rand() - 0.5) * 0.12); // ascending V-angle!
      const dx = Math.cos(az), dz = Math.sin(az);

      const pMid = new THREE.Vector3(origin.x + dx * bLen * 0.54, origin.y + lift * 0.58, origin.z + dz * bLen * 0.54);
      const pTip = new THREE.Vector3(origin.x + dx * bLen, origin.y + lift * 0.96, origin.z + dz * bLen);
      appendSplineBranch(wood, [origin.clone(), pMid, pTip], Math.max(0.022, meta.trunkR * 0.42 * (1.0 - tf * 0.55)), 0.012, {
        tubularSegs: isFar ? 3 : 5,
        radialSegs: 4,
      });

      // Layered golden fan-leaf shelves along the ascending bough (wide & flat, zero balls!)
      const nPads = isFar ? 2 : 3;
      const tierJit = (rand() - 0.5) * 0.36;
      for (let pi = 0; pi < nPads; pi++) {
        const pf = nPads === 1 ? 0.72 : 0.36 + (pi / (nPads - 1)) * 0.66;
        const anchor = new THREE.Vector3(
          origin.x + dx * bLen * pf + (rand() - 0.5) * 0.20,
          origin.y + lift * pf + (rand() - 0.5) * 0.16,
          origin.z + dz * bLen * pf + (rand() - 0.5) * 0.20
        );
        const nrm = anchor.clone().sub(crownCenter).normalize().add(new THREE.Vector3(0, 0.36 + tf * 0.18, 0)).normalize();
        const sz = Math.max(0.88, bLen * (0.68 - pf * 0.14) * (isFar ? 1.24 : 1.08));
        appendTuftBillboard(meshData, {
          anchor,
          pivot: origin,
          normal: nrm,
          crownBase,
          crownSpan,
          maxCrownR: R,
          width: sz * (1.42 + rand() * 0.22),
          height: sz * (0.86 + rand() * 0.18),
          rollAngle: (rand() - 0.5) * 0.55,
          hollowBase: THREE.MathUtils.clamp(0.42 - pf * 0.26 - tf * 0.12, 0.02, 0.65),
          keepRank: pi === nPads - 1 ? 0.12 : 0.35,
          tierJitter: tierJit,
          tipMask: THREE.MathUtils.clamp(0.36 + pf * 0.48 + tf * 0.18, 0.12, 1.0),
        });
      }
    }
  }

  // 3. Sunlit ascending golden crown spire at top
  const nTop = isFar ? 3 : 5;
  for (let k = 0; k < nTop; k++) {
    const f = k / Math.max(1, nTop - 1);
    const y = H * (0.76 + f * 0.23);
    const p = trunkAtY(y);
    const sz = Math.max(0.85, R * (0.58 - f * 0.24));
    appendTuftBillboard(meshData, {
      anchor: new THREE.Vector3(p.x + (rand() - 0.5) * 0.22, y, p.z + (rand() - 0.5) * 0.22),
      pivot: trunkAtY(H * 0.72),
      normal: new THREE.Vector3((rand() - 0.5) * 0.35, 0.92, (rand() - 0.5) * 0.35).normalize(),
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: sz * 1.18,
      height: sz * 1.12,
      rollAngle: (rand() - 0.5) * 0.45,
      hollowBase: 0.04,
      keepRank: 0.06,
      tierJitter: 0.18,
      tipMask: 0.94,
    });
  }

  return { woodGeo: buildWoodGeometry(wood), sprayGeo: buildSprayGeometry(meshData) };
}

// ============================================================================
// A3. Streamside Weeping Willow (`growWeepingWillowVariant` — 垂柳)
//     - Gnarled leaning dark-umber trunk forking into wide high-arching boughs
//     - Long, graceful, vertical cascading willow-curtain drapes hanging from
//       every arching bough down toward the stream bank (`width < height`,
//       near-zero rollAngle so strands stream naturally downward!)
// ============================================================================
function growWeepingWillowVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius * 1.08;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();

  // 1. Gnarled, gently leaning streamside trunk
  const leanAng = rand() * Math.PI * 2;
  const leanAmp = 0.55 + rand() * 0.35;
  const forkY = 2.6 + rand() * 0.65;
  const trunkPts = [];
  for (let s = 0; s <= 4; s++) {
    const t = s / 4;
    const bend = Math.sin(t * Math.PI * 0.78) * leanAmp;
    trunkPts.push(new THREE.Vector3(
      Math.cos(leanAng) * bend,
      -0.20 + (forkY + 0.20) * t,
      Math.sin(leanAng) * bend
    ));
  }
  const forkPos = trunkPts[trunkPts.length - 1].clone();
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.45, meta.trunkR * 0.84, {
    tubularSegs: isFar ? 5 : 8,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.72,
  });

  // 2. 6 wide, high-arching umbrella boughs draped with vertical weeping willow curtains
  const nBoughs = isFar ? 5 : 7;
  const baseAz = rand() * Math.PI * 2;
  const domeCenter = new THREE.Vector3(forkPos.x, forkY + crownSpan * 0.42, forkPos.z);

  for (let bi = 0; bi < nBoughs; bi++) {
    const az = baseAz + (bi / nBoughs) * Math.PI * 2 + (rand() - 0.5) * 0.36;
    const reach = R * (0.82 + rand() * 0.32);
    const archH = crownSpan * (0.48 + rand() * 0.24);
    const dx = Math.cos(az), dz = Math.sin(az);

    const pRise = new THREE.Vector3(forkPos.x + dx * reach * 0.36, forkPos.y + archH * 0.78, forkPos.z + dz * reach * 0.36);
    const pCrest = new THREE.Vector3(forkPos.x + dx * reach * 0.74, forkPos.y + archH * 0.96, forkPos.z + dz * reach * 0.74);
    const pDroop = new THREE.Vector3(forkPos.x + dx * reach * 1.02, forkPos.y + archH * 0.66, forkPos.z + dz * reach * 1.02);

    appendSplineBranch(wood, [forkPos.clone(), pRise, pCrest, pDroop], meta.trunkR * 0.56, 0.018, {
      tubularSegs: isFar ? 5 : 8,
      radialSegs: isFar ? 4 : 6,
    });

    // Cascading vertical curtains hanging down along the arch & perimeter
    const nCurtains = isFar ? 3 : 5;
    const tierJit = (rand() - 0.5) * 0.32;
    for (let ci = 0; ci < nCurtains; ci++) {
      const f = (ci + 0.35) / nCurtains;
      const sideOff = (ci % 2 === 0 ? 1 : -1) * (0.25 + rand() * 0.45);
      const px = forkPos.x + dx * reach * (0.42 + f * 0.64) - dz * sideOff;
      const pz = forkPos.z + dz * reach * (0.42 + f * 0.64) + dx * sideOff;
      const topY = forkPos.y + archH * (0.98 - Math.pow(Math.abs(f - 0.42), 1.4) * 0.42);
      const drapeH = (2.4 + rand() * 1.45) * (0.82 + f * 0.32);
      const anchorY = Math.max(1.35 + drapeH * 0.45, topY - drapeH * 0.42);

      const anchor = new THREE.Vector3(px, anchorY, pz);
      const nrm = anchor.clone().sub(domeCenter).normalize().add(new THREE.Vector3(0, 0.26, 0)).normalize();

      appendTuftBillboard(meshData, {
        anchor,
        pivot: pCrest,
        normal: nrm,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: (1.15 + rand() * 0.45) * (isFar ? 1.18 : 1.05),
        height: drapeH * (isFar ? 1.12 : 1.02),
        // Keep roll near 0 so vertical weeping strands hang straight down!
        rollAngle: (rand() - 0.5) * 0.14,
        hollowBase: THREE.MathUtils.clamp(0.42 - f * 0.28, 0.04, 0.58),
        keepRank: ci === nCurtains - 1 ? 0.10 : 0.32,
        tierJitter: tierJit,
        tipMask: THREE.MathUtils.clamp(0.45 + f * 0.45, 0.18, 1.0),
      });
    }
  }

  // 3. Soft airy crown cap curtains draping from the central dome crest
  const nCap = isFar ? 3 : 5;
  for (let k = 0; k < nCap; k++) {
    const a = (k / nCap) * Math.PI * 2 + rand() * 0.6;
    const r = R * (0.14 + rand() * 0.28);
    const anchor = new THREE.Vector3(
      forkPos.x + Math.cos(a) * r,
      forkPos.y + crownSpan * (0.72 + rand() * 0.18),
      forkPos.z + Math.sin(a) * r
    );
    appendTuftBillboard(meshData, {
      anchor,
      pivot: domeCenter,
      normal: new THREE.Vector3(Math.cos(a) * 0.35, 0.88, Math.sin(a) * 0.35).normalize(),
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: 1.55 + rand() * 0.45,
      height: 2.25 + rand() * 0.65,
      rollAngle: (rand() - 0.5) * 0.18,
      hollowBase: 0.06,
      keepRank: 0.08,
      tierJitter: (rand() - 0.5) * 0.25,
      tipMask: 0.88,
    });
  }

  return { woodGeo: buildWoodGeometry(wood), sprayGeo: buildSprayGeometry(meshData) };
}

// ============================================================================
// A4. Multi-Stem Silver Birch (`growSilverBirchVariant` — 多干白桦)
//     - 2 to 3 slender, gracefully curving snow-white trunks from a shared root
//     - High, airy, delicate painterly leaf clouds with generous negative space
//       so the white lenticel trunks gleam cleanly against the valley!
// ============================================================================
function growSilverBirchVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.62, 0);

  const nStems = rand() > 0.42 ? 3 : 2;
  const baseAz = rand() * Math.PI * 2;

  for (let si = 0; si < nStems; si++) {
    const sAz = baseAz + (si / nStems) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const sH = H * (si === 0 ? 1.02 : (si === 1 ? 0.88 : 0.76)) * (0.94 + rand() * 0.12);
    const outReach = (0.58 + rand() * 0.48) * (si === 0 ? 0.72 : 1.08);
    const dx = Math.cos(sAz), dz = Math.sin(sAz);

    // Slender curving white birch stem
    const stemPts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const curve = Math.pow(t, 0.82) * outReach;
      const wiggle = Math.sin(t * Math.PI * 1.4) * 0.12;
      stemPts.push(new THREE.Vector3(
        dx * curve - dz * wiggle,
        -0.16 + (sH * 0.88 + 0.16) * t,
        dz * curve + dx * wiggle
      ));
    }
    appendSplineBranch(wood, stemPts, meta.trunkR * (si === 0 ? 1.25 : 1.02), 0.016, {
      tubularSegs: isFar ? 5 : 9,
      radialSegs: isFar ? 5 : 7,
      rootFlare: true,
      power: 0.78,
    });

    // Delicate airy upper twigs & light leaf clouds on top 48% of each white stem
    const nTwigs = isFar ? 3 : 5;
    for (let ti = 0; ti < nTwigs; ti++) {
      const tf = 0.50 + (ti / Math.max(1, nTwigs - 1)) * 0.46;
      const segIdx = Math.min(4, Math.floor(tf * 4.99));
      const bOrigin = stemPts[segIdx].clone().lerp(stemPts[segIdx + 1], (tf * 4.99) % 1);
      const tAz = sAz + (ti - 1.5) * 1.25 + (rand() - 0.5) * 0.5;
      const tLen = R * (0.42 + (1.0 - tf) * 0.30 + rand() * 0.16);
      const bTip = bOrigin.clone().add(new THREE.Vector3(
        Math.cos(tAz) * tLen,
        tLen * (0.34 + rand() * 0.25),
        Math.sin(tAz) * tLen
      ));
      appendSplineBranch(wood, [bOrigin, bTip], 0.026, 0.009, {
        tubularSegs: 3,
        radialSegs: 4,
      });

      const nTufts = isFar ? 3 : 6;
      for (let j = 0; j < nTufts; j++) {
        const a = j * 2.399 + rand() * 0.6;
        const offR = (j === 0 ? 0.14 : 0.45 + rand() * 0.36) * tLen * 0.72;
        const anchor = new THREE.Vector3(
          bTip.x + Math.cos(a) * offR,
          bTip.y + (rand() - 0.35) * offR * 0.85,
          bTip.z + Math.sin(a) * offR
        );
        const nrm = anchor.clone().sub(crownCenter).normalize().add(new THREE.Vector3(0, 0.32, 0)).normalize();
        const sz = (0.94 + rand() * 0.42) * (isFar ? 1.26 : 1.08);
        appendTuftBillboard(meshData, {
          anchor,
          pivot: bOrigin,
          normal: nrm,
          crownBase,
          crownSpan,
          maxCrownR: R,
          width: sz * 1.18,
          height: sz * 0.96,
          rollAngle: (rand() - 0.5) * Math.PI * 2,
          hollowBase: THREE.MathUtils.clamp(0.28 - tf * 0.22 + (j === 0 ? 0.16 : 0.0), 0.02, 0.55),
          keepRank: j / nTufts,
          tierJitter: (rand() - 0.5) * 0.32,
          tipMask: THREE.MathUtils.clamp(0.45 + tf * 0.48, 0.2, 1.0),
        });
      }
    }
  }

  return { woodGeo: buildWoodGeometry(wood), sprayGeo: buildSprayGeometry(meshData) };
}

// ============================================================================
// A5. Sculptural Layered Japanese Maple (`growJapaneseMapleVariant` — 红枫/羽毛枫)
//     - Artistic low-forking sinuous twisting dark-umber trunk
//     - Wide, soft-billowing horizontal cascading palmate foliage shelves
//       with crisp air pockets between layers (bonsai / Kyoto garden silhouette!)
// ============================================================================
function growJapaneseMapleVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius * 1.12;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.52, 0);

  // 1. Low-forking sinuous twisting dark trunk
  const forkY = 1.55 + rand() * 0.45;
  const twistAz = rand() * Math.PI * 2;
  const trunkPts = [
    new THREE.Vector3(0, -0.18, 0),
    new THREE.Vector3(Math.cos(twistAz) * 0.22, forkY * 0.45, Math.sin(twistAz) * 0.22),
    new THREE.Vector3(Math.cos(twistAz + 0.6) * 0.34, forkY, Math.sin(twistAz + 0.6) * 0.34),
  ];
  const forkPos = trunkPts[2].clone();
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.42, meta.trunkR * 0.85, {
    tubularSegs: isFar ? 4 : 7,
    radialSegs: isFar ? 5 : 7,
    rootFlare: true,
    power: 0.75,
  });

  // 2. 4 wide-spreading asymmetrical limbs carrying softly layered horizontal maple shelves
  const nLimbs = isFar ? 4 : 5;
  const baseAz = rand() * Math.PI * 2;

  const addMapleShelf = (center, pivot, shelfW, shelfD, tierIdx) => {
    const nPads = isFar ? 4 : 8;
    const tierJit = (rand() - 0.5) * 0.34;
    for (let i = 0; i < nPads; i++) {
      const a = (i / nPads) * Math.PI * 2 + rand() * 0.45;
      const rad = i === 0 ? 0.08 : (0.36 + rand() * 0.58);
      const anchor = new THREE.Vector3(
        center.x + Math.cos(a) * shelfW * rad,
        center.y + (rand() - 0.45) * 0.46 - rad * 0.12,
        center.z + Math.sin(a) * shelfD * rad
      );
      const nrm = anchor.clone().sub(crownCenter).normalize().add(new THREE.Vector3(0, 0.52, 0)).normalize();
      const sz = Math.max(0.90, shelfW * (0.80 + rand() * 0.28) * (isFar ? 1.24 : 1.06));
      appendTuftBillboard(meshData, {
        anchor,
        pivot,
        normal: nrm,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: sz * 1.48,
        height: sz * 0.90,
        rollAngle: (rand() - 0.5) * 0.34,
        hollowBase: THREE.MathUtils.clamp((i === 0 ? 0.44 : 0.16) + (tierIdx === 0 ? 0.12 : 0.0), 0.02, 0.68),
        keepRank: i / nPads,
        tierJitter: tierJit,
        tipMask: THREE.MathUtils.clamp(0.44 + rad * 0.48 + tierIdx * 0.12, 0.15, 1.0),
      });
    }
  };

  for (let li = 0; li < nLimbs; li++) {
    const az = baseAz + (li / nLimbs) * Math.PI * 2 + (rand() - 0.5) * 0.44;
    const hTier = li === 0 ? 1.08 : (li === 1 ? 0.88 : (li === 2 ? 0.68 : (li === 3 ? 0.52 : 0.78)));
    const reach = R * (0.76 + rand() * 0.34) * (1.15 - hTier * 0.26);
    const limbH = crownSpan * (0.44 + hTier * 0.48);
    const dx = Math.cos(az), dz = Math.sin(az);

    const pMid = new THREE.Vector3(
      forkPos.x + dx * reach * 0.52 + (rand() - 0.5) * 0.3,
      forkPos.y + limbH * 0.62,
      forkPos.z + dz * reach * 0.52 + (rand() - 0.5) * 0.3
    );
    const pTip = new THREE.Vector3(
      forkPos.x + dx * reach,
      forkPos.y + limbH,
      forkPos.z + dz * reach
    );
    appendSplineBranch(wood, [forkPos.clone(), pMid, pTip], meta.trunkR * 0.52, 0.015, {
      tubularSegs: isFar ? 4 : 7,
      radialSegs: 5,
    });

    // Outer wide horizontal shelf at limb tip
    addMapleShelf(pTip, pMid, R * (0.38 + rand() * 0.12), R * (0.32 + rand() * 0.10), hTier > 0.75 ? 1 : 0);

    // Secondary lower cascading side-shelf for multi-tiered Kyoto maple silhouette
    if (!isFar && li < 3) {
      const sAz = az + (li % 2 === 0 ? 0.92 : -0.92);
      const sTip = pMid.clone().add(new THREE.Vector3(Math.cos(sAz) * R * 0.44, 0.22, Math.sin(sAz) * R * 0.44));
      appendSplineBranch(wood, [pMid.clone(), sTip], meta.trunkR * 0.26, 0.011, {
        tubularSegs: 3,
        radialSegs: 4,
      });
      addMapleShelf(sTip, pMid, R * 0.32, R * 0.28, 0);
    }
  }

  return { woodGeo: buildWoodGeometry(wood), sprayGeo: buildSprayGeometry(meshData) };
}

// ============================================================================
// B. Galad (@im_galad) Asymmetrical Tiered Conifer / Spruce
//    - Sturdy flared furrowed trunk visibly emerging below the lowest whorl
//    - Irregular drooping-to-sweeping bough whorls with CLEAR negative space
//      between tiers (never a solid smooth cone or rigid cardboard fan!)
//    - Each bough clothed in graduated camera-facing feathered pine tufts
//      carrying outward/upward whorl-transferred normals
// ============================================================================
function growCozyPineVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = Math.max(1.25, meta.crownBase * 0.85);
  const crownSpan = H - crownBase;
  const R = meta.radius * 1.12;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const swayAng = rand() * Math.PI * 2;

  const trunkAtY = (y) => {
    const t = THREE.MathUtils.clamp(y / (H * 0.96), 0, 1);
    const sway = Math.sin(t * Math.PI * 0.92) * 0.16;
    return new THREE.Vector3(Math.cos(swayAng) * sway, y, Math.sin(swayAng) * sway);
  };

  // 1. Sturdy flared furrowed trunk
  const trunkPts = [];
  for (let s = 0; s <= 6; s++) {
    const y = -0.18 + (H * 0.92 + 0.18) * (s / 6);
    trunkPts.push(trunkAtY(y));
  }
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.38, 0.024, {
    tubularSegs: isFar ? 6 : 9,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.82,
  });

  // 2. Lush, tightly shingled tiered whorls (Galad spruce: dense inner core + sweeping outer tips!)
  const nWhorls = isFar ? 11 : 15;
  for (let wi = 0; wi < nWhorls; wi++) {
    const tFrac = wi / (nWhorls - 1);
    const yWhorl = crownBase + crownSpan * (0.02 + 0.88 * tFrac) + (rand() - 0.5) * 0.16;
    // Slight tier pulsing keeps the organic asymmetric silhouette while staying lush
    const pulse = wi % 2 === 0 ? 1.12 : 0.92;
    const taper = Math.pow(1.0 - tFrac * 0.82, 0.86);
    const whorlR = R * taper * pulse * (0.90 + rand() * 0.22);
    const nBoughs = tFrac > 0.82 ? 4 : (tFrac > 0.60 ? (isFar ? 4 : 5) : (isFar ? 5 : 7));
    const baseAz = wi * 2.15 + rand() * 0.45;
    const coreP = trunkAtY(yWhorl);

    // Dense deep-shadow trunk-hugging core tuft per whorl so the interior trunk is NEVER exposed!
    const coreW = Math.max(1.15, whorlR * 1.18 * (isFar ? 1.22 : 1.10));
    const coreH = Math.max(1.05, whorlR * 0.86 * (isFar ? 1.18 : 1.08));
    appendTuftBillboard(meshData, {
      anchor: new THREE.Vector3(coreP.x, coreP.y - 0.08, coreP.z),
      pivot: coreP,
      normal: new THREE.Vector3(0, 0.22 + tFrac * 0.35, 0).add(new THREE.Vector3(Math.cos(baseAz) * 0.35, 0, Math.sin(baseAz) * 0.35)).normalize(),
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: coreW,
      height: coreH,
      rollAngle: (rand() - 0.5) * 0.45,
      hollowBase: THREE.MathUtils.clamp(0.74 - tFrac * 0.24, 0.38, 0.82),
      keepRank: 0.06,
      tierJitter: (rand() - 0.5) * 0.28,
      tipMask: 0.14,
    });

    for (let bi = 0; bi < nBoughs; bi++) {
      const az = baseAz + (bi / nBoughs) * Math.PI * 2 + (rand() - 0.5) * 0.36;
      const bLen = whorlR * (0.78 + rand() * 0.38);
      const droop = (1.0 - tFrac * 0.62) * bLen * 0.28;
      const dirX = Math.cos(az);
      const dirZ = Math.sin(az);

      // Short dark woody bough tucked cleanly inside/below the foliage skirt
      const bTip = new THREE.Vector3(coreP.x + dirX * bLen * 0.55, coreP.y - droop * 0.85 - 0.12, coreP.z + dirZ * bLen * 0.55);
      appendSplineBranch(wood, [coreP.clone(), bTip], Math.max(0.018, meta.trunkR * 0.22 * (1.0 - tFrac * 0.65)), 0.010, {
        tubularSegs: 3,
        radialSegs: 4,
      });

      // Graduated overlapping painterly pine tufts from near-trunk (0.14) to sweeping outer tip (0.98)
      const nSegs = isFar ? 2 : (tFrac > 0.72 ? 2 : 3);
      const tierJit = (rand() - 0.5) * 0.36;

      for (let si = 0; si < nSegs; si++) {
        const sf = nSegs === 1 ? 0.62 : 0.16 + (si / (nSegs - 1)) * 0.82;
        const arcDrop = -droop * (sf * 0.92) + sf * sf * bLen * 0.05;
        const anchor = new THREE.Vector3(
          coreP.x + dirX * bLen * sf + (rand() - 0.5) * 0.12,
          coreP.y + arcDrop + (rand() - 0.5) * 0.08,
          coreP.z + dirZ * bLen * sf + (rand() - 0.5) * 0.12
        );

        // Conifer-whorl transferred normal: points outward & slightly upward from trunk axis
        const nrm = new THREE.Vector3(
          dirX * (0.66 + sf * 0.28),
          0.34 + sf * 0.28 + tFrac * 0.24 - (1.0 - sf) * 0.20,
          dirZ * (0.66 + sf * 0.28)
        ).normalize();

        const baseSz = Math.max(0.95, bLen * (0.90 - sf * 0.22) * (isFar ? 1.32 : 1.18));
        const hollow = THREE.MathUtils.clamp(0.56 - sf * 0.38 - tFrac * 0.16, 0.0, 0.80);
        const tip = THREE.MathUtils.clamp(0.22 + sf * 0.64 + tFrac * 0.16, 0.1, 1.0);

        appendTuftBillboard(meshData, {
          anchor,
          pivot: coreP,
          normal: nrm,
          crownBase,
          crownSpan,
          maxCrownR: R,
          width: baseSz * (1.46 + rand() * 0.24),
          height: baseSz * (1.06 + rand() * 0.22),
          rollAngle: (rand() - 0.5) * 0.46,
          hollowBase: hollow,
          keepRank: si === nSegs - 1 ? 0.10 : 0.30,
          tierJitter: tierJit,
          tipMask: tip,
        });
      }
    }
  }

  // 3. Dense feathered asymmetrical spire apex (stack of tapering sunlit tuft billboards)
  const nApex = isFar ? 4 : 5;
  for (let k = 0; k < nApex; k++) {
    const f = k / (nApex - 1);
    const y = H * (0.74 + f * 0.25);
    const p = trunkAtY(y);
    const sz = Math.max(0.82, R * (0.64 - f * 0.34));
    appendTuftBillboard(meshData, {
      anchor: new THREE.Vector3(p.x + (rand() - 0.5) * 0.10, y, p.z + (rand() - 0.5) * 0.10),
      pivot: trunkAtY(H * 0.72),
      normal: new THREE.Vector3((rand() - 0.5) * 0.4, 0.88, (rand() - 0.5) * 0.4).normalize(),
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: sz * 1.12,
      height: sz * 1.48,
      rollAngle: (rand() - 0.5) * 0.36,
      hollowBase: 0.04,
      keepRank: 0.05,
      tierJitter: 0.18,
      tipMask: 0.92,
    });
  }

  const woodGeo = buildWoodGeometry(wood);
  const sprayGeo = buildSprayGeometry(meshData);
  return { woodGeo, sprayGeo };
}

function makeWoodMaterial(barkTex, keyTag) {
  const mat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  mat.userData.isBark = true;

  const treeUniforms = { uTime: { value: 0 } };
  mat.userData.treeUniforms = treeUniforms;
  treeMaterials.push(mat);

  const prev = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  const prevKey = mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey : null;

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

         if (transformed.y > 1.2) {
           float gustPhase = dot(worldBase.xz, vec2(0.05, 0.035)) - uTime * 1.15;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.33 + worldBase.z * 0.27 + transformed.y * 0.35;
           float sway = sin(uTime * 1.1 + limbPh) * 0.064 * gust
                      * clamp((transformed.y - 1.2) * 0.14, 0.0, 1.2) / instScale;
           transformed.x += sway;
           transformed.z += sway * 0.65;
         }
       }`
    );
  };

  mat.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-cozywood-v2-${keyTag}`;
  };
  return mat;
}

function applyCanopyCutoutShader(material, keyTag, { isDepth = false, conifer = true, seasonUniform } = {}) {
  const treeUniforms = { uTime: { value: 0 } };
  material.userData.treeUniforms = treeUniforms;
  treeMaterials.push(material);

  const prev = material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? material.onBeforeCompile : null;
  const prevKey = material.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? material.customProgramCacheKey : null;

  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    shader.uniforms.uTime = treeUniforms.uTime;
    if (!conifer && seasonUniform) {
      shader.uniforms.uTreeSeason = seasonUniform;
    }

    shader.vertexShader = `
      attribute vec3 aSprayPivot;
      attribute vec3 aCardOffset;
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

         ${isDepth ? 'float camDist = 30.0;' : 'float camDist = length(worldBase - cameraPosition);'}
         float farLod = smoothstep(85.0, 195.0, camDist);

         float morphScale = 1.0;
         if (keepRank > 0.70) {
           float drop = (keepRank - 0.70) * 0.85;
           morphScale = 1.0 - smoothstep(drop, drop + 0.58, farLod);
         } else {
           morphScale = mix(1.0, 1.18, farLod);
         }
         ${!conifer ? `
         float winShed = smoothstep(0.12, 0.90, uTreeSeason.w);
         morphScale *= (1.0 - winShed);
         ` : ''}

         if (morphScale < 0.02) {
           transformed = aSprayPivot;
         } else {
           // Subtle wind sway on anchor point
           float gustPhase = dot(worldBase.xz, vec2(0.055, 0.038)) - uTime * 1.25;
           float gust = 0.42 + 0.58 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.33 + worldBase.z * 0.27 + aSprayPivot.y * 0.38;
           float boughSway = sin(uTime * 1.12 + limbPh) * 0.068 * gust
                           * clamp((aSprayPivot.y - 0.9) * 0.14, 0.05, 1.25) / instScale;
           float leafFlutter = sin(uTime * 2.45 + dot(transformed, vec3(2.2, 1.7, 2.4)))
                             * 0.026 * gust * tipFlutter / instScale;

           vec3 anchorPos = aSprayPivot + (transformed - aSprayPivot) * morphScale;
           anchorPos.x += boughSway + leafFlutter;
           anchorPos.z += boughSway * 0.65 - leafFlutter * 0.55;
           anchorPos.y += leafFlutter * 0.28;

           // Camera-facing tuft billboard expansion in local space (via inverse viewMatrix rotation!)
           mat3 instR = mat3(1.0);
           #ifdef USE_INSTANCING
             instR = mat3(instanceMatrix);
           #endif
           vec3 camRWorld = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
           vec3 camUWorld = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
           vec3 worldRight = normalize(camRWorld);
           vec3 worldUp    = normalize(camUWorld);

           // Apply gentle per-tuft roll angle around view axis
           float ca = cos(aCardOffset.z + leafFlutter * 0.4);
           float sa = sin(aCardOffset.z + leafFlutter * 0.4);
           vec2 rotOff = vec2(
             aCardOffset.x * ca - aCardOffset.y * sa,
             aCardOffset.x * sa + aCardOffset.y * ca
           ) * morphScale;

           vec3 worldDelta = worldRight * rotOff.x + worldUp * rotOff.y;
           // Convert world-space billboard offset back to instance-local space (scaling WITH the tree)
           vec3 localDelta = transpose(mat3(modelMatrix) * instR) * (worldDelta / max(instScale, 1e-3));
           transformed = anchorPos + localDelta;
         }
       }`
    );
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-galadtuft-v1-${keyTag}-${isDepth ? 'd' : 'c'}`;
  };
  return material;
}

function makeCanopyCutoutMaterial(keyTag, { tex, conifer = true, role = 'beech', seasonUniform } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    alphaMap: tex.alphaMap,
    alphaTest: 0.40,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  keepAuthoredNormals(mat);
  applyCanopyCutoutShader(mat, keyTag, { isDepth: false, conifer, seasonUniform });
  mat.userData.canopy = true;
  mat.userData.speciesRole = role;

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap: tex.alphaMap,
    alphaTest: 0.43,
  });
  applyCanopyCutoutShader(depthMat, keyTag, { isDepth: true, conifer, seasonUniform });

  return { mat, depthMat };
}

export function makeBlobGeo() {
  const raw = new THREE.IcosahedronGeometry(0.55, 2);
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  g.computeVertexNormals();
  return g;
}
