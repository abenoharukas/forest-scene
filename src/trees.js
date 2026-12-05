import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepAuthoredNormals } from './wind.js';
import { makeBarkTexture } from './textures.js';
import {
  TREE_CELL,
  SPECIES_META,
  getRawTreeSite,
  getNeighborSites,
} from './forestBake.js';

// ============================================================================
// WILD Authentic 3D Bough-Clump & Lobe Woodland (`src/trees.js`)
// Direct implementation of `https://tree.by.wild.builders/` (`scene-EBRAOO5M.js`):
//   1. Closed 3D Bough-Skirt & Foliage-Lobe Volumes (ZERO flat X-cards!):
//      - Conifer Spruces (`spruce`, `tallSpruce`, `sapling`, `farSpruce`):
//        watertight 3D drooping scalloped bough whorls + central core + spire.
//      - Four-Season Broadleaves (`beech`, `ginkgo`, `mapleOrange`, `farBeech`,
//        `farGold`): sculptural Pipe-Model trunk & forked limbs crowned with
//        overlapping closed 3D foliage-cloud lobes (thinning in Winter!).
//   2. `$c` Spatially Smoothed `formNormal` (`aMacroCrown.xyz`):
//      - 3D spatial-hash normal smoothing (`radius = 0.14..0.18 * bboxDiag`,
//        weight `1 - dist / r`) so entire bough tiers & foliage clouds shade
//        as unified volumetric washes (`uForm`).
//   3. `Id` Rough 2-Octave 3D Gradient Perlin Displacement (`ig = 0.5` flare):
//      - Welds seam vertices and displaces along smooth outward normals by
//        horizontally stretched 2-octave 3D Perlin noise, then recomputes crisp
//        post-displacement `normal` — giving ragged hand-painted silhouettes
//        from every 3D camera angle with zero billboard popping!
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

// ============================================================================
// Deterministic 3D Gradient Perlin Noise (`Id` vertex displacement engine)
// ============================================================================
const PERLIN_PERM = (() => {
  const p = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  const rng = localRng(918273645);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = base[i];
    base[i] = base[j];
    base[j] = tmp;
  }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  return p;
})();

function grad3(hash, x, y, z) {
  switch (hash & 15) {
    case 0:  return  x + y;
    case 1:  return -x + y;
    case 2:  return  x - y;
    case 3:  return -x - y;
    case 4:  return  x + z;
    case 5:  return -x + z;
    case 6:  return  x - z;
    case 7:  return -x - z;
    case 8:  return  y + z;
    case 9:  return -y + z;
    case 10: return  y - z;
    case 11: return -y - z;
    case 12: return  y + x;
    case 13: return -y + z;
    case 14: return  y - x;
    default: return -y - z;
  }
}

function perlin3(x, y, z) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const fz = z - Math.floor(z);
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const A  = PERLIN_PERM[X] + Y;
  const AA = PERLIN_PERM[A] + Z;
  const AB = PERLIN_PERM[A + 1] + Z;
  const B  = PERLIN_PERM[X + 1] + Y;
  const BA = PERLIN_PERM[B] + Z;
  const BB = PERLIN_PERM[B + 1] + Z;

  const lerp = (a, b, t) => a + t * (b - a);
  return lerp(
    lerp(
      lerp(grad3(PERLIN_PERM[AA], fx, fy, fz),     grad3(PERLIN_PERM[BA], fx - 1, fy, fz),     u),
      lerp(grad3(PERLIN_PERM[AB], fx, fy - 1, fz), grad3(PERLIN_PERM[BB], fx - 1, fy - 1, fz), u),
      v
    ),
    lerp(
      lerp(grad3(PERLIN_PERM[AA + 1], fx, fy, fz - 1),     grad3(PERLIN_PERM[BA + 1], fx - 1, fy, fz - 1),     u),
      lerp(grad3(PERLIN_PERM[AB + 1], fx, fy - 1, fz - 1), grad3(PERLIN_PERM[BB + 1], fx - 1, fy - 1, fz - 1), u),
      v
    ),
    w
  );
}

