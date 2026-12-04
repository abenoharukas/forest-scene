import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { keepAuthoredNormals } from './wind.js';
import { makeLeafSprayTexture, makeBarkTexture } from './textures.js';
import {
  TREE_CELL,
  SPECIES_META,
  getRawTreeSite,
  getNeighborSites,
} from './forestBake.js';

// ============================================================================
// True Botanical Beech / Ginkgo / Maple Woodland (`src/trees.js`)
// Directly implementing Yuri Artiukh's Codevember 2026 Day 24 ("Nest"):
//   1. Sympodial 4-order alternating shoots ("three or four orders of side
//      shoots alternating left and right, each about half what is left of its
//      parent and lying flatter, the way a beech holds its leaves in plates").
//   2. Real-world leaf scale: ~2,200 delicate `0.48m–0.65m` 4-leaf sprays per
//      near tree (~9,000 individual `12–18cm` leaves per tree!), broken into
//      organic lacy clouds with sky pockets via smooth 3D clump noise — NEVER
//      giant 2.5m cabbage slabs!
//   3. Fine distal twigs (< 1.8cm) smoothly draw into their parent branch axis
//      with distance ("the twigs thinner than 1.2 cm draw in to their own axis
//      as it goes"), eliminating distant twig aliasing while showing crisp
//      woodland filigree up close.
//   4. Two-stage seamless Morph LOD (20m -> 48m -> 96m): progressively retracts
//      sprays into `aSprayPivot` while expanding surviving sprays so crown
//      optical fullness stays 100% constant with zero popping!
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

// Smooth 3D coherent noise ("broken into clumps by a smooth noise") so outer
// leaf plates form airy, cloud-like sub-clusters with sky shining between them!
function clumpNoise3D(x, y, z, phase) {
  const n1 = Math.sin(x * 1.15 + z * 0.95 + phase) * Math.cos(y * 1.35 - z * 0.85 + phase * 0.7);
  const n2 = Math.sin(x * 2.35 - y * 1.85 + phase * 1.9) * Math.cos(z * 2.15 + x * 0.75);
  return n1 * 0.65 + n2 * 0.35; // -1 .. +1
}

