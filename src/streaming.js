import * as THREE from 'three';
import { cellSeed, withSeed } from './rng.js';

export const CELL = 100;
const FRAME_BUDGET_MS = 6;
const RESCAN_DIST = CELL * 0.5;

export const cellIndex = (v, size = CELL) => Math.floor(v / size);
export const cellCentre = (i, size = CELL) => (i + 0.5) * size;

// Assign nearest-first negative renderOrder (-90 .. -1) to opaque / alpha-tested
// cell meshes ("Nearest first. Copies are drawn from the eye outward, so most of
// what is behind is never shaded", akella 24/Nest).
function applyRenderOrder(built, order) {
  if (!built) return;
  if (Array.isArray(built)) {
    for (let i = 0; i < built.length; i++) {
      if (built[i]?.isObject3D) built[i].renderOrder = order;
    }
  } else if (built.isObject3D) {
    built.renderOrder = order;
  } else if (built.mesh?.isObject3D) {
    built.mesh.renderOrder = order;
  }
}

export function createStreaming() {
  const layers = [];

  function register({ id, radius, build, dispose, lod = null, size = CELL }) {
    layers.push({
      id,
      radius,
      build,
      dispose,
      lod,
      size,
      loaded: new Map(),
      reach: Math.ceil(radius / size),
    });
    return layers.length - 1;
  }

  const queue = [];
  const queued = new Set();
  const lastScan = new THREE.Vector2(Infinity, Infinity);
  const lastOrderPos = new THREE.Vector2(Infinity, Infinity);
  const scanAt = new THREE.Vector2();
  let onLoad = null;

  function updateFrontToBackOrders(camX, camZ) {
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const size = layer.size;
      // Trees & ground occlude the largest screen area -> draw slightly ahead of small flowers
      const layerBias = layer.id === 'treesNear' || layer.id === 'ground' ? -2 : 0;
      for (const [key, entry] of layer.loaded) {
        const [i, j] = key.split(',');
        const dist = Math.hypot(cellCentre(+i, size) - camX, cellCentre(+j, size) - camZ);
        const order = Math.min(-1, Math.max(-92, -90 + Math.floor(dist / 9) + layerBias));
        applyRenderOrder(entry.built, order);
      }
    }
  }

  function rescan(camX, camZ) {
    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const size = layer.size;
      const ci = cellIndex(camX, size);
      const cj = cellIndex(camZ, size);
      const r = layer.reach;
      const r2 = layer.radius * layer.radius;

      const dropAt = (layer.radius + size) * (layer.radius + size);
      for (const [key, entry] of layer.loaded) {
        const [i, j] = key.split(',');
        const dx = cellCentre(+i, size) - camX;
        const dz = cellCentre(+j, size) - camZ;
        const d2 = dx * dx + dz * dz;
        if (d2 > dropAt) {
          layer.dispose(entry.built);
          layer.loaded.delete(key);
        } else if (layer.lod && layer.lod(Math.sqrt(d2)) !== entry.lod) {
          const qk = `${li}:${key}`;
          if (!queued.has(qk)) {
            queued.add(qk);
            queue.push({ li, i: +i, j: +j, key, qk, d2, replace: true });
          }
        }
      }

      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          const dx = cellCentre(i, size) - camX;
          const dz = cellCentre(j, size) - camZ;
          const d2 = dx * dx + dz * dz;
          if (d2 > r2) continue;
          const key = `${i},${j}`;
          if (layer.loaded.has(key)) continue;
          const qk = `${li}:${key}`;
          if (queued.has(qk)) continue;
          queued.add(qk);
          queue.push({ li, i, j, key, qk, d2 });
        }
      }
    }

    queue.sort((a, b) => a.d2 - b.d2);
  }

  return {
    register,
    pending: () => queue.length,
    onCellLoaded(fn) { onLoad = fn; },

    update(camera) {
      const camX = camera.position.x;
      const camZ = camera.position.z;

      scanAt.set(camX, camZ);
      if (scanAt.distanceToSquared(lastScan) > RESCAN_DIST * RESCAN_DIST) {
        lastScan.copy(scanAt);
        rescan(camX, camZ);
      }

      let built = 0;
      const start = performance.now();
      while (queue.length && performance.now() - start < FRAME_BUDGET_MS) {
        const job = queue.shift();
        queued.delete(job.qk);
        const layer = layers[job.li];
        const existing = layer.loaded.get(job.key);
        if (existing && !job.replace) continue;
        if (!existing && job.replace) continue;

        const size = layer.size;
        const dx = cellCentre(job.i, size) - camX;
        const dz = cellCentre(job.j, size) - camZ;
        const dist = Math.hypot(dx, dz);
        const lod = layer.lod ? layer.lod(dist) : null;
        if (existing && lod === existing.lod) continue;

        const result = withSeed(cellSeed(job.i, job.j, job.li), () => layer.build({
          i: job.i,
          j: job.j,
          x0: job.i * size,
          z0: job.j * size,
          cx: cellCentre(job.i, size),
          cz: cellCentre(job.j, size),
          size,
          lod,
        }));
        if (existing) layer.dispose(existing.built);

        const order = Math.min(-1, Math.max(-92, -90 + Math.floor(dist / 9)));
        applyRenderOrder(result, order);
        layer.loaded.set(job.key, { built: result, lod });
        built++;
      }

      if (built || scanAt.distanceToSquared(lastOrderPos) > 12 * 12) {
        lastOrderPos.copy(scanAt);
        updateFrontToBackOrders(camX, camZ);
      }
      if (built && onLoad) onLoad();
    },

    stats() {
      return layers.map((l) => ({ id: l.id, cells: l.loaded.size }));
    },

    loadedKeys(id) {
      const layer = layers.find((l) => l.id === id);
      return layer ? [...layer.loaded.keys()] : [];
    },
  };
}
