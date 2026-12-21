import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// HakimiHamizi Ghibli Flat-Brush Gouache Shader (`src/toon.js`)
//   - World-space Voronoi flat-brush dab quantization (`gouacheDab`) turns
//     smooth 3D surfaces into crisp, hard-edged opaque gouache paint strokes!
//   - Calibrated directly to refs 30, 31, 33, 36, 46:
//     * Deep ink-emerald/viridian foliage (`#0a1b16 -> #123b2e -> #1f6844 -> #4e9854 -> #7cb45e`)
//     * Earthy, natural summer sage-olive grass (`#527d30 -> #698f38`, NEVER neon lime!)
//     * Cool blue-teal forest shadows (`#163725`) & cool slate shadows on wood/stone
// ============================================================================

const LIT = new Set([
  'MeshStandardMaterial',
  'MeshPhysicalMaterial',
  'MeshLambertMaterial',
  'MeshPhongMaterial',
]);

let sharedBakeUniforms = null;
const refractionFlag = { value: 0.0 };

export function setToonForestBake(forestBake) {
  sharedBakeUniforms = forestBake ? forestBake.uniforms : null;
}

export function setToonRefractionPass(active) {
  refractionFlag.value = active ? 1.0 : 0.0;
}

const DEFAULTS = {
  sat: 1.02,
};

const GLSL_GOUACHE_DAB = /* glsl */ `
  vec2 gDabHash2(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  // Returns vec2(cellRandomValue 0..1, cellEdgeDist) for hard-edged flat-brush gouache dabs
  vec2 gouacheDab2D(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md1 = 8.0;
    float md2 = 8.0;
    vec2 bestCell = n;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = 0.15 + 0.70 * gDabHash2(n + g);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md1) {
          md2 = md1;
          md1 = d;
          bestCell = n + g;
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    vec2 h = gDabHash2(bestCell * 1.37 + vec2(4.1, 7.3));
    return vec2(h.x, sqrt(md2) - sqrt(md1));
  }
`;