// ============================================================================
// Tree Layer Entry Point
// ============================================================================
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

  const SPECIES_CONFIG = {
    spruce: {
      meta: SPECIES_META.spruce,
      bark: spruceBark,
      variants: 2,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [1.0, 1.0, 1.0],
      warmShift: [0.05, 0.05, 0.07],
    },
    tallSpruce: {
      meta: SPECIES_META.tallSpruce,
      bark: spruceBark,
      variants: 2,
      detail: 'near',
      conifer: true,
      role: 'spruce',
      baseRgb: [0.97, 0.99, 1.02],
      warmShift: [0.05, 0.05, 0.08],
    },
    sapling: {
      meta: SPECIES_META.sapling,
      bark: spruceBark,
      variants: 2,
      detail: 'sapling',
      conifer: true,
      role: 'spruce',
      baseRgb: [1.02, 1.02, 1.0],
      warmShift: [0.05, 0.05, 0.05],
    },
    beech: {
      meta: SPECIES_META.beech,
      bark: beechBark,
      variants: 2,
      detail: 'near',
      conifer: false,
      role: 'beech',
      baseRgb: [1.0, 1.0, 0.98],
      warmShift: [0.08, 0.05, -0.04],
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: warmBark,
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

    const canopyAssets = makeCanopyVolumeMaterial(name, {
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
      const growFn = cfg.conifer ? growWildSpruceVariant : growWildBroadleafVariant;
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
    sprayMesh.receiveShadow = true;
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
      const lum = 0.95 + lJit * 0.12;
      col.setRGB(
        THREE.MathUtils.clamp((cfg.baseRgb[0] + hJit * cfg.warmShift[0]) * lum, 0.80, 1.14),
        THREE.MathUtils.clamp((cfg.baseRgb[1] + hJit * cfg.warmShift[1]) * lum, 0.80, 1.14),
        THREE.MathUtils.clamp((cfg.baseRgb[2] + hJit * cfg.warmShift[2]) * lum, 0.78, 1.14),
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
// WILD `$c` Spatial-Hash Form Normals + `Id` Rough 2-Octave Perlin Displacement
// ============================================================================
function finalizeWildCrownMesh(meshData, {
  crownBase,
  crownSpan,
  maxR,
  markScale = 0.34,
  dispAmp = 0.20,
  horizStretch = 0.48,
  smoothRadiusFrac = 0.14,
  rand,
}) {
  const { pos, idx, pivots, lodAttr, washAttr } = meshData;
  const vCount = pos.length / 3;

  // 1. Weld coincident vertices by spatial key (`1mm` grid) for crack-free
  //    smooth outward displacement normals (`Id` welded normal `v` in WILD!)
  const weldMap = new Map();
  const vertToGroup = new Int32Array(vCount);
  const groupPos = [];
  for (let i = 0; i < vCount; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let gid = weldMap.get(key);
    if (gid === undefined) {
      gid = groupPos.length / 3;
      weldMap.set(key, gid);
      groupPos.push(x, y, z);
    }
    vertToGroup[i] = gid;
  }

  const gCount = groupPos.length / 3;
  const groupNrm = new Float32Array(gCount * 3);

  // Accumulate area-weighted face normals onto welded groups
  for (let t = 0; t < idx.length; t += 3) {
    const ia = idx[t] * 3, ib = idx[t + 1] * 3, ic = idx[t + 2] * 3;
    const ax = pos[ia], ay = pos[ia + 1], az = pos[ia + 2];
    const abx = pos[ib] - ax, aby = pos[ib + 1] - ay, abz = pos[ib + 2] - az;
    const acx = pos[ic] - ax, acy = pos[ic + 1] - ay, acz = pos[ic + 2] - az;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const ga = vertToGroup[idx[t]] * 3;
    const gb = vertToGroup[idx[t + 1]] * 3;
    const gc = vertToGroup[idx[t + 2]] * 3;
    groupNrm[ga] += nx; groupNrm[ga + 1] += ny; groupNrm[ga + 2] += nz;
    groupNrm[gb] += nx; groupNrm[gb + 1] += ny; groupNrm[gb + 2] += nz;
    groupNrm[gc] += nx; groupNrm[gc + 1] += ny; groupNrm[gc + 2] += nz;
  }

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let g = 0; g < gCount; g++) {
    const o = g * 3;
    const x = groupPos[o], y = groupPos[o + 1], z = groupPos[o + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    const nl = Math.hypot(groupNrm[o], groupNrm[o + 1], groupNrm[o + 2]);
    if (nl > 1e-6) {
      groupNrm[o] /= nl; groupNrm[o + 1] /= nl; groupNrm[o + 2] /= nl;
    } else {
      groupNrm[o] = 0; groupNrm[o + 1] = 1; groupNrm[o + 2] = 0;
    }
  }

  // 2. `$c` Spatially Smoothed `formNormal`: 3D spatial hash over `smoothRadius`
  const bboxDiag = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) || 10.0;
  const smoothR = Math.max(0.45, bboxDiag * smoothRadiusFrac);
  const invSmoothR = 1.0 / smoothR;
  const cellMap = new Map();
  for (let g = 0; g < gCount; g++) {
    const o = g * 3;
    const cx = Math.floor(groupPos[o] * invSmoothR);
    const cy = Math.floor(groupPos[o + 1] * invSmoothR);
    const cz = Math.floor(groupPos[o + 2] * invSmoothR);
    const ck = `${cx},${cy},${cz}`;
    let bucket = cellMap.get(ck);
    if (!bucket) { bucket = []; cellMap.set(ck, bucket); }
    bucket.push(g);
  }

  const groupFormNrm = new Float32Array(gCount * 3);
  for (let g = 0; g < gCount; g++) {
    const o = g * 3;
    const px = groupPos[o], py = groupPos[o + 1], pz = groupPos[o + 2];
    const cx = Math.floor(px * invSmoothR);
    const cy = Math.floor(py * invSmoothR);
    const cz = Math.floor(pz * invSmoothR);
    let sx = 0, sy = 0, sz = 0;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const bucket = cellMap.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const nb = bucket[bi];
            const no = nb * 3;
            const dist = Math.hypot(groupPos[no] - px, groupPos[no + 1] - py, groupPos[no + 2] - pz);
            if (dist >= smoothR) continue;
            const w = 1.0 - dist * invSmoothR;
            sx += groupNrm[no] * w;
            sy += groupNrm[no + 1] * w;
            sz += groupNrm[no + 2] * w;
          }
        }
      }
    }
    // Blend subtle macro conical/spherical outward lift so deep hollows stay coherent
    const radLen = Math.hypot(px, pz) || 1e-3;
    sx += (px / radLen) * 0.22;
    sy += 0.16;
    sz += (pz / radLen) * 0.22;

    const fl = Math.hypot(sx, sy, sz) || 1.0;
    groupFormNrm[o] = sx / fl;
    groupFormNrm[o + 1] = sy / fl;
    groupFormNrm[o + 2] = sz / fl;
  }

  // 3. `Id` Rough Multi-Octave 3D Perlin Displacement (`ig = horizStretch`)
  const offX = (rand() - 0.5) * 40.0;
  const offY = (rand() - 0.5) * 40.0;
  const offZ = (rand() - 0.5) * 40.0;
  const invT = 1.0 / Math.max(markScale, 0.05);

  const groupDispPos = new Float32Array(gCount * 3);
  for (let g = 0; g < gCount; g++) {
    const o = g * 3;
    const px = groupPos[o], py = groupPos[o + 1], pz = groupPos[o + 2];
    const sx = px * invT * horizStretch + offX;
    const sy = py * invT + offY;
    const sz = pz * invT * horizStretch + offZ;

    const n1 = perlin3(sx, sy, sz);
    const n2 = perlin3(sx * 2.03 + 3.1, sy * 2.03 + 3.1, sz * 2.03 + 3.1);
    const n3 = perlin3(sx * 4.17 + 7.9, sy * 4.17 + 7.9, sz * 4.17 + 7.9);
    const d = (n1 + 0.48 * n2 + 0.22 * n3) * 1.55 * dispAmp;

    // Displace horizontally slightly more than vertically so boughs flare like brush sweeps!
    groupDispPos[o]     = px + groupNrm[o] * d * 1.22;
    groupDispPos[o + 1] = py + groupNrm[o + 1] * d * 0.80;
    groupDispPos[o + 2] = pz + groupNrm[o + 2] * d * 1.22;
  }

  const outPos = new Float32Array(vCount * 3);
  const macroCrown = new Float32Array(vCount * 4);
  const col = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);

  for (let i = 0; i < vCount; i++) {
    const gid = vertToGroup[i];
    const go = gid * 3;
    const vo = i * 3;
    const wo = i * 4;

    const dx = groupDispPos[go];
    const dy = groupDispPos[go + 1];
    const dz = groupDispPos[go + 2];
    outPos[vo] = dx;
    outPos[vo + 1] = dy;
    outPos[vo + 2] = dz;

    const hFrac = THREE.MathUtils.clamp((dy - crownBase) / Math.max(crownSpan, 0.5), 0, 1);
    macroCrown[wo]     = groupFormNrm[go];
    macroCrown[wo + 1] = groupFormNrm[go + 1];
    macroCrown[wo + 2] = groupFormNrm[go + 2];
    macroCrown[wo + 3] = hFrac;

    // Augment hollow sky occlusion with underside orientation (`groupNrm.y < 0`)
    const underside = THREE.MathUtils.clamp(-groupNrm[go + 1] * 0.55 + 0.18, 0, 0.65);
    washAttr[wo] = THREE.MathUtils.clamp(washAttr[wo] + underside, 0, 1);

    const shade = 1.0 - washAttr[wo] * 0.12;
    col[vo] = shade;
    col[vo + 1] = shade;
    col[vo + 2] = shade;

    uvs[i * 2]     = washAttr[wo + 2];
    uvs[i * 2 + 1] = washAttr[wo + 3];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSprayPivot', new THREE.Float32BufferAttribute(pivots, 3));
  geo.setAttribute('aSprayLod', new THREE.Float32BufferAttribute(lodAttr, 2));
  geo.setAttribute('aMacroCrown', new THREE.BufferAttribute(macroCrown, 4));
  geo.setAttribute('aCrownWash', new THREE.Float32BufferAttribute(washAttr, 4));
  geo.setIndex(idx);
  // Crisp post-displacement normals (`normal`) paired with smooth `aMacroCrown` (`formNormal`)!
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 2.2;
  return geo;
}

