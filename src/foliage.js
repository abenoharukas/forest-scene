import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyWind, keepAuthoredNormals } from './wind.js';
import { cellSeed, withSeed } from './rng.js';
import { terrainHeight, woodlandDensity } from './terrain.js';
import {
  streamCurve, streamAt, levelAt, halfWidthAt, inWater,
  STREAM_LENGTH, tOfArc,
} from './streamPath.js';
import {
  makeFlowerSpikeTexture, makeMeadowFlowerTexture,
  makeFlowerBushTexture, makeSedgeTexture, makeLeafFillTexture,
} from './textures.js';
import { makeBlobGeo } from './trees.js';

// Undergrowth accents upgraded with:
//   - Split colour + alphaMap textures (`alphaToCoverage: true`) so WebGL2 4x MSAA
//     renders silky subpixel botanical edges with zero black mipmap fringes;
//   - 3-card 60-degree star fans + baked root-to-tip vertex AO (`0.54 -> 1.0`) so
//     flower stems and sedge bases nestle naturally into the turf instead of
//     reading as pasted 2D paper cutouts.

const RATE = {
  gardenClusters: 0.19607,
  spikeClusters: 0.06127,
  flowerAttempts: 0.05935,
  bushAttempts: 0.00301,
};

export function createFoliage(scene) {
  const dummy = new THREE.Object3D();

  function bankPoint(t, side, extra = 0) {
    const p = streamCurve.getPointAt(t);
    const tan = streamCurve.getTangentAt(t);
    const bx = -tan.z, bz = tan.x;
    const bl = Math.hypot(bx, bz) || 1;
    const hw = halfWidthAt(t);
    const lvl = levelAt(t);
    for (let off = hw; off < hw + 15.0; off += 0.4) {
      const x = p.x + (bx / bl) * off * side;
      const z = p.z + (bz / bl) * off * side;
      if (terrainHeight(x, z) > lvl + 0.12) {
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

  // --- 1. Bank garden: blossom bushes + overhanging sedge ---
  const garden = (() => {
    const species = [
      { tex: makeFlowerBushTexture('#c8448a'), geo: bushCards(), s: [0.42, 0.76], bush: true },
      { tex: makeFlowerBushTexture('#8254c4'), geo: bushCards(), s: [0.40, 0.72], bush: true },
      { tex: makeFlowerBushTexture('#d86294'), geo: bushCards(), s: [0.38, 0.68], bush: true },
      { tex: makeSedgeTexture(), geo: starCards(1.9, 1.55, 3), s: [0.82, 1.55], bush: false },
    ];
    for (const sp of species) {
      sp.mat = new THREE.MeshStandardMaterial({
        map: sp.tex.map,
        alphaMap: sp.tex.alphaMap,
        vertexColors: true,
        alphaTest: 0.42,
        alphaToCoverage: true,
        side: THREE.DoubleSide,
        roughness: 0.94,
      });
      applyWind(sp.mat, { strength: sp.bush ? 0.09 : 0.20, freq: 1.7, heightFactor: 0.4 });
      keepAuthoredNormals(sp.mat);
      if (sp.bush) {
        sp.depthMat = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          alphaMap: sp.tex.alphaMap,
          alphaTest: 0.46,
        });
      }
    }

    function build(cell, out) {
      const placements = species.map(() => []);
      overSpans(cell, RATE.gardenClusters, (t) => {
        const side = Math.random() < 0.5 ? 1 : -1;
        const si = Math.random() < 0.45 ? 3 : (Math.random() * 3) | 0;
        const centre = bankPoint(t, side, si === 3 ? Math.random() * 0.8 : 0.6 + Math.random() * 2.2);
        if (!centre) return;
        const n = 2 + ((Math.random() * 3) | 0);
        for (let k = 0; k < n; k++) {
          const x = centre.x + (Math.random() - 0.5) * 3.2;
          const z = centre.z + (Math.random() - 0.5) * 3.2;
          const h = terrainHeight(x, z);
          if (h < levelAt(streamAt(x, z).t) + 0.1) continue;
          if (inWater(x, z, 0.1)) continue;
          placements[si].push({ x, z, h });
        }
      });

      species.forEach((sp, si) => {
        const list = placements[si];
        if (!list.length) return;
        const mesh = new THREE.InstancedMesh(sp.geo, sp.mat, list.length);
        mesh.receiveShadow = true;
        if (sp.bush) {
          mesh.castShadow = true;
          mesh.customDepthMaterial = sp.depthMat;
        }
        list.forEach((f, i) => {
          const s = sp.s[0] + Math.random() * (sp.s[1] - sp.s[0]);
          dummy.position.set(f.x, f.h - (sp.bush ? 0.16 : 0.08), f.z);
          dummy.rotation.set((Math.random() - 0.5) * 0.14, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.14);
          dummy.scale.set(s, s * (0.86 + Math.random() * 0.28), s);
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

  // --- 2. Lupine blossom spikes (3-plane star fan with root AO) ---
  const spikes = (() => {
    const variants = [
      makeFlowerSpikeTexture('#6d48a0', '#cfa0e2'),
      makeFlowerSpikeTexture('#ac528a', '#ecb6d2'),
    ].map((tex) => {
      const geo = starCards(0.95, 2.05, 3);
      const mat = new THREE.MeshStandardMaterial({
        map: tex.map,
        alphaMap: tex.alphaMap,
        vertexColors: true,
        alphaTest: 0.42,
        alphaToCoverage: true,
        side: THREE.DoubleSide,
        roughness: 0.9,
      });
      applyWind(mat, { strength: 0.22, freq: 2.0, heightFactor: 0.48 });
      keepAuthoredNormals(mat);
      return { geo, mat };
    });

    function build(cell, out) {
      for (const v of variants) {
        const positions = [];
        overSpans(cell, RATE.spikeClusters, (t) => {
          const p = streamCurve.getPointAt(t);
          const tan = streamCurve.getTangentAt(t);
          const bx = -tan.z, bz = tan.x;
          const bl = Math.hypot(bx, bz) || 1;
          const side = Math.random() < 0.5 ? 1 : -1;
          const off = halfWidthAt(t) + 2 + Math.random() * 6.5;
          const cx = p.x + (bx / bl) * off * side;
          const cz = p.z + (bz / bl) * off * side;
          const n = 6 + ((Math.random() * 10) | 0);
          for (let k = 0; k < n; k++) {
            const x = cx + (Math.random() - 0.5) * 7;
            const z = cz + (Math.random() - 0.5) * 7;
            const h = terrainHeight(x, z);
            if (h < levelAt(streamAt(x, z).t) + 0.4) continue;
            if (inWater(x, z, 0.3)) continue;
            positions.push({ x, z, h });
          }
        });
        if (!positions.length) continue;
        const mesh = new THREE.InstancedMesh(v.geo, v.mat, positions.length);
        mesh.receiveShadow = true;
        for (let i = 0; i < positions.length; i++) {
          const f = positions[i];
          const s = 0.68 + Math.random() * 0.58;
          dummy.position.set(f.x, f.h - 0.12, f.z);
          dummy.rotation.set((Math.random() - 0.5) * 0.1, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.1);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        scene.add(mesh);
        out.push(mesh);
      }
    }

    return { build, materials: variants.map((v) => v.mat) };
  })();

  // --- 3. Meadow wildflowers (stemmed daisies & buttercups rooted in turf) ---
  const meadow = (() => {
    const tex = makeMeadowFlowerTexture();
    const geo = starCards(0.86, 0.78, 3);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      alphaMap: tex.alphaMap,
      vertexColors: true,
      alphaTest: 0.42,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.9,
    });
    applyWind(mat, { strength: 0.18, freq: 1.9, heightFactor: 0.55 });
    keepAuthoredNormals(mat);

    function build(cell, out) {
      const size = cell.size;
      const x0 = cell.cx - size / 2, z0 = cell.cz - size / 2;
      const want = RATE.flowerAttempts * size * size;
      const attempts = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
      const mats = [];
      for (let a = 0; a < attempts; a++) {
        const x = x0 + Math.random() * size;
        const z = z0 + Math.random() * size;
        const { d: sd, t } = streamAt(x, z);
        const bankDist = Math.max(0, sd - halfWidthAt(t));
        const glade = THREE.MathUtils.clamp(1.36 - woodlandDensity(x, z) * 0.70, 0.28, 1.0);
        const keep = Math.max(THREE.MathUtils.clamp(1.45 - bankDist / 52, 0, 1), 0.24 + 0.50 * glade);
        if (Math.random() > keep) continue;
        const h = terrainHeight(x, z);
        if (h < levelAt(t) + 0.35) continue;
        if (inWater(x, z, 0.3)) continue;
        // Rooted right at ground height (stems grow up from y=0 in new 256px texture!)
        dummy.position.set(x, h - 0.06, z);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.setScalar(0.68 + Math.random() * 0.68);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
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

  // --- 4. Woodland understory shrub mounds ---
  const bushes = (() => {
    const leafTex = makeLeafFillTexture(['#547228', '#75933a', '#9bb650']);
    const blobMat = new THREE.MeshStandardMaterial({
      map: leafTex,
      roughness: 0.95,
    });
    applyWind(blobMat, { strength: 0.07, freq: 1.4, heightFactor: 0.3 });
    const BLOBS = 5;
    const blobGeo = makeBlobGeo();

    const mTex = makeMeadowFlowerTexture();
    const flowerMat = new THREE.MeshStandardMaterial({
      map: mTex.map,
      alphaMap: mTex.alphaMap,
      vertexColors: true,
      alphaTest: 0.42,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      roughness: 0.9,
    });
    applyWind(flowerMat, { strength: 0.14, freq: 1.9, heightFactor: 0.55 });
    keepAuthoredNormals(flowerMat);
    const FLOWERS = 3;
    const flowerGeo = starCards(0.55, 0.52, 2);
    const col = new THREE.Color();

    function build(cell, out) {
      const size = cell.size;
      const x0 = cell.cx - size / 2, z0 = cell.cz - size / 2;
      const want = RATE.bushAttempts * size * size;
      const attempts = Math.floor(want) + (Math.random() < want % 1 ? 1 : 0);
      const spots = [];
      for (let a = 0; a < attempts; a++) {
        const x = x0 + Math.random() * size;
        const z = z0 + Math.random() * size;
        const { d: sd, t } = streamAt(x, z);
        const bankDist = sd - halfWidthAt(t);
        if (bankDist < 1.2) continue;
        const bushKeep = bankDist < 65
          ? 1.0
          : THREE.MathUtils.clamp(0.30 + 0.52 * woodlandDensity(x, z), 0.34, 0.92);
        if (Math.random() > bushKeep) continue;
        const h = terrainHeight(x, z);
        if (h < levelAt(t) + 0.4) continue;
        if (inWater(x, z, 0.9)) continue;
        spots.push({ x, z, h, s: 0.6 + Math.random() * 0.85 });
      }
      if (!spots.length) return;

      const blobs = new THREE.InstancedMesh(blobGeo, blobMat, spots.length * BLOBS);
      blobs.castShadow = true;
      blobs.receiveShadow = true;
      let bi = 0;
      for (const f of spots) {
        for (let i = 0; i < BLOBS; i++) {
          const a = (i / BLOBS) * Math.PI * 2 + Math.random();
          const r = (i === 0 ? 0 : 0.52 + Math.random() * 0.34) * f.s;
          dummy.position.set(
            f.x + Math.cos(a) * r,
            f.h + (0.22 + Math.random() * 0.14) * f.s,
            f.z + Math.sin(a) * r
          );
          dummy.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.4);
          const k = (0.88 + Math.random() * 0.48) * f.s;
          dummy.scale.set(k, k * 0.58, k);
          dummy.updateMatrix();
          blobs.setMatrixAt(bi, dummy.matrix);
          col.setHSL(0.22 + Math.random() * 0.05, 0.34 + Math.random() * 0.12, 0.52 + Math.random() * 0.14);
          blobs.setColorAt(bi, col);
          bi++;
        }
      }
      blobs.instanceMatrix.needsUpdate = true;
      if (blobs.instanceColor) blobs.instanceColor.needsUpdate = true;
      blobs.computeBoundingSphere();
      scene.add(blobs);
      out.push(blobs);

      const flowers = new THREE.InstancedMesh(flowerGeo, flowerMat, spots.length * FLOWERS);
      flowers.receiveShadow = true;
      let fi = 0;
      for (const f of spots) {
        for (let i = 0; i < FLOWERS; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 0.46 * f.s;
          dummy.position.set(
            f.x + Math.cos(a) * r,
            f.h + (0.36 + Math.random() * 0.18) * f.s,
            f.z + Math.sin(a) * r
          );
          dummy.rotation.set(0, Math.random() * Math.PI, 0);
          dummy.scale.setScalar((0.52 + Math.random() * 0.36) * f.s);
          dummy.updateMatrix();
          flowers.setMatrixAt(fi, dummy.matrix);
          fi++;
        }
      }
      flowers.instanceMatrix.needsUpdate = true;
      flowers.computeBoundingSphere();
      scene.add(flowers);
      out.push(flowers);
    }

    return { build, materials: [blobMat, flowerMat] };
  })();

  const sections = [garden, spikes, meadow, bushes];
  const allMaterials = sections.flatMap((s) => s.materials);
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

// Star-fanned curved botanical cards with baked root-to-tip vertex AO (`0.54 -> 1.04`)
function starCards(w, h, count = 3) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const card = new THREE.PlaneGeometry(w, h, 1, 2);
    card.translate(0, h / 2, 0);
    // Gentle outward botanical arch
    const pos = card.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      const yFrac = THREE.MathUtils.clamp(pos.getY(k) / h, 0, 1);
      pos.setZ(k, pos.getZ(k) + Math.sin(yFrac * Math.PI) * w * 0.08);
      const ao = THREE.MathUtils.lerp(0.54, 1.04, Math.pow(yFrac, 0.75));
      cols[k * 3] = ao * 0.96;
      cols[k * 3 + 1] = ao;
      cols[k * 3 + 2] = ao * 0.94;
    }
    card.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    card.rotateY((i / count) * Math.PI);
    parts.push(card);
  }
  const g = mergeGeometries(parts, false);
  const nrm = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let k = 0; k < nrm.count; k++) {
    v.set(nrm.getX(k) * 0.35, 0.92, nrm.getZ(k) * 0.35).normalize();
    nrm.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}

function bushCards() {
  const parts = [];
  for (let i = 0; i < 10; i++) {
    const s = 1.55 + Math.random() * 1.15;
    const card = new THREE.PlaneGeometry(s, s);
    card.rotateX(-Math.PI / 2 + (Math.random() - 0.5) * 1.05);
    card.rotateY(Math.random() * Math.PI);
    card.rotateZ((Math.random() - 0.5) * 0.45);
    const px = (Math.random() - 0.5) * 2.1;
    const py = 0.48 + Math.random() * 1.25;
    const pz = (Math.random() - 0.5) * 2.1;
    card.translate(px, py, pz);

    const pos = card.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const out = new THREE.Vector3(px, py + 0.65, pz).normalize();
    const n = card.attributes.normal;
    for (let k = 0; k < n.count; k++) {
      n.setXYZ(k, out.x, out.y, out.z);
      const ao = THREE.MathUtils.clamp(0.58 + 0.44 * (pos.getY(k) / 2.1), 0.55, 1.04);
      cols[k * 3] = ao;
      cols[k * 3 + 1] = ao;
      cols[k * 3 + 2] = ao;
    }
    card.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    parts.push(card);
  }
  return mergeGeometries(parts, false);
}
