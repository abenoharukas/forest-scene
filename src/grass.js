import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyGrassWind, keepAuthoredNormals } from './wind.js';
import { meadowColor, GRASS_ROOT } from './ground.js';
import { terrainHeight, woodlandDensity } from './terrain.js';
import { streamAt, levelAt, halfWidthAt, inWater, inStructureFootprint } from './streamPath.js';

// ============================================================================
// Cozy Country Lush Continuous Silky Meadow Grass (`src/grass.js`)
//   - High-density 11-blade arching grass tufts (`0.44m–0.88m` tall) running
//     continuously across hillsides right down to the rocky stream shoreline
//     so boulders, 3D pink lupine drifts, and 3D white wildflowers sit nestled
//     naturally inside tall sunlit yellow-olive grass!
// ============================================================================

const ATTEMPTS_PER_M2 = 2.38;
const TUFTS_PER_SAMPLE = 2;

export function createGrass(scene, { radius }) {
  const geo = buildTuftGeometry();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.userData.isGrass = true;
  applyGrassWind(mat, { strength: 0.18, heightFactor: 1.45 });
  keepAuthoredNormals(mat);

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const cells = [];

  function build(cell) {
    const attempts = Math.round(ATTEMPTS_PER_M2 * cell.size * cell.size);
    const mats = [];
    const cols = [];

    for (let a = 0; a < attempts; a++) {
      const x = cell.x0 + Math.random() * cell.size;
      const z = cell.z0 + Math.random() * cell.size;
      if (inStructureFootprint(x, z)) continue;
      const { d: sd, t } = streamAt(x, z);

      const bankD = sd - halfWidthAt(t);
      const bankK = 0.78 + 0.22 * THREE.MathUtils.smoothstep(bankD, 0.2, 4.5);
      const uplandFloor = 0.56 + 0.26 * THREE.MathUtils.clamp(1.25 - woodlandDensity(x, z), 0, 1);
      const keep = Math.max(THREE.MathUtils.clamp(1.62 - bankD / 78, 0, 1), uplandFloor) * bankK;
      if (Math.random() > keep) continue;

      const h = terrainHeight(x, z);
      if (h < levelAt(t) + 0.08) continue;
      if (inWater(x, z, -1.8)) continue;

      for (let k = 0; k < TUFTS_PER_SAMPLE; k++) {
        const tx = x + (k ? (Math.random() - 0.5) * 0.82 : 0);
        const tz = z + (k ? (Math.random() - 0.5) * 0.82 : 0);
        if (k && inStructureFootprint(tx, tz)) continue;
        const th = k ? terrainHeight(tx, tz) : h;
        if (th < levelAt(t) + 0.06) continue;

        const s = (0.86 + Math.random() * 0.38) * (0.85 + 0.15 * THREE.MathUtils.smoothstep(bankD, 0, 4.5));
        dummy.position.set(tx, th - 0.05, tz);
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        dummy.scale.set(s, s * (0.94 + Math.random() * 0.34), s);
        dummy.updateMatrix();

        meadowColor(tx, tz, col);
        col.offsetHSL((Math.random() - 0.5) * 0.016, 0, (Math.random() - 0.5) * 0.045);

        mats.push(dummy.matrix.clone());
        cols.push(col.clone());
      }
    }

    if (!mats.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
    mesh.receiveShadow = true;
    for (let i = 0; i < mats.length; i++) {
      mesh.setMatrixAt(i, mats[i]);
      mesh.setColorAt(i, cols[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);

    const entry = { mesh, full: mats.length, centre: new THREE.Vector2(cell.cx, cell.cz) };
    cells.push(entry);
    dirty = true;
    return entry;
  }

  function dispose(entry) {
    if (!entry) return;
    scene.remove(entry.mesh);
    entry.mesh.dispose();
    const i = cells.indexOf(entry);
    if (i >= 0) cells.splice(i, 1);
  }

  const lastCam = new THREE.Vector2(Infinity, Infinity);
  const camXZ = new THREE.Vector2();
  let dirty = true;

  return {
    material: mat,
    layer: { id: 'grass', radius, build, dispose },
    update(camera) {
      camXZ.set(camera.position.x, camera.position.z);
      if (!dirty && camXZ.distanceToSquared(lastCam) < 2.25) return;
      dirty = false;
      lastCam.copy(camXZ);
      for (const c of cells) {
        const dist = c.centre.distanceTo(camXZ);
        const f = THREE.MathUtils.clamp(1 - (dist - 68) / 132, 0.20, 1);
        c.mesh.count = Math.ceil(c.full * f);
      }
    },
  };
}

// One tuft = 11 slender curved blades fanning out like Cozy Country's lush tall meadow
function buildTuftGeometry() {
  const blades = [];
  const BLADES = 11;
  for (let i = 0; i < BLADES; i++) {
    const ang = (i / BLADES) * Math.PI * 2 + Math.random() * 0.68;
    const lean = 0.20 + Math.random() * 0.34;
    const height = 0.45 + Math.random() * 0.43;
    blades.push(buildBlade(ang, lean, height, Math.random() * 0.28));
  }
  const geo = mergeGeometries(blades, false);

  const n = geo.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  n.needsUpdate = true;
  return geo;
}

function buildBlade(ang, lean, height, baseOff) {
  const wBase = 0.064;
  const dx = Math.cos(ang), dz = Math.sin(ang);
  const px = -dz, pz = dx;
  const ox = dx * baseOff, oz = dz * baseOff;

  const p = [];
  const cols = [];
  const SEG = 3;
  for (let k = 0; k <= SEG; k++) {
    const t = k / SEG;
    const out = lean * height * t * t * 1.38;
    const y = height * (t - lean * 0.30 * t * t);
    const w = wBase * (1 - Math.pow(t, 0.90));
    const cx = ox + dx * out, cz = oz + dz * out;
    if (k < SEG) p.push(cx - px * w, y, cz - pz * w, cx + px * w, y, cz + pz * w);
    else p.push(cx, y, cz);

    // Rich deep-emerald grass root transitioning to fresh sunlit summer green tips (refs 30, 33, 46)
    const r = THREE.MathUtils.lerp(GRASS_ROOT * 0.78, 1.08, t);
    const g = THREE.MathUtils.lerp(GRASS_ROOT * 0.94, 1.32, t);
    const b = THREE.MathUtils.lerp(GRASS_ROOT * 0.88, 0.76, t);
    cols.push(r, g, b);
    if (k < SEG) cols.push(r, g, b);
  }
  const idx = [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6];

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(p.length).fill(0), 3));
  g.setIndex(idx);
  return g;
}
