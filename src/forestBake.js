import * as THREE from 'three';
import { terrainHeight, woodlandDensity } from './terrain.js';
import { streamAt, levelAt, halfWidthAt, streamCurve, inWater, originalT } from './streamPath.js';

// ============================================================================
// Cozy Country Pastoral Woodland Baker & Shared GLSL Library (`src/forestBake.js`)
//   - Crystal-clear foreground & midground (`0m–180m` zero milky haze!) so
//     hilltop trees retain full rich dark-olive & pine-green contrast against
//     the blue sky just like Cozy Country!
//   - Keeps tall conifers on upper ridges (`bankDist > 16m`) so streamside and
//     foreground meadow trees are graceful golden-chartreuse broadleaves.
// ============================================================================

export const TREE_CELL = 11.2;
export const REFRACT_LAYER = 1;

const SUN_TEX_SIZE = 256;
const SUN_HALF_EXTENT = 140.0;

const GROUND_TEX_SIZE = 256;
const GROUND_HALF_EXTENT = 152.0;

export const SPECIES_META = {
  spruce: {
    tier: 'near',
    conifer: true,
    crownBase: 2.2,
    crownTop: 14.4,
    radius: 3.1,
    leafDensity: 1.05,
    trunkR: 0.16,
  },
  tallSpruce: {
    tier: 'near',
    conifer: true,
    crownBase: 2.8,
    crownTop: 18.2,
    radius: 3.5,
    leafDensity: 1.10,
    trunkR: 0.20,
  },
  beech: {
    tier: 'near',
    conifer: false,
    crownBase: 2.0,
    crownTop: 9.2,
    radius: 3.65,
    leafDensity: 1.0,
    trunkR: 0.14,
  },
  ginkgo: {
    tier: 'near',
    conifer: false,
    crownBase: 2.2,
    crownTop: 11.6,
    radius: 2.75,
    leafDensity: 0.96,
    trunkR: 0.14,
  },
  willow: {
    tier: 'near',
    conifer: false,
    crownBase: 1.4,
    crownTop: 9.4,
    radius: 3.65,
    leafDensity: 0.94,
    trunkR: 0.16,
  },
  mapleOrange: {
    tier: 'near',
    conifer: false,
    crownBase: 1.45,
    crownTop: 6.9,
    radius: 3.45,
    leafDensity: 0.96,
    trunkR: 0.105,
  },
  birch: {
    tier: 'near',
    conifer: false,
    crownBase: 2.1,
    crownTop: 9.8,
    radius: 2.55,
    leafDensity: 0.88,
    trunkR: 0.072,
  },
  farSpruce: {
    tier: 'far',
    conifer: true,
    crownBase: 2.6,
    crownTop: 17.0,
    radius: 3.4,
    leafDensity: 1.05,
    trunkR: 0.19,
  },
  farBeech: {
    tier: 'far',
    conifer: false,
    crownBase: 1.8,
    crownTop: 9.2,
    radius: 3.45,
    leafDensity: 0.98,
    trunkR: 0.13,
  },
  farGold: {
    tier: 'far',
    conifer: false,
    crownBase: 2.1,
    crownTop: 11.2,
    radius: 2.75,
    leafDensity: 0.95,
    trunkR: 0.13,
  },
  farMaple: {
    tier: 'far',
    conifer: false,
    crownBase: 1.5,
    crownTop: 7.4,
    radius: 3.25,
    leafDensity: 0.94,
    trunkR: 0.11,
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

function lateralPt(tOld, latOffset) {
  const t = originalT(tOld);
  const p = streamCurve.getPointAt(t);
  const tan = streamCurve.getTangentAt(t);
  const tl = Math.hypot(tan.x, tan.z) || 1;
  const bx = -tan.z / tl, bz = tan.x / tl;
  return { x: p.x + bx * latOffset, z: p.z + bz * latOffset, hw: halfWidthAt(t) };
}

// Barn pasture clearance + preset camera-lens clearance bubbles + diverse hero valley trees
const BARN_PT = (() => {
  const t = originalT(0.462);
  return lateralPt(0.462, -(halfWidthAt(t) + 14.8));
})();
const HERO_TREES = (() => {
  const pBeech = lateralPt(0.342, halfWidthAt(originalT(0.342)) + 4.6);
  const pWillow = lateralPt(0.382, halfWidthAt(originalT(0.382)) + 3.2);
  const pGinkgoR = lateralPt(0.372, halfWidthAt(originalT(0.372)) + 12.2);
  const pGinkgoL = lateralPt(0.422, -(halfWidthAt(originalT(0.422)) + 17.5));
  const pMapleL = lateralPt(0.368, -(halfWidthAt(originalT(0.368)) + 9.2));
  const pBirchL = lateralPt(0.408, -(halfWidthAt(originalT(0.408)) + 7.2));
  const pCedar = lateralPt(0.436, halfWidthAt(originalT(0.436)) + 23.0);
  return [
    { ...pBeech, species: 'beech', scale: 0.96, rot: 1.15 },
    { ...pWillow, species: 'willow', scale: 1.02, rot: 2.35 },
    { ...pGinkgoR, species: 'ginkgo', scale: 1.12, rot: 0.45 },
    { ...pGinkgoL, species: 'ginkgo', scale: 1.06, rot: 1.85 },
    { ...pMapleL, species: 'mapleOrange', scale: 1.04, rot: 0.90 },
    { ...pBirchL, species: 'birch', scale: 1.02, rot: 2.75 },
    { ...pCedar, species: 'tallSpruce', scale: 1.00, rot: 2.15 },
  ].map((ht) => ({
    ...ht,
    gx: Math.floor(ht.x / TREE_CELL),
    gz: Math.floor(ht.z / TREE_CELL),
  }));
})();

const CLEAR_ZONES = [
  { ...BARN_PT, r: 10.5 },
  { ...lateralPt(0.282, 3.8), r: 6.5 },
  { ...lateralPt(0.312, 3.6), r: 5.5 },
  { ...lateralPt(0.455, -(halfWidthAt(originalT(0.455)) * 0.55)), r: 5.5 },
  { ...lateralPt(0.455, 13.5), r: 6.2 },
];

const siteCache = new Map();
const MAX_SITE_CACHE = 24000;

export function getRawTreeSite(gx, gz) {
  const key = `${gx},${gz}`;
  if (siteCache.has(key)) return siteCache.get(key);
  if (siteCache.size > MAX_SITE_CACHE) siteCache.clear();

  for (let hi = 0; hi < HERO_TREES.length; hi++) {
    const ht = HERO_TREES[hi];
    if (gx === ht.gx && gz === ht.gz) {
      const meta = SPECIES_META[ht.species];
      const hy = terrainHeight(ht.x, ht.z);
      const heroSite = {
        gx, gz, x: ht.x, y: hy, z: ht.z,
        rot: ht.rot, scale: ht.scale, variant: hi % 3,
        species: ht.species, tier: 'near', conifer: meta.conifer,
        crownBase: meta.crownBase * ht.scale,
        crownTop: meta.crownTop * ht.scale,
        crownRadius: meta.radius * ht.scale,
        trunkR: meta.trunkR * ht.scale,
        leafDensity: meta.leafDensity,
      };
      siteCache.set(key, heroSite);
      return heroSite;
    }
  }

  const h0 = hash2(gx, gz, 1);
  const h1 = hash2(gx, gz, 2);
  const h2 = hash2(gx, gz, 3);
  const h3 = hash2(gx, gz, 4);
  const h4 = hash2(gx, gz, 5);
  const h5 = hash2(gx, gz, 6);

  const x = (gx + 0.14 + 0.72 * h0) * TREE_CELL;
  const z = (gz + 0.14 + 0.72 * h1) * TREE_CELL;

  for (let ci = 0; ci < CLEAR_ZONES.length; ci++) {
    const cz = CLEAR_ZONES[ci];
    const dx = x - cz.x, dz = z - cz.z;
    if (dx * dx + dz * dz < cz.r * cz.r) {
      siteCache.set(key, null);
      return null;
    }
  }

  const { d: sd, t } = streamAt(x, z);
  const hw = halfWidthAt(t);
  const bankDist = sd - hw;
  if (bankDist < 2.2) {
    siteCache.set(key, null);
    return null;
  }

  const grove = woodlandDensity(x, z);
  const bankRamp = THREE.MathUtils.clamp((bankDist - 2.2) / 16.0 + 0.28, 0, 1);
  const keepProb = bankRamp * THREE.MathUtils.clamp(grove * 0.44, 0.11, 0.60);
  if (h2 > keepProb) {
    siteCache.set(key, null);
    return null;
  }

  const y = terrainHeight(x, z);
  if (y < levelAt(t) + 0.45 || inWater(x, z, 1.4)) {
    siteCache.set(key, null);
    return null;
  }

  // Ecological zoning:
  //   - Streamside (`bankDist < 11.5m`): weeping willows, slender white birches, Japanese maples, beeches
  //   - Mid-valley & slopes: golden ginkgos, spreading beeches, multi-stem birches, layered Japanese maples
  //   - Upper ridges (`bankDist > 22m`): sparse tall Japanese cedars (cut >55% so conifers never dominate!)
  const isStreamside = bankDist < 11.5;
  const pineAllowed = bankDist > 22.0;
  const pineBias = pineAllowed ? THREE.MathUtils.clamp((bankDist - 22.0) / 42.0, 0.0, 0.15) : 0.0;

  let species;
  let tier;
  if (h3 < 0.72) {
    tier = 'near';
    if (isStreamside && h4 < 0.34) {
      species = 'willow';
    } else if (pineAllowed && h4 < pineBias * 0.55) {
      species = 'tallSpruce';
    } else if (pineAllowed && h4 < pineBias) {
      species = 'spruce';
    } else {
      // Normalize remaining probability across diverse broadleaf morphologies
      const rem = (h4 - pineBias) / Math.max(0.01, 1.0 - pineBias);
      if (rem < 0.24) {
        species = 'ginkgo';
      } else if (rem < 0.46) {
        species = 'birch';
      } else if (rem < 0.72) {
        species = 'beech';
      } else if (rem < 0.90) {
        species = 'mapleOrange';
      } else {
        species = 'willow';
      }
    }
  } else {
    tier = 'far';
    if (pineAllowed && h4 < 0.14) species = 'farSpruce';
    else if (h4 < 0.50) species = 'farBeech';
    else if (h4 < 0.80) species = 'farGold';
    else species = 'farMaple';
  }

  const meta = SPECIES_META[species];
  const scale = 0.86 + h5 * 0.32;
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
    conifer: meta.conifer,
    crownBase: meta.crownBase * scale,
    crownTop: meta.crownTop * scale,
    crownRadius: meta.radius * scale,
    trunkR: meta.trunkR * scale,
    leafDensity: meta.leafDensity,
  };
  siteCache.set(key, site);
  return site;
}

export function getNeighborSites(gx, gz, selfX, selfZ, maxDist = 14.0) {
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
      if (d2 > 0.01 && d2 < maxD2) out.push(nb);
    }
  }
  return out;
}