// Appends a closed 3D arched bough-skirt lobe (watertight root cap -> cambered
// horizontal bough paddle -> tapered brush-flick tip cap!)
function appendBoughLobe(meshData, {
  origin,
  dir,
  len,
  width,
  thick,
  droop = 0.22,
  hollowBase = 0.62,
  maxCrownR = 3.8,
  keepRank = 0.2,
  segsU = 4,
  segsRing = 6,
  strokeSeed = 0,
}) {
  const { pos, idx, pivots, lodAttr, washAttr } = meshData;
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = dir.clone().normalize();
  const right = new THREE.Vector3().crossVectors(up, fwd);
  if (right.lengthSq() < 1e-4) right.set(1, 0, 0);
  right.normalize();
  const orthoUp = new THREE.Vector3().crossVectors(fwd, right).normalize();

  // Cambered spruce-bough cross-section: rounded snow-catching top ridge, wide
  // horizontal side wings, and tucked hollow underside!
  const ringProfile = [];
  for (let k = 0; k < segsRing; k++) {
    const a = (k / segsRing) * Math.PI * 2;
    const rx = Math.cos(a);
    const rawY = Math.sin(a);
    const ry = rawY >= 0 ? Math.pow(rawY, 0.78) : -0.46 * Math.pow(-rawY, 0.85) + 0.14 * (1.0 - rx * rx);
    ringProfile.push([rx, ry]);
  }

  const pushVert = (vx, vy, vz, flutter, hollow, uCoord, vCoord) => {
    const id = pos.length / 3;
    pos.push(vx, vy, vz);
    pivots.push(origin.x, origin.y, origin.z);
    lodAttr.push(flutter, keepRank);
    const radFrac = THREE.MathUtils.clamp(Math.hypot(vx, vz) / Math.max(maxCrownR, 0.5), 0, 1.2);
    washAttr.push(hollow, radFrac, uCoord, vCoord);
    return id;
  };

  // Root cap vertex
  const rootVert = pushVert(origin.x, origin.y, origin.z, 0.05, Math.min(1, hollowBase + 0.22), strokeSeed, 0.0);

  const rings = [];
  for (let s = 1; s <= segsU; s++) {
    const u = s / (segsU + 1);
    // Lush paddle width peaking around u = 0.48, tapering gracefully toward tip
    const wEnv = Math.sin(Math.PI * Math.pow(u, 0.68)) * (1.08 - 0.18 * u);
    const tEnv = Math.sin(Math.PI * Math.pow(u, 0.55)) * (1.0 - 0.35 * u);
    const curW = width * Math.max(0.14, wEnv);
    const curT = thick * Math.max(0.14, tEnv);
    const sagY = -droop * len * u * u;

    const cx = origin.x + fwd.x * (len * u);
    const cy = origin.y + fwd.y * (len * u) + sagY;
    const cz = origin.z + fwd.z * (len * u);

    const hollowHere = THREE.MathUtils.lerp(hollowBase, 0.06, Math.pow(u, 0.75));
    const ringIds = [];
    for (let k = 0; k < segsRing; k++) {
      const [rx, ry] = ringProfile[k];
      const vx = cx + right.x * (rx * curW) + orthoUp.x * (ry * curT);
      const vy = cy + right.y * (rx * curW) + orthoUp.y * (ry * curT);
      const vz = cz + right.z * (rx * curW) + orthoUp.z * (ry * curT);
      const underExtra = ry < 0 ? 0.22 : 0.0;
      ringIds.push(pushVert(
        vx, vy, vz,
        u * u,
        THREE.MathUtils.clamp(hollowHere + underExtra, 0, 1),
        strokeSeed + u * 2.2,
        rx * 0.85
      ));
    }
    rings.push(ringIds);
  }

  // Tip cap vertex (slightly upturned snow-catching spruce flick at tip!)
  const tipSag = -droop * len * 0.88;
  const tipVert = pushVert(
    origin.x + fwd.x * len,
    origin.y + fwd.y * len + tipSag,
    origin.z + fwd.z * len,
    1.0,
    0.02,
    strokeSeed + 2.4,
    0.0
  );

  // Stitch root cap -> first ring
  const firstRing = rings[0];
  for (let k = 0; k < segsRing; k++) {
    const kn = (k + 1) % segsRing;
    idx.push(rootVert, firstRing[kn], firstRing[k]);
  }

  // Stitch intermediate rings
  for (let r = 0; r < rings.length - 1; r++) {
    const r0 = rings[r];
    const r1 = rings[r + 1];
    for (let k = 0; k < segsRing; k++) {
      const kn = (k + 1) % segsRing;
      idx.push(r0[k], r0[kn], r1[kn], r0[k], r1[kn], r1[k]);
    }
  }

  // Stitch last ring -> tip cap
  const lastRing = rings[rings.length - 1];
  for (let k = 0; k < segsRing; k++) {
    const kn = (k + 1) % segsRing;
    idx.push(lastRing[k], lastRing[kn], tipVert);
  }
}

