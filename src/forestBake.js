import * as THREE from 'three';
import { terrainHeight, woodlandDensity } from './terrain.js';
import { streamAt, levelAt, halfWidthAt, streamCurve, inWater, HOME_T } from './streamPath.js';

// ============================================================================
// Forest Ecological Lattice + Continuous Deep Opacity Map + Ground AO Bake
// Inspired by Yuri Artiukh's Codevember 2026 Day 24 ("Nest"):
//   1. Deterministic jittered lattice (`TREE_CELL = 8.8m`) with O(1) neighbor
//      queries so neighboring crowns practice real CROWN SHYNESS — keeping a
//      ragged open sky channel along their shared midline where sun shafts fall.
//   2. Startup / camera-windowed 4-channel Continuous Deep Opacity Map
//      (`uDeepSunMap`, 512x512 RGBA16F in sun-ray orthographic space) recording
//      [zEntry, zExit, leafOpticalDepth, barkOpticalDepth] along every sun ray.
//      Inner crown leaves receive dim green-filtered transmitted sun; forest
//      floor and trunks get dappled sun flecks; mid-air haze raymarches shafts
//      in 1 texture lookup per step.
//   3. Ground Sky-AO & Contact-AO Bake (`uGroundBakeMap`, 512x512 RGBA8) so
//      every trunk flare, boulder base, grass tuft, and wildflower is grounded.
// ============================================================================

export const TREE_CELL = 8.8;
export const REFRACT_LAYER = 1;

const SUN_TEX_SIZE = 256;
const SUN_HALF_EXTENT = 136.0; // 272m x 272m sun-beam slab (hardware bilinear filtered)

const GROUND_TEX_SIZE = 256;
const GROUND_HALF_EXTENT = 148.0; // 296m x 296m valley AO window

// Species structural envelopes (shared with trees.js so shadow/AO bake and 3D
// pipe-model geometry match 1-to-1).
export const SPECIES_META = {
  beech: {
    tier: 'near',
    crownBase: 3.6,
    crownTop: 13.8,
    radius: 4.1,
    leafDensity: 1.05,
    trunkR: 0.36,
  },
  tallBeech: {
    tier: 'near',
    crownBase: 4.6,
    crownTop: 17.2,
    radius: 4.5,
    leafDensity: 1.12,
    trunkR: 0.42,
  },
  ginkgo: {
    tier: 'near',
    crownBase: 3.1,
    crownTop: 11.8,
    radius: 3.5,
    leafDensity: 0.92,
    trunkR: 0.34,
  },
  mapleOrange: {
    tier: 'near',
    crownBase: 2.8,
    crownTop: 11.2,
    radius: 3.6,
    leafDensity: 0.98,
    trunkR: 0.32,
  },
  mapleRed: {
    tier: 'near',
    crownBase: 2.7,
    crownTop: 10.6,
    radius: 3.4,
    leafDensity: 0.96,
    trunkR: 0.30,
  },
  sapling: {
    tier: 'near',
    crownBase: 1.5,
    crownTop: 6.4,
    radius: 2.2,
    leafDensity: 0.72,
    trunkR: 0.16,
  },
  farBeech: {
    tier: 'far',
    crownBase: 3.8,
    crownTop: 15.2,
    radius: 4.3,
    leafDensity: 1.05,
    trunkR: 0.38,
  },
  farGold: {
    tier: 'far',
    crownBase: 3.1,
    crownTop: 12.0,
    radius: 3.6,
    leafDensity: 0.92,
    trunkR: 0.34,
  },
  farMaple: {
    tier: 'far',
    crownBase: 2.9,
    crownTop: 11.4,
    radius: 3.5,
    leafDensity: 0.95,
    trunkR: 0.32,
  },
};