const ROLE_PALETTES = {
  spruce: /* glsl */ `
    // Sparse Japanese Cedar / Spruce: deep cool emerald-teal shadows, fresh viridian tips
    vec3 sprL = vec3(0.385, 0.725, 0.405), sprS = vec3(0.130, 0.495, 0.335), sprD = vec3(0.042, 0.180, 0.150);
    vec3 sumL = vec3(0.365, 0.695, 0.395), sumS = vec3(0.120, 0.470, 0.325), sumD = vec3(0.040, 0.170, 0.145);
    vec3 autL = vec3(0.325, 0.585, 0.345), autS = vec3(0.120, 0.375, 0.255), autD = vec3(0.045, 0.155, 0.125);
    float snowFrost = smoothstep(0.32, 0.85, worldFormN.y * 0.65 + heightLift * 0.45);
    vec3 winL = mix(vec3(0.205, 0.365, 0.305), vec3(0.88, 0.91, 0.94), snowFrost * 0.78);
    vec3 winS = mix(vec3(0.095, 0.205, 0.195), vec3(0.50, 0.62, 0.78), snowFrost * 0.65);
    vec3 winD = vec3(0.040, 0.098, 0.110);
  `,
  beech: /* glsl */ `
    // Spreading Beech / Zelkova: velvety sunlit emerald-jade watercolor wash
    vec3 sprL = vec3(0.495, 0.825, 0.415), sprS = vec3(0.160, 0.575, 0.365), sprD = vec3(0.050, 0.200, 0.160);
    vec3 sumL = vec3(0.465, 0.790, 0.395), sumS = vec3(0.148, 0.550, 0.355), sumD = vec3(0.046, 0.190, 0.155);
    vec3 autL = vec3(0.825, 0.585, 0.205), autS = vec3(0.525, 0.305, 0.118), autD = vec3(0.195, 0.098, 0.068);
    vec3 winL = vec3(0.82, 0.87, 0.93), winS = vec3(0.45, 0.57, 0.74), winD = vec3(0.16, 0.26, 0.42);
  `,
  ginkgo: /* glsl */ `
    // Hero Golden Ginkgo: luminous honey-gold & sunlit amber-yellow watercolor fan tiers!
    vec3 sprL = vec3(0.885, 0.795, 0.325), sprS = vec3(0.585, 0.545, 0.195), sprD = vec3(0.245, 0.240, 0.105);
    vec3 sumL = vec3(0.945, 0.785, 0.235), sumS = vec3(0.715, 0.495, 0.135), sumD = vec3(0.325, 0.215, 0.085);
    vec3 autL = vec3(0.965, 0.765, 0.185), autS = vec3(0.745, 0.465, 0.105), autD = vec3(0.345, 0.175, 0.065);
    vec3 winL = vec3(0.82, 0.87, 0.93), winS = vec3(0.45, 0.57, 0.74), winD = vec3(0.16, 0.26, 0.42);
  `,
  willow: /* glsl */ `
    // Streamside Weeping Willow: airy silvery-celadon & soft misty willow-jade curtains
    vec3 sprL = vec3(0.605, 0.845, 0.545), sprS = vec3(0.265, 0.585, 0.415), sprD = vec3(0.085, 0.245, 0.215);
    vec3 sumL = vec3(0.575, 0.815, 0.525), sumS = vec3(0.245, 0.555, 0.405), sumD = vec3(0.078, 0.230, 0.205);
    vec3 autL = vec3(0.785, 0.735, 0.345), autS = vec3(0.465, 0.445, 0.215), autD = vec3(0.185, 0.195, 0.125);
    vec3 winL = vec3(0.82, 0.87, 0.93), winS = vec3(0.45, 0.57, 0.74), winD = vec3(0.16, 0.26, 0.42);
  `,
  birch: /* glsl */ `
    // Multi-Stem Silver Birch: fresh sunlit spring-mint & luminous chartreuse-emerald clouds
    vec3 sprL = vec3(0.615, 0.875, 0.435), sprS = vec3(0.235, 0.615, 0.355), sprD = vec3(0.065, 0.230, 0.165);
    vec3 sumL = vec3(0.565, 0.845, 0.415), sumS = vec3(0.205, 0.585, 0.345), sumD = vec3(0.058, 0.215, 0.160);
    vec3 autL = vec3(0.915, 0.745, 0.245), autS = vec3(0.665, 0.455, 0.135), autD = vec3(0.285, 0.165, 0.075);
    vec3 winL = vec3(0.82, 0.87, 0.93), winS = vec3(0.45, 0.57, 0.74), winD = vec3(0.16, 0.26, 0.42);
  `,
  maple: /* glsl */ `
    // Sculptural Japanese Maple: warm coral-vermilion & russet-crimson watercolor accent
    vec3 sprL = vec3(0.915, 0.565, 0.625), sprS = vec3(0.655, 0.285, 0.385), sprD = vec3(0.285, 0.105, 0.185);
    vec3 sumL = vec3(0.895, 0.425, 0.275), sumS = vec3(0.625, 0.205, 0.175), sumD = vec3(0.255, 0.082, 0.125);
    vec3 autL = vec3(0.925, 0.345, 0.185), autS = vec3(0.645, 0.155, 0.108), autD = vec3(0.255, 0.062, 0.075);
    vec3 winL = vec3(0.82, 0.87, 0.93), winS = vec3(0.45, 0.57, 0.74), winD = vec3(0.16, 0.26, 0.42);
  `,
};

const done = new Set();

function toonifyOne(mat, p) {
  if (!mat || done.has(mat) || mat.userData?.skipToon || mat.userData?.noToon || !LIT.has(mat.type)) return;
  done.add(mat);
  const isCanopy = !!mat.userData?.canopy;
  const isBark = !!mat.userData?.isBark;
  const isGround = !!mat.userData?.isGround;
  const isGrass = !!mat.userData?.isGrass;
  const isFoliage = !!mat.userData?.isFoliage;
  const speciesRole = mat.userData?.speciesRole || 'beech';
  patch(mat, { ...p, isCanopy, isBark, isGround, isGrass, isFoliage, speciesRole });
  mat.roughness = 0.94;
  mat.metalness = 0.0;
}