// Appends a closed 3D subdivided icosahedral foliage cloud lobe (for broadleaves & spruce core)
function appendCloudEllipsoid(meshData, {
  center,
  pivot,
  radX,
  radY,
  radZ,
  yaw = 0,
  pitch = 0,
  hollowBase = 0.28,
  maxCrownR = 4.0,
  keepRank = 0.2,
  detail = 2,
  strokeSeed = 0,
}) {
  const { pos, idx, pivots, lodAttr, washAttr } = meshData;
  const raw = new THREE.IcosahedronGeometry(1.0, detail);
  raw.deleteAttribute('uv');
  const unit = mergeVertices(raw);
  const uPos = unit.attributes.position;
  const uIdx = unit.index.array;

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  const v = new THREE.Vector3();
  const baseVert = pos.length / 3;

  for (let i = 0; i < uPos.count; i++) {
    v.fromBufferAttribute(uPos, i);
    const localY = v.y;
    // Slight dome flattening underneath like painterly foliage pads
    const domeY = localY < 0 ? localY * 0.72 : localY * 0.96;
    v.set(v.x * radX, domeY * radY, v.z * radZ).applyQuaternion(q).add(center);

    const id = pos.length / 3;
    pos.push(v.x, v.y, v.z);
    pivots.push(pivot.x, pivot.y, pivot.z);
    const distFromPivot = v.distanceTo(pivot) / Math.max(radX * 1.6, 0.5);
    lodAttr.push(THREE.MathUtils.clamp(distFromPivot, 0.08, 1.0), keepRank);

    const radFrac = THREE.MathUtils.clamp(Math.hypot(v.x, v.z) / Math.max(maxCrownR, 0.5), 0, 1.2);
    const underHollow = THREE.MathUtils.clamp(hollowBase + (-localY * 0.28) + (1.0 - radFrac) * 0.24, 0.04, 0.96);
    washAttr.push(
      underHollow,
      radFrac,
      strokeSeed + (v.x * 0.65 + v.z * 0.45),
      v.y * 0.85
    );
    void id;
  }

  for (let t = 0; t < uIdx.length; t += 3) {
    idx.push(baseVert + uIdx[t], baseVert + uIdx[t + 1], baseVert + uIdx[t + 2]);
  }
  unit.dispose();
  raw.dispose();
}

