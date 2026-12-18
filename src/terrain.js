import * as THREE from 'three';
import { smoothTerrainStreamField, waterLevelAt } from './streamPath.js';

export function woodlandDensity(x, z) {
  const macro = Math.sin(x * 0.019 + z * 0.014 + 0.8) * 0.5
              + Math.cos(x * 0.013 - z * 0.021 - 1.4) * 0.5;
  const meso = Math.sin(x * 0.058 - z * 0.047 + 2.3) * 0.5
             + Math.cos(x * 0.043 + z * 0.064 - 0.6) * 0.5;
  const raw = 0.5 + 0.34 * macro + 0.22 * meso;
  return 0.28 + 1.04 * smoothstep(0.12, 0.88, raw);
}

/**
 * Unified C^2 Smooth Cozy Country Pastoral Valley & Brook Terrain (`src/terrain.js`):
 *   - Parameterized by signed shoreline distance `s = d - bed` from `smoothTerrainStreamField`:
 *     - At `s = 0` (`d = bed`): elevation meets the waterline smoothly (`lvlChannel - 0.04`),
 *       so the water ribbon (`w = hw + 2.7`) always terminates naturally on a gentle shore.
 *     - For `s > 0` (grassy banks & hillsides): rises gently (`12°–22°`, zero ditch walls,
 *       zero Voronoi bend cliffs) into rolling Cozy Country meadows and upland knolls.
 *     - For `s < 0` (wet cobble streambed): dishes gently down `1.15m–1.60m` toward `d = 0`.
 */
export function terrainHeight(x, z) {
  const { d, bed, lvlChannel, lvlMacro } = smoothTerrainStreamField(x, z);
  const s = d - bed; // < 0 inside wet brook, 0 at shoreline, > 0 on grassy bank
  const bankDist = Math.max(0, s);

  const chanWeight = 1.0 - smoothstep(0.0, 14.0, bankDist);
  const baseLvl = THREE.MathUtils.lerp(lvlMacro, lvlChannel, chanWeight);

  // Start right near waterline at s = 0, rising gently onto walkable grassy banks & rolling hills
  let h = baseLvl - 0.04
        + 0.76 * smoothstep(0.0, 5.4, bankDist)
        + 13.8 * smoothstep(2.4, 96.0, bankDist);

  // Soft natural meadow undulations fading smoothly to zero at the water's edge
  const rough = smoothstep(0.5, 16.0, bankDist);
  h += (Math.sin(x * 0.040) * 0.88 + Math.cos(z * 0.044) * 0.76 + Math.sin(x * 0.105 + z * 0.092) * 0.30) * rough;

  // Rolling Cozy Country grassy knolls & distant upland hills
  h += Math.sin(x * 0.020 + 1.3) * Math.cos(z * 0.023 + 0.5) * 2.3 * smoothstep(8.0, 34.0, bankDist);
  h += Math.sin(x * 0.0085 - 0.7) * Math.cos(z * 0.0095 + 1.1) * 3.5 * smoothstep(36.0, 130.0, bankDist);

  // Gentle dish-shaped cobble riverbed inside the brook (s < 0)
  if (s < 0.0) {
    const bedSpan = Math.max(5.0, bed * 0.88);
    const k = THREE.MathUtils.clamp(-s / bedSpan, 0, 1);
    const centerDepth = 1.18 + 0.44 * smoothstep(6.0, 19.0, bed);
    h -= centerDepth * smoothstep(0.0, 1.0, k);
  }

  return h;
}

export function isLand(x, z, margin = 0.8) {
  return terrainHeight(x, z) > waterLevelAt(x, z) + margin;
}

function smoothstep(a, b, x) {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
