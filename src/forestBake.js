import * as THREE from 'three';
import { terrainHeight, woodlandDensity } from './terrain.js';
import { streamAt, levelAt, halfWidthAt, streamCurve, inWater, HOME_T } from './streamPath.js';

// ============================================================================
// WILD Authentic Beer-Lambert Watercolor Woodland Baker & GLSL Optical Library
// (`src/forestBake.js`)
// Provides:
//   1. Canopy Deep Opacity (`uDeepSunMap`) & Ground Sky/Contact AO (`uGroundBakeMap`)
//   2. Four-season continuous state (`uSeason = vec4(spring, summer, autumn, winter)`)
//   3. Shared GLSL Beer-Lambert Subtractive Pigment Optics (`d = -log(rgb)/k`,
//      `trans = exp(-absb)`), 3D Blotch Seeing (`fg`), Constant-Line-Integral
//      Brush Marks & Edge Pooling (`wo`/`oh`), Step-5 Flattened Wash Melt &
//      Coffee-Stain Tide Rings (`Zh`), and Anisotropic Pooled Snow Drift (`nh`).
// ============================================================================

export const TREE_CELL = 9.2;
export const REFRACT_LAYER = 1;

const SUN_TEX_SIZE = 256;
const SUN_HALF_EXTENT = 140.0;

const GROUND_TEX_SIZE = 256;
const GROUND_HALF_EXTENT = 152.0;

export const SPECIES_META = {
  spruce: {
    tier: 'near',
    conifer: true,
    crownBase: 1.0,
    crownTop: 15.6,
    radius: 3.8,
    leafDensity: 1.15,
    trunkR: 0.28,
  },
  tallSpruce: {
    tier: 'near',
    conifer: true,
    crownBase: 1.2,
    crownTop: 19.2,
    radius: 4.3,
    leafDensity: 1.20,
    trunkR: 0.34,
  },
  beech: {
    tier: 'near',
    conifer: false,
    crownBase: 3.2,
    crownTop: 13.4,
    radius: 4.1,
    leafDensity: 1.05,
    trunkR: 0.34,
  },
  ginkgo: {
    tier: 'near',
    conifer: false,
    crownBase: 2.8,
    crownTop: 12.2,
    radius: 3.5,
    leafDensity: 0.96,
    trunkR: 0.30,
  },
  mapleOrange: {
    tier: 'near',
    conifer: false,
    crownBase: 2.6,
    crownTop: 11.2,
    radius: 3.6,
    leafDensity: 1.0,
    trunkR: 0.28,
  },
  sapling: {
    tier: 'near',
    conifer: true,
    crownBase: 0.6,
    crownTop: 7.4,
    radius: 2.2,
    leafDensity: 0.95,
    trunkR: 0.16,
  },
  farSpruce: {
    tier: 'far',
    conifer: true,
    crownBase: 1.2,
    crownTop: 17.5,
    radius: 4.1,
    leafDensity: 1.12,
    trunkR: 0.32,
  },
  farBeech: {
    tier: 'far',
    conifer: false,
    crownBase: 3.4,
    crownTop: 14.2,
    radius: 4.2,
    leafDensity: 1.02,
    trunkR: 0.34,
  },
  farGold: {
    tier: 'far',
    conifer: false,
    crownBase: 2.9,
    crownTop: 12.0,
    radius: 3.6,
    leafDensity: 0.95,
    trunkR: 0.30,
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

  const x = (gx + 0.16 + 0.68 * h0) * TREE_CELL;
  const z = (gz + 0.16 + 0.68 * h1) * TREE_CELL;

  const dCam2 = (x - CAM_CLEAR_X) * (x - CAM_CLEAR_X) + (z - CAM_CLEAR_Z) * (z - CAM_CLEAR_Z);
  if (dCam2 < 14.5 * 14.5) {
    siteCache.set(key, null);
    return null;
  }

  const { d: sd, t } = streamAt(x, z);
  const hw = halfWidthAt(t);
  const bankDist = sd - hw;
  if (bankDist < 3.4) {
    siteCache.set(key, null);
    return null;
  }

  const grove = woodlandDensity(x, z);
  const bankRamp = THREE.MathUtils.clamp((bankDist - 3.4) / 14.0 + 0.42, 0, 1);
  const keepProb = bankRamp * THREE.MathUtils.clamp(grove * 0.54, 0.15, 0.76);
  if (h2 > keepProb) {
    siteCache.set(key, null);
    return null;
  }

  const y = terrainHeight(x, z);
  if (y < levelAt(t) + 0.55 || inWater(x, z, 1.8)) {
    siteCache.set(key, null);
    return null;
  }

  const warmWave = 0.5 + 0.5 * Math.sin(x * 0.028 - z * 0.024 + 1.7);
  let species;
  let tier;
  if (h3 < 0.64) {
    tier = 'near';
    if (h4 < 0.14) {
      species = 'sapling';
    } else if (h4 < 0.38) {
      species = 'spruce';
    } else if (h4 < 0.58) {
      species = 'tallSpruce';
    } else if (h4 < 0.76) {
      species = 'beech';
    } else if (h4 < 0.76 + 0.15 * warmWave) {
      species = 'ginkgo';
    } else {
      species = 'mapleOrange';
    }
  } else {
    tier = 'far';
    if (h4 < 0.56) species = 'farSpruce';
    else if (h4 < 0.84) species = 'farBeech';
    else species = 'farGold';
  }

  const meta = SPECIES_META[species];
  const scale = (0.86 + h5 * 0.34) * 1.38;
  const rot = hash2(gx, gz, 7) * Math.PI * 2;
  const variant = Math.floor(hash2(gx, gz, 8) * 2);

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
      const cy = site.y + site.crownBase + H * (0.12 + 0.78 * frac);
      const cr = R * (0.88 - 0.62 * frac);
      clouds.push({ x: site.x, y: cy, z: site.z, r: Math.max(0.6, cr), density: site.leafDensity });
    }
  } else {
    for (let k = 0; k < 5; k++) {
      const frac = (k + 0.4) / 5;
      const ang = site.rot + k * 2.39996;
      const reach = R * 0.48 * Math.sin(Math.PI * Math.pow(frac, 0.75));
      clouds.push({
        x: site.x + Math.cos(ang) * reach,
        y: site.y + site.crownBase + H * (0.28 + 0.60 * frac),
        z: site.z + Math.sin(ang) * reach,
        r: R * 0.48,
        density: site.leafDensity,
      });
    }
  }

  cloudCache.set(key, clouds);
  return clouds;
}