// ============================================================================
// A. Authentic WILD 3D Tiered Bough-Clump Spruce (`tree.glb` + `$c` + `Id`)
// ============================================================================
function growWildSpruceVariant(meta, { seed, detail = 'near' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';

  // 1. Slender central trunk
  const nodes = [];
  const addNode = (parent, p, radius) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: p.clone(), order: 0, isBole: true, children: [], radius });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  const trunkSteps = isFar ? 4 : 6;
  const wobbleAng = rand() * Math.PI * 2;
  let prev = addNode(-1, new THREE.Vector3(0, -0.18, 0), meta.trunkR * 1.22);
  for (let s = 1; s <= trunkSteps; s++) {
    const t = s / trunkSteps;
    const y = (H * 0.88) * t;
    const r = meta.trunkR * Math.pow(1 - t * 0.90, 0.85);
    const sway = Math.sin(t * Math.PI) * 0.12;
    prev = addNode(prev, new THREE.Vector3(Math.cos(wobbleAng) * sway, y, Math.sin(wobbleAng) * sway), Math.max(0.02, r));
  }
  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);

  // 2. Closed 3D Bough-Skirt Crown Mesh
  const meshData = { pos: [], idx: [], pivots: [], lodAttr: [], washAttr: [] };

  // Central inner shadow-core cushions along trunk so sky never punches awkward
  // Swiss-cheese pinholes through the trunk axis while preserving deep tier crevices!
  const coreCount = isFar ? 4 : 6;
  for (let ci = 0; ci < coreCount; ci++) {
    const cf = (ci + 0.5) / coreCount;
    const cy = crownBase + crownSpan * (0.08 + 0.78 * cf);
    const coreR = R * Math.pow(1.0 - cf * 0.85, 0.85) * 0.44;
    const cPos = new THREE.Vector3((rand() - 0.5) * 0.14, cy, (rand() - 0.5) * 0.14);
    appendCloudEllipsoid(meshData, {
      center: cPos,
      pivot: new THREE.Vector3(0, cy, 0),
      radX: Math.max(0.28, coreR),
      radY: crownSpan / coreCount * 0.72,
      radZ: Math.max(0.28, coreR),
      yaw: rand() * Math.PI * 2,
      hollowBase: 0.74, // rich `#3d5ea4` deep interior shadow!
      maxCrownR: R,
      keepRank: 0.05,
      detail: 1,
      strokeSeed: ci * 1.7,
    });
  }

  // Tiered horizontal drooping bough skirts (`13` tiers near, `8` far)
  const nTiers = isFar ? 8 : isSapling ? 10 : 13;
  for (let ti = 0; ti < nTiers; ti++) {
    const tFrac = ti / (nTiers - 1);
    const tierY = crownBase + crownSpan * (0.03 + 0.83 * Math.pow(tFrac, 0.96));
    const tierAsym = 0.88 + 0.24 * rand();
    const tierR = R * Math.pow(1.0 - tFrac * 0.85, 0.80) * tierAsym;

    const whorlCount = isFar
      ? Math.max(4, Math.round(6 - tFrac * 3))
      : isSapling
        ? Math.max(4, Math.round(7 - tFrac * 3))
        : Math.max(5, Math.round(8 - tFrac * 4));

    const tierTwist = ti * 1.24 + rand() * 0.55;

    for (let k = 0; k < whorlCount; k++) {
      const az = tierTwist + (k / whorlCount) * Math.PI * 2 + (rand() - 0.5) * 0.30;
      const ca = Math.cos(az), sa = Math.sin(az);
      const reachJit = 0.78 + rand() * 0.44;
      const boughLen = Math.max(isSapling ? 0.65 : 0.90, tierR * reachJit);

      const pitch = THREE.MathUtils.lerp(-0.16, 0.28, Math.pow(tFrac, 1.2)) + (rand() - 0.5) * 0.10;
      const bDir = new THREE.Vector3(ca, pitch, sa).normalize();
      const startR = Math.min(0.22, boughLen * 0.14);
      const origin = new THREE.Vector3(ca * startR, tierY, sa * startR);

      appendBoughLobe(meshData, {
        origin,
        dir: bDir,
        len: boughLen,
        width: boughLen * (0.36 + 0.10 * (1.0 - tFrac)),
        thick: Math.max(0.20, boughLen * 0.20),
        droop: THREE.MathUtils.lerp(0.24, 0.06, tFrac),
        hollowBase: 0.64 - 0.18 * tFrac,
        maxCrownR: R,
        keepRank: isFar ? rand() * 0.30 : rand() * 0.62,
        segsU: 2,
        segsRing: 5,
        strokeSeed: ti * 3.1 + k * 0.9,
      });

      // Secondary side-forking bough finger on lower & mid skirts for authentic
      // ragged scalloped silhouettes (`@madebywild` horizontal bough shelves!)
      if (!isFar && !isSapling && tFrac < 0.68 && k % 2 === 0) {
        const sideSign = rand() < 0.5 ? -1 : 1;
        const subAz = az + sideSign * (0.28 + rand() * 0.14);
        const sc = Math.cos(subAz), ss = Math.sin(subAz);
        const subOrigin = new THREE.Vector3(
          ca * (boughLen * 0.34),
          tierY - boughLen * 0.06,
          sa * (boughLen * 0.34)
        );
        appendBoughLobe(meshData, {
          origin: subOrigin,
          dir: new THREE.Vector3(sc, pitch - 0.05, ss).normalize(),
          len: boughLen * 0.66,
          width: boughLen * 0.26,
          thick: Math.max(0.16, boughLen * 0.15),
          droop: 0.18,
          hollowBase: 0.44,
          maxCrownR: R,
          keepRank: 0.45 + rand() * 0.45,
          segsU: 2,
          segsRing: 5,
          strokeSeed: ti * 3.1 + k * 0.9 + 5.0,
        });
      }
    }
  }

  // Pointed hand-sculpted spire leader shoots at crown apex
  const spireBaseY = crownBase + crownSpan * 0.83;
  const spireSpan = H - spireBaseY;
  const nSpire = isFar ? 4 : 7;
  for (let s = 0; s < nSpire; s++) {
    const sf = s / Math.max(1, nSpire - 1);
    const az = s * 2.39996 + rand() * 0.35;
    const tiltOut = (1.0 - sf) * 0.42 + 0.06;
    const sDir = new THREE.Vector3(Math.cos(az) * tiltOut, 0.94, Math.sin(az) * tiltOut).normalize();
    const sOrigin = new THREE.Vector3(0, spireBaseY + spireSpan * sf * 0.56, 0);
    const sLen = Math.max(0.55, spireSpan * (0.62 - 0.30 * sf));
    appendBoughLobe(meshData, {
      origin: sOrigin,
      dir: sDir,
      len: sLen,
      width: sLen * 0.26,
      thick: sLen * 0.22,
      droop: 0.02,
      hollowBase: 0.22,
      maxCrownR: R,
      keepRank: 0.10,
      segsU: 2,
      segsRing: 5,
      strokeSeed: 40.0 + s * 1.3,
    });
  }

  const sprayGeo = finalizeWildCrownMesh(meshData, {
    crownBase,
    crownSpan,
    maxR: R,
    markScale: isSapling ? 0.22 : 0.34,
    dispAmp: isSapling ? 0.13 : isFar ? 0.24 : 0.21,
    horizStretch: 0.46, // horizontal brush-sweep flare just like WILD's `ig = 0.5`!
    smoothRadiusFrac: 0.14,
    rand,
  });

  return { woodGeo, sprayGeo };
}