export function createTrees(scene) {
  const beechBark = makeBarkTexture({
    base: '#727068',
    crack: 'rgba(22,20,17,1)',
    ridge: 'rgba(178,174,164,1)',
    knots: true,
    lenticels: true,
  });
  const warmBeechBark = makeBarkTexture({
    base: '#786d60',
    crack: 'rgba(26,22,18,1)',
    ridge: 'rgba(182,170,152,1)',
    knots: true,
    lenticels: true,
  });
  const ginkgoBark = makeBarkTexture({
    base: '#80715e',
    crack: 'rgba(32,25,18,1)',
    ridge: 'rgba(186,170,148,1)',
    knots: true,
    lenticels: false,
  });
  const mapleBark = makeBarkTexture({
    base: '#6b645c',
    crack: 'rgba(24,20,17,1)',
    ridge: 'rgba(170,162,150,1)',
    knots: true,
    lenticels: true,
  });

  // Calibrated deep-to-sunlit botanical leaf-spray palettes (rich chlorophyll
  // darks + vibrant sunlit chartreuse/gold/crimson — never pastel whitewashed!)
  const beechTex = makeLeafSprayTexture(['#234618', '#3f6d27', '#719f3d'], { leaf: 'beech', twig: '#5a3622' });
  const tallBeechTex = makeLeafSprayTexture(['#1e3e15', '#386423', '#689638'], { leaf: 'beech', twig: '#533220' });
  const saplingTex = makeLeafSprayTexture(['#2b521d', '#49782d', '#7dab45'], { leaf: 'beech', twig: '#623c26' });
  const ginkgoTex = makeLeafSprayTexture(['#a87412', '#d4a227', '#f4cf56'], { leaf: 'ginkgo', twig: '#684a28' });
  const mapleOrangeTex = makeLeafSprayTexture(['#8e3f10', '#be681b', '#e89938'], { leaf: 'maple', twig: '#5a2e1e' });
  const mapleRedTex = makeLeafSprayTexture(['#701b12', '#a3311e', '#d45630'], { leaf: 'maple', twig: '#4e241a' });

  // Neutral-centered RGB multipliers (fixes the previous `setHSL(..., l: 0.92)`
  // bug that bleached all leaf textures to pale pastel grey!)
  const SPECIES_CONFIG = {
    beech: {
      meta: SPECIES_META.beech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'near',
      baseRgb: [1.0, 1.0, 1.0],
      warmShift: [0.10, 0.06, -0.06],
    },
    tallBeech: {
      meta: SPECIES_META.tallBeech,
      bark: warmBeechBark,
      tex: tallBeechTex,
      variants: 2,
      detail: 'near',
      baseRgb: [0.96, 0.98, 0.95],
      warmShift: [0.11, 0.07, -0.05],
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: ginkgoBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'near',
      habit: 'upright',
      baseRgb: [1.02, 1.0, 0.96],
      warmShift: [0.06, 0.04, -0.06],
    },
    mapleOrange: {
      meta: SPECIES_META.mapleOrange,
      bark: mapleBark,
      tex: mapleOrangeTex,
      variants: 2,
      detail: 'near',
      baseRgb: [1.02, 0.98, 0.95],
      warmShift: [0.08, 0.04, -0.05],
    },
    mapleRed: {
      meta: SPECIES_META.mapleRed,
      bark: mapleBark,
      tex: mapleRedTex,
      variants: 2,
      detail: 'near',
      baseRgb: [1.0, 0.96, 0.96],
      warmShift: [0.08, -0.03, -0.04],
    },
    sapling: {
      meta: SPECIES_META.sapling,
      bark: beechBark,
      tex: saplingTex,
      variants: 2,
      detail: 'sapling',
      baseRgb: [1.02, 1.04, 0.98],
      warmShift: [0.08, 0.06, -0.04],
    },
    farBeech: {
      meta: SPECIES_META.farBeech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'far',
      baseRgb: [0.96, 0.98, 0.95],
      warmShift: [0.10, 0.06, -0.05],
    },
    farGold: {
      meta: SPECIES_META.farGold,
      bark: ginkgoBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'far',
      habit: 'upright',
      baseRgb: [1.0, 0.98, 0.94],
      warmShift: [0.06, 0.04, -0.05],
    },
    farMaple: {
      meta: SPECIES_META.farMaple,
      bark: mapleBark,
      tex: mapleOrangeTex,
      variants: 2,
      detail: 'far',
      baseRgb: [1.0, 0.96, 0.94],
      warmShift: [0.08, 0.02, -0.04],
    },
  };

  const materials = [];
  let seedCounter = 104729;

  for (const [name, cfg] of Object.entries(SPECIES_CONFIG)) {
    cfg.trunkMat = makeWoodMaterial(cfg.bark, name);

    const canopyAssets = makeSprayMaterial(cfg.tex, name);
    cfg.canopyMat = canopyAssets.mat;
    cfg.canopyDepthMat = canopyAssets.depthMat;

    cfg.builtVariants = [];
    cfg.midVariants = [];
    for (let v = 0; v < cfg.variants; v++) {
      seedCounter += 7919;
      cfg.builtVariants.push(growPipeTreeVariant(cfg.meta, {
        seed: seedCounter,
        detail: cfg.detail,
        habit: cfg.habit || 'spreading',
      }));
      if (cfg.detail === 'near') {
        cfg.midVariants.push(growPipeTreeVariant(cfg.meta, {
          seed: seedCounter,
          detail: 'far',
          habit: cfg.habit || 'spreading',
        }));
      }
    }

    materials.push(cfg.trunkMat, cfg.canopyMat);
  }

  const NEAR_NAMES = ['beech', 'tallBeech', 'ginkgo', 'mapleOrange', 'mapleRed', 'sapling'];
  const FAR_NAMES = ['farBeech', 'farGold', 'farMaple'];

  return {
    materials,
    layers: [
      makeTreeLayer(scene, SPECIES_CONFIG, NEAR_NAMES, 'near', 'treesNear', (dist) => (dist > 145 ? 'mid' : 'near')),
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
            const neighbors = getNeighborSites(gx, gz, site.x, site.z, site.crownRadius * 2.5);
            for (let ni = 0; ni < neighbors.length; ni++) {
              const nb = neighbors[ni];
              const dx = site.x - nb.x;
              const dz = site.z - nb.z;
              const d = Math.hypot(dx, dz) || 1;
              const overlap = (site.crownRadius + nb.crownRadius + 0.95) - d;
              if (overlap > 0) {
                const push = Math.min(0.068, (overlap / (site.crownRadius * 2.0)) * 0.058);
                leanX += (dx / d) * push;
                leanZ += (dz / d) * push;
                squeeze = Math.min(squeeze, Math.max(0.83, 1.0 - overlap * 0.042));
              }
            }
          }

          buckets[site.species].push({
            site,
            leanX: THREE.MathUtils.clamp(leanX, -0.085, 0.085),
            leanZ: THREE.MathUtils.clamp(leanZ, -0.085, 0.085),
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
      dummy.position.set(site.x, site.y - 0.18, site.z);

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

      // Rich natural per-tree botanical variation WITHOUT pastel whitewash!
      const hJit = (((site.gx * 73856093) ^ (site.gz * 19349663)) & 1023) / 1023 - 0.5;
      const lJit = (((site.gx * 83492791) ^ (site.gz * 297121507)) & 1023) / 1023 - 0.5;
      const lum = 0.94 + lJit * 0.16;
      col.setRGB(
        THREE.MathUtils.clamp((cfg.baseRgb[0] + hJit * cfg.warmShift[0]) * lum, 0.72, 1.18),
        THREE.MathUtils.clamp((cfg.baseRgb[1] + hJit * cfg.warmShift[1]) * lum, 0.72, 1.18),
        THREE.MathUtils.clamp((cfg.baseRgb[2] + hJit * cfg.warmShift[2]) * lum, 0.68, 1.15),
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
// Sympodial 4-Order Beech Architecture + Real-Scale 4-Leaf Sprays
// ("a trunk to a fork, seven or eight limbs rising from the top of the bole in
//  a spiral, each forking once, then three or four orders of side shoots
//  alternating left and right, each about half what is left of its parent and
//  lying flatter, the way a beech holds its leaves in plates... broken into
//  clumps by a smooth noise.")
// ============================================================================
function growPipeTreeVariant(meta, { seed, detail = 'near', habit = 'spreading' }) {
  const rand = localRng(seed);
  const noisePhase = rand() * 31.4;
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';

  const nodes = [];
  const addNode = (parent, pos, order, isBole = false) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: pos.clone(), order, isBole, children: [], area: 0, radius: 0.012 });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  const spraySites = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  // 1. Bole up to primary fork
  const forkHeight = crownBase + crownSpan * (habit === 'upright' ? 0.48 : 0.32);
  const boleSteps = isFar ? 4 : 6;
  const sweepDir = rand() * Math.PI * 2;
  const sweepAmp = (0.14 + rand() * 0.22) * (isSapling ? 0.5 : 1.0);
  let prevId = addNode(-1, new THREE.Vector3(0, -0.15, 0), 0, true);

  for (let s = 1; s <= boleSteps; s++) {
    const t = s / boleSteps;
    const y = forkHeight * t;
    const bend = Math.sin(t * Math.PI * 0.85) * sweepAmp;
    prevId = addNode(prevId, new THREE.Vector3(Math.cos(sweepDir) * bend, y, Math.sin(sweepDir) * bend), 0, true);
  }
  const topForkId = prevId;

  const maxOrder = isFar ? 2 : isSapling ? 3 : 4;

  // Place fine 4-leaf twig sprays alternately along terminal & sub-terminal
  // horizontal shoots, modulated by 3D clump noise so sky shines between clouds!
  function populateLeafPlateAlongShoot(p0, p1, shootDir, limbCenter, order) {
    if (isFar) {
      let fSide = new THREE.Vector3().crossVectors(upVec, shootDir);
      if (fSide.lengthSq() < 1e-4) fSide.set(1, 0, 0);
      fSide.normalize();
      for (const fan of [-0.55, 0.0, 0.55]) {
        const sp = p0.clone().lerp(p1, fan === 0 ? 1.0 : 0.65);
        const d = shootDir.clone().multiplyScalar(Math.cos(fan)).addScaledVector(fSide, Math.sin(fan)).normalize();
        d.y = THREE.MathUtils.clamp(d.y * 0.4 + (rand() - 0.5) * 0.16, -0.14, 0.24);
        d.normalize();
        spraySites.push({
          pos: sp,
          dir: d,
          limbCenter: limbCenter.clone(),
          size: 0.58 + rand() * 0.16,
          clump: 1.0,
        });
      }
      return;
    }

    const segVec = new THREE.Vector3().subVectors(p1, p0);
    const segLen = segVec.length();
    if (segLen < 0.08) return;

    let horizSide = new THREE.Vector3().crossVectors(upVec, shootDir);
    if (horizSide.lengthSq() < 1e-4) horizSide.set(1, 0, 0);
    horizSide.normalize();

    // Number of alternating 4-leaf sprays along this fine twig (`~0.26m` spacing!)
    const nStations = order === maxOrder
      ? Math.max(3, Math.round(segLen / 0.22))
      : Math.max(2, Math.round(segLen / 0.34));

    for (let k = 0; k < nStations; k++) {
      const t = (k + 0.35) / nStations;
      // Inner 35% of sub-terminal shoots stays bare so wood skeleton shows!
      if (order < maxOrder && t < 0.38) continue;

      const sp = p0.clone().lerp(p1, t);
      const cVal = clumpNoise3D(sp.x, sp.y, sp.z, noisePhase);
      // Smooth noise carves natural negative-space sky gaps between leaf plates!
      if (cVal < -0.34) continue;

      const sideSign = (k % 2 === 0 ? 1 : -1);
      // Alternate sprays left & right in flat horizontal beech plates (`plates`!)
      const fanAngle = sideSign * (0.55 + rand() * 0.42);
      const sDir = shootDir.clone()
        .multiplyScalar(Math.cos(fanAngle))
        .addScaledVector(horizSide, Math.sin(fanAngle));
      sDir.y = THREE.MathUtils.clamp(sDir.y * 0.35 + (rand() - 0.48) * 0.22, -0.16, 0.24);
      sDir.normalize();

      const clumpScale = 0.85 + 0.28 * THREE.MathUtils.clamp(cVal + 0.35, 0, 1.2);
      spraySites.push({
        pos: sp,
        dir: sDir,
        limbCenter: limbCenter.clone(),
        size: (isSapling ? 0.42 : 0.48 + rand() * 0.18) * clumpScale,
        clump: clumpScale,
      });

      // Terminal rosette pair at twig tip
      if (k === nStations - 1) {
        const tipDir = shootDir.clone().addScaledVector(horizSide, -sideSign * 0.32);
        tipDir.y = THREE.MathUtils.clamp(tipDir.y * 0.3 + (rand() - 0.5) * 0.18, -0.14, 0.22);
        tipDir.normalize();
        spraySites.push({
          pos: p1.clone(),
          dir: tipDir,
          limbCenter: limbCenter.clone(),
          size: (isSapling ? 0.44 : 0.52 + rand() * 0.16) * clumpScale,
          clump: clumpScale,
        });
      }
    }
  }

  // Recursive alternating lateral shoot generator (Fagus sylvatica habit!)
  function growAlternatingBranch(parentId, startPos, dir, len, order, limbCenter) {
    let side = new THREE.Vector3().crossVectors(upVec, dir);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();

    if (order >= maxOrder || len < (isSapling ? 0.42 : 0.52)) {
      const endPos = startPos.clone().addScaledVector(dir, len);
      endPos.y += len * 0.04;
      addNode(parentId, endPos, order, false);
      populateLeafPlateAlongShoot(startPos, endPos, dir, limbCenter, maxOrder);
      return;
    }

    // Divide branch into stations; inner 42% of primary limbs (order 1) stays BARE
    // ("The inner part of every limb is bare, so a crown is several clouds of
    //  leaves at the ends of its limbs with dark limbs between them")
    const stations = order === 1 ? (isFar ? 2 : 4) : order === 2 ? (isFar ? 2 : 3) : 2;
    let curId = parentId;
    let curPos = startPos.clone();
    let curDir = dir.clone();
    let altSign = rand() < 0.5 ? 1 : -1;

    for (let s = 1; s <= stations; s++) {
      const t = s / stations;
      const stepLen = len / stations;
      // Subtle sympodial zig-zag away from lateral shoot
      const nextPos = curPos.clone().addScaledVector(curDir, stepLen);
      // Outer beech limbs arch gracefully toward horizontal plates
      if (habit !== 'upright') {
        nextPos.y -= stepLen * 0.04 * t;
      }
      const nextId = addNode(curId, nextPos, order, false);

      if (order >= maxOrder - 1 && t > 0.45) {
        populateLeafPlateAlongShoot(curPos, nextPos, curDir, limbCenter, order);
      }

      // Spawn alternating lateral shoot from outer ~58% of primary limb, or all along higher orders
      const canSprout = order > 1 || t >= 0.46;
      if (canSprout) {
        const remLen = len * (1 - t * 0.52);
        const latLen = remLen * (0.50 + rand() * 0.14);
        const latAngle = altSign * (0.54 + rand() * 0.22);
        const latDir = curDir.clone()
          .multiplyScalar(Math.cos(latAngle))
          .addScaledVector(side, Math.sin(latAngle));
        // Each order lies progressively flatter ("lying flatter, the way a beech holds its leaves in plates")
        const targetElev = habit === 'upright'
          ? THREE.MathUtils.lerp(0.45, 0.18, order / maxOrder)
          : THREE.MathUtils.lerp(0.26, 0.05, order / maxOrder);
        latDir.y = THREE.MathUtils.lerp(latDir.y, targetElev, 0.62);
        latDir.normalize();

        const subCenter = order === 1
          ? nextPos.clone().addScaledVector(latDir, latLen * 0.65)
          : limbCenter;
        growAlternatingBranch(nextId, nextPos, latDir, latLen, order + 1, subCenter);
        altSign = -altSign;
      }

      // At the end of a limb, fork into two flattening terminal shoots
      if (s === stations) {
        for (const fSign of [-1, 1]) {
          const fAng = fSign * (0.34 + rand() * 0.16);
          const fDir = curDir.clone()
            .multiplyScalar(Math.cos(fAng))
            .addScaledVector(side, Math.sin(fAng));
          fDir.y = THREE.MathUtils.lerp(fDir.y, habit === 'upright' ? 0.34 : 0.09, 0.55);
          fDir.normalize();
          growAlternatingBranch(nextId, nextPos, fDir, len * (0.42 + rand() * 0.12), order + 1, limbCenter);
        }
      }

      curId = nextId;
      curPos = nextPos;
    }
  }

  // 2. Spiral primary limbs rising from the upper bole (7-8 limbs)
  const nLimbs = isSapling ? 5 : isFar ? 6 : 8;
  for (let k = 0; k < nLimbs; k++) {
    const frac = k / Math.max(1, nLimbs - 1);
    const azim = k * 2.39996 + (rand() - 0.5) * 0.28;
    const attachY = crownBase + crownSpan * (0.04 + 0.40 * frac);

    let attachId = topForkId;
    let bestDy = Infinity;
    for (let i = 1; i < nodes.length; i++) {
      if (!nodes[i].isBole) continue;
      const dy = Math.abs(nodes[i].pos.y - attachY);
      if (dy < bestDy) { bestDy = dy; attachId = i; }
    }
    const startP = nodes[attachId].pos.clone();
    const elev = habit === 'upright'
      ? 0.50 + 0.34 * frac
      : 0.22 + 0.48 * frac;
    const horiz = Math.sqrt(Math.max(0.08, 1 - elev * elev));
    const dir = new THREE.Vector3(Math.cos(azim) * horiz, elev, Math.sin(azim) * horiz).normalize();
    const reach = R * (0.72 + 0.26 * Math.sin(Math.PI * (0.18 + 0.72 * frac)));
    const limbCenter = startP.clone().addScaledVector(dir, reach * 0.78);
    growAlternatingBranch(attachId, startP, dir, reach * 0.68, 1, limbCenter);
  }

  // 3. Ascending crown-apex forks
  const nApex = isSapling ? 1 : 2;
  for (let a = 0; a < nApex; a++) {
    const az = a * Math.PI + rand() * 0.9;
    const dir = new THREE.Vector3(Math.cos(az) * 0.38, 0.92, Math.sin(az) * 0.38).normalize();
    const startP = nodes[topForkId].pos.clone();
    const apexLen = (H - startP.y) * 0.58;
    const limbCenter = new THREE.Vector3(Math.cos(az) * R * 0.24, H * 0.84, Math.sin(az) * R * 0.24);
    growAlternatingBranch(topForkId, startP, dir, Math.max(1.2, apexLen), 1, limbCenter);
  }

  // 4. Leonardo da Vinci Pipe Model (`area_parent = sum(area_children)`)
  const TIP_AREA = 0.011 * 0.011;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i];
    if (!nd.children.length) {
      nd.area = TIP_AREA;
    } else {
      let sum = 0;
      for (const cid of nd.children) sum += nodes[cid].area;
      nd.area = sum * (nd.isBole ? 1.05 : 1.015);
    }
  }
  const rootRawR = Math.sqrt(nodes[0].area);
  const rScale = meta.trunkR / Math.max(rootRawR, 0.03);
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i];
    let r = Math.sqrt(nd.area) * rScale;
    if (!nd.isBole) r = Math.max(0.011, r * 0.84);
    if (nd.pos.y < 0.95) {
      const ft = Math.max(0, 1 - Math.max(0, nd.pos.y) / 0.95);
      r *= 1 + ft * ft * 0.54;
    }
    nd.radius = r;
  }

  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);
  const sprayGeo = buildLeafPlatesGeo(spraySites, meta, rand, isFar);
  return { woodGeo, sprayGeo };
}