// ============================================================================
// Shared WILD Beer-Lambert Optical Density, Wet Wash Melt & Snow Drift GLSL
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
  uniform float uWinterMix;
  uniform vec4 uSeason;

  // ---- Fast 3D Value Noise & Domain-Warped Stain Field (fg / nh / Zh) ----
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

  // WILD fg blotchy watercolor threshold: value(x, blotch, soft)
  float wcWashValue(float x, float blotch, float uneven, float soft) {
    float w = 0.02 + 0.40 * soft;
    return smoothstep(0.5 - w, 0.5 + w, x + blotch * uneven);
  }

  // WILD Beer-Lambert optical absorption density from sRGB palette color:
  // d = -log(max(srgb, 0.01)) / inkStrength
  vec3 wcToAbsorb(vec3 srgbCol, float inkStrength) {
    return -log(max(srgbCol, vec3(0.01))) / max(inkStrength, 0.05);
  }

  // WILD oh / A1 hue-preserving dark rolloff -> linear transmittance!
  // Unpainted regions (absb = 0) resolve to 1.0 so post-process sheetAt
  // displays 100% pure cold-press cotton paper #f5f3f0!
  vec3 wcAbsorbToLinear(vec3 absb, float saturation, float darkestLog) {
    vec3 a = max(absb, vec3(0.0));
    float grey = -log(max(dot(vec3(0.299, 0.587, 0.114), exp(-a)), 1e-4));
    a = max(mix(vec3(grey), a, saturation), vec3(0.0));
    a *= darkestLog * (1.0 - exp(-grey / max(darkestLog, 0.05))) / max(grey, 1e-4);
    vec3 srgbTrans = exp(-a);
    return pow(clamp(srgbTrans, 0.0, 1.0), vec3(2.2));
  }

  // WILD wo + oh procedural constant-line-integral brush dab + edge pooling
  // Returns vec2(strokeBody, edgePoolBoost)
  vec2 wcSurfaceBrushMark(vec2 strokeUv, float blotch) {
    vec2 cell = floor(strokeUv);
    vec2 f = fract(strokeUv) * 2.0 - 1.0;
    float jitter = wcHash31(vec3(cell, 4.7)) - 0.5;
    float q = clamp(abs(f.y + jitter * 0.30) * (1.0 + blotch * 0.28), 0.0, 1.2);
    float mask = 1.0 - smoothstep(0.86, 1.0, q);
    // Constant-line-integral cross section: 1 / (PI * sqrt(max(1 - q^2, 0.04)))
    float body = mask / (3.14159 * sqrt(max(1.0 - min(q * q, 0.98), 0.05)));
    body = clamp(body * 0.76, 0.0, 1.28);
    // Pigment gradient edge pooling (uEdge = 0.96 in WILD oh)
    float edgeRim = mask * smoothstep(0.64, 0.90, q);
    return vec2(mix(0.84, 1.08, body), edgeRim * 0.42);
  }

  float wcPaperBleed(vec2 p) {
    return 0.55 * sin(p.x * 0.65 + p.y * 0.48) * cos(p.x * 0.37 - p.y * 0.71)
         + 0.45 * sin(p.x * 1.85 - p.y * 1.42 + 1.7) * cos(p.y * 1.63 + p.x * 1.15);
  }

  vec3 sampleForestDeepSun(vec3 worldPos) {
    float bleed = wcPaperBleed(worldPos.xz * 1.15) * 0.42;
    vec3 rel = (worldPos + vec3(bleed, 0.0, -bleed * 0.8)) - uSunBakeOrigin;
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

    float directVis = exp(-tauLeaf * 1.35 - tauBark * 2.8);
    float transBand = tauLeaf * exp(-tauLeaf * 0.65);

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

  // Clear foreground & midground (0-75m), gentle colorful aerial glaze on far
  // mountain ridges (NEVER milky white fog over the woodland valley!)
  vec3 applyForestAirLight(vec3 linearCol, vec3 worldPos, vec2 screenCoord) {
    vec3 toP = worldPos - cameraPosition;
    float dist = length(toP);
    vec3 rayDir = toP / max(dist, 1e-4);

    float farDist = max(0.0, dist - mix(72.0, 38.0, uWinterMix));
    float heightAtten = exp(-max(0.0, (worldPos.y + cameraPosition.y) * 0.5) * 0.012);
    float density = mix(0.0018, 0.0040, uWinterMix) * (0.70 + uAtmoHazeDensity * 55.0);
    float glaze = clamp(1.0 - exp(-farDist * density * heightAtten), 0.0, mix(0.68, 0.86, uWinterMix));

    float cosSun = max(dot(rayDir, uSunBakeDir), 0.0);
    // In Spring/Summer/Autumn, fade distant ridges toward rich cerulean/indigo sky mid-top
    // rather than pale horizon white; in Winter, fade softly into snow-paper sky!
    vec3 richSky = mix(uAtmoSkyTop, uAtmoSkyMid, 0.58);
    vec3 winterSky = mix(uAtmoSkyMid, uAtmoSkyBottom, 0.65);
    vec3 baseHaze = mix(richSky, winterSky, uWinterMix);
    vec3 paperSky = mix(
      baseHaze,
      mix(uAtmoSkyBottom, uAtmoSunColor, 0.25),
      pow(cosSun, 4.0) * 0.38
    );
    return mix(linearCol, paperSky, glaze);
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
    uSunBakeDir: { value: new THREE.Vector3(92, 64, 38).normalize() },
    uSunBakeHalfExtent: { value: SUN_HALF_EXTENT },

    uGroundBakeMap: { value: groundBakeTex },
    uGroundBakeCenter: { value: new THREE.Vector2() },
    uGroundBakeHalfExtent: { value: GROUND_HALF_EXTENT },

    uAtmoSunColor: { value: new THREE.Color('#fffaf0') },
    uAtmoSkyTop: { value: new THREE.Color('#efede8') },
    uAtmoSkyMid: { value: new THREE.Color('#f4f2ee') },
    uAtmoSkyBottom: { value: new THREE.Color('#ffffff') },
    uAtmoHazeDensity: { value: 0.0055 },
    uAtmoShaftStrength: { value: 0.85 },
    uAtmoTime: { value: 0 },
    uWinterMix: { value: 1.0 },
    uSeason: { value: new THREE.Vector4(0, 0, 0, 1) },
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
          const domeR = site.crownRadius * 1.22 * gScale;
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
              skyOccBuf[row + i] += w * 0.42 * site.leafDensity;
              bounceBuf[row + i] += w * 0.36;
            }
          }

          const rootR = Math.max(1.6, site.trunkR * 5.0 * gScale);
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
              contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.62);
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
              leafTauBuf[idx] += chord * cl.density * 1.15;
            }
          }
        }
      }
    }

    for (let bi = 0; bi < boulders.length; bi++) {
      const b = boulders[bi];
      const gu = (b.x - (cx - GROUND_HALF_EXTENT)) * gScale;
      const gv = (b.z - (cz - GROUND_HALF_EXTENT)) * gScale;
      const rad = Math.max(1.3, b.r * 1.4 * gScale);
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
          contactOccBuf[row + i] = Math.max(contactOccBuf[row + i], w * w * 0.58);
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
          sunHalfData[o] = toHalf(cnt > 0 ? sumMax / cnt : 12.0);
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
      const skyAO = Math.max(0.45, 1.0 - Math.min(0.55, skyOccBuf[i] * 0.52));
      const contactAO = Math.max(0.32, 1.0 - contactOccBuf[i]);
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

        const sKey = world.getSeasonKey ? world.getSeasonKey() : 'winter';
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

        const targetHaze = sKey === 'spring' ? 0.0050 : sKey === 'winter' ? 0.0052 : sKey === 'autumn' ? 0.0045 : 0.0038;
        uniforms.uAtmoHazeDensity.value = THREE.MathUtils.lerp(uniforms.uAtmoHazeDensity.value, targetHaze, k);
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