// ============================================================================
// B. Four-Season 3D Foliage-Cloud Broadleaf (`beech`, `ginkgo`, `mapleOrange`)
//    Sculptural Pipe-Model branches + closed Perlin-displaced 3D cloud lobes!
// ============================================================================
// B. Four-Season 3D Foliage-Cloud Broadleaf (`beech`, `ginkgo`, `mapleOrange`)
//    Organic multi-order curved branches + coalescing multi-scale foliage masses!
// ============================================================================
function growWildBroadleafVariant(meta, { seed, detail = 'near', habit = 'spreading' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isUpright = habit === 'upright';

  const nodes = [];
  const addNode = (parent, p, order, isBole = false) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: p.clone(), order, isBole, children: [], area: 0, radius: 0.018 });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  // 1. Sinuous trunk (`bole`) that rises & forks naturally into upper crown leaders
  const forkHeight = crownBase + crownSpan * (isUpright ? 0.34 : 0.24);
  const boleSteps = isFar ? 4 : 6;
  const sweepDir = rand() * Math.PI * 2;
  const sweepAmp = 0.16 + rand() * 0.24;
  let prevId = addNode(-1, new THREE.Vector3(0, -0.18, 0), 0, true);

  for (let s = 1; s <= boleSteps; s++) {
    const t = s / boleSteps;
    const bend = Math.sin(t * Math.PI * 0.90) * sweepAmp;
    const wobble = (rand() - 0.5) * 0.08 * t;
    prevId = addNode(
      prevId,
      new THREE.Vector3(
        Math.cos(sweepDir) * bend + wobble,
        forkHeight * t,
        Math.sin(sweepDir) * bend + wobble
      ),
      0,
      true
    );
  }
  const mainForkId = prevId;

  // Continue into 2-3 crooked ascending crown leaders so the upper canopy is
  // structurally supported (no floating top disc on a straight pole!)
  const leaderCount = isFar ? 2 : 3;
  const leaderTopIds = [];
  const baseAz = rand() * Math.PI * 2;
  for (let li = 0; li < leaderCount; li++) {
    const laz = baseAz + (li / leaderCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const spread = (isUpright ? 0.24 : 0.38) * (0.7 + rand() * 0.5);
    const lDir = new THREE.Vector3(Math.cos(laz) * spread, 0.92, Math.sin(laz) * spread).normalize();
    const leaderLen = crownSpan * (isUpright ? 0.62 : 0.52) * (0.85 + rand() * 0.25);
    const segs = isFar ? 2 : 3;
    let curId = mainForkId;
    let curDir = lDir.clone();
    for (let s = 1; s <= segs; s++) {
      const pPos = nodes[curId].pos;
      curDir.x += (rand() - 0.5) * 0.22;
      curDir.z += (rand() - 0.5) * 0.22;
      curDir.y += 0.08;
      curDir.normalize();
      const nextPos = pPos.clone().addScaledVector(curDir, leaderLen / segs);
      curId = addNode(curId, nextPos, 1, s === 1);
    }
    leaderTopIds.push({ id: curId, az: laz });
  }

  const cloudCenters = [];
  const sprayLobes = [];

  // Helper to grow an organic multi-segment curved limb with secondary boughs & twigs
  const growCurvedLimb = (attachId, az, elev, reach, orderBase) => {
    const segs = isFar ? 2 : 3;
    let curId = attachId;
    const horiz = Math.sqrt(Math.max(0.10, 1 - elev * elev));
    const curDir = new THREE.Vector3(Math.cos(az) * horiz, elev, Math.sin(az) * horiz).normalize();
    let midAttachId = attachId;

    for (let s = 1; s <= segs; s++) {
      const frac = s / segs;
      // Gentle upward/outward arch + organic gnarl
      curDir.x += (rand() - 0.5) * 0.18;
      curDir.z += (rand() - 0.5) * 0.18;
      curDir.y += (isUpright ? 0.10 : 0.04) * (1.0 - frac * 0.5);
      curDir.normalize();

      const segLen = (reach / segs) * (0.9 + rand() * 0.2);
      const nextP = nodes[curId].pos.clone().addScaledVector(curDir, segLen);
      curId = addNode(curId, nextP, orderBase, false);
      if (s === 1 || (segs === 3 && s === 2)) midAttachId = curId;
    }

    // Mid-bough foliage cushion so crown has continuous overlapping volume
    const midP = nodes[midAttachId].pos;
    cloudCenters.push({
      center: midP.clone().add(new THREE.Vector3(0, R * 0.05, 0)),
      pivot: midP.clone(),
      radX: R * (0.28 + rand() * 0.10),
      radY: R * (isUpright ? 0.24 : 0.20),
      keepRank: 0.14 + rand() * 0.18,
      detail: isFar ? 1 : 2,
    });

    // Asymmetric secondary boughs forking from mid & outer primary limb
    const nSub = isFar ? 2 : 3;
    for (let bi = 0; bi < nSub; bi++) {
      const branchFrom = bi === 0 ? midAttachId : curId;
      const sideSign = bi % 2 === 0 ? 1 : -1;
      const subAz = az + sideSign * (0.38 + rand() * 0.35) + (rand() - 0.5) * 0.20;
      const subElev = THREE.MathUtils.clamp(elev + (bi === 2 ? 0.18 : -0.04) + (rand() - 0.5) * 0.18, 0.06, 0.85);
      const subH = Math.sqrt(Math.max(0.08, 1 - subElev * subElev));
      const subDir = new THREE.Vector3(Math.cos(subAz) * subH, subElev, Math.sin(subAz) * subH).normalize();
      const subReach = reach * (0.44 + rand() * 0.18);

      const subMidP = nodes[branchFrom].pos.clone().addScaledVector(subDir, subReach * 0.52);
      const subMidId = addNode(branchFrom, subMidP, orderBase + 1, false);
      const twigDir = subDir.clone().add(new THREE.Vector3((rand() - 0.5) * 0.28, 0.12, (rand() - 0.5) * 0.28)).normalize();
      const subEndP = subMidP.clone().addScaledVector(twigDir, subReach * 0.50);
      addNode(subMidId, subEndP, orderBase + 2, false);

      // Fine tertiary twig for winter silhouette & outer crown structure
      if (!isFar && rand() < 0.75) {
        const twAz = subAz - sideSign * (0.45 + rand() * 0.3);
        const twDir = new THREE.Vector3(Math.cos(twAz) * 0.8, subElev + 0.22, Math.sin(twAz) * 0.8).normalize();
        addNode(subMidId, subMidP.clone().addScaledVector(twDir, subReach * 0.42), orderBase + 2, false);
      }

      // Smaller, irregular bough-end foliage cluster (avoids puffy clay pillows)
      cloudCenters.push({
        center: subEndP.clone().add(new THREE.Vector3(0, R * 0.03, 0)),
        pivot: subMidP.clone(),
        radX: R * (0.25 + rand() * 0.10),
        radY: R * (isUpright ? 0.22 : 0.18) * (0.88 + rand() * 0.24),
        keepRank: 0.34 + rand() * 0.34,
        detail: isFar ? 1 : 2,
      });

      // Fanned, scalloped leaf-spray lobes extending from the twig for ragged, feathery edges
      const nSprays = isFar ? 1 : 2;
      for (let spi = 0; spi < nSprays; spi++) {
        const spAz = subAz + (spi === 0 ? -0.34 : 0.38) + (rand() - 0.5) * 0.22;
        const spElev = THREE.MathUtils.clamp(subElev + (spi === 0 ? 0.12 : -0.06), -0.1, 0.88);
        const spH = Math.sqrt(Math.max(0.08, 1 - spElev * spElev));
        const spDir = new THREE.Vector3(Math.cos(spAz) * spH, spElev, Math.sin(spAz) * spH).normalize();
        sprayLobes.push({
          origin: spi === 0 ? subMidP.clone() : subEndP.clone().addScaledVector(twigDir, -0.18),
          dir: spDir,
          len: R * (0.42 + rand() * 0.18),
          width: R * (0.24 + rand() * 0.09),
          thick: R * (0.16 + rand() * 0.06),
          droop: isUpright ? 0.02 : 0.09,
          hollowBase: 0.22,
          keepRank: 0.56 + rand() * 0.38,
        });
      }
    }
  };

  // 2. Primary spreading limbs at staggered heights along upper bole & leaders
  const nLimbs = isFar ? 5 : 7;
  for (let k = 0; k < nLimbs; k++) {
    const frac = k / Math.max(1, nLimbs - 1);
    const az = k * 2.39996 + (rand() - 0.5) * 0.38;
    const attachY = crownBase + crownSpan * (0.04 + 0.42 * frac);

    let attachId = mainForkId;
    let bestScore = Infinity;
    for (let i = 1; i < nodes.length; i++) {
      if (nodes[i].order > 1) continue;
      const dy = Math.abs(nodes[i].pos.y - attachY);
      if (dy < bestScore) { bestScore = dy; attachId = i; }
    }

    const elev = isUpright ? 0.44 + 0.34 * frac : 0.18 + 0.42 * frac;
    const reach = R * (0.64 + 0.24 * Math.sin(Math.PI * (0.18 + 0.72 * frac)));
    growCurvedLimb(attachId, az, elev, reach, 1);
  }

  // 3. Upper crown-leader foliage masses so the dome/apex is lush and continuous
  for (let li = 0; li < leaderTopIds.length; li++) {
    const lTop = leaderTopIds[li];
    const topPos = nodes[lTop.id].pos;
    // Terminal twigs on leader
    for (let s = 0; s < 2; s++) {
      const tAz = lTop.az + (s === 0 ? -0.5 : 0.5) + (rand() - 0.5) * 0.3;
      const tDir = new THREE.Vector3(Math.cos(tAz) * 0.55, 0.82, Math.sin(tAz) * 0.55).normalize();
      const twEnd = topPos.clone().addScaledVector(tDir, R * 0.34);
      addNode(lTop.id, twEnd, 2, false);
    }
    cloudCenters.push({
      center: topPos.clone().add(new THREE.Vector3(0, R * 0.06, 0)),
      pivot: topPos.clone().add(new THREE.Vector3(0, -0.25, 0)),
      radX: R * (0.44 + rand() * 0.12),
      radY: R * (isUpright ? 0.40 : 0.34),
      keepRank: 0.12 + rand() * 0.20,
      detail: isFar ? 1 : 2,
    });
  }

  // 4. Inner warm shadow-core cushions uniting the center of the crown
  cloudCenters.push({
    center: new THREE.Vector3(0, crownBase + crownSpan * 0.48, 0),
    pivot: new THREE.Vector3(0, crownBase + crownSpan * 0.42, 0),
    radX: R * 0.52,
    radY: R * 0.38,
    keepRank: 0.06,
    innerCore: true,
    detail: isFar ? 1 : 2,
  });

  // Pipe-model taper with fine twig tips
  const TIP_AREA = 0.016 * 0.016;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i];
    if (!nd.children.length) nd.area = TIP_AREA;
    else {
      let s = 0;
      for (const cid of nd.children) s += nodes[cid].area;
      nd.area = s * 1.08;
    }
  }
  const rScale = meta.trunkR / Math.max(Math.sqrt(nodes[0].area), 0.03);
  for (let i = 0; i < nodes.length; i++) {
    let r = Math.sqrt(nodes[i].area) * rScale;
    if (nodes[i].pos.y < 0.9) {
      const ft = Math.max(0, 1 - Math.max(0, nodes[i].pos.y) / 0.9);
      r *= 1 + ft * ft * 0.48;
    }
    nodes[i].radius = Math.max(0.016, r);
  }
  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);

  const meshData = { pos: [], idx: [], pivots: [], lodAttr: [], washAttr: [] };
  for (let ci = 0; ci < cloudCenters.length; ci++) {
    const cl = cloudCenters[ci];
    appendCloudEllipsoid(meshData, {
      center: cl.center,
      pivot: cl.pivot,
      radX: cl.radX,
      radY: cl.radY,
      radZ: cl.radX * (0.86 + rand() * 0.28),
      yaw: rand() * Math.PI * 2,
      pitch: (rand() - 0.5) * 0.34,
      hollowBase: cl.innerCore ? 0.70 : 0.24,
      maxCrownR: R,
      keepRank: cl.keepRank,
      detail: cl.detail,
      strokeSeed: ci * 2.3,
    });
  }
  for (let si = 0; si < sprayLobes.length; si++) {
    const sp = sprayLobes[si];
    appendBoughLobe(meshData, {
      origin: sp.origin,
      dir: sp.dir,
      len: sp.len,
      width: sp.width,
      thick: sp.thick,
      droop: sp.droop,
      hollowBase: sp.hollowBase,
      maxCrownR: R,
      keepRank: sp.keepRank,
      segsU: 2,
      segsRing: 5,
      strokeSeed: 30.0 + si * 1.7,
    });
  }

  const sprayGeo = finalizeWildCrownMesh(meshData, {
    crownBase,
    crownSpan,
    maxR: R,
    markScale: 0.24,
    dispAmp: isFar ? 0.34 : 0.33,
    horizStretch: 0.52,
    smoothRadiusFrac: 0.13,
    rand,
  });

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
    return `${prevKey ? prevKey.call(this) : ''}-wildwood-${keyTag}`;
  };
  return mat;
}

