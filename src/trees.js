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
// Directional Arched Bough-Shelf Leaf Card Builder (ZERO Spherical Normals!)
//   - Orient local +Y along the branch growth direction, local +Z facing up/out
//   - Shades as a layered horizontal/arched Ghibli canopy shelf (bright sunlit
//     upper bough pads + crisp cool forest-teal undersides) — NEVER a ball!
// ============================================================================
function appendBoughFanCard(meshData, {
  origin,
  pivot,
  growDir,
  upHint,
  crownBase,
  crownSpan,
  maxCrownR,
  width,
  length,
  archDrop = 0.22,
  cupSide = 0.16,
  rollAngle = 0.0,
  hollowBase = 0.12,
  keepRank = 0.25,
  tierJitter = 0.0,
  layerUpBias = 0.72,
}) {
  const { pos, nrm, uvs, cols, idx, pivots, lodAttr, macroAttr, washAttr } = meshData;
  const baseIdx = pos.length / 3;

  const fwd = growDir.clone().normalize();
  const right0 = new THREE.Vector3().crossVectors(fwd, upHint);
  if (right0.lengthSq() < 1e-5) right0.set(1, 0, 0);
  else right0.normalize();
  const up0 = new THREE.Vector3().crossVectors(right0, fwd).normalize();
  const cr = Math.cos(rollAngle), sr = Math.sin(rollAngle);
  const right = right0.clone().multiplyScalar(cr).addScaledVector(up0, sr);
  const up = up0.clone().multiplyScalar(cr).addScaledVector(right0, -sr);

  const vWorld = new THREE.Vector3();
  const finalN = new THREE.Vector3();

  for (let iy = 0; iy <= 2; iy++) {
    const fv = iy / 2; // 0 = twig attachment base, 1 = feathery outer tip
    for (let ix = 0; ix <= 2; ix++) {
      const fu = ix / 2;
      const sx = (fu - 0.5) * 2.0;

      // Graceful botanical arch: rises slightly mid-fan, droops gently at tip & edges
      const along = fv * length;
      const across = sx * (width * 0.5);
      const lift = Math.sin(fv * Math.PI * 0.85) * length * 0.12
                 - fv * fv * length * archDrop
                 - sx * sx * width * cupSide;

      vWorld.copy(origin)
        .addScaledVector(fwd, along)
        .addScaledVector(right, across)
        .addScaledVector(up, lift);

      pos.push(vWorld.x, vWorld.y, vWorld.z);
      uvs.push(fu, fv);
      pivots.push(pivot.x, pivot.y, pivot.z);

      const flutter = THREE.MathUtils.clamp(0.12 + fv * 0.88, 0.1, 1.0);
      lodAttr.push(flutter, keepRank);

      // Tiered canopy-shelf normal (upward-biased along bough plane, NOT spherical!)
      finalN.set(
        fwd.x * 0.48 + right.x * sx * 0.18,
        layerUpBias + fv * 0.14 - Math.abs(sx) * 0.10,
        fwd.z * 0.48 + right.z * sx * 0.18
      ).normalize();

      nrm.push(finalN.x, finalN.y, finalN.z);

      const hFrac = THREE.MathUtils.clamp((vWorld.y - crownBase) / Math.max(crownSpan, 0.5), 0, 1);
      macroAttr.push(finalN.x, finalN.y, finalN.z, hFrac);

      const radFrac = THREE.MathUtils.clamp(Math.hypot(vWorld.x, vWorld.z) / Math.max(maxCrownR, 0.5), 0, 1.35);
      const hollow = THREE.MathUtils.clamp(hollowBase + (1.0 - fv) * 0.16, 0.0, 0.90);
      washAttr.push(hollow, radFrac, tierJitter, fv);

      const vShade = 1.0 - hollow * 0.10;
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
  if (geo.boundingSphere) geo.boundingSphere.radius += 2.2;
  return geo;
}

// ============================================================================
// A. HakimiHamizi Sculptural Tiered-Bough Broadleaf Tree (ZERO SPHERES!)
//    Matches ref 47 (right), ref 30 (top), ref 46 (top):
//    - Expressive curved dark-umber trunk & wide-spreading crooked boughs
//    - Flattened, layered horizontal/arched foliage shelves ("云片/枝叶层")
//      with real open air & sky pockets between bough tiers!
// ============================================================================
function growCozyBroadleafVariant(meta, { seed, detail = 'near', habit = 'oval' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius * (habit === 'spreading' ? 1.18 : 1.08);
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';
  const isUpright = habit === 'upright';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const worldUp = new THREE.Vector3(0, 1, 0);

  // Helper: clothe a curved bough/twig tip in a LUSH, LAYERED horizontal canopy shelf (NOT a sphere!)
  const addBoughShelf = (boughTip, boughMid, az, shelfRadius, tierFrac, isLower = false) => {
    const nFans = isFar ? 5 : isSapling ? 7 : 9;
    const tierJit = (rand() - 0.5) * 0.55;
    const baseHollow = isLower ? 0.26 : (0.14 - tierFrac * 0.12);

    // 1. Shingled horizontal + gently pitched/rolled fan sprays so shelves stay lush from eye-level
    for (let i = 0; i < nFans; i++) {
      const f = nFans === 1 ? 0 : (i / (nFans - 1)) * 2 - 1;
      const fanAz = az + f * 1.22 + (rand() - 0.5) * 0.28;
      const isUnder = i % 3 === 0;
      const isPitched = i % 3 === 2;
      const elev = isUnder ? -0.34 : (isPitched ? 0.34 : 0.10) + (rand() - 0.5) * 0.14;
      const growDir = new THREE.Vector3(Math.cos(fanAz), elev, Math.sin(fanAz)).normalize();

      const startBack = boughTip.clone().lerp(boughMid, 0.18 + (i % 3) * 0.20);
      startBack.y += (isPitched ? 0.24 : (isUnder ? -0.18 : 0.06)) * shelfRadius * 0.34;

      const fanW = shelfRadius * (1.38 + rand() * 0.36) * (isFar ? 1.20 : 1.0);
      const fanL = shelfRadius * (1.16 + rand() * 0.32) * (isFar ? 1.18 : 1.0);
      const roll = isPitched ? (f >= 0 ? 0.62 : -0.62) : (isUnder ? (f >= 0 ? -0.52 : 0.52) : (rand() - 0.5) * 0.36);

      appendBoughFanCard(meshData, {
        origin: startBack,
        pivot: boughMid,
        growDir,
        upHint: worldUp,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: fanW,
        length: fanL,
        archDrop: isUnder ? 0.36 : 0.22,
        cupSide: 0.18,
        rollAngle: roll,
        hollowBase: THREE.MathUtils.clamp(baseHollow + (isUnder ? 0.28 : -0.06), 0.0, 0.78),
        keepRank: i / nFans,
        tierJitter: tierJit + (rand() - 0.5) * 0.22,
        layerUpBias: isUnder ? 0.16 : 0.80,
      });
    }

    // 2. Two steep-angled painterly rim drapes across the shelf so side-profile is full & billowing
    for (const sgn of [-1, 1]) {
      const crossAz = az + sgn * (1.35 + rand() * 0.25);
      const crossDir = new THREE.Vector3(Math.cos(crossAz), sgn > 0 ? 0.26 : -0.22, Math.sin(crossAz)).normalize();
      appendBoughFanCard(meshData, {
        origin: boughTip.clone().add(new THREE.Vector3(0, sgn > 0 ? 0.06 : -0.12, 0)),
        pivot: boughMid,
        growDir: crossDir,
        upHint: worldUp,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: shelfRadius * 1.32,
        length: shelfRadius * 1.04,
        archDrop: 0.28,
        cupSide: 0.16,
        rollAngle: sgn * 0.72,
        hollowBase: THREE.MathUtils.clamp(baseHollow + (sgn > 0 ? 0.0 : 0.20), 0.0, 0.74),
        keepRank: 0.18,
        tierJitter: tierJit,
        layerUpBias: sgn > 0 ? 0.72 : 0.28,
      });
    }
  };

  // 1. Sinuous, clearly visible dark-umber trunk rising to main fork
  const forkHeight = crownBase + crownSpan * (isUpright ? 0.24 : 0.18);
  const leanAng = rand() * Math.PI * 2;
  const leanAmp = (isSapling ? 0.16 : 0.28) + rand() * 0.18;
  const trunkPts = [];
  for (let s = 0; s <= 4; s++) {
    const t = s / 4;
    const bend = Math.sin(t * Math.PI * 0.85) * leanAmp;
    trunkPts.push(new THREE.Vector3(
      Math.cos(leanAng) * bend + (rand() - 0.5) * 0.06 * t,
      -0.16 + (forkHeight + 0.16) * t,
      Math.sin(leanAng) * bend + (rand() - 0.5) * 0.06 * t
    ));
  }
  const forkPos = trunkPts[trunkPts.length - 1].clone();
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.18, meta.trunkR * 0.78, {
    tubularSegs: isFar ? 5 : 8,
    radialSegs: isFar ? 5 : 8,
    rootFlare: true,
    power: 0.76,
  });

  // 2. Sculptural Asymmetric Spreading Leaders (varied lengths & heights — NEVER a symmetric dome!)
  const nLeaders = isSapling ? 2 : 4;
  const baseAz = rand() * Math.PI * 2;

  for (let li = 0; li < nLeaders; li++) {
    const laz = baseAz + (li / nLeaders) * Math.PI * 2 + (rand() - 0.5) * 0.52;
    // Deliberate height & spread asymmetry so every tree has character (like ref 47!)
    const hBias = li === 0 ? 1.06 : (li === 1 ? 0.88 : (0.76 + rand() * 0.22));
    const spread = (isUpright ? 0.36 : 0.54) * (0.78 + rand() * 0.42);
    const leaderLen = crownSpan * (0.58 + rand() * 0.16) * hBias;

    const lPts = [forkPos.clone()];
    const curP = forkPos.clone();
    const curDir = new THREE.Vector3(Math.cos(laz) * spread, 0.84, Math.sin(laz) * spread).normalize();

    for (let s = 1; s <= 3; s++) {
      // Leaders sweep more horizontally toward the outer tips (classic Ghibli umbrella silhouette!)
      curDir.x += Math.cos(laz) * 0.16 + (rand() - 0.5) * 0.22;
      curDir.z += Math.sin(laz) * 0.16 + (rand() - 0.5) * 0.22;
      curDir.y = Math.max(0.28, curDir.y - 0.10);
      curDir.normalize();
      curP.addScaledVector(curDir, leaderLen / 3);
      lPts.push(curP.clone());

      // Wide horizontal/sweeping secondary boughs branching off at staggered tiers
      if (s <= 2) {
        const sideAz = laz + (s === 1 ? 0.92 : -0.92) + (rand() - 0.5) * 0.36;
        const sideElev = 0.08 + s * 0.10;
        const sideReach = R * (isUpright ? 0.58 : 0.76) * (1.08 - 0.18 * s) * (0.82 + rand() * 0.32);
        const sDir = new THREE.Vector3(Math.cos(sideAz), sideElev, Math.sin(sideAz)).normalize();
        const bStart = curP.clone().lerp(lPts[s - 1], 0.35);
        const bMid = bStart.clone().addScaledVector(sDir, sideReach * 0.54);
        bMid.y += sideReach * 0.04;
        const bTip = bMid.clone().addScaledVector(
          new THREE.Vector3(Math.cos(sideAz + (rand() - 0.5) * 0.3), 0.06, Math.sin(sideAz + (rand() - 0.5) * 0.3)).normalize(),
          sideReach * 0.48
        );

        appendSplineBranch(wood, [bStart, bMid, bTip], meta.trunkR * (0.44 - 0.08 * s), 0.015, {
          tubularSegs: isFar ? 3 : 6,
          radialSegs: isFar ? 4 : 5,
        });

        addBoughShelf(bTip, bMid, sideAz, R * (0.38 + rand() * 0.10), s * 0.38, s === 1);
      }
    }

    appendSplineBranch(wood, lPts, meta.trunkR * 0.60, 0.018, {
      tubularSegs: isFar ? 5 : 8,
      radialSegs: isFar ? 4 : 6,
    });

    // Flattened upper crown shelf at each leader's spreading tip
    const topTip = lPts[lPts.length - 1];
    const topMid = lPts[lPts.length - 2];
    addBoughShelf(topTip, topMid, laz, R * (0.44 + rand() * 0.10), 0.90, false);
  }

  // 3. Asymmetric Low Overhanging Side Boughs (leaving open air under the crown!)
  const nLow = isSapling ? 1 : isFar ? 2 : 3;
  for (let k = 0; k < nLow; k++) {
    const az = baseAz + 0.65 + (k / nLow) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const attachT = 0.72 + 0.24 * (k / Math.max(1, nLow));
    const bStart = forkPos.clone().multiplyScalar(attachT);
    bStart.x = trunkPts[3].x * attachT;
    bStart.z = trunkPts[3].z * attachT;

    const reach = R * (isUpright ? 0.66 : 0.86) * (0.80 + rand() * 0.34);
    const bDir = new THREE.Vector3(Math.cos(az), 0.05 + rand() * 0.10, Math.sin(az)).normalize();
    const bMid = bStart.clone().addScaledVector(bDir, reach * 0.52);
    bMid.y -= reach * 0.04;
    const bEnd = bMid.clone().addScaledVector(
      new THREE.Vector3(Math.cos(az), 0.12, Math.sin(az)).normalize(),
      reach * 0.48
    );

    appendSplineBranch(wood, [bStart, bMid, bEnd], meta.trunkR * 0.42, 0.014, {
      tubularSegs: isFar ? 3 : 6,
      radialSegs: isFar ? 4 : 5,
    });

    addBoughShelf(bEnd, bMid, az, R * (0.36 + rand() * 0.10), 0.18, true);
  }

  const woodGeo = buildWoodGeometry(wood);
  const sprayGeo = buildSprayGeometry(meshData);
  return { woodGeo, sprayGeo };
}

// ============================================================================
// B. HakimiHamizi Tiered Sweeping-Bough Japanese Cedar (`spruce`, `tallSpruce`)
//    ZERO stacked spheres, ZERO bare sticks!
//    - Curved drooping-to-upturned cedar boughs arranged in irregular whorls
//    - Every bough clothed from near the trunk to its upturned tip in shingled,
//      feathery horizontal/sweeping cedar frond fans (refs 30 left & 46 center!)
// ============================================================================
function growCozyPineVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = Math.max(0.95, meta.crownBase * 0.72);
  const crownSpan = H - crownBase;
  const R = meta.radius * 1.18;
  const isFar = detail === 'far';

  const wood = createEmptyWoodBuffers();
  const meshData = createEmptySprayBuffers();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const swayAng = rand() * Math.PI * 2;

  const trunkAtY = (y) => {
    const t = THREE.MathUtils.clamp(y / (H * 0.95), 0, 1);
    const sway = Math.sin(t * Math.PI) * 0.14;
    return new THREE.Vector3(Math.cos(swayAng) * sway, y, Math.sin(swayAng) * sway);
  };

  // 1. Tall tapered cedar trunk (clothed in lush jagged bough skirts — zero bare poles!)
  const trunkPts = [];
  for (let s = 0; s <= 6; s++) {
    const y = -0.18 + (H * 0.90 + 0.18) * (s / 6);
    trunkPts.push(trunkAtY(y));
  }
  appendSplineBranch(wood, trunkPts, meta.trunkR * 1.12, 0.025, {
    tubularSegs: isFar ? 6 : 9,
    radialSegs: isFar ? 5 : 7,
    rootFlare: true,
    power: 0.85,
  });

  // 2. Irregular whorls of 3D draped Japanese cedar bough skirts (thick from eye-level, ZERO spheres!)
  const nWhorls = isFar ? 8 : 11;
  for (let wi = 0; wi < nWhorls; wi++) {
    const tFrac = wi / (nWhorls - 1);
    const yWhorl = crownBase + crownSpan * (0.04 + 0.86 * tFrac) + (rand() - 0.5) * 0.22;
    const taper = Math.pow(1.0 - tFrac * 0.82, 0.82);
    const whorlR = R * taper * (0.88 + (wi % 2 === 0 ? 0.16 : 0.0) + rand() * 0.20);
    const nBoughs = tFrac > 0.78 ? 4 : (isFar ? 4 : 5);
    const baseAz = wi * 1.92 + rand() * 0.5;
    const coreP = trunkAtY(yWhorl);

    for (let bi = 0; bi < nBoughs; bi++) {
      const az = baseAz + (bi / nBoughs) * Math.PI * 2 + (rand() - 0.5) * 0.38;
      const bLen = whorlR * (0.78 + rand() * 0.36);
      const droop = (1.0 - tFrac * 0.65) * bLen * 0.30;
      const dirX = Math.cos(az);
      const dirZ = Math.sin(az);

      // Short inner woody bough tucked cleanly inside the foliage curtain
      const bStart = coreP.clone();
      const bTip = new THREE.Vector3(coreP.x + dirX * bLen * 0.62, coreP.y - droop * 0.6, coreP.z + dirZ * bLen * 0.62);
      appendSplineBranch(wood, [bStart, bTip], Math.max(0.018, meta.trunkR * 0.28 * (1.0 - tFrac * 0.65)), 0.010, {
        tubularSegs: 3,
        radialSegs: 4,
      });

      const frondW = Math.max(1.05, bLen * 0.92 * (isFar ? 1.24 : 1.08));
      const frondL = Math.max(1.15, bLen * 1.08 * (isFar ? 1.22 : 1.06));
      const tierJit = (rand() - 0.5) * 0.48;

      // A. Steeply draped 3D A-frame cedar bough skirts (±52° roll!) so eye-level views see
      //    thick, lush, jagged layered evergreen boughs instead of edge-on thin lines!
      const pitchDown = -0.58 + tFrac * 0.32;
      const drapeDir = new THREE.Vector3(dirX, pitchDown, dirZ).normalize();
      const drapeOrigin = coreP.clone().add(new THREE.Vector3(dirX * 0.08, 0.22 * (1.0 - tFrac * 0.4), dirZ * 0.08));

      for (const side of [-1, 1]) {
        appendBoughFanCard(meshData, {
          origin: drapeOrigin,
          pivot: coreP,
          growDir: drapeDir,
          upHint: worldUp,
          crownBase,
          crownSpan,
          maxCrownR: R,
          width: frondW,
          length: frondL,
          archDrop: 0.24,
          cupSide: 0.14,
          rollAngle: side * 0.92,
          hollowBase: THREE.MathUtils.clamp(0.24 - tFrac * 0.16, 0.0, 0.65),
          keepRank: side > 0 ? 0.15 : 0.35,
          tierJitter: tierJit,
          layerUpBias: side > 0 ? 0.58 : 0.42,
        });
      }

      // B. Sweeping upturned sunlit outer cedar frond tip (classic Japanese cedar upturned flare!)
      const tipOrigin = coreP.clone().add(new THREE.Vector3(dirX * bLen * 0.34, -droop * 0.32, dirZ * bLen * 0.34));
      const tipDir = new THREE.Vector3(dirX, -0.18 + tFrac * 0.36, dirZ).normalize();
      appendBoughFanCard(meshData, {
        origin: tipOrigin,
        pivot: coreP,
        growDir: tipDir,
        upHint: worldUp,
        crownBase,
        crownSpan,
        maxCrownR: R,
        width: frondW * 0.95,
        length: frondL * 0.88,
        archDrop: 0.32,
        cupSide: 0.18,
        rollAngle: (rand() - 0.5) * 0.45,
        hollowBase: THREE.MathUtils.clamp(0.12 - tFrac * 0.10, 0.0, 0.50),
        keepRank: 0.10,
        tierJitter: tierJit + 0.12,
        layerUpBias: 0.78,
      });
    }
  }

  // 3. Lush feathery cedar spire crown (4 crossed vertical-tilted shoots — jagged pointed spire!)
  const apexBase = trunkAtY(H * 0.76);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rand() * 0.35;
    const growDir = new THREE.Vector3(Math.cos(a) * 0.18, 0.98, Math.sin(a) * 0.18).normalize();
    appendBoughFanCard(meshData, {
      origin: apexBase,
      pivot: trunkAtY(H * 0.72),
      growDir,
      upHint: worldUp,
      crownBase,
      crownSpan,
      maxCrownR: R,
      width: Math.max(1.15, R * 0.56),
      length: Math.max(1.90, crownSpan * 0.28),
      archDrop: 0.05,
      cupSide: 0.10,
      rollAngle: 0.0,
      hollowBase: 0.0,
      keepRank: 0.05,
      tierJitter: 0.22,
      layerUpBias: 0.85,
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