const cloudCache = new Map();
export function getTreeCrownClouds(site) {
  const key = `${site.gx},${site.gz}`;
  if (cloudCache.has(key)) return cloudCache.get(key);
  if (cloudCache.size > 12000) cloudCache.clear();

  const clouds = [];
  const H = site.crownTop - site.crownBase;
  const R = site.crownRadius;

  if (site.conifer) {
    const TIERS = 5;
    for (let k = 0; k < TIERS; k++) {
      const frac = k / (TIERS - 1);
      const cy = site.y + site.crownBase + H * (0.10 + 0.80 * frac);
      const cr = R * (0.85 - 0.58 * frac);
      clouds.push({ x: site.x, y: cy, z: site.z, r: Math.max(0.55, cr), density: site.leafDensity * 0.90 });
    }
  } else {
    for (let k = 0; k < 5; k++) {
      const frac = (k + 0.35) / 5;
      const ang = site.rot + k * 2.39996;
      const reach = R * 0.42 * Math.sin(Math.PI * Math.pow(frac, 0.78));
      clouds.push({
        x: site.x + Math.cos(ang) * reach,
        y: site.y + site.crownBase + H * (0.22 + 0.66 * frac),
        z: site.z + Math.sin(ang) * reach,
        r: R * 0.52,
        density: site.leafDensity,
      });
    }
  }

  cloudCache.set(key, clouds);
  return clouds;
}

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
  uniform float uWinterMix;
  uniform vec4 uSeason;

  float wcHash31(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float wcNoise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    float n000 = wcHash31(i);
    float n100 = wcHash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = wcHash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = wcHash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = wcHash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = wcHash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = wcHash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = wcHash31(i + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, u.x);
    float nx10 = mix(n010, n110, u.x);
    float nx01 = mix(n001, n101, u.x);
    float nx11 = mix(n011, n111, u.x);
    float nxy0 = mix(nx00, nx10, u.y);
    float nxy1 = mix(nx01, nx11, u.y);
    return mix(nxy0, nxy1, u.z);
  }

  float wcFbm3(vec3 p) {
    return 0.55 * wcNoise3(p)
         + 0.30 * wcNoise3(p * 2.07 + vec3(3.1, 7.4, 1.9))
         + 0.15 * wcNoise3(p * 4.19 + vec3(8.3, 2.6, 5.7));
  }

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

    float span = max(zEntry - zExit, 1.2);
    float frac = clamp((zEntry - zSun) / span, 0.0, 1.0);
    float tauLeaf = leafTotal * frac;
    float tauBark = barkTotal * smoothstep(zEntry + 0.6, zEntry - 2.2, zSun);

    float directVis = exp(-tauLeaf * 1.15 - tauBark * 2.4);
    float transBand = tauLeaf * exp(-tauLeaf * 0.62);

    return vec3(
      mix(1.0, directVis, edgeFade),
      transBand * edgeFade,
      tauLeaf * edgeFade
    );
  }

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

  // Crystal-clear foreground & midground (0m–180m = ZERO fog!), only very gentle
  // far-mountain sky-blue aerial tint beyond 180m (never bleaching hilltop trees!)
  vec3 applyForestAirLight(vec3 linearCol, vec3 worldPos, vec2 screenCoord) {
    vec3 toP = worldPos - cameraPosition;
    float dist = length(toP);

    float farDist = max(0.0, dist - 180.0);
    float glaze = clamp(1.0 - exp(-farDist * 0.0011), 0.0, 0.30);
    vec3 skyTint = mix(uAtmoSkyMid, uAtmoSkyBottom, 0.55);
    return mix(linearCol, skyTint, glaze);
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
    uSunBakeDir: { value: new THREE.Vector3(68, 104, -74).normalize() },
    uSunBakeHalfExtent: { value: SUN_HALF_EXTENT },

    uGroundBakeMap: { value: groundBakeTex },
    uGroundBakeCenter: { value: new THREE.Vector2() },
    uGroundBakeHalfExtent: { value: GROUND_HALF_EXTENT },

    uAtmoSunColor: { value: new THREE.Color('#fff6de') },
    uAtmoSkyTop: { value: new THREE.Color('#5187b4') },
    uAtmoSkyMid: { value: new THREE.Color('#78a8ce') },
    uAtmoSkyBottom: { value: new THREE.Color('#a6c8e0') },
    uAtmoHazeDensity: { value: 0.0012 },
    uAtmoShaftStrength: { value: 0.85 },
    uAtmoTime: { value: 0 },
    uWinterMix: { value: 0.0 },
    uSeason: { value: new THREE.Vector4(0, 1, 0, 0) },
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
    if (sDir.y < 0.14) { sDir.y = 0.14; sDir.normalize(); }
    const sRight = new THREE.Vector3().crossVectors(upWorld, sDir).normalize();
    const sUp = new THREE.Vector3().crossVectors(sDir, sRight).normalize();

    uniforms.uSunBakeOrigin.value.set(cx, cy, cz);
    uniforms.uSunBakeRight.value.copy(sRight);
    uniforms.uSunBakeUp.value.copy(sUp);
    uniforms.uSunBakeDir.value.copy(sDir);
    uniforms.uGroundBakeCenter.value.set(cx, cz);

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

    const reach = GROUND_HALF_EXTENT + 22;
    const gx0 = Math.floor((cx - reach) / TREE_CELL);
    const gx1 = Math.ceil((cx + reach) / TREE_CELL);
    const gz0 = Math.floor((cz - reach) / TREE_CELL);
    const gz1 = Math.ceil((cz + reach) / TREE_CELL);

    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const site = getRawTreeSite(gx, gz);
        if (!site) continue;

        const gu = (site.x - (cx - GROUND_HALF_EXTENT)) * gScale;
        const gv = (site.z - (cz - GROUND_HALF_EXTENT)) * gScale;
        if (gu >= -24 && gu < GROUND_TEX_SIZE + 24 && gv >= -24 && gv < GROUND_TEX_SIZE + 24) {
          const domeR = site.crownRadius * 1.18 * gScale;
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
              skyOccBuf[row + i] += w * 0.40 * site.leafDensity;
              bounceBuf[row + i] += w * 0.34;
            }
          }

          const rootR = Math.max(1.4, site.trunkR * 6.5 * gScale);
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
              contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.54);
            }
          }
        }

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
              const idx = row + i;
              const zTop = zSun + cl.r * chord;
              const zBot = zSun - cl.r * chord;
              if (zTop > zMaxBuf[idx]) zMaxBuf[idx] = zTop;
              if (zBot < zMinBuf[idx]) zMinBuf[idx] = zBot;
              leafTauBuf[idx] += chord * cl.density * 1.12;
            }
          }
        }
      }
    }

    for (let bi = 0; bi < boulders.length; bi++) {
      const b = boulders[bi];
      const gu = (b.x - (cx - GROUND_HALF_EXTENT)) * gScale;
      const gv = (b.z - (cz - GROUND_HALF_EXTENT)) * gScale;
      const rad = Math.max(1.3, b.r * 1.35 * gScale);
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
          contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.54);
        }
      }
    }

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
          const o = idx * 4;
          sunHalfData[o] = toHalf(cnt > 0 ? sumMax / cnt : 10.0);
          sunHalfData[o + 1] = toHalf(cnt > 0 ? sumMin / cnt : 2.0);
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

    for (let i = 0; i < groundPixels; i++) {
      const skyAO = Math.max(0.48, 1.0 - Math.min(0.52, skyOccBuf[i] * 0.50));
      const contactAO = Math.max(0.36, 1.0 - contactOccBuf[i]);
      const bounce = Math.min(1.0, bounceBuf[i] * 0.55);
      const o = i * 4;
      groundByteData[o] = Math.round(skyAO * 255);
      groundByteData[o + 1] = Math.round(contactAO * 255);
      groundByteData[o + 2] = Math.round(bounce * 0.55 * 255);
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

        const sKey = world.getSeasonKey ? world.getSeasonKey() : 'summer';
        const tx = sKey === 'spring' ? 1 : 0;
        const ty = sKey === 'summer' ? 1 : 0;
        const tz = sKey === 'autumn' ? 1 : 0;
        const tw = sKey === 'winter' ? 1 : 0;
        const k = 1 - Math.exp(-dt * 3.0);
        const sv = uniforms.uSeason.value;
        sv.x = THREE.MathUtils.lerp(sv.x, tx, k);
        sv.y = THREE.MathUtils.lerp(sv.y, ty, k);
        sv.z = THREE.MathUtils.lerp(sv.z, tz, k);
        sv.w = THREE.MathUtils.lerp(sv.w, tw, k);
        const sum = Math.max(1e-4, sv.x + sv.y + sv.z + sv.w);
        sv.divideScalar(sum);
        uniforms.uWinterMix.value = sv.w;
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