function applyCanopyVolumeShader(material, keyTag, { isDepth = false, conifer = true, seasonUniform } = {}) {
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

         ${isDepth ? 'float camDist = 32.0;' : 'float camDist = length(worldBase - cameraPosition);'}
         float farLod = smoothstep(70.0, 165.0, camDist);

         float morphScale = 1.0;
         if (keepRank > 0.62) {
           float drop = (keepRank - 0.62) * 0.90;
           morphScale = 1.0 - smoothstep(drop, drop + 0.55, farLod);
         } else {
           morphScale = mix(1.0, 1.12, farLod);
         }
         ${!conifer ? `
         // Deciduous winter leaf-drop: shed canopy lobes cleanly to reveal the
         // multi-order snow-dusted branch & twig skeleton (no floating saucers)
         float winShed = smoothstep(0.08, 0.88, uTreeSeason.w);
         morphScale *= (1.0 - winShed);
         ` : ''}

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
           float brushBreathe = sin(uTime * 2.1 + dot(aSprayPivot, vec3(1.9, 1.5, 2.1)))
                              * 0.028 * gust * tipFlutter / instScale;

           transformed.x += boughSway + brushBreathe;
           transformed.z += boughSway * 0.65 - brushBreathe * 0.5;
           transformed.y += brushBreathe * 0.30;
         }
       }`
    );
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-wildvol-${keyTag}-${isDepth ? 'd' : 'c'}`;
  };
  return material;
}

function makeCanopyVolumeMaterial(keyTag, { conifer = true, role = 'spruce', seasonUniform } = {}) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  keepAuthoredNormals(mat);
  applyCanopyVolumeShader(mat, keyTag, { isDepth: false, conifer, seasonUniform });
  mat.userData.canopy = true;
  mat.userData.speciesRole = role;

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
  });
  applyCanopyVolumeShader(depthMat, keyTag, { isDepth: true, conifer, seasonUniform });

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
    const n = perlin3(v.x * 2.6 + 4.1, v.y * 3.1 - 1.7, v.z * 2.6 + 8.3);
    const f = 1 + n * 0.36;
    pos.setXYZ(i, v.x * f, v.y * f * 0.82, v.z * f);
    uvs[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = v.y / 1.1 + 0.5;
  }
  pos.needsUpdate = true;
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
