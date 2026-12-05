import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// WILD Authentic Beer-Lambert Optical Density & Step-5 Flattened Wash Shader
// (`src/toon.js`)
// Calibrated for rich, saturated watercolor dynamic range (zero chalky/milky
// washout in Day, and zero glowing white distant trees in Golden/Twilight!):
//   1. Full Optical Density Dynamic Range (`darkestLog = 2.55` -> rich deep
//      Prussian-blue, Hooker's-green & burnt-umber darks instead of milky grey).
//   2. True Distance-Unlimited Sun & Dusk Response: combines `sampleForestDeepSun`
//      with real directional/hemisphere `rawSunRatio` and full `duskFactor`
//      across ALL 4 seasons so hills at 150-700m never bleach white!
//   3. Rich Botanical & Mineral Watercolor Pigments across Spring, Summer,
//      Autumn, and Winter (`@madebywild` cobalt-ultramarine on `#f5f3f0` snow).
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
  sat: 1.08,
};

// Rich, saturated 4-Tier sRGB Watercolor Palettes (`Light`, `Shade`, `Deep`, `Cast`)
const ROLE_PALETTES = {
  spruce: /* glsl */ `
    // Spring: Lush Jade-Pine & Deep Viridian
    vec3 sprL = vec3(0.420, 0.665, 0.520), sprS = vec3(0.205, 0.435, 0.385), sprD = vec3(0.075, 0.205, 0.235), sprC = vec3(0.185, 0.365, 0.415);
    // Summer: Rich Plein-Air Hooker's Green, Emerald & Deep Prussian Hollows
    vec3 sumL = vec3(0.350, 0.605, 0.445), sumS = vec3(0.165, 0.380, 0.335), sumD = vec3(0.058, 0.168, 0.205), sumC = vec3(0.145, 0.315, 0.375);
    // Autumn: Deep Slate-Pine & Forest Teal anchoring warm autumn golds
    vec3 autL = vec3(0.365, 0.565, 0.515), autS = vec3(0.180, 0.355, 0.390), autD = vec3(0.068, 0.165, 0.235), autC = vec3(0.165, 0.305, 0.405);
    // Winter: Exact @madebywild Cobalt-Ultramarine Spruce + snow-frosted upper shelves
    float snowFrost = smoothstep(0.38, 0.88, worldFormN.y * 0.65 + heightLift * 0.45);
    vec3 winDayL = mix(vec3(0.665, 0.745, 0.895), vec3(0.900, 0.930, 0.980), snowFrost * 0.62);
    vec3 winL = mix(winDayL, vec3(0.420, 0.500, 0.685), duskFactor);
    vec3 winS = mix(vec3(0.455, 0.585, 0.835), vec3(0.220, 0.285, 0.465), duskFactor);
    vec3 winD = mix(vec3(0.215, 0.345, 0.635), vec3(0.075, 0.105, 0.195), duskFactor);
    vec3 winC = mix(vec3(0.425, 0.558, 0.825), vec3(0.155, 0.205, 0.365), duskFactor);
  `,
  beech: /* glsl */ `
    // Spring: Fresh Sprout Chartreuse & Sap Green -> Summer: Lush Sunlit Emerald -> Autumn: Rich Burnt Amber
    vec3 sprL = vec3(0.620, 0.805, 0.365), sprS = vec3(0.325, 0.565, 0.245), sprD = vec3(0.125, 0.285, 0.185), sprC = vec3(0.235, 0.435, 0.345);
    vec3 sumL = vec3(0.505, 0.735, 0.295), sumS = vec3(0.235, 0.485, 0.215), sumD = vec3(0.082, 0.230, 0.185), sumC = vec3(0.175, 0.375, 0.335);
    vec3 autL = vec3(0.895, 0.655, 0.245), autS = vec3(0.635, 0.335, 0.135), autD = vec3(0.295, 0.128, 0.110), autC = vec3(0.385, 0.225, 0.245);
    vec3 winL = mix(vec3(0.765, 0.820, 0.935), vec3(0.420, 0.495, 0.675), duskFactor);
    vec3 winS = mix(vec3(0.495, 0.610, 0.835), vec3(0.225, 0.290, 0.465), duskFactor);
    vec3 winD = mix(vec3(0.245, 0.365, 0.635), vec3(0.088, 0.120, 0.220), duskFactor);
    vec3 winC = mix(vec3(0.435, 0.565, 0.825), vec3(0.165, 0.215, 0.370), duskFactor);
  `,
  ginkgo: /* glsl */ `
    // Spring: Rich Mountain Sakura Rose -> Summer: Vibrant Viridian-Olive -> Autumn: Luminous Gamboge Gold!
    vec3 sprL = vec3(0.955, 0.735, 0.805), sprS = vec3(0.785, 0.425, 0.545), sprD = vec3(0.435, 0.175, 0.305), sprC = vec3(0.465, 0.305, 0.475);
    vec3 sumL = vec3(0.475, 0.715, 0.315), sumS = vec3(0.220, 0.470, 0.230), sumD = vec3(0.078, 0.225, 0.195), sumC = vec3(0.170, 0.365, 0.345);
    vec3 autL = vec3(0.965, 0.815, 0.265), autS = vec3(0.815, 0.505, 0.115), autD = vec3(0.445, 0.215, 0.075), autC = vec3(0.475, 0.305, 0.210);
    vec3 winL = mix(vec3(0.780, 0.835, 0.942), vec3(0.435, 0.510, 0.685), duskFactor);
    vec3 winS = mix(vec3(0.505, 0.620, 0.840), vec3(0.235, 0.300, 0.475), duskFactor);
    vec3 winD = mix(vec3(0.255, 0.375, 0.645), vec3(0.092, 0.125, 0.225), duskFactor);
    vec3 winC = mix(vec3(0.445, 0.575, 0.830), vec3(0.170, 0.220, 0.375), duskFactor);
  `,
  maple: /* glsl */ `
    // Spring: Coral-Carmine Blossom -> Summer: Warm Sap-Jade -> Autumn: Fiery Vermilion & Crimson!
    vec3 sprL = vec3(0.945, 0.685, 0.735), sprS = vec3(0.755, 0.365, 0.465), sprD = vec3(0.415, 0.150, 0.255), sprC = vec3(0.445, 0.285, 0.455);
    vec3 sumL = vec3(0.535, 0.725, 0.285), sumS = vec3(0.255, 0.475, 0.205), sumD = vec3(0.092, 0.225, 0.175), sumC = vec3(0.185, 0.360, 0.325);
    vec3 autL = vec3(0.935, 0.465, 0.265), autS = vec3(0.735, 0.185, 0.135), autD = vec3(0.365, 0.078, 0.125), autC = vec3(0.395, 0.165, 0.250);
    vec3 winL = mix(vec3(0.760, 0.815, 0.930), vec3(0.415, 0.490, 0.670), duskFactor);
    vec3 winS = mix(vec3(0.488, 0.605, 0.830), vec3(0.220, 0.285, 0.460), duskFactor);
    vec3 winD = mix(vec3(0.240, 0.360, 0.630), vec3(0.085, 0.118, 0.215), duskFactor);
    vec3 winC = mix(vec3(0.430, 0.560, 0.820), vec3(0.162, 0.210, 0.368), duskFactor);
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
  const speciesRole = mat.userData?.speciesRole || 'spruce';
  patch(mat, { ...p, isCanopy, isBark, isGround, isGrass, isFoliage, speciesRole });
  mat.roughness = 0.95;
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
  const roleGlsl = ROLE_PALETTES[p.speciesRole] || ROLE_PALETTES.spruce;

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

      // Detect Twilight / Dusk reliably from upper-mid sky luminance (not sunset orange horizon!)
      float skyTopLum = dot(uAtmoSkyTop, vec3(0.2126, 0.7152, 0.0722));
      float skyMidLum = dot(uAtmoSkyMid, vec3(0.2126, 0.7152, 0.0722));
      float duskFactor = 1.0 - smoothstep(0.08, 0.34, mix(skyTopLum, skyMidLum, 0.55));

      // Full rich watercolor dark ceiling (exp(-2.65) = 0.07 -> deep velvety darks, NEVER milky grey!)
      float darkestLog = mix(2.55, 3.05, duskFactor);

      // Warm golden-hour / sunset light tint in sRGB
      vec3 sunSrgb = pow(clamp(uAtmoSunColor, vec3(0.05), vec3(1.2)), vec3(0.454545));
      vec3 sunWarmth = mix(vec3(1.0), sunSrgb * 1.04, 0.42 * (1.0 - uSeason.w * 0.60));
      vec3 duskTint = vec3(0.34, 0.41, 0.66);

      ${p.isCanopy ? /* glsl */ `
        // ====================================================================
        // WILD Stages 3, 4 & 5: Beer-Lambert Canopy Strokes + Flattened Melt
        // ====================================================================
        vec3 worldFormN  = normalize(vMacroCrown.xyz);
        vec3 worldCrispN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
        float heightLift = vMacroCrown.w;

        float blotch = wcFbm3(vToonWPos / 1.35) - 0.5;
        float ndlCrisp = dot(worldCrispN, uSunBakeDir);
        float ndlForm  = dot(worldFormN,  uSunBakeDir);

        float seeCrisp = clamp(0.52 - 0.52 * mix(ndlCrisp, ndlForm, 0.42), 0.0, 1.0);
        float seeForm  = clamp(0.52 - 0.52 * ndlForm, 0.0, 1.0);

        float shadeCrisp = wcWashValue(seeCrisp, blotch, 0.42, 0.40);
        float shadeForm  = wcWashValue(seeForm,  blotch * 0.60, 0.34, 0.46);

        float rawDeep = clamp(
          vCrownWash.x * 0.80 + (1.0 - skyAO) * 0.28 + (1.0 - exp(-leafDepthTau * 0.35)) * 0.30 * (1.0 - uSeason.w * 0.50),
          0.0, 1.0
        );
        float deepCrisp = wcWashValue(rawDeep, blotch, 0.38, 0.42);
        float deepForm  = wcWashValue(rawDeep * 0.90, blotch * 0.55, 0.30, 0.48);

        // Combine baked sun map (near) with real scene sun ratio (works to infinity!)
        // and attenuate direct sun during Twilight so distant trees NEVER glow white!
        float effectiveSunVis = min(deepSunVis, clamp(rawSunRatio * 1.65 + 0.18, 0.0, 1.0)) * (1.0 - duskFactor * 0.72);
        float castShadow = wcWashValue(1.0 - effectiveSunVis, blotch * 0.65, 0.34, 0.40);

        ${roleGlsl}

        // Apply Golden-Hour warmth & Twilight indigo dimming to Spring/Summer/Autumn canopies too!
        vec3 warmL = (sprL * uSeason.x + sumL * uSeason.y + autL * uSeason.z) * sunWarmth;
        vec3 warmS = (sprS * uSeason.x + sumS * uSeason.y + autS * uSeason.z);
        vec3 warmD = (sprD * uSeason.x + sumD * uSeason.y + autD * uSeason.z);
        vec3 warmC = (sprC * uSeason.x + sumC * uSeason.y + autC * uSeason.z);

        warmL = mix(warmL, warmL * duskTint, duskFactor * 0.82);
        warmS = mix(warmS, warmS * duskTint * 0.92, duskFactor * 0.84);
        warmD = mix(warmD, warmD * duskTint * 0.85, duskFactor * 0.85);
        warmC = mix(warmC, warmC * duskTint * 0.90, duskFactor * 0.84);

        vec3 colLight = clamp(warmL + winL * uSeason.w, 0.02, 0.985);
        vec3 colShade = clamp(warmS + winS * uSeason.w, 0.015, 0.98);
        vec3 colDeep  = clamp(warmD + winD * uSeason.w, 0.010, 0.96);
        vec3 colCast  = clamp(warmC + winC * uSeason.w, 0.015, 0.98);

        float instVar = clamp(dot(diffuseColor.rgb, vec3(0.3333)), 0.86, 1.12);
        float inkK = 1.00 / instVar;

        vec3 dLight = wcToAbsorb(colLight, inkK);
        vec3 dShade = wcToAbsorb(colShade, inkK);
        vec3 dDeep  = wcToAbsorb(colDeep,  inkK);
        vec3 dCast  = wcToAbsorb(colCast,  inkK);

        // Dual Lit / Shaded Surface Brush Marks + Edge Pooling (wo + oh)
        vec2 brushMark = wcSurfaceBrushMark(vCrownWash.zw, blotch);
        vec3 strokeLit = mix(dLight, dShade, 0.34 * shadeCrisp);
        vec3 strokeShd = mix(dShade, dDeep, 0.62 * deepCrisp) + dCast * (0.36 * castShadow);

        float liveSun = clamp(effectiveSunVis * (1.0 - shadeCrisp * 0.82), 0.0, 1.0);
        // Gentle highlight thinning ONLY in Winter snow-frost (never bleaching Summer/Autumn greens!)
        float hiThin  = 1.0 - (0.06 + 0.22 * uSeason.w) * liveSun * liveSun * clamp(ndlForm * 0.5 + 0.5, 0.0, 1.0);
        vec3 dCrisp   = mix(strokeShd, strokeLit, liveSun) * brushMark.x * (1.0 + brushMark.y * 0.65) * hiThin;

        // Stage 5 (5 Flattened — Zh Wash Melt, Quantized Shapes & Tide Rings)
        float formSun = clamp(effectiveSunVis * (1.0 - shadeForm * 0.85), 0.0, 1.0);
        vec3 dSoft    = mix(
          mix(dShade, dDeep, 0.58 * deepForm) + dCast * (0.32 * castShadow),
          mix(dLight, dShade, 0.28 * shadeForm),
          formSun
        );

        vec3 qStain = vToonWPos / 2.10;
        vec3 qWarp  = vec3(
          wcNoise3(qStain * 0.85),
          wcNoise3(qStain * 0.85 + vec3(5.2, 1.3, 8.7)),
          wcNoise3(qStain * 0.85 + vec3(10.4, 7.1, 3.9))
        ) - 0.5;
        vec3 qw = qStain + qWarp * 0.85;
        float stain     = wcNoise3(qw) * 0.65 + wcNoise3(qw * 2.1 + 3.7) * 0.35;
        float shapeEdge = wcNoise3(qStain * 0.70 + 13.1);

        float gSoft = max(dot(dSoft, vec3(0.3333)), 1e-4);
        float gMean = max(dot(mix(dLight, dShade, 0.58) + dDeep * 0.22, vec3(0.3333)), 0.10);

        float vMelt = gMean + (gSoft - gMean) * (1.0 + 2.0 * 0.38);

        float stepUnit = max(gMean * 0.54, 0.07);
        float fShape   = vMelt / stepUnit + (shapeEdge - 0.5) * 1.10;
        float quantV   = (floor(fShape) + smoothstep(0.40, 0.60, fract(fShape))) * stepUnit;
        vMelt = mix(vMelt, quantV, 0.26);

        float tideRim = exp(-pow((stain - 0.50) / 0.045, 2.0));
        float stainMod = clamp(1.0 + (0.50 - stain) * 0.20 + tideRim * 0.24, 0.90, 1.28);
        vMelt *= stainMod;

        vec3 absb = max(mix(dCrisp, dSoft * (max(vMelt, 0.0) / gSoft), 0.66), vec3(0.0));

        vec3 canopyLin = wcAbsorbToLinear(absb, 1.04, darkestLog);
        canopyLin += reflectedLight.directDiffuse * duskFactor * 0.24 * pow(colLight, vec3(2.2));

        reflectedLight.directDiffuse = canopyLin;
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ====================================================================
        // Four-Season Beer-Lambert Ground, Snow (nh), Foliage & Garden Props
        // ====================================================================
        float blotchG = wcFbm3(vToonWPos / 1.95) - 0.5;
        float combinedSun = min(rawSunRatio * 1.40, deepSunVis) * (1.0 - duskFactor * 0.65);
        float inSun = smoothstep(0.22, 0.50, combinedSun + blotchG * 0.16);
        float shadowTideRim = exp(-pow((combinedSun + blotchG * 0.12 - 0.35) / 0.065, 2.0));

        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.72' : '0.68'});
        float aoShade = clamp((1.0 - skyAO) * 0.55 + (1.0 - rootContact) * 0.55, 0.0, 1.0);

        vec3 sumBase = diffuseColor.rgb;
        float baseGrey = dot(sumBase, vec3(0.299, 0.587, 0.114));

        ${(p.isGround || p.isGrass) ? /* glsl */ `
          float turfVar = clamp(0.88 + (baseGrey - 0.22) * 0.90, 0.76, 1.16);

          // Rich, saturated Spring / Summer / Autumn Meadow Watercolor Washes
          vec3 sprSunC = clamp(vec3(0.585, 0.765, 0.345) * turfVar * sunWarmth, 0.02, 0.98);
          vec3 sprShdC = clamp(vec3(0.245, 0.435, 0.425) * turfVar, 0.02, 0.96);

          vec3 sumSunC = clamp(vec3(0.475, 0.695, 0.265) * turfVar * sunWarmth, 0.02, 0.98);
          vec3 sumShdC = clamp(vec3(0.185, 0.375, 0.385) * turfVar, 0.02, 0.96);

          vec3 autSunC = clamp(vec3(0.765, 0.595, 0.285) * turfVar * sunWarmth, 0.02, 0.98);
          vec3 autShdC = clamp(vec3(0.295, 0.315, 0.435) * turfVar, 0.02, 0.96);

          float nonWinW = max(1e-4, 1.0 - uSeason.w);
          vec3 warmSunC = (sprSunC * uSeason.x + sumSunC * uSeason.y + autSunC * uSeason.z) / nonWinW;
          vec3 warmShdC = (sprShdC * uSeason.x + sumShdC * uSeason.y + autShdC * uSeason.z) / nonWinW;

          warmSunC = mix(warmSunC, warmSunC * duskTint, duskFactor * 0.82);
          warmShdC = mix(warmShdC, warmShdC * duskTint * 0.90, duskFactor * 0.85);

          vec3 dWarmG = mix(wcToAbsorb(warmShdC, 1.00), wcToAbsorb(warmSunC, 1.00), inSun)
                      * (1.0 + shadowTideRim * 0.24 + aoShade * 0.24 + blotchG * 0.12);

          // WILD Exact nh Winter Floor Snow Shader (#f5f3f0 reserve paper in sun!)
          float drift = wcFbm3(vec3(vToonWPos.x * 0.14, 0.0, vToonWPos.z * 0.26)) - 0.5;
          float fray  = wcFbm3(vec3(vToonWPos.x * 0.68 + 4.1, 0.0, vToonWPos.z * 0.68 - 2.3)) - 0.5;
          float snowX = (1.0 - combinedSun) * 0.86 + (1.0 - skyAO) * 0.24 + drift * 0.28 + fray * 0.14;
          float wSnow = 0.15;
          float snowWash = smoothstep(0.46 - wSnow, 0.46 + wSnow, snowX);
          float snowRim  = snowWash * (1.0 - smoothstep(0.46 + wSnow * 0.30, 0.46 + wSnow + 0.18, snowX));
          float driftTint = smoothstep(0.16, 0.44, drift * 0.7 + (1.0 - contactAO) * 0.5) * 0.12;

          vec3 winCastSrgb = mix(vec3(0.455, 0.584, 0.839), vec3(0.169, 0.216, 0.376), duskFactor);
          vec3 dWinSnow = wcToAbsorb(winCastSrgb, 1.02) * (snowWash * 0.96 + snowRim * 0.46 + driftTint)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.96);

          vec3 absbG = mix(dWarmG, dWinSnow, uSeason.w);
          vec3 surfWash = wcAbsorbToLinear(absbG, 1.04, darkestLog);
        ` : p.isFoliage ? /* glsl */ `
          vec3 baseSrgb = pow(clamp(sumBase, 0.01, 1.0), vec3(1.0 / 2.2));
          vec3 sprFol = mix(baseSrgb, vec3(0.92, 0.62, 0.72), 0.36);
          vec3 sumFol = baseSrgb * 0.92;
          vec3 autFol = mix(vec3(0.55, 0.30, 0.15), vec3(0.90, 0.58, 0.22), clamp(baseGrey * 2.0, 0.0, 1.0));
          float nonWin = max(1e-3, 1.0 - uSeason.w);
          vec3 sPigment = (sprFol * uSeason.x + sumFol * uSeason.y + autFol * uSeason.z) / nonWin;

          vec3 folSunSrgb = clamp(sPigment * 1.05 * sunWarmth, 0.03, 0.96);
          vec3 folShdSrgb = clamp(mix(sPigment * 0.58, vec3(0.20, 0.35, 0.52), 0.42), 0.02, 0.94);
          folSunSrgb = mix(folSunSrgb, folSunSrgb * duskTint, duskFactor * 0.82);
          folShdSrgb = mix(folShdSrgb, folShdSrgb * duskTint * 0.90, duskFactor * 0.85);

          vec3 dWarmFol = mix(wcToAbsorb(folShdSrgb, 1.00), wcToAbsorb(folSunSrgb, 1.00), inSun)
                        * (1.0 + shadowTideRim * 0.22 + aoShade * 0.22);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.24, 0.62, worldSurfN.y);
          vec3 twigSrgb = mix(vec3(0.42, 0.50, 0.70), vec3(0.98, 0.98, 0.99), snowCap * 0.90);
          vec3 twigShd  = mix(vec3(0.26, 0.38, 0.65), vec3(0.455, 0.584, 0.839), snowCap * 0.90);
          vec3 dWinFol  = mix(wcToAbsorb(twigShd, 1.02), wcToAbsorb(twigSrgb, 1.02), inSun)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.95);

          vec3 surfWash = wcAbsorbToLinear(mix(dWarmFol, dWinFol, uSeason.w), 1.04, darkestLog);
        ` : /* glsl */ `
          vec3 baseSrgb = pow(clamp(sumBase, 0.01, 1.0), vec3(1.0 / 2.2));
          vec3 propSunSrgb = clamp(baseSrgb * 1.02 * sunWarmth, 0.03, 0.96);
          vec3 propShdSrgb = clamp(mix(baseSrgb * 0.58, vec3(0.22, 0.34, 0.52), 0.42), 0.02, 0.94);
          propSunSrgb = mix(propSunSrgb, propSunSrgb * duskTint, duskFactor * 0.82);
          propShdSrgb = mix(propShdSrgb, propShdSrgb * duskTint * 0.90, duskFactor * 0.85);

          vec3 dWarmProp = mix(wcToAbsorb(propShdSrgb, 1.00), wcToAbsorb(propSunSrgb, 1.00), inSun)
                         * (1.0 + shadowTideRim * 0.20 + aoShade * 0.25);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.32, 0.68, worldSurfN.y);
          vec3 winBarkSun = mix(mix(baseSrgb * 0.86, vec3(0.50, 0.60, 0.78), 0.48), vec3(0.98, 0.98, 1.0), snowCap * 0.92);
          vec3 winBarkShd = mix(mix(baseSrgb * 0.56, vec3(0.28, 0.40, 0.66), 0.58), vec3(0.455, 0.584, 0.839), snowCap * 0.90);
          vec3 dWinProp = mix(wcToAbsorb(winBarkShd, 1.02), wcToAbsorb(winBarkSun, 1.02), inSun)
                        * (1.0 + shadowTideRim * 0.20)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.95);

          vec3 surfWash = wcAbsorbToLinear(mix(dWarmProp, dWinProp, uSeason.w), 1.04, darkestLog);
        `}

        surfWash += reflectedLight.directDiffuse * duskFactor * 0.44 * mix(sumBase, vec3(0.96, 0.86, 0.72), uSeason.w);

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

    shader.vertexShader = `
      varying vec3 vToonWPos;
      varying float vToonLocalY;
      ${p.isCanopy ? 'attribute vec4 aMacroCrown;\nattribute vec4 aCrownWash;\nvarying vec4 vMacroCrown;\nvarying vec4 vCrownWash;' : ''}
      ${p.isGrass ? 'uniform vec4 uSeason;' : ''}
    ` + shader.vertexShader.replace(
      '#include <project_vertex>',
      `${p.isGrass ? 'transformed.y *= (1.00 * uSeason.x + 1.14 * uSeason.y + 0.84 * uSeason.z + 0.16 * uSeason.w);\nmvPosition = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif' : ''}
       #include <project_vertex>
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

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vToonWPos;
         varying float vToonLocalY;
         ${p.isCanopy ? 'varying vec4 vMacroCrown;\nvarying vec4 vCrownWash;' : ''}
         uniform float uIsRefractionPass;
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
    return `wild-beerlambert-v9-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