function hash2(gx, gz, salt = 0) {
  let h = Math.imul(gx, 0x27d4eb2d) ^ Math.imul(gz, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const camHome = streamCurve.getPointAt(HOME_T);
const CAM_CLEAR_X = camHome.x - 5.5;
const CAM_CLEAR_Z = camHome.z + 23.5;

// Cache recently queried lattice sites so streaming + crown shyness + light bake
// share computed tree records with zero redundant terrain queries.
const siteCache = new Map();
const MAX_SITE_CACHE = 24000;

export function getRawTreeSite(gx, gz) {
  const key = `${gx},${gz}`;
  if (siteCache.has(key)) return siteCache.get(key);
  if (siteCache.size > MAX_SITE_CACHE) siteCache.clear();

  const h0 = hash2(gx, gz, 1);
  const h1 = hash2(gx, gz, 2);
  const h2 = hash2(gx, gz, 3);
  const h3 = hash2(gx, gz, 4);
  const h4 = hash2(gx, gz, 5);
  const h5 = hash2(gx, gz, 6);

  const x = (gx + 0.17 + 0.66 * h0) * TREE_CELL;
  const z = (gz + 0.17 + 0.66 * h1) * TREE_CELL;

  // Keep immediate opening camera clearing unobstructed so valley vista reads cleanly
  const dCam2 = (x - CAM_CLEAR_X) * (x - CAM_CLEAR_X) + (z - CAM_CLEAR_Z) * (z - CAM_CLEAR_Z);
  if (dCam2 < 14.5 * 14.5) {
    siteCache.set(key, null);
    return null;
  }

  const { d: sd, t } = streamAt(x, z);
  const hw = halfWidthAt(t);
  const bankDist = sd - hw;
  if (bankDist < 3.2) {
    siteCache.set(key, null);
    return null;
  }

  const grove = woodlandDensity(x, z); // ~0.28 in glades -> ~1.32 in dense beech stands
  const bankRamp = THREE.MathUtils.clamp((bankDist - 3.2) / 13.0 + 0.44, 0, 1);
  // Calibrated probability on an 8.8m grid (~77.4 m²/cell) to yield natural
  // sunlit glades + dense cathedral-like groves (~42% mean occupancy)
  const keepProb = bankRamp * THREE.MathUtils.clamp(grove * 0.56, 0.16, 0.78);
  if (h2 > keepProb) {
    siteCache.set(key, null);
    return null;
  }

  const y = terrainHeight(x, z);
  if (y < levelAt(t) + 0.55 || inWater(x, z, 1.8)) {
    siteCache.set(key, null);
    return null;
  }

  // Disjoint near/far tier split (64% near detailed species, 36% horizon-spanning species)
  // so crossing RADIUS.treesNear never pops or double-spawns a tree.
  const warmWave = 0.5 + 0.5 * Math.sin(x * 0.028 - z * 0.024 + 1.7);
  let species;
  let tier;
  if (h3 < 0.64) {
    tier = 'near';
    if (bankDist < 10.5 && h4 < 0.34) {
      species = 'ginkgo';
    } else if (h4 < 0.14) {
      species = 'sapling';
    } else if (h4 < 0.48) {
      species = 'beech';
    } else if (h4 < 0.72) {
      species = 'tallBeech';
    } else if (h4 < 0.72 + 0.16 * warmWave) {
      species = 'ginkgo';
    } else if (h4 < 0.88 + 0.07 * warmWave) {
      species = 'mapleOrange';
    } else {
      species = 'mapleRed';
    }
  } else {
    tier = 'far';
    if (h4 < 0.66) species = 'farBeech';
    else if (h4 < 0.85) species = 'farGold';
    else species = 'farMaple';
  }

  const meta = SPECIES_META[species];
  const scale = (0.86 + h5 * 0.34) * 1.48;
  const rot = hash2(gx, gz, 7) * Math.PI * 2;
  const variant = Math.floor(hash2(gx, gz, 8) * 3);

  const site = {
    gx,
    gz,
    x,
    y,
    z,
    rot,
    scale,
    variant,
    species,
    tier,
    crownBase: meta.crownBase * scale,
    crownTop: meta.crownTop * scale,
    crownRadius: meta.radius * scale,
    trunkR: meta.trunkR * scale,
    leafDensity: meta.leafDensity,
  };
  siteCache.set(key, site);
  return site;
}

// Query neighboring crowns around (gx, gz) for Crown Shyness channel carving.
export function getNeighborSites(gx, gz, selfX, selfZ, maxDist = 16.0) {
  const out = [];
  const rCells = Math.ceil(maxDist / TREE_CELL);
  const maxD2 = maxDist * maxDist;
  for (let dz = -rCells; dz <= rCells; dz++) {
    for (let dx = -rCells; dx <= rCells; dx++) {
      if (dx === 0 && dz === 0) continue;
      const nb = getRawTreeSite(gx + dx, gz + dz);
      if (!nb) continue;
      const ddx = nb.x - selfX;
      const ddz = nb.z - selfZ;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 > 0.01 && d2 < maxD2) {
        out.push(nb);
      }
    }
  }
  return out;
}

// Deterministic sub-crown foliage clouds (representing the 6-7 main ascending
// beech limbs' outer leaf plates, with bare inner boughs and crown-shyness
// pullback against neighboring crowns!).
const cloudCache = new Map();
export function getTreeCrownClouds(site) {
  const key = `${site.gx},${site.gz}`;
  if (cloudCache.has(key)) return cloudCache.get(key);
  if (cloudCache.size > 12000) cloudCache.clear();

  const neighbors = getNeighborSites(site.gx, site.gz, site.x, site.z, site.crownRadius * 3.1);
  const clouds = [];
  const H = site.crownTop - site.crownBase;
  const R = site.crownRadius;
  const nLimbs = site.species === 'sapling' ? 5 : 7;

  for (let k = 0; k < nLimbs; k++) {
    const hSeed = hash2(site.gx * 13 + k, site.gz * 17 - k, 19);
    const frac = (k + 0.45) / nLimbs;
    const ang = site.rot + k * 2.39996 + (hSeed - 0.5) * 0.35;
    const reach = R * (0.52 + 0.36 * Math.sin(Math.PI * Math.pow(frac, 0.72)));
    let cx = site.x + Math.cos(ang) * reach;
    let cz = site.z + Math.sin(ang) * reach;
    const cy = site.y + site.crownBase + H * (0.26 + 0.66 * frac);
    let cr = R * (0.34 + 0.10 * hSeed);

    // Crown shyness: pull limb cloud back from shared Voronoi midplane with neighbors
    // so a crisp 0.7m-1.3m ragged sky channel stays open between crowns!
    let culled = false;
    for (let ni = 0; ni < neighbors.length; ni++) {
      const nb = neighbors[ni];
      // Only tall/overlapping height tiers exhibit crown shyness with each other
      if (cy < nb.y + nb.crownBase - 1.5 || cy > nb.y + nb.crownTop + 1.5) continue;
      const vx = nb.x - site.x;
      const vz = nb.z - site.z;
      const dist = Math.hypot(vx, vz);
      if (dist < 1e-3) continue;
      const nx = vx / dist;
      const nz = vz / dist;
      // Weighted midline between the two crowns + ragged channel half-gap
      const wSelf = R / (R + nb.crownRadius);
      const channelGap = 0.52 + 0.28 * Math.sin(cx * 0.7 + cz * 0.9);
      const maxAllowed = dist * wSelf - channelGap;
      const proj = (cx - site.x) * nx + (cz - site.z) * nz;
      if (proj + cr * 0.72 > maxAllowed) {
        const pushBack = (proj + cr * 0.72) - maxAllowed;
        cx -= nx * Math.min(pushBack, reach * 0.55);
        cz -= nz * Math.min(pushBack, reach * 0.55);
        cr *= Math.max(0.55, 1.0 - pushBack / (R * 1.1));
        if (cr < 0.55) { culled = true; break; }
      }
    }
    if (!culled) {
      clouds.push({ x: cx, y: cy, z: cz, r: cr, density: site.leafDensity });
    }
  }

  // Apex crown cap (slightly offset, open below so inner limbs stay dark/bare)
  clouds.push({
    x: site.x + Math.cos(site.rot) * R * 0.12,
    y: site.y + site.crownBase + H * 0.88,
    z: site.z + Math.sin(site.rot) * R * 0.12,
    r: R * 0.42,
    density: site.leafDensity * 0.95,
  });

  cloudCache.set(key, clouds);
  return clouds;
}

// ============================================================================
// Shared Shader Uniforms & GLSL Functions for Deep Opacity + Ground AO + Air
// ============================================================================

export const GLSL_FOREST_BAKE_PARS = /* glsl */ `
  uniform sampler2D uDeepSunMap;
  uniform vec3 uSunBakeOrigin;
  uniform vec3 uSunBakeRight;
  uniform vec3 uSunBakeUp;
  uniform vec3 uSunBakeDir;
  uniform float uSunBakeHalfExtent;

  uniform sampler2D uGroundBakeMap;
  uniform vec2 uGroundBakeCenter;
  uniform float uGroundBakeHalfExtent;

  uniform vec3 uAtmoSunColor;
  uniform vec3 uAtmoSkyTop;
  uniform vec3 uAtmoSkyMid;
  uniform vec3 uAtmoSkyBottom;
  uniform float uAtmoHazeDensity;
  uniform float uAtmoShaftStrength;
  uniform float uAtmoTime;

  // Returns vec3(directSunVis, greenTransmittedGlow, leafOpticalDepth)
  vec3 sampleForestDeepSun(vec3 worldPos) {
    vec3 rel = worldPos - uSunBakeOrigin;
    float u = dot(rel, uSunBakeRight) / (2.0 * uSunBakeHalfExtent) + 0.5;
    float v = dot(rel, uSunBakeUp)    / (2.0 * uSunBakeHalfExtent) + 0.5;
    float zSun = dot(rel, uSunBakeDir);

    float edgeFade = smoothstep(0.01, 0.08, u) * (1.0 - smoothstep(0.92, 0.99, u))
                   * smoothstep(0.01, 0.08, v) * (1.0 - smoothstep(0.92, 0.99, v));
    if (edgeFade <= 0.001) return vec3(1.0, 0.0, 0.0);

    vec4 dom = texture2D(uDeepSunMap, clamp(vec2(u, v), 0.002, 0.998));
    float zEntry = dom.r;
    float zExit = dom.g;
    float leafTotal = dom.b;
    float barkTotal = dom.a;

    float span = max(zEntry - zExit, 1.1);
    float frac = clamp((zEntry - zSun) / span, 0.0, 1.0);
    float tauLeaf = leafTotal * frac;
    float tauBark = barkTotal * smoothstep(zEntry + 0.6, zEntry - 2.2, zSun);

    float directVis = exp(-tauLeaf * 1.45 - tauBark * 3.2);
    // Mid-depth leaves (tau ~ 0.5..2.6) glow with warm chlorophyll-filtered sun!
    float transBand = tauLeaf * exp(-tauLeaf * 0.62) * exp(-tauBark * 2.2);

    return vec3(
      mix(1.0, directVis, edgeFade),
      transBand * edgeFade,
      tauLeaf * edgeFade
    );
  }

  // Returns vec4(skyAO, contactAO, canopyBounce, riparianMoisture)
  vec4 sampleForestGroundBake(vec2 xz) {
    vec2 uv = (xz - uGroundBakeCenter) / (2.0 * uGroundBakeHalfExtent) + 0.5;
    float edge = smoothstep(0.01, 0.08, uv.x) * (1.0 - smoothstep(0.92, 0.99, uv.x))
               * smoothstep(0.01, 0.08, uv.y) * (1.0 - smoothstep(0.92, 0.99, uv.y));
    if (edge <= 0.001) return vec4(1.0, 1.0, 0.0, 0.0);
    vec4 g = texture2D(uGroundBakeMap, clamp(uv, 0.002, 0.998));
    return vec4(
      mix(1.0, g.r, edge),
      mix(1.0, g.g, edge),
      g.b * edge,
      g.a * edge
    );
  }

  // Volumetric morning sun-shafts (10 stratified jittered steps, first 8m clear!)
  // + smooth atmospheric aerial perspective out to the 700m horizon.
  vec3 applyForestAirLight(vec3 linearCol, vec3 worldPos, vec2 screenCoord) {
    vec3 toP = worldPos - cameraPosition;
    float dist = length(toP);
    vec3 rayDir = toP / max(dist, 1e-4);

    // Henyey-Greenstein forward scattering phase toward the sun
    float cosTheta = clamp(dot(rayDir, uSunBakeDir), -1.0, 1.0);
    float g = 0.66;
    float g2 = g * g;
    float phase = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.02), 1.5));
    float miePhase = clamp(phase * 1.65, 0.0, 3.4);

    // Leave first 8 metres from eye crystal clear (as in akella's 24/Nest) so
    // foreground foliage, water ripples, and flying birds stay crisp and dark!
    float nearClear = 8.0;
    float marchEnd = min(dist, 128.0);
    vec3 shaftLight = vec3(0.0);
    float marchTrans = 1.0;

    if (marchEnd > nearClear + 0.5 && uAtmoShaftStrength > 0.01) {
      // Interleaved gradient noise jitter (temporal-stable, zero grid banding)
      float ign = fract(52.9829189 * fract(dot(screenCoord, vec2(0.06711056, 0.00583715))));
      const int STEPS = 10;
      float span = marchEnd - nearClear;
      float ds = span / float(STEPS);

      vec3 airAmbient = mix(uAtmoSkyMid, vec3(0.18, 0.34, 0.33), 0.48);
      vec3 airSunCol = mix(uAtmoSunColor, vec3(1.0, 0.90, 0.68), 0.35);

      for (int s = 0; s < STEPS; s++) {
        float tRay = nearClear + (float(s) + ign) * ds;
        vec3 sp = cameraPosition + rayDir * tRay;

        // Haze thins smoothly upward above valley floor and drifts gently in patches
        float relH = max(0.0, sp.y - (uSunBakeOrigin.y - 2.0));
        float heightFalloff = exp(-relH * 0.048);
        float drift = 0.78 + 0.22 * sin(sp.x * 0.042 + uAtmoTime * 0.16) * cos(sp.z * 0.038 - uAtmoTime * 0.12);
        float sigma = uAtmoHazeDensity * heightFalloff * drift;

        vec3 dom = sampleForestDeepSun(sp);
        float sunVis = dom.x;
        // Subtle emerald-gold glow in haze right beneath sunlit canopy leaves
        vec3 stepLight = airAmbient * 0.26
                       + airSunCol * (sunVis * (0.28 + miePhase * uAtmoShaftStrength))
                       + vec3(0.24, 0.42, 0.22) * (dom.y * 0.35);

        float stepExt = exp(-sigma * ds);
        shaftLight += marchTrans * (1.0 - stepExt) * stepLight;
        marchTrans *= stepExt;
      }
    }

    // Long-range aerial perspective (beyond 32m out to 700m horizon) so distant
    // ridges fade softly into teal-gold atmospheric depth instead of flat cutouts
    float farDist = max(0.0, dist - 28.0);
    float heightAtten = exp(-max(0.0, (worldPos.y + cameraPosition.y) * 0.5) * 0.012);
    float farFog = 1.0 - exp(-farDist * 0.00205 * heightAtten);
    farFog = clamp(farFog, 0.0, 0.78);

    float sunAlign = pow(max(cosTheta, 0.0), 4.0);
    vec3 horizonHaze = mix(
      mix(uAtmoSkyMid, vec3(0.42, 0.62, 0.64), 0.32),
      mix(uAtmoSkyBottom, uAtmoSunColor, 0.35),
      clamp(sunAlign * 0.68 + 0.18, 0.0, 0.92)
    );

    vec3 combined = linearCol * marchTrans + shaftLight;
    combined = mix(combined, horizonHaze * 0.86, farFog);
    return combined;
  }
`;

export function createForestBake() {
  const toHalf = THREE.DataUtils.toHalfFloat;

  const sunPixels = SUN_TEX_SIZE * SUN_TEX_SIZE;
  const zMaxBuf = new Float32Array(sunPixels);
  const zMinBuf = new Float32Array(sunPixels);
  const leafTauBuf = new Float32Array(sunPixels);
  const barkTauBuf = new Float32Array(sunPixels);
  const sunHalfData = new Uint16Array(sunPixels * 4);

  const deepSunTex = new THREE.DataTexture(
    sunHalfData,
    SUN_TEX_SIZE,
    SUN_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.HalfFloatType
  );
  deepSunTex.minFilter = THREE.LinearFilter;
  deepSunTex.magFilter = THREE.LinearFilter;
  deepSunTex.wrapS = THREE.ClampToEdgeWrapping;
  deepSunTex.wrapT = THREE.ClampToEdgeWrapping;
  deepSunTex.generateMipmaps = false;

  const groundPixels = GROUND_TEX_SIZE * GROUND_TEX_SIZE;
  const skyOccBuf = new Float32Array(groundPixels);
  const contactOccBuf = new Float32Array(groundPixels);
  const bounceBuf = new Float32Array(groundPixels);
  const moistBuf = new Float32Array(groundPixels);
  const groundByteData = new Uint8Array(groundPixels * 4);

  const groundBakeTex = new THREE.DataTexture(
    groundByteData,
    GROUND_TEX_SIZE,
    GROUND_TEX_SIZE,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  groundBakeTex.minFilter = THREE.LinearFilter;
  groundBakeTex.magFilter = THREE.LinearFilter;
  groundBakeTex.wrapS = THREE.ClampToEdgeWrapping;
  groundBakeTex.wrapT = THREE.ClampToEdgeWrapping;
  groundBakeTex.generateMipmaps = false;

  const uniforms = {
    uDeepSunMap: { value: deepSunTex },
    uSunBakeOrigin: { value: new THREE.Vector3() },
    uSunBakeRight: { value: new THREE.Vector3(1, 0, 0) },
    uSunBakeUp: { value: new THREE.Vector3(0, 1, 0) },
    uSunBakeDir: { value: new THREE.Vector3(60, 92, -120).normalize() },
    uSunBakeHalfExtent: { value: SUN_HALF_EXTENT },

    uGroundBakeMap: { value: groundBakeTex },
    uGroundBakeCenter: { value: new THREE.Vector2() },
    uGroundBakeHalfExtent: { value: GROUND_HALF_EXTENT },

    uAtmoSunColor: { value: new THREE.Color('#ffd9a0') },
    uAtmoSkyTop: { value: new THREE.Color('#4b8fce') },
    uAtmoSkyMid: { value: new THREE.Color('#a8d0e4') },
    uAtmoSkyBottom: { value: new THREE.Color('#f7c983') },
    uAtmoHazeDensity: { value: 0.0046 },
    uAtmoShaftStrength: { value: 0.88 },
    uAtmoTime: { value: 0 },
  };

  let boulders = [];
  const lastCenter = new THREE.Vector2(Infinity, Infinity);
  const lastSunDir = new THREE.Vector3(0, 0, 0);
  const upWorld = new THREE.Vector3(0, 1, 0);

  function registerBoulders(list) {
    boulders = list || [];
    lastCenter.set(Infinity, Infinity);
  }

  function rebake(anchorX, anchorZ, sunDir) {
    const cx = Math.round(anchorX / 16) * 16;
    const cz = Math.round(anchorZ / 16) * 16;
    const cy = terrainHeight(cx, cz);

    const sDir = sunDir.clone().normalize();
    if (sDir.y < 0.12) { sDir.y = 0.12; sDir.normalize(); }
    const sRight = new THREE.Vector3().crossVectors(upWorld, sDir).normalize();
    const sUp = new THREE.Vector3().crossVectors(sDir, sRight).normalize();

    uniforms.uSunBakeOrigin.value.set(cx, cy, cz);
    uniforms.uSunBakeRight.value.copy(sRight);
    uniforms.uSunBakeUp.value.copy(sUp);
    uniforms.uSunBakeDir.value.copy(sDir);
    uniforms.uGroundBakeCenter.value.set(cx, cz);

    // ---- 1. Clear buffers ----
    zMaxBuf.fill(-9999);
    zMinBuf.fill(9999);
    leafTauBuf.fill(0);
    barkTauBuf.fill(0);

    skyOccBuf.fill(0);
    contactOccBuf.fill(0);
    bounceBuf.fill(0);
    moistBuf.fill(0);

    const sunScale = SUN_TEX_SIZE / (2 * SUN_HALF_EXTENT);
    const gScale = GROUND_TEX_SIZE / (2 * GROUND_HALF_EXTENT);

    // ---- 2. Gather deterministic trees in window & splat both maps ----
    const reach = GROUND_HALF_EXTENT + 22;
    const gx0 = Math.floor((cx - reach) / TREE_CELL);
    const gx1 = Math.ceil((cx + reach) / TREE_CELL);
    const gz0 = Math.floor((cz - reach) / TREE_CELL);
    const gz1 = Math.ceil((cz + reach) / TREE_CELL);

    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const site = getRawTreeSite(gx, gz);
        if (!site) continue;

        // Ground Sky-AO & Root Contact-AO splat
        const gu = (site.x - (cx - GROUND_HALF_EXTENT)) * gScale;
        const gv = (site.z - (cz - GROUND_HALF_EXTENT)) * gScale;
        if (gu >= -24 && gu < GROUND_TEX_SIZE + 24 && gv >= -24 && gv < GROUND_TEX_SIZE + 24) {
          // Canopy overhead sky occlusion dome
          const domeR = site.crownRadius * 1.25 * gScale;
          const i0 = Math.max(0, Math.floor(gu - domeR));
          const i1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gu + domeR));
          const j0 = Math.max(0, Math.floor(gv - domeR));
          const j1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gv + domeR));
          const invR2 = 1 / Math.max(domeR * domeR, 1e-3);
          for (let j = j0; j <= j1; j++) {
            const dy = j + 0.5 - gv;
            const row = j * GROUND_TEX_SIZE;
            for (let i = i0; i <= i1; i++) {
              const dx = i + 0.5 - gu;
              const r2 = (dx * dx + dy * dy) * invR2;
              if (r2 >= 1) continue;
              const w = (1 - r2) * (1 - r2);
              skyOccBuf[row + i] += w * 0.48 * site.leafDensity;
              bounceBuf[row + i] += w * 0.42;
            }
          }

          // Tight trunk root-flare contact AO collar
          const rootR = Math.max(1.8, site.trunkR * 5.2 * gScale);
          const ri0 = Math.max(0, Math.floor(gu - rootR));
          const ri1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gu + rootR));
          const rj0 = Math.max(0, Math.floor(gv - rootR));
          const rj1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gv + rootR));
          const invRootR2 = 1 / (rootR * rootR);
          for (let j = rj0; j <= rj1; j++) {
            const dy = j + 0.5 - gv;
            const row = j * GROUND_TEX_SIZE;
            for (let i = ri0; i <= ri1; i++) {
              const dx = i + 0.5 - gu;
              const r2 = (dx * dx + dy * dy) * invRootR2;
              if (r2 >= 1) continue;
              const w = 1 - r2;
              contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.72);
            }
          }
        }

        // Deep Sun Opacity Map splat: limb clouds (with crown shyness!) + trunk
        const clouds = getTreeCrownClouds(site);
        for (let ci = 0; ci < clouds.length; ci++) {
          const cl = clouds[ci];
          const rx = cl.x - cx;
          const ry = cl.y - cy;
          const rz = cl.z - cz;

          const uPix = (rx * sRight.x + ry * sRight.y + rz * sRight.z + SUN_HALF_EXTENT) * sunScale;
          const vPix = (rx * sUp.x + ry * sUp.y + rz * sUp.z + SUN_HALF_EXTENT) * sunScale;
          const zSun = rx * sDir.x + ry * sDir.y + rz * sDir.z;
          const rPix = cl.r * sunScale;

          if (uPix + rPix < 0 || uPix - rPix >= SUN_TEX_SIZE || vPix + rPix < 0 || vPix - rPix >= SUN_TEX_SIZE) continue;

          const i0 = Math.max(0, Math.floor(uPix - rPix));
          const i1 = Math.min(SUN_TEX_SIZE - 1, Math.ceil(uPix + rPix));
          const j0 = Math.max(0, Math.floor(vPix - rPix));
          const j1 = Math.min(SUN_TEX_SIZE - 1, Math.ceil(vPix + rPix));
          const invR2 = 1 / Math.max(rPix * rPix, 1e-3);

          for (let j = j0; j <= j1; j++) {
            const dy = j + 0.5 - vPix;
            const row = j * SUN_TEX_SIZE;
            for (let i = i0; i <= i1; i++) {
              const dx = i + 0.5 - uPix;
              const r2 = (dx * dx + dy * dy) * invR2;
              if (r2 >= 1) continue;
              const chord = Math.sqrt(1 - r2);
              // Leaf-plate clumping modulation so light breaks into crisp dappled sun flecks
              const gapMod = 0.62 + 0.52 * Math.sin(i * 0.85 + ci * 1.7) * Math.cos(j * 0.85 - ci * 1.3);
              const tauAdd = chord * cl.density * 1.18 * Math.max(0.18, gapMod);
              const idx = row + i;
              const zTop = zSun + cl.r * chord;
              const zBot = zSun - cl.r * chord;
              if (zTop > zMaxBuf[idx]) zMaxBuf[idx] = zTop;
              if (zBot < zMinBuf[idx]) zMinBuf[idx] = zBot;
              leafTauBuf[idx] += tauAdd;
            }
          }
        }

        // Splat trunk bole into bark opacity channel (5 samples along bole)
        const boleTop = site.crownBase + (site.crownTop - site.crownBase) * 0.42;
        for (let s = 0; s < 5; s++) {
          const py = site.y + boleTop * ((s + 0.5) / 5);
          const rx = site.x - cx;
          const ry = py - cy;
          const rz = site.z - cz;
          const uPix = (rx * sRight.x + ry * sRight.y + rz * sRight.z + SUN_HALF_EXTENT) * sunScale;
          const vPix = (rx * sUp.x + ry * sUp.y + rz * sUp.z + SUN_HALF_EXTENT) * sunScale;
          const zSun = rx * sDir.x + ry * sDir.y + rz * sDir.z;
          const rPix = Math.max(0.85, site.trunkR * 1.6 * sunScale);
          const i0 = Math.max(0, Math.floor(uPix - rPix));
          const i1 = Math.min(SUN_TEX_SIZE - 1, Math.ceil(uPix + rPix));
          const j0 = Math.max(0, Math.floor(vPix - rPix));
          const j1 = Math.min(SUN_TEX_SIZE - 1, Math.ceil(vPix + rPix));
          for (let j = j0; j <= j1; j++) {
            const row = j * SUN_TEX_SIZE;
            for (let i = i0; i <= i1; i++) {
              const idx = row + i;
              if (zSun + 0.4 > zMaxBuf[idx]) zMaxBuf[idx] = zSun + 0.4;
              if (zSun - 0.4 < zMinBuf[idx]) zMinBuf[idx] = zSun - 0.4;
              barkTauBuf[idx] = Math.min(1.5, barkTauBuf[idx] + 0.55);
            }
          }
        }
      }
    }

    // ---- 3. Splat Boulder Contact AO into uGroundBakeMap ----
    for (let bi = 0; bi < boulders.length; bi++) {
      const b = boulders[bi];
      const gu = (b.x - (cx - GROUND_HALF_EXTENT)) * gScale;
      const gv = (b.z - (cz - GROUND_HALF_EXTENT)) * gScale;
      const rad = Math.max(1.4, b.r * 1.45 * gScale);
      if (gu + rad < 0 || gu - rad >= GROUND_TEX_SIZE || gv + rad < 0 || gv - rad >= GROUND_TEX_SIZE) continue;
      const i0 = Math.max(0, Math.floor(gu - rad));
      const i1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gu + rad));
      const j0 = Math.max(0, Math.floor(gv - rad));
      const j1 = Math.min(GROUND_TEX_SIZE - 1, Math.ceil(gv + rad));
      const invR2 = 1 / (rad * rad);
      for (let j = j0; j <= j1; j++) {
        const dy = j + 0.5 - gv;
        const row = j * GROUND_TEX_SIZE;
        for (let i = i0; i <= i1; i++) {
          const dx = i + 0.5 - gu;
          const r2 = (dx * dx + dy * dy) * invR2;
          if (r2 >= 1) continue;
          const w = 1 - r2;
          contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.68);
        }
      }
    }

    // ---- 4. Dilate valid zMax/zMin 1 texel into empty sky neighbors so hardware
    //         LinearFilter never interpolates against -9999 sentinel values ----
    for (let j = 0; j < SUN_TEX_SIZE; j++) {
      const row = j * SUN_TEX_SIZE;
      for (let i = 0; i < SUN_TEX_SIZE; i++) {
        const idx = row + i;
        if (leafTauBuf[idx] + barkTauBuf[idx] <= 1e-4) {
          let sumMax = 0, sumMin = 0, cnt = 0;
          for (let dj = -1; dj <= 1; dj++) {
            const nj = j + dj;
            if (nj < 0 || nj >= SUN_TEX_SIZE) continue;
            for (let di = -1; di <= 1; di++) {
              const ni = i + di;
              if (ni < 0 || ni >= SUN_TEX_SIZE) continue;
              const nIdx = nj * SUN_TEX_SIZE + ni;
              if (leafTauBuf[nIdx] + barkTauBuf[nIdx] > 1e-4) {
                sumMax += zMaxBuf[nIdx];
                sumMin += zMinBuf[nIdx];
                cnt++;
              }
            }
          }
          const zDefMax = cnt > 0 ? sumMax / cnt : 12.0;
          const zDefMin = cnt > 0 ? sumMin / cnt : 2.0;
          const o = idx * 4;
          sunHalfData[o] = toHalf(zDefMax);
          sunHalfData[o + 1] = toHalf(zDefMin);
          sunHalfData[o + 2] = 0;
          sunHalfData[o + 3] = 0;
        } else {
          const o = idx * 4;
          sunHalfData[o] = toHalf(zMaxBuf[idx]);
          sunHalfData[o + 1] = toHalf(zMinBuf[idx]);
          sunHalfData[o + 2] = toHalf(Math.min(leafTauBuf[idx], 8.0));
          sunHalfData[o + 3] = toHalf(Math.min(barkTauBuf[idx], 2.0));
        }
      }
    }
    deepSunTex.needsUpdate = true;

    // ---- 5. Pack Ground Sky-AO & Contact-AO Byte Texture ----
    for (let i = 0; i < groundPixels; i++) {
      const skyAO = Math.max(0.36, 1.0 - Math.min(0.64, skyOccBuf[i] * 0.58));
      const contactAO = Math.max(0.24, 1.0 - contactOccBuf[i]);
      const bounce = Math.min(1.0, bounceBuf[i] * 0.55);
      const o = i * 4;
      groundByteData[o] = Math.round(skyAO * 255);
      groundByteData[o + 1] = Math.round(contactAO * 255);
      groundByteData[o + 2] = Math.round(bounce * 255);
      groundByteData[o + 3] = Math.round(moistBuf[i] * 255);
    }
    groundBakeTex.needsUpdate = true;
  }

  return {
    uniforms,
    deepSunTex,
    groundBakeTex,
    registerBoulders,
    update(dt, camera, world) {
      uniforms.uAtmoTime.value += dt;
      if (world && world.PALETTE) {
        uniforms.uAtmoSunColor.value.copy(world.PALETTE.sun);
        uniforms.uAtmoSkyTop.value.copy(world.PALETTE.skyTop);
        uniforms.uAtmoSkyMid.value.copy(world.PALETTE.skyMid);
        uniforms.uAtmoSkyBottom.value.copy(world.PALETTE.skyBottom);

        const key = world.getAtmosphereKey ? world.getAtmosphereKey() : 'golden';
        const targetHaze = key === 'morning' ? 0.0064 : key === 'golden' ? 0.0046 : key === 'twilight' ? 0.0052 : 0.0028;
        const targetShaft = key === 'morning' ? 1.05 : key === 'golden' ? 0.88 : key === 'twilight' ? 0.65 : 0.46;
        const k = 1 - Math.exp(-dt * 2.5);
        uniforms.uAtmoHazeDensity.value = THREE.MathUtils.lerp(uniforms.uAtmoHazeDensity.value, targetHaze, k);
        uniforms.uAtmoShaftStrength.value = THREE.MathUtils.lerp(uniforms.uAtmoShaftStrength.value, targetShaft, k);
      }

      const camX = camera.position.x;
      const camZ = camera.position.z;
      const dx = camX - lastCenter.x;
      const dz = camZ - lastCenter.y;
      const sunDir = world?.sunDir || uniforms.uSunBakeDir.value;
      const sunMoved = lastSunDir.lengthSq() < 0.5 || lastSunDir.dot(sunDir) < 0.9975;

      if (dx * dx + dz * dz > 28 * 28 || sunMoved) {
        lastCenter.set(camX, camZ);
        lastSunDir.copy(sunDir);
        rebake(camX, camZ, sunDir);
      }
    },
  };
}