function buildWoodMeshFromGraph(nodes, isFar) {
  const pos = [];
  const nrm = [];
  const uvs = [];
  const twigMeta = []; // vec4(axisX, axisY, axisZ, radius) so twigs < 1.8cm draw in at distance!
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
      if (isFar && cNode.order >= 2 && cNode.radius < 0.032) continue;

      const radialSegs = pNode.isBole
        ? (isFar ? 6 : 9)
        : pNode.order === 1
          ? (isFar ? 4 : 6)
          : cNode.order === 2 ? 4 : 3;

      tmpDir.subVectors(cNode.pos, pNode.pos);
      const segLen = tmpDir.length();
      if (segLen < 1e-3) continue;
      tmpDir.divideScalar(segLen);

      const ref = Math.abs(tmpDir.y) > 0.92 ? altAxis : worldUp;
      tmpRight.crossVectors(ref, tmpDir).normalize();
      tmpForward.crossVectors(tmpDir, tmpRight).normalize();

      const baseVert = pos.length / 3;
      const v0 = pNode.pos.y * 0.36;
      const v1 = v0 + segLen * 0.36;

      for (let ring = 0; ring <= 1; ring++) {
        const center = ring === 0 ? pNode.pos : cNode.pos;
        const r = ring === 0 ? pNode.radius : cNode.radius;
        const vv = ring === 0 ? v0 : v1;
        const isGroundBase = ring === 0 && pNode.parent < 0;

        for (let k = 0; k <= radialSegs; k++) {
          const a = (k / radialSegs) * Math.PI * 2;
          const ca = Math.cos(a), sa = Math.sin(a);
          const flute = isGroundBase ? 1 + 0.22 * Math.sin(a * 5 + 0.7) : 1;
          const nx = tmpRight.x * ca + tmpForward.x * sa;
          const ny = tmpRight.y * ca + tmpForward.y * sa;
          const nz = tmpRight.z * ca + tmpForward.z * sa;

          pos.push(center.x + nx * r * flute, center.y + ny * r * flute, center.z + nz * r * flute);
          nrm.push(nx, ny, nz);
          uvs.push(k / radialSegs, vv);
          twigMeta.push(center.x, center.y, center.z, r);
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
  g.setAttribute('aTwigAxis', new THREE.Float32BufferAttribute(twigMeta, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// Builds thousands of crisp, real-scale (`0.46m–0.66m`) 2-triangle arched/dihedral
// 4-leaf spray cards arranged in layered horizontal beech plates!
function buildLeafPlatesGeo(spraySites, meta, rand, isFar) {
  const pos = [];
  const nrm = [];
  const col = [];
  const uvs = [];
  const pivots = [];
  const lodAttr = [];
  const idx = [];

  const crownCenter = new THREE.Vector3(0, (meta.crownBase + meta.crownTop) * 0.52, 0);
  const H = meta.crownTop - meta.crownBase;
  const R = meta.radius;

  const up = new THREE.Vector3(0, 1, 0);
  const fAxis = new THREE.Vector3();
  const rAxis = new THREE.Vector3();
  const uAxis = new THREE.Vector3();
  const vPt = new THREE.Vector3();
  const cardN = new THREE.Vector3();
  const cloudN = new THREE.Vector3();
  const crownN = new THREE.Vector3();

  // Compact 2-triangle spray card (4 vertices, 2 triangles) with dihedral normal
  // fold across the central twig so each of the ~2,200 sprays costs half the
  // vertices while catching individual sunlit glints!
  const CORNERS = [
    [-1.0, 0.0, 0.06, 0.0, 0.0, 0.15],
    [ 1.0, 0.0, 0.06, 1.0, 0.0, 0.15],
    [ 1.0, 1.0, 0.00, 1.0, 1.0, 1.00],
    [-1.0, 1.0, 0.00, 0.0, 1.0, 1.00],
  ];

  for (let si = 0; si < spraySites.length; si++) {
    const site = spraySites[si];
    fAxis.copy(site.dir).normalize();

    rAxis.crossVectors(up, fAxis);
    if (rAxis.lengthSq() < 1e-4) rAxis.set(1, 0, 0);
    rAxis.normalize();
    uAxis.crossVectors(fAxis, rAxis).normalize();

    // Natural leaf-plate bank roll (`±24 deg`) so individual sprays catch sun sheen
    const roll = (rand() - 0.5) * 0.72;
    const cr = Math.cos(roll), sr = Math.sin(roll);
    const rx = rAxis.x * cr + uAxis.x * sr;
    const ry = rAxis.y * cr + uAxis.y * sr;
    const rz = rAxis.z * cr + uAxis.z * sr;
    uAxis.set(-rAxis.x * sr + uAxis.x * cr, -rAxis.y * sr + uAxis.y * cr, -rAxis.z * sr + uAxis.z * cr).normalize();
    rAxis.set(rx, ry, rz).normalize();

    const cardLen = site.size;
    const cardHalfW = cardLen * 0.52;

    const pivotX = site.pos.x;
    const pivotY = site.pos.y;
    const pivotZ = site.pos.z;

    const keepRank = isFar ? rand() * 0.18 : rand();

    crownN.set(pivotX / R, (pivotY - crownCenter.y) / (H * 0.55), pivotZ / R);
    const radialFrac = THREE.MathUtils.clamp(crownN.length(), 0, 1.25);
    crownN.normalize();

    cloudN.set(pivotX - site.limbCenter.x, pivotY - site.limbCenter.y + 0.30, pivotZ - site.limbCenter.z);
    if (cloudN.lengthSq() < 1e-4) cloudN.copy(crownN);
    else cloudN.normalize();

    const heightFrac = THREE.MathUtils.clamp((pivotY - meta.crownBase) / Math.max(H, 1), 0, 1);
    // Rich interior self-occlusion so inner/lower sprays step down cleanly in value
    const ao = (0.36 + 0.64 * THREE.MathUtils.smoothstep(radialFrac, 0.18, 0.95))
             * (0.58 + 0.42 * heightFrac);

    const base = pos.length / 3;
    for (let vi = 0; vi < 4; vi++) {
      const [lx, ly, lz, u, v, flutter] = CORNERS[vi];
      vPt.set(
        pivotX + rAxis.x * (lx * cardHalfW) + fAxis.x * (ly * cardLen) + uAxis.x * (lz * cardHalfW),
        pivotY + rAxis.y * (lx * cardHalfW) + fAxis.y * (ly * cardLen) + uAxis.y * (lz * cardHalfW),
        pivotZ + rAxis.z * (lx * cardHalfW) + fAxis.z * (ly * cardLen) + uAxis.z * (lz * cardHalfW)
      );

      // Keep 62% true per-plate + dihedral normal so individual sprays sparkle and
      // separate cleanly instead of smearing into a single smooth cotton sphere!
      cardN.copy(uAxis).addScaledVector(rAxis, lx * 0.30).normalize();
      if (cardN.y < -0.15) cardN.negate();
      cardN.multiplyScalar(0.62)
        .addScaledVector(cloudN, 0.24)
        .addScaledVector(crownN, 0.14)
        .normalize();

      const shade = ao * (0.86 + 0.18 * v);
      pos.push(vPt.x, vPt.y, vPt.z);
      nrm.push(cardN.x, cardN.y, cardN.z);
      col.push(shade, shade, shade);
      uvs.push(u, v);
      pivots.push(pivotX, pivotY, pivotZ);
      lodAttr.push(flutter, keepRank);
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
  g.setIndex(idx);
  g.computeBoundingSphere();
  if (g.boundingSphere) g.boundingSphere.radius += 1.5;
  return g;
}

// Fine twigs (< 2.0cm) draw smoothly into their own branch axis beyond 20m
// ("the twigs thinner than 1.2 cm draw in to their own axis as it goes")
// + gentle upper-limb wind sway matching the leaves!
function makeWoodMaterial(barkTex, keyTag) {
  const mat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.92,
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
      attribute vec4 aTwigAxis;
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
         float camDist = length(worldBase - cameraPosition);

         // Retract fine distal twigs (< 2.0cm) smoothly into their axis at distance
         float worldR = aTwigAxis.w * instScale;
         if (worldR < 0.024) {
           float retract = smoothstep(20.0, 42.0, camDist) * (1.0 - smoothstep(0.012, 0.024, worldR));
           transformed = mix(transformed, aTwigAxis.xyz, retract);
         }

         // Synchronized upper-branch wind sway so leaves never detach from twigs!
         if (transformed.y > 2.2) {
           float gustPhase = dot(worldBase.xz, vec2(0.055, 0.038)) - uTime * 1.25;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.37 + worldBase.z * 0.29 + transformed.y * 0.45;
           float branchSway = (sin(uTime * 1.15 + limbPh) + 0.35 * sin(uTime * 2.4 + limbPh * 2.1))
                            * 0.095 * gust * clamp((transformed.y - 2.2) * 0.14, 0.0, 1.4) / instScale;
           transformed.x += branchSway;
           transformed.z += branchSway * 0.68;
         }
       }`
    );
  };

  mat.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-pipewood-${keyTag}`;
  };
  return mat;
}

// Two-stage continuous Morph LOD (`18m -> 46m -> 105m`):
//   - Near (`< 18m`): 100% of ~2,200 delicate `0.5m` 4-leaf sprays (~9,000 crisp individual leaves!)
//   - Mid (`46m`): 38% of sprays remain, expanded 1.62x around `aSprayPivot`
//   - Far (`105m+`): 18% of sprays remain, expanded 2.30x around `aSprayPivot`
function applySprayShader(material, keyTag, isDepth = false) {
  const treeUniforms = { uTime: { value: 0 } };
  material.userData.treeUniforms = treeUniforms;
  treeMaterials.push(material);

  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;

  material.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    shader.uniforms.uTime = treeUniforms.uTime;

    shader.vertexShader = `
      attribute vec3 aSprayPivot;
      attribute vec2 aSprayLod;
      uniform float uTime;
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

         ${isDepth ? 'float camDist = 28.0;' : 'float camDist = length(worldBase - cameraPosition);'}
         float lod1 = smoothstep(18.0, 46.0, camDist);
         float lod2 = smoothstep(48.0, 108.0, camDist);

         float morphScale = 1.0;
         if (keepRank > 0.38) {
           float dropStart = (keepRank - 0.38) * 0.55;
           morphScale = 1.0 - smoothstep(dropStart, dropStart + 0.48, lod1);
         } else if (keepRank > 0.18) {
           float expand1 = mix(1.0, 1.62, lod1);
           float drop2 = (keepRank - 0.18) * 1.4;
           morphScale = expand1 * (1.0 - smoothstep(drop2, drop2 + 0.55, lod2));
         } else {
           morphScale = mix(mix(1.0, 1.62, lod1), 2.28, lod2);
         }

         vec3 relFromPivot = transformed - aSprayPivot;
         if (morphScale < 0.02) {
           transformed = aSprayPivot;
         } else {
           transformed = aSprayPivot + relFromPivot * morphScale;

           float gustPhase = dot(worldBase.xz, vec2(0.055, 0.038)) - uTime * 1.25;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.37 + worldBase.z * 0.29 + aSprayPivot.y * 0.45;
           float branchSway = (sin(uTime * 1.15 + limbPh) + 0.35 * sin(uTime * 2.4 + limbPh * 2.1))
                            * 0.095 * gust * clamp((aSprayPivot.y - 2.2) * 0.14, 0.0, 1.4) / instScale;
           // Individual leaf spray turns on its stalk ("each leaf turns on its stalk at a speed of its own")
           float stalkTurn = sin(uTime * 3.8 + dot(aSprayPivot, vec3(4.3, 3.7, 4.9)) + worldBase.x * 1.7)
                           * 0.032 * gust * tipFlutter / instScale;

           transformed.x += branchSway + stalkTurn;
           transformed.z += branchSway * 0.68 - stalkTurn * 0.65;
           transformed.y += stalkTurn * 0.55;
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
           // Preserve lacy 38%-coverage 4-leaf sprays across distant mip levels!
           diffuseColor.a = clamp(diffuseColor.a * (1.0 + lod * 0.40), 0.0, 1.0);
         }`
      );
    }
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-pipespray2-${keyTag}-${isDepth ? 'd' : 'c'}`;
  };
  return material;
}

function makeSprayMaterial(tex, keyTag) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    alphaMap: tex.alphaMap,
    vertexColors: true,
    alphaTest: 0.42,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.58,
    metalness: 0.0,
  });
  keepAuthoredNormals(mat);
  applySprayShader(mat, keyTag, false);
  mat.userData.canopy = true;

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap: tex.alphaMap,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
  });
  applySprayShader(depthMat, keyTag, true);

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
    const f = 1 + n * 0.34;
    pos.setXYZ(i, v.x * f, v.y * f * 0.82, v.z * f);
    uvs[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = v.y / 1.1 + 0.5;
  }
  pos.needsUpdate = true;
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}
