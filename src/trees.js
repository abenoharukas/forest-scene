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
// Botanical Pipe-Model Woodland (`src/trees.js`)
// Rebuilt around Yuri Artiukh's Codevember 2026 Day 24 ("Nest") principles:
//   1. Leonardo da Vinci Pipe Model (`r_parent^2 = sum(r_child^2)`): recursive
//      forking skeleton from buttress-flared bole -> spiral ascending limbs ->
//      alternating flattening lateral shoots, all meshed as continuous wood.
//   2. Bare Inner Limbs: inner 45% of every limb carries no foliage, revealing
//      dark branching boughs inside glowing clouds of outer leaf plates.
//   3. 3D V-Pleated Leaf-Spray Plates (4 triangles per spray, NOT camera-facing
//      lollipop coin billboards), holding multi-leaf twigs in horizontal layers.
//   4. Crown Shyness: neighboring trees on the deterministic lattice lean/trim
//      away from shared midlines, opening ragged sky channels for sun shafts.
//   5. Continuous Seamless Morph LOD (22m -> 54m): 56% of sprays retract into
//      their shoot pivot while 44% expand 1.42x to preserve crown density.
// ============================================================================

const sprayMaterials = [];

export function updateTreeWind(time) {
  for (let i = 0; i < sprayMaterials.length; i++) {
    const u = sprayMaterials[i].userData.treeUniforms;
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

export function createTrees(scene) {
  // Botanically calibrated woodland barks (lenticels, pale lichen, branch scars)
  const beechBark = makeBarkTexture({
    base: '#7a7870',
    crack: 'rgba(26,24,20,1)',
    ridge: 'rgba(184,180,170,1)',
    knots: true,
    lenticels: true,
  });
  const warmBeechBark = makeBarkTexture({
    base: '#827668',
    crack: 'rgba(32,26,20,1)',
    ridge: 'rgba(188,174,154,1)',
    knots: true,
    lenticels: true,
  });
  const ginkgoBark = makeBarkTexture({
    base: '#8a7a66',
    crack: 'rgba(38,30,22,1)',
    ridge: 'rgba(192,176,152,1)',
    knots: true,
    lenticels: false,
  });
  const mapleBark = makeBarkTexture({
    base: '#736b62',
    crack: 'rgba(28,24,20,1)',
    ridge: 'rgba(176,168,156,1)',
    knots: true,
    lenticels: true,
  });

  // Calibrated botanical leaf-spray palettes (natural olive-emerald, warm beech
  // chartreuse, autumn ginkgo gold, copper-amber & deep scarlet maple)
  const beechTex = makeLeafSprayTexture(['#3b6428', '#588639', '#82af52'], { leaf: 'beech', twig: '#5a3b26' });
  const tallBeechTex = makeLeafSprayTexture(['#355c24', '#507d34', '#79a64c'], { leaf: 'beech', twig: '#543724' });
  const saplingTex = makeLeafSprayTexture(['#467030', '#679644', '#92bd60'], { leaf: 'beech', twig: '#61412b' });
  const ginkgoTex = makeLeafSprayTexture(['#c48e1c', '#e0b334', '#f6d564'], { leaf: 'ginkgo', twig: '#684e2d' });
  const mapleOrangeTex = makeLeafSprayTexture(['#a85216', '#cc7622', '#eba242'], { leaf: 'maple', twig: '#5c3222' });
  const mapleRedTex = makeLeafSprayTexture(['#8c2619', '#b53c25', '#da6038'], { leaf: 'maple', twig: '#52281e' });

  const SPECIES_CONFIG = {
    beech: {
      meta: SPECIES_META.beech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'near',
      tint: { h: 0.26, s: 0.14, l: 0.92, hVar: 0.035 },
    },
    tallBeech: {
      meta: SPECIES_META.tallBeech,
      bark: warmBeechBark,
      tex: tallBeechTex,
      variants: 2,
      detail: 'near',
      tint: { h: 0.27, s: 0.14, l: 0.90, hVar: 0.035 },
    },
    ginkgo: {
      meta: SPECIES_META.ginkgo,
      bark: ginkgoBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'near',
      habit: 'upright',
      tint: { h: 0.125, s: 0.18, l: 0.93, hVar: 0.022 },
    },
    mapleOrange: {
      meta: SPECIES_META.mapleOrange,
      bark: mapleBark,
      tex: mapleOrangeTex,
      variants: 2,
      detail: 'near',
      tint: { h: 0.075, s: 0.20, l: 0.91, hVar: 0.020 },
    },
    mapleRed: {
      meta: SPECIES_META.mapleRed,
      bark: mapleBark,
      tex: mapleRedTex,
      variants: 2,
      detail: 'near',
      tint: { h: 0.032, s: 0.22, l: 0.89, hVar: 0.018 },
    },
    sapling: {
      meta: SPECIES_META.sapling,
      bark: beechBark,
      tex: saplingTex,
      variants: 2,
      detail: 'sapling',
      tint: { h: 0.265, s: 0.15, l: 0.94, hVar: 0.03 },
    },
    farBeech: {
      meta: SPECIES_META.farBeech,
      bark: beechBark,
      tex: beechTex,
      variants: 2,
      detail: 'far',
      tint: { h: 0.265, s: 0.14, l: 0.90, hVar: 0.04 },
    },
    farGold: {
      meta: SPECIES_META.farGold,
      bark: ginkgoBark,
      tex: ginkgoTex,
      variants: 2,
      detail: 'far',
      habit: 'upright',
      tint: { h: 0.125, s: 0.18, l: 0.92, hVar: 0.024 },
    },
    farMaple: {
      meta: SPECIES_META.farMaple,
      bark: mapleBark,
      tex: mapleOrangeTex,
      variants: 2,
      detail: 'far',
      tint: { h: 0.065, s: 0.20, l: 0.90, hVar: 0.025 },
    },
  };

  const materials = [];
  let seedCounter = 104729;

  for (const [name, cfg] of Object.entries(SPECIES_CONFIG)) {
    cfg.trunkMat = new THREE.MeshStandardMaterial({
      map: cfg.bark,
      roughness: 0.92,
      metalness: 0.0,
    });
    cfg.trunkMat.userData.isBark = true;

    const canopyAssets = makeSprayMaterial(cfg.tex, name);
    cfg.canopyMat = canopyAssets.mat;
    cfg.canopyDepthMat = canopyAssets.depthMat;

    cfg.builtVariants = [];
    for (let v = 0; v < cfg.variants; v++) {
      seedCounter += 7919;
      cfg.builtVariants.push(growPipeTreeVariant(cfg.meta, {
        seed: seedCounter,
        detail: cfg.detail,
        habit: cfg.habit || 'spreading',
      }));
    }

    materials.push(cfg.trunkMat, cfg.canopyMat);
  }

  const NEAR_NAMES = ['beech', 'tallBeech', 'ginkgo', 'mapleOrange', 'mapleRed', 'sapling'];
  const FAR_NAMES = ['farBeech', 'farGold', 'farMaple'];

  return {
    materials,
    layers: [
      makeTreeLayer(scene, SPECIES_CONFIG, NEAR_NAMES, 'near', 'treesNear'),
      makeTreeLayer(scene, SPECIES_CONFIG, FAR_NAMES, 'far', 'treesFar'),
    ],
  };
}

function makeTreeLayer(scene, SPECIES_CONFIG, names, tierFilter, id) {
  const allowed = new Set(names);
  return {
    id,
    build(cell) {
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

          // Crown Shyness lean & asymmetric squeeze away from closest neighbor!
          let leanX = 0;
          let leanZ = 0;
          let squeeze = 1.0;
          if (tierFilter === 'near') {
            const neighbors = getNeighborSites(gx, gz, site.x, site.z, site.crownRadius * 2.5);
            for (let ni = 0; ni < neighbors.length; ni++) {
              const nb = neighbors[ni];
              const dx = site.x - nb.x;
              const dz = site.z - nb.z;
              const d = Math.hypot(dx, dz) || 1;
              const overlap = (site.crownRadius + nb.crownRadius + 0.9) - d;
              if (overlap > 0) {
                const push = Math.min(0.065, (overlap / (site.crownRadius * 2.0)) * 0.055);
                leanX += (dx / d) * push;
                leanZ += (dz / d) * push;
                squeeze = Math.min(squeeze, Math.max(0.84, 1.0 - overlap * 0.04));
              }
            }
          }

          buckets[site.species].push({
            site,
            leanX: THREE.MathUtils.clamp(leanX, -0.08, 0.08),
            leanZ: THREE.MathUtils.clamp(leanZ, -0.08, 0.08),
            squeeze,
          });
        }
      }

      const meshes = [];
      for (const name of names) {
        const list = buckets[name];
        if (!list.length) continue;
        const cfg = SPECIES_CONFIG[name];
        spawnSpeciesInstances(scene, meshes, list, cfg);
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

function spawnSpeciesInstances(scene, out, placements, cfg) {
  const variants = cfg.builtVariants;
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
  const up = new THREE.Vector3(0, 1, 0);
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

      // Deterministic subtle per-tree autumn/summer hue spread
      const hJit = (((site.gx * 73856093) ^ (site.gz * 19349663)) & 1023) / 1023 - 0.5;
      const lJit = (((site.gx * 83492791) ^ (site.gz * 297121507)) & 1023) / 1023 - 0.5;
      col.setHSL(
        cfg.tint.h + hJit * cfg.tint.hVar * 2.0,
        cfg.tint.s + hJit * 0.05,
        cfg.tint.l + lJit * 0.08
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
// Leonardo da Vinci Pipe-Model Tree Skeleton + Pleated Leaf-Spray Plates
// ============================================================================
function growPipeTreeVariant(meta, { seed, detail = 'near', habit = 'spreading' }) {
  const rand = localRng(seed);
  const H = meta.crownTop;
  const crownBase = meta.crownBase;
  const crownSpan = H - crownBase;
  const R = meta.radius;
  const isFar = detail === 'far';
  const isSapling = detail === 'sapling';

  // Build recursive branch graph -> post-order Pipe Model cross-section solve
  const nodes = [];
  const addNode = (parent, pos, order, isBole = false) => {
    const id = nodes.length;
    nodes.push({ id, parent, pos: pos.clone(), order, isBole, children: [], area: 0, radius: 0.015 });
    if (parent >= 0) nodes[parent].children.push(id);
    return id;
  };

  const spraySites = [];

  // 1. Grow bole from ground (-0.15) up into the lower-mid crown fork
  const forkHeight = crownBase + crownSpan * (habit === 'upright' ? 0.52 : 0.34);
  const boleSteps = isFar ? 4 : 6;
  const sweepDir = rand() * Math.PI * 2;
  const sweepAmp = (0.14 + rand() * 0.24) * (isSapling ? 0.5 : 1.0);
  let prevId = addNode(-1, new THREE.Vector3(0, -0.15, 0), 0, true);

  const limbRoots = [];
  for (let s = 1; s <= boleSteps; s++) {
    const t = s / boleSteps;
    const y = forkHeight * t;
    const bend = Math.sin(t * Math.PI * 0.85) * sweepAmp;
    const p = new THREE.Vector3(Math.cos(sweepDir) * bend, y, Math.sin(sweepDir) * bend);
    prevId = addNode(prevId, p, 0, true);
    if (t >= 0.58) limbRoots.push({ nodeId: prevId, t });
  }
  const topForkId = prevId;

  // 2. Grow 7 spiral primary limbs + leader crown limbs (Fagus sylvatica habit)
  const nLimbs = isSapling ? 5 : isFar ? 6 : 8;
  const maxOrder = isFar ? 2 : isSapling ? 2 : 3;

  function growShoot(parentId, startPos, dir, len, order, limbCenter) {
    const midPos = startPos.clone().addScaledVector(dir, len * 0.52);
    midPos.y += len * 0.04;
    const endPos = startPos.clone().addScaledVector(dir, len);
    // Gentle upward turn at shoot tips so beech plates catch sky light
    endPos.y += len * (order >= 2 ? 0.06 : 0.02);

    const midId = isFar ? parentId : addNode(parentId, midPos, order, false);
    const endId = addNode(midId, endPos, order, false);

    if (order >= maxOrder || len < 0.85) {
      // Outer shoot tip: place horizontal fan of pleated multi-leaf sprays!
      spraySites.push({
        pos: endPos.clone(),
        dir: dir.clone().normalize(),
        limbCenter: limbCenter.clone(),
        scale: isSapling ? 0.82 : isFar ? 1.32 : 1.0,
      });
      if (!isFar) {
        // Alternating lateral leaf-plates along the outer half of terminal shoot
        // (leaving the inner 45% of primary limbs completely bare!)
        for (const side of [-1, 1]) {
          const latPos = startPos.clone().lerp(endPos, side < 0 ? 0.58 : 0.82);
          const sideVec = new THREE.Vector3(-dir.z * side, 0.12, dir.x * side).normalize();
          const sDir = dir.clone().multiplyScalar(0.55).addScaledVector(sideVec, 0.72).normalize();
          spraySites.push({
            pos: latPos,
            dir: sDir,
            limbCenter: limbCenter.clone(),
            scale: isSapling ? 0.76 : 0.94,
          });
        }
      }
      return;
    }

    // Fork + alternating left/right shoots that lie progressively flatter!
    const upVec = new THREE.Vector3(0, 1, 0);
    let side = new THREE.Vector3().crossVectors(dir, upVec);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();

    const spread = (order === 1 ? 0.46 : 0.56) + (rand() - 0.5) * 0.14;
    for (const sgn of [-1, 1]) {
      const childDir = dir.clone()
        .addScaledVector(side, sgn * spread)
        .normalize();
      // Flatten lateral shoots into layered beech plates
      childDir.y = THREE.MathUtils.lerp(childDir.y, habit === 'upright' ? 0.42 : 0.18, 0.48);
      childDir.normalize();
      const childLen = len * (0.58 + rand() * 0.14);
      growShoot(endId, endPos, childDir, childLen, order + 1, limbCenter);
    }

    // Central continuation shoot on primary limbs
    if (order === 1 && rand() < 0.78) {
      const contDir = dir.clone();
      contDir.y = THREE.MathUtils.lerp(contDir.y, habit === 'upright' ? 0.55 : 0.26, 0.35);
      contDir.normalize();
      growShoot(endId, endPos, contDir, len * (0.64 + rand() * 0.12), order + 1, limbCenter);
    }
  }

  for (let k = 0; k < nLimbs; k++) {
    const frac = k / Math.max(1, nLimbs - 1);
    const azim = k * 2.39996 + (rand() - 0.5) * 0.32;
    const attachY = crownBase + crownSpan * (0.06 + 0.42 * frac);
    // Attach along upper bole
    let attachId = topForkId;
    let bestDy = Infinity;
    for (let i = 1; i < nodes.length; i++) {
      if (!nodes[i].isBole) continue;
      const dy = Math.abs(nodes[i].pos.y - attachY);
      if (dy < bestDy) { bestDy = dy; attachId = i; }
    }
    const startP = nodes[attachId].pos.clone();
    const elev = habit === 'upright'
      ? 0.52 + 0.32 * frac
      : 0.24 + 0.46 * frac;
    const horiz = Math.sqrt(Math.max(0.08, 1 - elev * elev));
    const dir = new THREE.Vector3(Math.cos(azim) * horiz, elev, Math.sin(azim) * horiz).normalize();
    const reach = R * (0.66 + 0.28 * Math.sin(Math.PI * (0.2 + 0.7 * frac)));
    const limbCenter = startP.clone().addScaledVector(dir, reach * 0.78);
    growShoot(attachId, startP, dir, reach * 0.56, 1, limbCenter);
  }

  // Crown apex ascending leader fork so top silhouette has natural arched dome
  for (let a = 0; a < 2; a++) {
    const az = a * Math.PI + rand() * 0.8;
    const dir = new THREE.Vector3(Math.cos(az) * 0.36, 0.93, Math.sin(az) * 0.36).normalize();
    const startP = nodes[topForkId].pos.clone();
    const apexLen = (H - startP.y) * 0.52;
    const limbCenter = new THREE.Vector3(Math.cos(az) * R * 0.22, H * 0.84, Math.sin(az) * R * 0.22);
    growShoot(topForkId, startP, dir, Math.max(1.1, apexLen), 1, limbCenter);
  }

  // 3. Solve Pipe Model cross-sections (`area_parent = sum(area_children)`)
  const TIP_AREA = 0.018 * 0.018;
  for (let i = nodes.length - 1; i >= 0; i--) {
    const nd = nodes[i];
    if (!nd.children.length) {
      nd.area = TIP_AREA;
    } else {
      let sum = 0;
      for (const cid of nd.children) sum += nodes[cid].area;
      // Slight structural taper reinforcement along bole
      nd.area = sum * (nd.isBole ? 1.06 : 1.02);
    }
  }
  const rootRawR = Math.sqrt(nodes[0].area);
  const rScale = meta.trunkR / Math.max(rootRawR, 0.04);
  for (let i = 0; i < nodes.length; i++) {
    const nd = nodes[i];
    let r = Math.sqrt(nd.area) * rScale;
    if (!nd.isBole) r = Math.max(0.018, r * 0.82);
    // Natural root buttress flare near ground (`y < 0.9m`)
    if (nd.pos.y < 0.9) {
      const ft = Math.max(0, 1 - Math.max(0, nd.pos.y) / 0.9);
      r *= 1 + ft * ft * 0.52;
    }
    nd.radius = r;
  }

  const woodGeo = buildWoodMeshFromGraph(nodes, isFar);
  const sprayGeo = buildPleatedSpraysGeo(spraySites, meta, rand, isFar);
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
      // Skip ultra-thin distal twigs in far-horizon tier
      if (isFar && cNode.order >= 2 && cNode.radius < 0.035) continue;

      const radialSegs = pNode.isBole ? (isFar ? 7 : 10) : pNode.order === 1 ? (isFar ? 5 : 7) : 4;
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
          // Fluted root buttress lobes at trunk foot
          const flute = isGroundBase ? 1 + 0.22 * Math.sin(a * 5 + 0.7) : 1;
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

// Each spray site spawns a layered cluster of 3D V-pleated 4-triangle leaf-spray
// plates (creased along the woody shoot midrib, pitched horizontally like real
// beech/maple foliage plates rather than camera-spinning coin billboards!).
function buildPleatedSpraysGeo(spraySites, meta, rand, isFar) {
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

  // Template for one V-pleated 4-triangle spray card (6 vertices, 4 triangles):
  //   0: bottom-left (0, 0)   1: bottom-mid (0.5, 0)   2: bottom-right (1, 0)
  //   3: top-left    (0, 1)   4: top-mid    (0.5, 1)   5: top-right    (1, 1)
  const CARD_VERTS = [
    [-1.0, 0.0, 0.14, 0.0, 0.0, 0.25],
    [ 0.0, 0.0, -0.06, 0.5, 0.0, 0.05],
    [ 1.0, 0.0, 0.14, 1.0, 0.0, 0.25],
    [-1.0, 1.0, 0.18, 0.0, 1.0, 1.00],
    [ 0.0, 1.0, -0.08, 0.5, 1.0, 0.90],
    [ 1.0, 1.0, 0.18, 1.0, 1.0, 1.00],
  ];
  const CARD_TRIS = [
    0, 1, 4,  0, 4, 3,
    1, 2, 5,  1, 5, 4,
  ];

  const platesPerSite = isFar ? 2 : 3;

  for (let si = 0; si < spraySites.length; si++) {
    const site = spraySites[si];
    for (let p = 0; p < platesPerSite; p++) {
      // Fan sprays out around shoot tip in layered sunlit plates
      const yawOff = (p - (platesPerSite - 1) * 0.5) * 1.08 + (rand() - 0.5) * 0.38;
      const ca = Math.cos(yawOff), sa = Math.sin(yawOff);

      const dx = site.dir.x * ca - site.dir.z * sa;
      const dz = site.dir.x * sa + site.dir.z * ca;
      // Hold plates mostly horizontal with gentle natural droop/lift (-0.12 .. +0.32)
      const dy = THREE.MathUtils.clamp(site.dir.y * 0.42 + (rand() - 0.46) * 0.34, -0.18, 0.38);
      fAxis.set(dx, dy, dz).normalize();

      rAxis.crossVectors(up, fAxis);
      if (rAxis.lengthSq() < 1e-4) rAxis.set(1, 0, 0);
      rAxis.normalize();

      // Slight bank roll so leaf plates catch raking morning sun at varied angles
      const roll = (rand() - 0.5) * 0.48;
      uAxis.crossVectors(fAxis, rAxis).normalize();
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const rx = rAxis.x * cr + uAxis.x * sr;
      const ry = rAxis.y * cr + uAxis.y * sr;
      const rz = rAxis.z * cr + uAxis.z * sr;
      uAxis.set(-rAxis.x * sr + uAxis.x * cr, -rAxis.y * sr + uAxis.y * cr, -rAxis.z * sr + uAxis.z * cr).normalize();
      rAxis.set(rx, ry, rz).normalize();

      const cardLen = (1.58 + rand() * 0.52) * site.scale;
      const cardHalfW = cardLen * 0.54;

      const pivotX = site.pos.x + (rand() - 0.5) * 0.28;
      const pivotY = site.pos.y + (rand() - 0.5) * 0.22;
      const pivotZ = site.pos.z + (rand() - 0.5) * 0.28;

      const keepRank = isFar ? rand() * 0.42 : rand();

      // Botanical normal & AO: blend plate up-normal + limb-cloud radial normal + macro crown normal
      crownN.set(pivotX / R, (pivotY - crownCenter.y) / (H * 0.55), pivotZ / R);
      const radialFrac = THREE.MathUtils.clamp(crownN.length(), 0, 1.25);
      crownN.normalize();

      cloudN.set(pivotX - site.limbCenter.x, pivotY - site.limbCenter.y + 0.35, pivotZ - site.limbCenter.z);
      if (cloudN.lengthSq() < 1e-4) cloudN.copy(crownN);
      else cloudN.normalize();

      const heightFrac = THREE.MathUtils.clamp((pivotY - meta.crownBase) / Math.max(H, 1), 0, 1);
      const ao = (0.54 + 0.46 * THREE.MathUtils.smoothstep(radialFrac, 0.22, 0.96))
               * (0.68 + 0.32 * heightFrac);

      const base = pos.length / 3;
      for (let vi = 0; vi < CARD_VERTS.length; vi++) {
        const [lx, ly, lz, u, v, flutter] = CARD_VERTS[vi];
        vPt.set(
          pivotX + rAxis.x * (lx * cardHalfW) + fAxis.x * (ly * cardLen) + uAxis.x * (lz * cardHalfW),
          pivotY + rAxis.y * (lx * cardHalfW) + fAxis.y * (ly * cardLen) + uAxis.y * (lz * cardHalfW),
          pivotZ + rAxis.z * (lx * cardHalfW) + fAxis.z * (ly * cardLen) + uAxis.z * (lz * cardHalfW)
        );

        // V-pleat dihedral normal tilt across midrib (`lx < 0` vs `lx > 0`)
        cardN.copy(uAxis).addScaledVector(rAxis, lx * 0.26).normalize();
        if (cardN.y < 0) cardN.negate();
        cardN.multiplyScalar(0.46)
          .addScaledVector(cloudN, 0.32)
          .addScaledVector(crownN, 0.22);
        cardN.y += 0.16;
        cardN.normalize();

        // Warm sunlit tip boost vs slightly cooler petiole base
        const tipShade = ao * (0.88 + 0.16 * v);
        pos.push(vPt.x, vPt.y, vPt.z);
        nrm.push(cardN.x, cardN.y, cardN.z);
        col.push(tipShade, tipShade * 1.01, tipShade * 0.97);
        uvs.push(u, v);
        pivots.push(pivotX, pivotY, pivotZ);
        lodAttr.push(flutter, keepRank);
      }

      for (let ti = 0; ti < CARD_TRIS.length; ti++) {
        idx.push(base + CARD_TRIS[ti]);
      }
    }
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
  if (g.boundingSphere) g.boundingSphere.radius += 2.5;
  return g;
}

// Injects:
//  1. Continuous distance morph LOD (22m -> 54m: 56% of cards smoothly retract
//     into `aSprayPivot` while 44% expand 1.42x to maintain full canopy volume)
//  2. Travelling woodland wind gusts + individual stalk flutter
//  3. Distance mip-coverage preservation so horizon trees never thin out
function applySprayShader(material, keyTag, isDepth = false) {
  const treeUniforms = { uTime: { value: 0 } };
  material.userData.treeUniforms = treeUniforms;
  sprayMaterials.push(material);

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

         // Seamless continuous LOD morph (as in akella's 24/Nest: "Farther, lighter")
         ${isDepth ? 'float camDist = 0.0;' : 'float camDist = length(worldBase - cameraPosition);'}
         float lodT = smoothstep(22.0, 54.0, camDist);
         float morphScale = 1.0;
         if (keepRank > 0.44) {
           float dropStart = (keepRank - 0.44) * 0.55;
           morphScale = 1.0 - smoothstep(dropStart, dropStart + 0.52, lodT);
         } else {
           morphScale = mix(1.0, 1.42, lodT);
         }

         vec3 relFromPivot = transformed - aSprayPivot;
         if (morphScale < 0.02) {
           transformed = aSprayPivot;
         } else {
           transformed = aSprayPivot + relFromPivot * morphScale;

           // Travelling forest gust wave + per-leaf stalk twist/flutter
           float gustPhase = dot(worldBase.xz, vec2(0.055, 0.038)) - uTime * 1.25;
           float gust = 0.45 + 0.55 * (sin(gustPhase) * 0.5 + 0.5);
           float limbPh = worldBase.x * 0.37 + worldBase.z * 0.29 + aSprayPivot.y * 0.45;
           float branchSway = (sin(uTime * 1.15 + limbPh) + 0.35 * sin(uTime * 2.4 + limbPh * 2.1))
                            * 0.11 * gust * clamp(aSprayPivot.y * 0.12, 0.0, 1.4) / instScale;
           float stalkFlutter = sin(uTime * 3.6 + dot(aSprayPivot, vec3(3.1, 2.7, 3.5)) + worldBase.x)
                              * 0.045 * gust * tipFlutter / instScale;

           transformed.x += branchSway + stalkFlutter;
           transformed.z += branchSway * 0.68 - stalkFlutter * 0.6;
           transformed.y += stalkFlutter * 0.55;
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
           diffuseColor.a = clamp(diffuseColor.a * (1.0 + lod * 0.26), 0.0, 1.0);
         }`
      );
    }
  };

  material.customProgramCacheKey = function () {
    return `${prevKey ? prevKey.call(this) : ''}-pipespray-${keyTag}-${isDepth ? 'd' : 'c'}`;
  };
  return material;
}

function makeSprayMaterial(tex, keyTag) {
  const mat = new THREE.MeshStandardMaterial({
    map: tex.map,
    alphaMap: tex.alphaMap,
    vertexColors: true,
    alphaTest: 0.44,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.88,
    metalness: 0.0,
  });
  keepAuthoredNormals(mat);
  applySprayShader(mat, keyTag, false);
  mat.userData.canopy = true;

  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    alphaMap: tex.alphaMap,
    alphaTest: 0.46,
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