export function toonifyMaterials(mats, opts = {}) {
  const p = { ...DEFAULTS, ...opts };
  for (const mat of mats) toonifyOne(mat, p);
}

export function toonify(scene, opts = {}) {
  const p = { ...DEFAULTS, ...opts };
  scene.traverse((obj) => {
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of mats) toonifyOne(mat, p);
  });
}

function patch(mat, p) {
  const roleGlsl = ROLE_PALETTES[p.speciesRole] || ROLE_PALETTES.beech;

  const lightingChunk = /* glsl */ `
    {
      vec3 dom = sampleForestDeepSun(vToonWPos);
      float deepSunVis = dom.x;
      float leafDepthTau = dom.z;

      vec4 gBake = sampleForestGroundBake(vToonWPos.xz);
      float skyAO = gBake.x;
      float contactAO = gBake.y;

      float dl = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float il = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float rawSunRatio = dl / (dl + il + 1e-4);

      float skyTopLum = dot(uAtmoSkyTop, vec3(0.2126, 0.7152, 0.0722));
      float skyMidLum = dot(uAtmoSkyMid, vec3(0.2126, 0.7152, 0.0722));
      float duskFactor = 1.0 - smoothstep(0.06, 0.28, mix(skyTopLum, skyMidLum, 0.55));

      vec3 sunSrgb = pow(clamp(uAtmoSunColor, vec3(0.05), vec3(1.2)), vec3(0.454545));
      vec3 sunWarmth = mix(vec3(1.0), sunSrgb * 1.04, 0.32 * (1.0 - uSeason.w * 0.6));
      vec3 duskTint = vec3(0.32, 0.42, 0.68);

      // Crisp world-space Voronoi flat-brush gouache dab (refs 30, 31, 36, 46)
      vec2 dabCoord = vToonWPos.xz * 1.35 + vec2(vToonWPos.y * 1.15, -vToonWPos.y * 0.75);
      float dabCell = gouacheDab2D(dabCoord).x;
      float dabFine = gouacheDab2D(dabCoord * 2.6 + vec2(5.3, 2.7)).x;
      float dabVal = (dabCell * 0.65 + dabFine * 0.35) - 0.5;

      ${p.isCanopy ? /* glsl */ `
        // ====================================================================
        // Velvety Anime Watercolor-Gouache Foliage Shader (Shinkai / Jazz Hop Café)
        //   - Soft brushed gouache wash transitions (zero harsh plastic steps!)
        //   - Rich cool teal-indigo shadow pockets + luminous backlit sunlit rim
        // ====================================================================
        vec3 worldFormN  = normalize(vMacroCrown.xyz);
        float heightLift = vMacroCrown.w;
        float hollowAO   = vCrownWash.x;
        float puffJitter = vCrownWash.z;
        float tipMask    = vCrownWash.w;

        ${roleGlsl}

        vec3 colLight = (sprL * uSeason.x + sumL * uSeason.y + autL * uSeason.z + winL * uSeason.w) * sunWarmth;
        vec3 colMid   = (sprS * uSeason.x + sumS * uSeason.y + autS * uSeason.z + winS * uSeason.w);
        vec3 colDeep  = (sprD * uSeason.x + sumD * uSeason.y + autD * uSeason.z + winD * uSeason.w) * vec3(0.86, 0.96, 1.12);

        vec3 texSrgb = pow(clamp(diffuseColor.rgb, vec3(0.02), vec3(1.25)), vec3(0.454545));
        float texLum = dot(texSrgb, vec3(0.29, 0.59, 0.12));
        float tuftBias = (texLum - 0.62) * 0.40;

        float ndl = dot(worldFormN, uSunBakeDir);
        float realSun = smoothstep(0.10, 0.42, rawSunRatio);
        float effectiveSunVis = min(deepSunVis, mix(0.28, 1.0, realSun)) * (1.0 - duskFactor * 0.70);

        // Soft painterly gouache wash bands (velvety watercolor edge, rich emerald body — never washed-out lime!)
        float wrapRaw = clamp(ndl * 0.62 + 0.38 + heightLift * 0.16 + puffJitter * 0.10 + tuftBias + dabVal * 0.10, 0.0, 1.0);
        float litVal  = wrapRaw * (0.24 + 0.76 * effectiveSunVis) * (1.0 - hollowAO * 0.38);

        float band1 = smoothstep(0.18, 0.32, litVal);
        float band2 = smoothstep(0.46, 0.62, litVal);
        float band3 = smoothstep(0.74, 0.88, litVal);

        float innerDepth = clamp(
          hollowAO * 0.92 + max(0.0, -worldFormN.y) * 0.26 + (1.0 - heightLift) * 0.18 + (1.0 - exp(-leafDepthTau * 0.28)) * 0.16,
          0.0, 1.0
        );

        vec3 shdSrgb  = mix(colDeep, colMid * 0.68, smoothstep(0.74, 0.22, innerDepth));
        vec3 leafSrgb = mix(shdSrgb, colMid * 1.02, band1);
        leafSrgb = mix(leafSrgb, mix(colMid, colLight, 0.78), band2);
        leafSrgb = mix(leafSrgb, colLight * vec3(1.06, 1.08, 0.94), band3 * (0.48 + 0.52 * tipMask));

        // Subtle anime sky-rim & delicate sunlit backlit edge glow (video 00:00 & 00:16)
        vec3 V = normalize(cameraPosition - vToonWPos);
        float fresnelRim = pow(1.0 - clamp(abs(dot(worldFormN, V)), 0.0, 1.0), 2.5);
        leafSrgb = mix(leafSrgb, colLight * vec3(0.86, 1.04, 1.12), fresnelRim * (1.0 - band2) * max(0.0, worldFormN.y) * 0.20 * (1.0 - duskFactor));

        float backSun = pow(clamp(dot(-V, uSunBakeDir), 0.0, 1.0), 3.0);
        float sunEdge = fresnelRim * tipMask * effectiveSunVis * (1.0 - hollowAO * 0.78) * (1.0 - uSeason.w * 0.7);
        leafSrgb += mix(colLight * vec3(1.08, 1.12, 0.78), sunSrgb * vec3(1.18, 0.92, 0.60), 0.35) * (backSun * 0.16 + sunEdge * 0.09);

        leafSrgb = mix(leafSrgb, leafSrgb * duskTint, duskFactor * 0.74);

        vec3 canopyLin = pow(clamp(leafSrgb, vec3(0.003), vec3(1.12)), vec3(2.2));
        reflectedLight.directDiffuse = canopyLin;
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ====================================================================
        // Painterly Wind-Swept Watercolor Meadow Grass, Wildflowers & Timber
        // ====================================================================
        float nPatch = wcFbm3(vToonWPos / 4.2) - 0.5;
        float cloudDapple = wcFbm3(vToonWPos / 26.0 + vec3(3.2, 0.0, 1.7));
        float combinedSun = min(smoothstep(0.14, 0.48, rawSunRatio), deepSunVis) * (1.0 - duskFactor * 0.66);
        float inSun = smoothstep(0.22, 0.42, combinedSun + dabVal * 0.14 + nPatch * 0.06 - smoothstep(0.56, 0.78, cloudDapple) * 0.22);

        float nearSoil = 1.0 - smoothstep(0.08, 1.25, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.70' : '0.64'});
        float aoFactor = clamp(1.0 - ((1.0 - skyAO) * 0.38 + (1.0 - rootContact) * 0.40), 0.42, 1.0);

        vec3 sumBase = diffuseColor.rgb;
        vec3 baseSrgb = pow(clamp(sumBase, vec3(0.006), vec3(1.25)), vec3(0.454545));
        float baseGrey = dot(baseSrgb, vec3(0.299, 0.587, 0.114));

        ${(p.isGround || p.isGrass) ? /* glsl */ `
          // Luminous Shinkai watercolor sage-celadon grass (video 00:05: cool teal-sage base -> warm sunlit tips!)
          float turfVar = clamp(baseGrey / 0.56, 0.70, 1.22);
          float dabSmooth = clamp(0.5 + dabVal * 0.85 + nPatch * 0.45, 0.0, 1.0);

          vec3 sprSunC = mix(vec3(0.325, 0.585, 0.255), vec3(0.495, 0.735, 0.305), dabSmooth) * turfVar * sunWarmth;
          vec3 sprShdC = mix(vec3(0.088, 0.265, 0.205), vec3(0.145, 0.355, 0.245), dabSmooth) * (0.78 + 0.22 * turfVar);

          vec3 sumSunC = mix(vec3(0.315, 0.570, 0.245), vec3(0.485, 0.720, 0.295), dabSmooth) * turfVar * sunWarmth;
          vec3 sumShdC = mix(vec3(0.085, 0.255, 0.198), vec3(0.140, 0.345, 0.238), dabSmooth) * (0.78 + 0.22 * turfVar);

          vec3 autSunC = mix(vec3(0.525, 0.465, 0.195), vec3(0.645, 0.545, 0.225), dabSmooth) * turfVar * sunWarmth;
          vec3 autShdC = mix(vec3(0.185, 0.225, 0.135), vec3(0.235, 0.275, 0.155), dabSmooth) * (0.78 + 0.22 * turfVar);

          vec3 winSunC = vec3(0.86, 0.89, 0.92);
          vec3 winShdC = vec3(0.46, 0.59, 0.76);

          vec3 meadowSun = sprSunC * uSeason.x + sumSunC * uSeason.y + autSunC * uSeason.z + winSunC * uSeason.w;
          vec3 meadowShd = sprShdC * uSeason.x + sumShdC * uSeason.y + autShdC * uSeason.z + winShdC * uSeason.w;

          vec3 meadowSrgb = mix(meadowShd, meadowSun, inSun) * mix(0.76, 1.0, aoFactor);
          meadowSrgb = mix(meadowSrgb, meadowSrgb * duskTint, duskFactor * 0.76);

          vec3 surfWash = pow(clamp(meadowSrgb, vec3(0.004), vec3(1.06)), vec3(2.2));
        ` : p.isFoliage ? /* glsl */ `
          // 3D Sculpted Wildflowers, Reeds & Ghibli Emerald Shrubs with crisp gouache steps
          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float ndlFol = smoothstep(-0.18, 0.32, dot(worldSurfN, uSunBakeDir) + dabVal * 0.22);
          float folLit = smoothstep(0.28, 0.38, (0.24 + 0.76 * ndlFol) * (0.20 + 0.80 * inSun));

          vec3 autFol = mix(baseSrgb, vec3(0.82, 0.52, 0.20), 0.30 * clamp(1.2 - abs(baseSrgb.r - baseSrgb.b) * 2.0, 0.0, 1.0));
          vec3 winFol = mix(baseSrgb * 0.75, vec3(0.86, 0.89, 0.94), 0.72);
          vec3 folBase = (baseSrgb * (uSeason.x + uSeason.y) + autFol * uSeason.z + winFol * uSeason.w) * (1.0 + dabVal * 0.14);

          vec3 folSun = folBase * 1.04 * sunWarmth;
          vec3 folShd = folBase * vec3(0.30, 0.42, 0.40);
          vec3 folSrgb = mix(folShd, folSun, folLit) * mix(0.76, 1.0, aoFactor);
          folSrgb = mix(folSrgb, folSrgb * duskTint, duskFactor * 0.80);

          vec3 surfWash = pow(clamp(folSrgb, vec3(0.004), vec3(1.06)), vec3(2.2));
        ` : /* glsl */ `
          // Weathered timber bridge, barn, fence & bark: painted gouache dabs + airy cool slate-blue architectural shade
          vec3 dBase = baseSrgb * (1.0 + dabVal * 0.16);
          vec3 propSun = dBase * 1.08 * sunWarmth;
          vec3 propShd = dBase * vec3(0.58, 0.64, 0.74);
          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float ndlProp = smoothstep(-0.14, 0.36, dot(worldSurfN, uSunBakeDir) + dabVal * 0.16);
          float propLit = smoothstep(0.22, 0.34, inSun * (0.32 + 0.68 * ndlProp));

          vec3 propSrgb = mix(propShd, propSun, propLit) * mix(0.82, 1.0, aoFactor);
          float snowCap = smoothstep(0.38, 0.72, worldSurfN.y) * uSeason.w;
          propSrgb = mix(propSrgb, mix(vec3(0.54, 0.66, 0.82), vec3(0.92, 0.94, 0.96), inSun), snowCap * 0.85);
          propSrgb = mix(propSrgb, propSrgb * duskTint, duskFactor * 0.80);

          vec3 surfWash = pow(clamp(propSrgb, vec3(0.004), vec3(1.06)), vec3(2.2));
        `}

        surfWash += reflectedLight.directDiffuse * duskFactor * 0.35 * sumBase;
        reflectedLight.directDiffuse = surfWash;
        reflectedLight.indirectDiffuse = vec3(0.0);
      `}

      vec3 tot = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
      float grey = dot(tot, vec3(0.2126, 0.7152, 0.0722));
      reflectedLight.directDiffuse = max(mix(vec3(grey), tot, ${p.sat.toFixed(3)}), vec3(0.0));
      reflectedLight.indirectDiffuse = vec3(0.0);
    }
  `;

  const prevCompile = mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? mat.onBeforeCompile : null;
  const prevKey = mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? mat.customProgramCacheKey : null;

  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);

    if (sharedBakeUniforms) {
      Object.assign(shader.uniforms, sharedBakeUniforms);
    }
    shader.uniforms.uIsRefractionPass = refractionFlag;

    let vs = `
      varying vec3 vToonWPos;
      varying float vToonLocalY;
      ${p.isCanopy ? 'attribute vec4 aMacroCrown;\nattribute vec4 aCrownWash;\nvarying vec4 vMacroCrown;\nvarying vec4 vCrownWash;' : ''}
      ${p.isGrass ? 'uniform vec4 uSeason;' : ''}
    ` + shader.vertexShader;

    if (p.isGrass) {
      vs = vs.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.y *= (0.98 * uSeason.x + 1.16 * uSeason.y + 0.86 * uSeason.z + 0.22 * uSeason.w);`
      );
    }

    vs = vs.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
       {
         vec4 toonWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           toonWp = instanceMatrix * toonWp;
         #endif
         toonWp = modelMatrix * toonWp;
         vToonWPos = toonWp.xyz;
         vToonLocalY = transformed.y;
         ${p.isCanopy ? /* glsl */ `
           mat3 macroIm = mat3(1.0);
           #ifdef USE_INSTANCING
             macroIm = mat3(instanceMatrix);
           #endif
           vec3 worldMacroN = normalize(mat3(modelMatrix) * macroIm * aMacroCrown.xyz);
           vMacroCrown = vec4(worldMacroN, aMacroCrown.w);
           vCrownWash  = aCrownWash;
         ` : ''}
       }`
    );
    shader.vertexShader = vs;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vToonWPos;
         varying float vToonLocalY;
         ${p.isCanopy ? 'varying vec4 vMacroCrown;\nvarying vec4 vCrownWash;' : ''}
         uniform float uIsRefractionPass;
         ${GLSL_GOUACHE_DAB}
         ${GLSL_FOREST_BAKE_PARS}`
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>\n${lightingChunk}`
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uIsRefractionPass < 0.5) {
           outgoingLight = applyForestAirLight(outgoingLight, vToonWPos, gl_FragCoord.xy);
         }
         #include <opaque_fragment>`
      );
  };

  const tag = p.isCanopy ? `c-${p.speciesRole}` : p.isBark ? 'b' : p.isGrass ? 'gr' : p.isGround ? 'gd' : p.isFoliage ? 'fl' : 'p';
  mat.customProgramCacheKey = function () {
    return `hakimi-gouache-v2-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
