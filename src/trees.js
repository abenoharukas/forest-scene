import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepAuthoredNormals } from './wind.js';
import {
  makeBarkTexture,
  makeCozyBroadleafTexture,
  makeCozyPineBoughTexture,
} from './textures.js';
import {
  TREE_CELL,
  SPECIES_META,
  getRawTreeSite,
  getNeighborSites,
} from './forestBake.js';

// ============================================================================
// Cozy Country Studio-Grade 3D Botanical Tree Engine (`src/trees.js`)
//   1. Smooth Catmull-Rom Spline Wood Architecture (`appendSplineBranch`):
//      Zero rigid straight pipe segments or polygonal kinks; smooth curved
//      dark-umber trunks, low-forking ascending broadleaf limbs, and slender
//      drooping conifer boughs tucked cleanly beneath needle pads.
//   2. 3-Shell Fine-Leaf Multi-Puff Broadleaves (`beech`, `ginkgo`, `mapleOrange`,
//      `sapling`, `farBeech`, `farGold`):
//      - Compact `0.74m–1.16m` 3D cupped sprig rosettes across 9–11 sub-puffs:
//        deep dark-olive interior shadow core (`hollow = 0.68..0.92`) + rich
//        mid-olive body shell + crisp individual golden-chartreuse rim leaves.
//   3. Plush 3D Drooping-Hood Conifer Pines (`spruce`, `tallSpruce`, `farSpruce`):
//      - Curved boughs clothed continuously from trunk (`0.14`) to tip (`0.96`)
//        in 3D arched conifer needle-hoods (cambered top pad + ±38° drooping
//        side needle skirts + feathery tip fan) — zero bare horizontal sticks!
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
    base: '#312419',
    crack: 'rgba(16,11,8,1)',
    ridge: 'rgba(72,56,40,1)',
  });
  const pineBark = makeBarkTexture({
    base: '#2b1f15',
    crack: 'rgba(14,10,7,1)',
    ridge: 'rgba(66,50,36,1)',
  });

  const broadleafSprayA = makeCozyBroadleafTexture(['#6b7c30', '#98a846', '#c8ce64', '#dce078']);
  const broadleafSprayB = makeCozyBroadleafTexture(['#63752c', '#90a140', '#c0c85e', '#d5db72']);
  const pineBoughTex = makeCozyPineBoughTexture(['#263b1a', '#4b692f', '#78964a']);

  const SPECIES_CONFIG = {
    spruce: {
      meta: SPECIES_META.spruce,
      bark: pineBark,
      tex: pineBoughTex,
      variants: 3,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [1.0, 1.0, 1.0],
      warmShift: [0.05, 0.05, 0.04],
    },
    tallSpruce: {
      meta: SPECIES_META.tallSpruce,
      bark: pineBark,
      tex: pineBoughTex,
      variants: 3,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [0.96, 0.98, 0.96],
      warmShift: [0.05, 0.05, 0.04],
    },
    sapling: {
      meta: SPECIES_META.sapling,
      bark: darkUmberBark,
      tex: broadleafSprayA,
      variants: 3,
      detail: 'sapling',
      conifer: false,
      role: 'beech',
      habit: 'upright',
      baseRgb: [1.02, 1.02, 0.96],
      warmShift: [0.07, 0.05, -0.04],
    },
    beech: {
      meta: SPECIES_META.beech,
      bark: darkUmberBark,
      tex: broadleafSprayA,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'beech',
      habit: 'oval',
      baseRgb: [1.02, 1.01, 0.97],
      warmShift: [0.08, 0.05, -0.05],
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: darkUmberBark,
      tex: broadleafSprayB,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'ginkgo',
      habit: 'upright',
      baseRgb: [1.04, 1.02, 0.95],
      warmShift: [0.07, 0.05, -0.05],
    },
    mapleOrange: {
      meta: SPECIES_META.mapleOrange,
      bark: darkUmberBark,
      tex: broadleafSprayB,
      variants: 3,
      detail: 'near',
      conifer: false,
      role: 'maple',
      habit: 'spreading',
      baseRgb: [0.97, 1.01, 0.97],
      warmShift: [0.07, 0.04, -0.04],
    },
    farSpruce: {
      meta: SPECIES_META.farSpruce,
      bark: pineBark,
      tex: pineBoughTex,
      variants: 2,
      detail: 'far',
      conifer: true,
      role: 'spruce',
      baseRgb: [0.97, 0.99, 0.98],
      warmShift: [0.05, 0.05, 0.04],
    },
    farBeech: {
      meta: SPECIES_META.farBeech,
      bark: darkUmberBark,
      tex: broadleafSprayA,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'beech',
      habit: 'oval',
      baseRgb: [1.0, 1.0, 0.96],
      warmShift: [0.08, 0.05, -0.04],
    },
    farGold: {
      meta: SPECIES_META.farGold,
      bark: darkUmberBark,
      tex: broadleafSprayB,
      variants: 2,
      detail: 'far',
      conifer: false,
      role: 'ginkgo',
      habit: 'upright',
      baseRgb: [1.03, 1.01, 0.95],
      warmShift: [0.07, 0.05, -0.04],
    },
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
    for (let v = 0; v < cfg.variants; v++) {
      seedCounter += 7919;
      const growFn = cfg.conifer ? growCozyPineVariant : growCozyBroadleafVariant;
      cfg.builtVariants.push(growFn(cfg.meta, {
        seed: seedCounter,
        detail: cfg.detail,
        habit: cfg.habit || 'oval',
      }));
      if (cfg.detail === 'near') {
        cfg.midVariants.push(growFn(cfg.meta, {
          seed: seedCounter,
          detail: 'far',
          habit: cfg.habit || 'oval',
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
// Cambered 2x2 Botanical Leaf-Sprig Builder with Puff-Dome Spherical Normal
// ============================================================================
function appendCamberedSprayCard(meshData, {
  center,
  pivot,
  puffCenter,
  crownCenter,
  crownBase,
  crownSpan,
  maxCrownR,
  quat,
  width,
  height,
  baseYOffset = 0.22,
  camber = 0.22,
  hollowBase = 0.25,
  keepRank = 0.25,
  puffJitter = 0.0,
  normalTilt = null,
}) {
  const { pos, nrm, uvs, cols, idx, pivots, lodAttr, macroAttr, washAttr } = meshData;
  const baseIdx = pos.length / 3;

  const vLocal = new THREE.Vector3();
  const vWorld = new THREE.Vector3();
  const puffDir = new THREE.Vector3();
  const crownDir = new THREE.Vector3();
  const finalN = new THREE.Vector3();

  for (let iy = 0; iy <= 2; iy++) {
    const fv = iy / 2; // 0 = stem petiole base, 1 = outer leaf tips
    const ly = (fv - baseYOffset) * height;
    for (let ix = 0; ix <= 2; ix++) {
      const fu = ix / 2;
      const sx = (fu - 0.5) * 2.0;
      const lx = sx * (width * 0.5);
      const arch = (1.0 - sx * sx * 0.62) * Math.sin(fv * Math.PI * 0.92) * camber * width
                 - sx * sx * camber * width * 0.24;
      vLocal.set(lx, ly, arch).applyQuaternion(quat);
      vWorld.copy(center).add(vLocal);

      pos.push(vWorld.x, vWorld.y, vWorld.z);
      uvs.push(fu, fv);
      pivots.push(pivot.x, pivot.y, pivot.z);

      const flutter = THREE.MathUtils.clamp(0.15 + fv * 0.85, 0.1, 1.0);
      lodAttr.push(flutter, keepRank);

      puffDir.subVectors(vWorld, puffCenter);
      puffDir.y *= 1.15;
      if (puffDir.lengthSq() < 1e-5) puffDir.set(0, 1, 0);
      else puffDir.normalize();

      crownDir.subVectors(vWorld, crownCenter);
      crownDir.y *= 0.92;
      if (crownDir.lengthSq() < 1e-5) crownDir.set(0, 1, 0);
      else crownDir.normalize();

      finalN.copy(puffDir).lerp(crownDir, 0.34);
      if (normalTilt) finalN.addScaledVector(normalTilt, 0.20);
      finalN.y += fv * 0.12;
      finalN.normalize();

      nrm.push(finalN.x, finalN.y, finalN.z);

      const hFrac = THREE.MathUtils.clamp((vWorld.y - crownBase) / Math.max(crownSpan, 0.5), 0, 1);
      macroAttr.push(finalN.x, finalN.y, finalN.z, hFrac);

      const radFrac = THREE.MathUtils.clamp(Math.hypot(vWorld.x, vWorld.z) / Math.max(maxCrownR, 0.5), 0, 1.25);
      const tipBright = fv * 0.26 + Math.max(0, puffDir.y) * 0.14;
      const underShade = Math.max(0, -puffDir.y) * 0.34;
      const hollow = THREE.MathUtils.clamp(hollowBase + underShade - tipBright, 0.02, 0.96);

      washAttr.push(hollow, radFrac, puffJitter, fv);

      const vShade = 1.0 - hollow * 0.12;
      cols.push(vShade, vShade, vShade);
    }
  }

  for (let iy = 0; iy < 2; iy++) {
    for (let ix = 0; ix < 2; ix++) {
      const a = baseIdx + iy * 3 + ix;
      const b = a + 1;
      const c = a + 3;
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
}

function createEmptySprayBuffers() {
  return {
    pos: [],
    nrm: [],
    uvs: [],
    cols: [],
    idx: [],
    pivots: [],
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
  geo.setAttribute('aSprayLod', new THREE.Float32BufferAttribute(meshData.lodAttr, 2));
  geo.setAttribute('aMacroCrown', new THREE.Float32BufferAttribute(meshData.macroAttr, 4));
  geo.setAttribute('aCrownWash', new THREE.Float32BufferAttribute(meshData.washAttr, 4));
  geo.setIndex(meshData.idx);
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 1.8;
  return geo;
}

// ============================================================================
// A. Cozy Country 3-Shell Fine-Leaf Multi-Puff Broadleaf Tree
//    - Smooth Catmull-Rom curved dark trunk & graceful low-forking inner limbs
//    - Deep dark-olive shadow core + olive mid-crown + crisp small-leaf golden rim
// ============================================================================
function growCozyBroadleafVariant(meta, { seed, detail = 'near', habit = 'oval' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';
  const isUpright = habit === 'upright';

  const wood = createEmptyWoodBuffers();
  const puffs = [];
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.50, 0);

  // 1. Graceful sinuous dark-umber main trunk rising from turf into low main fork
  const forkHeight = crownBase + crownSpan * (isUpright ? 0.22 : 0.18);
  const leanAng = rand() * Math.PI * 2;
  const leanAmp = (isSapling ? 0.11 : 0.18) + rand() * 0.14;
  const trunkPts = [];
  for (let s = 0; s <= 4; s++) {
    const t = s / 4;
    const bend = Math.sin(t * Math.PI * 0.88) * leanAmp;
    trunkPts.push(new THREE.Vector3(
      Math.cos(leanAng) * bend + (rand() - 0.5) * 0.04 * t,
      -0.16 + (forkHeight + 0.16) * t,
      Math.sin(leanAng) * bend + (rand() - 0.5) * 0.04 * t
    ));
  }
  const forkPos = trunkPts[trunkPts.length - 1].clone();
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.12, meta.trunkR * 0.76, {
    tubularSegs: isFar ? 5 : 8,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.75,
  });

  // 2. Smoothly curving ascending crown leaders & side branches (visible inside dark shadow pockets!)
  const nLeaders = isSapling ? 2 : 3;
  const baseAz = rand() * Math.PI * 2;

  for (let li = 0; li < nLeaders; li++) {
    const laz = baseAz + (li / nLeaders) * Math.PI * 2 + (rand() - 0.5) * 0.38;
    const spread = (isUpright ? 0.25 : 0.34) * (0.80 + rand() * 0.38);
    const leaderLen = crownSpan * (0.60 + rand() * 0.16);
    const lPts = [forkPos.clone()];
    const curP = forkPos.clone();
    const curDir = new THREE.Vector3(Math.cos(laz) * spread, 0.93, Math.sin(laz) * spread).normalize();

    for (let s = 1; s <= 3; s++) {
      curDir.x += (rand() - 0.5) * 0.18;
      curDir.z += (rand() - 0.5) * 0.18;
      curDir.y += 0.05;
      curDir.normalize();
      curP.addScaledVector(curDir, leaderLen / 3);
      lPts.push(curP.clone());

      // Mid-leader curved side limb + foliage puff
      if (s <= 2) {
        const sideAz = laz + (s === 1 ? 0.88 : -0.88) + (rand() - 0.5) * 0.32;
        const sideElev = 0.18 + s * 0.16;
        const sideReach = R * (isUpright ? 0.56 : 0.68) * (1.06 - 0.18 * s);
        const sh = Math.sqrt(Math.max(0.1, 1 - sideElev * sideElev));
        const sDir = new THREE.Vector3(Math.cos(sideAz) * sh, sideElev, Math.sin(sideAz) * sh).normalize();
        const bStart = curP.clone().lerp(lPts[s - 1], 0.35);
        const bMid = bStart.clone().addScaledVector(sDir, sideReach * 0.52);
        bMid.y -= sideReach * 0.04;
        const bTip = bMid.clone().addScaledVector(
          sDir.clone().add(new THREE.Vector3((rand() - 0.5) * 0.22, 0.16, (rand() - 0.5) * 0.22)).normalize(),
          sideReach * 0.48
        );

        appendSplineBranch(wood, [bStart, bMid, bTip], meta.trunkR * (0.44 - 0.08 * s), 0.014, {
          tubularSegs: isFar ? 3 : 6,
          radialSegs: isFar ? 4 : 5,
        });

        // Delicate secondary fork twig inside the puff
        if (!isFar) {
          const twAz = sideAz + (rand() < 0.5 ? 0.55 : -0.55);
          const twTip = bMid.clone().add(new THREE.Vector3(
            Math.cos(twAz) * sideReach * 0.34,
            sideReach * 0.20,
            Math.sin(twAz) * sideReach * 0.34
          ));
          appendSplineBranch(wood, [bMid, bMid.clone().lerp(twTip, 0.5), twTip], meta.trunkR * 0.20, 0.011, {
            tubularSegs: 4,
            radialSegs: 4,
          });
        }

        puffs.push({
          center: bTip.clone().add(new THREE.Vector3(0, R * 0.04, 0)),
          pivot: bMid.clone(),
          rx: R * (0.38 + rand() * 0.09),
          ry: R * (0.34 + rand() * 0.08),
          jitter: (rand() - 0.5) * 0.7,
          hollowBias: 0.16,
        });
      }
    }

    appendSplineBranch(wood, lPts, meta.trunkR * 0.62, 0.016, {
      tubularSegs: isFar ? 5 : 8,
      radialSegs: isFar ? 4 : 6,
    });

    // Upper leader crown puff (sunlit golden-chartreuse dome apex!)
    const topP = lPts[lPts.length - 1];
    puffs.push({
      center: topP.clone().add(new THREE.Vector3(0, R * 0.06, 0)),
      pivot: topP.clone().add(new THREE.Vector3(0, -0.25, 0)),
      rx: R * (0.42 + rand() * 0.09),
      ry: R * (0.40 + rand() * 0.09),
      jitter: 0.22 + rand() * 0.42,
      hollowBias: 0.05,
    });
  }

  // 3. Asymmetrical lower skirt boughs (Cozy Country's low overhanging leafy boughs!)
  const nLowBoughs = isSapling ? 2 : isFar ? 3 : 4;
  for (let k = 0; k < nLowBoughs; k++) {
    const az = baseAz + 0.52 + (k / nLowBoughs) * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const attachT = 0.68 + 0.28 * (k / nLowBoughs);
    const bStart = forkPos.clone().multiplyScalar(attachT);
    bStart.x = trunkPts[3].x * attachT;
    bStart.z = trunkPts[3].z * attachT;

    const elev = 0.06 + rand() * 0.16;
    const reach = R * (isUpright ? 0.60 : 0.74) * (0.84 + rand() * 0.26);
    const sh = Math.sqrt(1 - elev * elev);
    const bDir = new THREE.Vector3(Math.cos(az) * sh, elev, Math.sin(az) * sh).normalize();
    const bMid = bStart.clone().addScaledVector(bDir, reach * 0.52);
    bMid.y -= reach * 0.05;
    const bEnd = bMid.clone().addScaledVector(
      bDir.clone().add(new THREE.Vector3(0, 0.14, 0)).normalize(),
      reach * 0.48
    );

    appendSplineBranch(wood, [bStart, bMid, bEnd], meta.trunkR * 0.46, 0.013, {
      tubularSegs: isFar ? 3 : 6,
      radialSegs: isFar ? 4 : 5,
    });

    puffs.push({
      center: bEnd.clone().add(new THREE.Vector3(0, R * 0.03, 0)),
      pivot: bMid.clone(),
      rx: R * (0.40 + rand() * 0.09),
      ry: R * (0.33 + rand() * 0.08),
      jitter: (rand() - 0.5) * 0.7,
      hollowBias: 0.22,
    });
  }

  // 4. Two Deep Dark-Olive Interior Shadow-Core Puffs (lower heart + upper heart)
  //    Anchors Cozy Country's rich dark-olive interior contrast behind the branches!
  puffs.push({
    center: new THREE.Vector3(0, crownBase + crownSpan * 0.34, 0),
    pivot: forkPos.clone(),
    rx: R * 0.44,
    ry: crownSpan * 0.20,
    jitter: -0.42,
    hollowBias: 0.68,
    isCore: true,
  });
  puffs.push({
    center: new THREE.Vector3(0, crownBase + crownSpan * 0.58, 0),
    pivot: forkPos.clone(),
    rx: R * 0.40,
    ry: crownSpan * 0.20,
    jitter: -0.32,
    hollowBias: 0.56,
    isCore: true,
  });

  const woodGeo = buildWoodGeometry(wood);

  // 5. Populate puffs with 3-shell compact 3D botanical leaf-sprig rosettes
  //    (fine leaf scale ~0.76m–1.15m instead of coarse 1.9m cards!)
  const meshData = createEmptySprayBuffers();
  const up = new THREE.Vector3(0, 1, 0);
  const cardPos = new THREE.Vector3();
  const outDir = new THREE.Vector3();
  const tiltVec = new THREE.Vector3();
  const qAlign = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const qCard = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (let pi = 0; pi < puffs.length; pi++) {
    const pf = puffs[pi];
    const cardsInPuff = pf.isCore
      ? (isFar ? 6 : 9)
      : isFar
        ? 12
        : isSapling
          ? 15
          : 19;

    for (let ci = 0; ci < cardsInPuff; ci++) {
      const u = (ci + 0.5) / cardsInPuff;
      const ySph = 1.0 - u * 1.84;
      const rHoriz = Math.sqrt(Math.max(0.05, 1.0 - ySph * ySph));
      const theta = ci * 2.39996 + pi * 1.73 + (rand() - 0.5) * 0.28;

      // 3-Shell distribution: Core (0), Mid-body (1), Feathery sunlit rim (2)
      const shellType = pf.isCore ? 0 : (ci % 5 === 0 ? 0 : (ci % 5 <= 2 ? 1 : 2));
      const shellR = pf.isCore
        ? (0.22 + 0.48 * rand())
        : shellType === 0
          ? (0.30 + 0.24 * rand())
          : shellType === 1
            ? (0.56 + 0.24 * rand())
            : (0.80 + 0.22 * rand());

      outDir.set(Math.cos(theta) * rHoriz, ySph, Math.sin(theta) * rHoriz).normalize();

      cardPos.set(
        pf.center.x + outDir.x * pf.rx * shellR,
        pf.center.y + outDir.y * pf.ry * shellR,
        pf.center.z + outDir.z * pf.rx * shellR
      );

      const fanUp = outDir.clone().lerp(up, 0.40 + rand() * 0.20).normalize();
      const faceOut = outDir.clone();
      const jitterAmt = shellType === 0 ? 0.75 : (shellType === 1 ? 0.36 : 0.24);
      faceOut.x += (rand() - 0.5) * jitterAmt;
      faceOut.y += (rand() - 0.5) * (jitterAmt * 0.72);
      faceOut.z += (rand() - 0.5) * jitterAmt;
      faceOut.normalize();

      qAlign.setFromUnitVectors(zAxis, faceOut);
      qSpin.setFromAxisAngle(faceOut, Math.atan2(fanUp.x, fanUp.y) * 0.32 + (rand() - 0.5) * 1.35);
      qCard.multiplyQuaternions(qSpin, qAlign);

      // Compact fine-scale botanical sprigs with airy Cozy Country sky perforations!
      const sizeMul = shellType === 2 ? 0.74 : (shellType === 1 ? 0.88 : 0.96);
      const baseSize = (pf.rx * 0.88 + pf.ry * 0.38) * (isFar ? 1.24 : 1.0) * sizeMul;
      const cardW = baseSize * (0.86 + rand() * 0.26);
      const cardH = cardW * (0.94 + rand() * 0.16);

      const hollowHere = THREE.MathUtils.clamp(
        pf.hollowBias
        + (shellType === 0 ? 0.44 : shellType === 1 ? 0.18 : -0.04)
        + (1.0 - shellR) * 0.32,
        0.02,
        0.95
      );

      tiltVec.set((rand() - 0.5), (rand() - 0.5) * 0.6, (rand() - 0.5)).normalize();

      appendCamberedSprayCard(meshData, {
        center: cardPos,
        pivot: pf.pivot,
        puffCenter: pf.center,
        crownCenter,
        crownBase,
        crownSpan,
        maxCrownR: R,
        quat: qCard,
        width: cardW,
        height: cardH,
        baseYOffset: 0.34,
        camber: 0.24,
        hollowBase: hollowHere,
        keepRank: pf.isCore ? 0.08 : (ci / cardsInPuff),
        puffJitter: pf.jitter + (rand() - 0.5) * 0.22,
        normalTilt: tiltVec,
      });
    }
  }

  const sprayGeo = buildSprayGeometry(meshData);
  return { woodGeo, sprayGeo };
}

// ============================================================================
// B. Cozy Country Tall Open-Tiered Forest Pine (`spruce`, `tallSpruce`)
//    - Smooth straight dark-umber trunk visible between staggered bough tiers
//    - Gently drooping curved boughs clothed from trunk (`0.14`) to tip (`0.96`)
//      in 3D arched conifer needle-hoods (top pad + ±38° drooping side skirts)
//      so ZERO bare straight horizontal sticks ever poke out!
// ============================================================================
function growCozyPineVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const swayAng = rand() * Math.PI * 2;

  const trunkAtY = (y) => {
    const t = THREE.MathUtils.clamp(y / (H * 0.96), 0, 1);
    const sway = Math.sin(t * Math.PI) * 0.14;
    return new THREE.Vector3(Math.cos(swayAng) * sway, y, Math.sin(swayAng) * sway);
  };

  // 1. Tall straight dark-umber pine trunk with subtle natural sway
  const trunkPts = [];
  for (let s = 0; s <= 6; s++) {
    const y = -0.18 + (H * 0.96 + 0.18) * (s / 6);
    trunkPts.push(trunkAtY(y));
  }
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.18, 0.024, {
    tubularSegs: isFar ? 6 : 10,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.82,
  });

  // 2. Staggered drooping conifer boughs clothed continuously from trunk to tip
  const meshData = createEmptySprayBuffers();
  const crownCenter = new THREE.Vector3(0, crownBase + crownSpan * 0.46, 0);
  const nBoughs = isFar ? 26 : 38;

  const boughFwd = new THREE.Vector3();
  const boughRight = new THREE.Vector3();
  const boughUp = new THREE.Vector3();
  const padNormal = new THREE.Vector3();
  const padY = new THREE.Vector3();
  const padX = new THREE.Vector3();
  const rotMat = new THREE.Matrix4();
  const qCard = new THREE.Quaternion();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const cardCenter = new THREE.Vector3();
  const puffCenter = new THREE.Vector3();

  for (let bi = 0; bi < nBoughs; bi++) {
    const bFrac = bi / (nBoughs - 1);
    // Natural tiered whorls with open sky windows between tiers (matching Cozy Country!)
    const tierSnap = Math.sin(bFrac * Math.PI * 14.0) * 0.28;
    const branchY = THREE.MathUtils.clamp(
      crownBase + crownSpan * (0.02 + 0.91 * Math.pow(bFrac, 0.96)) + tierSnap + (rand() - 0.5) * 0.26,
      crownBase,
      H * 0.95
    );

    const az = bi * 2.39996 + (rand() - 0.5) * 0.42;
    const ca = Math.cos(az), sa = Math.sin(az);

    const coneTaper = 1.0 - 0.75 * Math.pow(bFrac, 1.05);
    const boughLen = Math.max(0.76, R * coneTaper * (0.76 + rand() * 0.42));
    const startPitch = THREE.MathUtils.lerp(-0.04, 0.22, bFrac) + (rand() - 0.5) * 0.08;
    const droop = boughLen * THREE.MathUtils.lerp(0.18, 0.07, bFrac);

    const origin = trunkAtY(branchY);
    const pMid = new THREE.Vector3(
      origin.x + ca * boughLen * 0.44,
      origin.y + boughLen * 0.44 * startPitch - droop * 0.36,
      origin.z + sa * boughLen * 0.44
    );
    const pWoodEnd = new THREE.Vector3(
      origin.x + ca * boughLen * 0.76,
      origin.y + boughLen * 0.76 * startPitch - droop * 0.85,
      origin.z + sa * boughLen * 0.76
    );
    const pFoliageTip = new THREE.Vector3(
      origin.x + ca * boughLen * 0.96,
      origin.y + boughLen * 0.96 * startPitch - droop * 0.95 + 0.06,
      origin.z + sa * boughLen * 0.96
    );

    // Slender curved dark bough wood tucked UNDERNEATH the needle hood (stops at 76%!)
    if (!isFar || bi % 2 === 0) {
      const bStartR = Math.min(0.028, Math.max(0.014, meta.trunkR * 0.16 * (1.0 - bFrac * 0.45)));
      appendSplineBranch(wood, [origin, pMid, pWoodEnd], bStartR, 0.008, {
        tubularSegs: isFar ? 2 : 4,
        radialSegs: 4,
      });
    }

    const boughCurve = new THREE.CatmullRomCurve3([origin, pMid, pFoliageTip]);

    // Continuous overlapping needle-hood stations right from near the trunk (0.24) to tip (0.86)!
    const stations = boughLen > 1.75 ? [0.24, 0.54, 0.84] : [0.32, 0.78];
    for (let si = 0; si < stations.length; si++) {
      const st = stations[si];
      boughCurve.getPoint(st, puffCenter);
      boughCurve.getTangent(st, boughFwd).normalize();

      boughRight.crossVectors(worldUp, boughFwd).normalize();
      boughUp.crossVectors(boughFwd, boughRight).normalize();

      const stationTaper = 1.08 - 0.34 * st;
      const padW = Math.max(0.62, boughLen * 0.48 * stationTaper * (isFar ? 1.16 : 1.02));
      const padL = Math.max(0.70, boughLen * (stations.length === 3 ? 0.52 : 0.64) * (isFar ? 1.14 : 1.02));

      // 3D Arched Conifer Needle-Hood:
      //   flap 0: Cambered top canopy pad (catches sunlit pine highlights)
      //   flap 1 & 2: ±40° drooping side needle skirts (gives plush eye-level thickness & hides twig!)
      //   flap 3 (near tier): Vertical spine/tip tuft for rich side silhouette breakup
      const flaps = isFar ? [0, -0.68, 0.68] : [0, -0.72, 0.72, 1.38];

      for (let fi = 0; fi < flaps.length; fi++) {
        const roll = flaps[fi] + (rand() - 0.5) * 0.14;
        if (fi < 3) {
          // Oriented along the bough (card +Y points outward along boughFwd!)
          padY.copy(boughFwd);
          padNormal.copy(boughUp).multiplyScalar(Math.cos(roll)).addScaledVector(boughRight, Math.sin(roll)).normalize();
          padX.crossVectors(padY, padNormal).normalize();

          cardCenter.copy(puffCenter)
            .addScaledVector(padNormal, padW * (fi === 0 ? 0.10 : 0.04))
            .addScaledVector(boughUp, fi === 0 ? 0.05 : -0.04);
        } else {
          // Upright radial pine crest tuft along the bough spine for crisp needle silhouette
          padY.copy(boughFwd).multiplyScalar(0.58).addScaledVector(worldUp, 0.82).normalize();
          padX.copy(boughUp).multiplyScalar(-0.55).addScaledVector(boughFwd, 0.83).normalize();
          padNormal.crossVectors(padX, padY).normalize();
          cardCenter.copy(puffCenter).addScaledVector(boughUp, 0.04);
        }

        rotMat.makeBasis(padX, padY, padNormal);
        qCard.setFromRotationMatrix(rotMat);

        const isUnderside = fi === 1 || fi === 2;
        const hollowHere = THREE.MathUtils.clamp(
          0.16 + (1.0 - st) * 0.24 + (isUnderside ? 0.22 : -0.04) - bFrac * 0.10,
          0.04,
          0.86
        );

        appendCamberedSprayCard(meshData, {
          center: cardCenter,
          pivot: origin,
          puffCenter: puffCenter.clone().addScaledVector(boughUp, -0.14),
          crownCenter,
          crownBase,
          crownSpan,
          maxCrownR: R,
          quat: qCard,
          width: padW * (fi === 3 ? 0.82 : 1.0),
          height: padL * (fi === 3 ? 0.88 : 1.0),
          baseYOffset: 0.44,
          camber: 0.24,
          hollowBase: hollowHere,
          keepRank: fi === 0 ? 0.08 : (fi < 3 ? 0.32 : 0.72),
          puffJitter: ((bi + si) % 3 - 1) * 0.18,
        });
      }
    }
  }

  // 3. Plush pointed pine leader spire at the crown top
  const apexBase = trunkAtY(H * 0.92);
  const apexCenter = trunkAtY(H * 0.96);
  const zAxis = new THREE.Vector3(0, 0, 1);
  const qSpin = new THREE.Quaternion();
  for (let a = 0; a < 4; a++) {
    const az = (a / 4) * Math.PI * 2 + rand() * 0.25;
    padNormal.set(Math.cos(az) * 0.88, 0.46, Math.sin(az) * 0.88).normalize();
    qCard.setFromUnitVectors(zAxis, padNormal);
    qSpin.setFromAxisAngle(padNormal, (rand() - 0.5) * 0.35);
    qCard.premultiply(qSpin);
    cardCenter.copy(apexBase).addScaledVector(padNormal, 0.14);

    appendCamberedSprayCard(meshData, {
      center: cardCenter,
      pivot: apexBase,
      puffCenter: apexCenter,
      crownCenter,
      crownBase,
      crownSpan,
      maxCrownR: R,
      quat: qCard,
      width: 0.98,
      height: 1.38,
      baseYOffset: 0.20,
      camber: 0.20,
      hollowBase: 0.08,
      keepRank: 0.06,
      puffJitter: 0.18,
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
           morphScale = mix(1.0, 1.16, farLod);
         }
         ${!conifer ? `
         float winShed = smoothstep(0.12, 0.90, uTreeSeason.w);
         morphScale *= (1.0 - winShed);
         ` : ''}

         vec3 relFromPivot = transformed - aSprayPivot;
         if (morphScale < 0.02) {
           transformed = aSprayPivot;
         } else {
           transformed = aSprayPivot + relFromPivot * morphScale;

           float gustPhase = dot(worldBase.xz, vec2(0.055, 0.038)) - uTime * 1.25;
           float gust = 0.42 + 0.58 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.33 + worldBase.z * 0.27 + aSprayPivot.y * 0.38;
           float boughSway = sin(uTime * 1.12 + limbPh) * 0.068 * gust
                           * clamp((aSprayPivot.y - 0.9) * 0.14, 0.05, 1.25) / instScale;
           float leafFlutter = sin(uTime * 2.65 + dot(transformed, vec3(2.2, 1.7, 2.4)))
                             * 0.030 * gust * tipFlutter / instScale;

           transformed.x += boughSway + leafFlutter;
           transformed.z += boughSway * 0.65 - leafFlutter * 0.55;
           transformed.y += leafFlutter * 0.32;
         }
       }`
    );
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-cozycutout-v2-${keyTag}-${isDepth ? 'd' : 'c'}`;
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
