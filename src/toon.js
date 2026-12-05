import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// WILD Authentic Beer-Lambert Optical Density & Step-5 Flattened Wash Shader
// (`src/toon.js`)
// Direct GLSL implementation of `https://tree.by.wild.builders/` (`scene-EBRAOO5M.js`)
// generalized across Four Seasons (`Spring`, `Summer`, `Autumn`, `Winter`) and
// Three Light Moods (`Day`, `Golden`, `Twilight`):
//   1. Subtractive Beer-Lambert Pigment Optics:
//      `d = -log(max(srgb, 0.01)) / inkStrength`, `transmittance = exp(-absb)`
//      with WILD's hue-preserving dark rolloff (`uDarkest`).
//   2. Stages 3 & 4 (`Strokes` & `Wet Color`):
//      - `formNormal` vs displaced `normal` blotchy seeing (`fg`)
//      - Constant-line-integral surface brush marks + edge pooling (`wo`/`oh`)
//      - Highlight pigment thinning (`thin = 1 - uHighlight * light^2`)
//   3. Stage 5 (`5 Flattened` — `Zh` Wash Melt & Tide Rings):
//      - Contrast around crown mean density (`uContrast = 0.58`)
//      - Quantized soft watercolor wash steps (`uShapes = 0.34`)
//      - 3D domain-warped organic stain blotches + sharp coffee-stain tide rim
//        `exp(-pow((stain - 0.50) / 0.042, 2.0))` (`uStains = 0.62`, `uMelt = 0.72`)!
//   4. `nh` Anisotropic Pooled Winter Snow Floor (`#f5f3f0` reserve paper in
//      sun + `#7495d6` cobalt shadow wash + darker meniscus drying rim)!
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
  sat: 1.00,
};

// Four-Season 4-Tier sRGB Watercolor Palettes (`Light`, `Shade`, `Deep`, `Cast`)
// Winter Spruce uses WILD's exact hexes:
//   Day:   Light `#b9c8e6`, Shade `#7d9cd6`, Deep `#3d5ea4`, Cast `#7495d6`
//   Night: Light `#9fb0d2`, Shade `#4a5a86`, Deep `#161d34`, Cast `#2b3760`
const ROLE_PALETTES = {
  spruce: /* glsl */ `
    // Spring: Misty Celadon & Jade-Pine Watercolor
    vec3 sprL = vec3(0.660, 0.815, 0.725), sprS = vec3(0.365, 0.588, 0.535), sprD = vec3(0.155, 0.330, 0.345), sprC = vec3(0.355, 0.525, 0.560);
    // Summer: Plein-Air Viridian & Prussian-Blue Hollows
    vec3 sumL = vec3(0.565, 0.755, 0.640), sumS = vec3(0.295, 0.518, 0.470), sumD = vec3(0.118, 0.275, 0.305), sumC = vec3(0.275, 0.455, 0.520);
    // Autumn: Smoky Slate-Indigo & Pine anchoring warm autumn golds
    vec3 autL = vec3(0.575, 0.720, 0.705), autS = vec3(0.320, 0.485, 0.525), autD = vec3(0.140, 0.260, 0.340), autC = vec3(0.295, 0.435, 0.530);
    // Winter: Exact @madebywild Cobalt-Ultramarine Spruce + snow-frosted upper shelves!
    float snowFrost = smoothstep(0.35, 0.85, worldFormN.y * 0.65 + heightLift * 0.45);
    vec3 winDayL = mix(vec3(0.725, 0.784, 0.902), vec3(0.920, 0.942, 0.985), snowFrost * 0.68); // #b9c8e6 -> snow frost
    vec3 winL = mix(winDayL, vec3(0.624, 0.690, 0.824), duskFactor);                             // -> #9fb0d2
    vec3 winS = mix(vec3(0.490, 0.612, 0.839), vec3(0.290, 0.353, 0.525), duskFactor);           // #7d9cd6 -> #4a5a86
    vec3 winD = mix(vec3(0.239, 0.369, 0.643), vec3(0.086, 0.114, 0.204), duskFactor);           // #3d5ea4 -> #161d34
    vec3 winC = mix(vec3(0.455, 0.584, 0.839), vec3(0.169, 0.216, 0.376), duskFactor);           // #7495d6 -> #2b3760
  `,
  beech: /* glsl */ `
    // Spring: Tender Sprout Chartreuse-Celadon -> Summer: Sap Green -> Autumn: Burnt Amber
    vec3 sprL = vec3(0.805, 0.895, 0.588), sprS = vec3(0.495, 0.698, 0.360), sprD = vec3(0.230, 0.425, 0.268), sprC = vec3(0.390, 0.575, 0.465);
    vec3 sumL = vec3(0.685, 0.835, 0.485), sumS = vec3(0.365, 0.610, 0.315), sumD = vec3(0.145, 0.340, 0.265), sumC = vec3(0.295, 0.495, 0.450);
    vec3 autL = vec3(0.935, 0.755, 0.410), autS = vec3(0.720, 0.425, 0.195), autD = vec3(0.385, 0.188, 0.150), autC = vec3(0.485, 0.310, 0.320);
    vec3 winL = mix(vec3(0.840, 0.875, 0.955), vec3(0.580, 0.650, 0.800), duskFactor);
    vec3 winS = mix(vec3(0.545, 0.650, 0.855), vec3(0.285, 0.350, 0.520), duskFactor);
    vec3 winD = mix(vec3(0.280, 0.400, 0.660), vec3(0.100, 0.135, 0.235), duskFactor);
    vec3 winC = mix(vec3(0.465, 0.590, 0.840), vec3(0.175, 0.225, 0.380), duskFactor);
  `,
  ginkgo: /* glsl */ `
    // Spring: Mountain Sakura Blush-Carmine -> Summer: Sunlit Viridian -> Autumn: Gamboge Gold!
    vec3 sprL = vec3(0.980, 0.862, 0.895), sprS = vec3(0.875, 0.550, 0.660), sprD = vec3(0.560, 0.260, 0.408), sprC = vec3(0.585, 0.420, 0.595);
    vec3 sumL = vec3(0.660, 0.825, 0.505), sumS = vec3(0.345, 0.595, 0.330), sumD = vec3(0.138, 0.335, 0.275), sumC = vec3(0.285, 0.485, 0.460);
    vec3 autL = vec3(0.980, 0.878, 0.470), autS = vec3(0.875, 0.608, 0.180), autD = vec3(0.550, 0.298, 0.110), autC = vec3(0.580, 0.395, 0.285);
    vec3 winL = mix(vec3(0.855, 0.888, 0.962), vec3(0.595, 0.662, 0.810), duskFactor);
    vec3 winS = mix(vec3(0.555, 0.660, 0.860), vec3(0.295, 0.360, 0.530), duskFactor);
    vec3 winD = mix(vec3(0.290, 0.410, 0.670), vec3(0.105, 0.140, 0.240), duskFactor);
    vec3 winC = mix(vec3(0.475, 0.598, 0.845), vec3(0.180, 0.230, 0.385), duskFactor);
  `,
  maple: /* glsl */ `
    // Spring: Coral-Sakura Blossom -> Summer: Olive-Jade -> Autumn: Vermilion & Quinacridone Crimson!
    vec3 sprL = vec3(0.972, 0.824, 0.848), sprS = vec3(0.840, 0.470, 0.558), sprD = vec3(0.535, 0.220, 0.338), sprC = vec3(0.560, 0.385, 0.565);
    vec3 sumL = vec3(0.700, 0.820, 0.465), sumS = vec3(0.385, 0.585, 0.305), sumD = vec3(0.160, 0.330, 0.245), sumC = vec3(0.305, 0.475, 0.435);
    vec3 autL = vec3(0.965, 0.612, 0.424), autS = vec3(0.812, 0.268, 0.196), autD = vec3(0.455, 0.118, 0.180), autC = vec3(0.495, 0.235, 0.325);
    vec3 winL = mix(vec3(0.835, 0.870, 0.950), vec3(0.575, 0.645, 0.795), duskFactor);
    vec3 winS = mix(vec3(0.535, 0.642, 0.850), vec3(0.280, 0.345, 0.515), duskFactor);
    vec3 winD = mix(vec3(0.275, 0.395, 0.655), vec3(0.098, 0.130, 0.230), duskFactor);
    vec3 winC = mix(vec3(0.460, 0.585, 0.838), vec3(0.172, 0.220, 0.378), duskFactor);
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

      float skyLum = dot(uAtmoSkyBottom, vec3(0.299, 0.587, 0.114));
      float duskFactor = 1.0 - smoothstep(0.32, 0.78, skyLum);
      float darkestLog = mix(1.18, 2.15, duskFactor);
      vec3 sunWarmth = mix(vec3(1.0), pow(max(uAtmoSunColor, vec3(0.1)), vec3(0.45)), 0.30 * (1.0 - uSeason.w * 0.65));

      ${p.isCanopy ? /* glsl */ `
        // ====================================================================
        // WILD Stages 3, 4 & 5: Beer-Lambert Canopy Strokes + Flattened Melt
        // ====================================================================
        vec3 worldFormN  = normalize(vMacroCrown.xyz);
        vec3 worldCrispN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
        float heightLift = vMacroCrown.w;

        // Stage 3/4 Blotchy Seeing (fg: uBlotch = 1.25, uUneven = 0.45)
        float blotch = wcFbm3(vToonWPos / 1.28) - 0.5;
        float ndlCrisp = dot(worldCrispN, uSunBakeDir);
        float ndlForm  = dot(worldFormN,  uSunBakeDir);

        // uForm = 0.76: crisp stroke wash still sees local displaced facets,
        // while macro melt wash sees spatially-smoothed formNormal!
        float seeCrisp = clamp(0.50 - 0.50 * mix(ndlCrisp, ndlForm, 0.42), 0.0, 1.0);
        float seeForm  = clamp(0.50 - 0.50 * ndlForm, 0.0, 1.0);

        float shadeCrisp = wcWashValue(seeCrisp, blotch, 0.45, 0.42);
        float shadeForm  = wcWashValue(seeForm,  blotch * 0.65, 0.36, 0.48);

        float rawDeep = clamp(
          vCrownWash.x * 0.78 + (1.0 - skyAO) * 0.28 + (1.0 - exp(-leafDepthTau * 0.32)) * 0.28 * (1.0 - uSeason.w * 0.55),
          0.0, 1.0
        );
        float deepCrisp = wcWashValue(rawDeep, blotch, 0.40, 0.44);
        float deepForm  = wcWashValue(rawDeep * 0.88, blotch * 0.6, 0.32, 0.50);

        float castShadow = wcWashValue(1.0 - deepSunVis, blotch * 0.75, 0.36, 0.40);

        ${roleGlsl}

        vec3 colLight = clamp((sprL * uSeason.x + sumL * uSeason.y + autL * uSeason.z + winL * uSeason.w) * sunWarmth, 0.02, 0.995);
        vec3 colShade = clamp((sprS * uSeason.x + sumS * uSeason.y + autS * uSeason.z + winS * uSeason.w), 0.02, 0.99);
        vec3 colDeep  = clamp((sprD * uSeason.x + sumD * uSeason.y + autD * uSeason.z + winD * uSeason.w), 0.015, 0.98);
        vec3 colCast  = clamp((sprC * uSeason.x + sumC * uSeason.y + autC * uSeason.z + winC * uSeason.w), 0.02, 0.99);

        // Per-instance hue/value variation from diffuseColor.rgb
        float instVar = clamp(dot(diffuseColor.rgb, vec3(0.3333)), 0.82, 1.16);
        float inkK = 1.05 / instVar;

        vec3 dLight = wcToAbsorb(colLight, inkK);
        vec3 dShade = wcToAbsorb(colShade, inkK);
        vec3 dDeep  = wcToAbsorb(colDeep,  inkK);
        vec3 dCast  = wcToAbsorb(colCast,  inkK);

        // Dual Lit / Shaded Surface Brush Marks + Edge Pooling (wo + oh)
        vec2 brushMark = wcSurfaceBrushMark(vCrownWash.zw, blotch);
        vec3 strokeLit = mix(dLight, dShade, 0.30 * shadeCrisp);
        vec3 strokeShd = mix(dShade, dDeep, 0.58 * deepCrisp) + dCast * (0.38 * castShadow);

        float liveSun = clamp(deepSunVis * (1.0 - shadeCrisp * 0.78), 0.0, 1.0);
        float hiThin  = 1.0 - 0.36 * liveSun * liveSun * clamp(ndlForm * 0.5 + 0.5, 0.0, 1.0);
        vec3 dCrisp   = mix(strokeShd, strokeLit, liveSun) * brushMark.x * (1.0 + brushMark.y * 0.88) * hiThin;

        // Stage 5 (5 Flattened — Zh Wash Melt, Quantized Shapes & Tide Rings!)
        float formSun = clamp(deepSunVis * (1.0 - shadeForm * 0.82), 0.0, 1.0);
        vec3 dSoft    = mix(
          mix(dShade, dDeep, 0.52 * deepForm) + dCast * (0.34 * castShadow),
          mix(dLight, dShade, 0.24 * shadeForm),
          formSun
        ) * (1.0 - 0.26 * formSun * formSun);

        // 3D domain-warped stain & posterized shape field (meltStainSize = 1.95m)
        vec3 qStain = vToonWPos / 1.95;
        vec3 qWarp  = vec3(
          wcNoise3(qStain * 0.85),
          wcNoise3(qStain * 0.85 + vec3(5.2, 1.3, 8.7)),
          wcNoise3(qStain * 0.85 + vec3(10.4, 7.1, 3.9))
        ) - 0.5;
        vec3 qw = qStain + qWarp * 0.85;
        float stain     = wcNoise3(qw) * 0.65 + wcNoise3(qw * 2.1 + 3.7) * 0.35;
        float shapeEdge = wcNoise3(qStain * 0.70 + 13.1);

        float gSoft = max(dot(dSoft, vec3(0.3333)), 1e-4);
        float gMean = max(dot(mix(dLight, dShade, 0.55) + dDeep * 0.18, vec3(0.3333)), 0.07);

        // Contrast around tree mean (meltContrast = 0.42)
        float vMelt = gMean + (gSoft - gMean) * (1.0 + 2.0 * 0.42);

        // Soft posterized watercolor wash steps (meltShapes = 0.28)
        float stepUnit = max(gMean * 0.54, 0.065);
        float fShape   = vMelt / stepUnit + (shapeEdge - 0.5) * 1.15;
        float quantV   = (floor(fShape) + smoothstep(0.40, 0.60, fract(fShape))) * stepUnit;
        vMelt = mix(vMelt, quantV, 0.28);

        // Subtle watercolor pooling & coffee-stain tide rim (clamped >= 0.88 so it NEVER bleaches white spots!)
        float tideRim = exp(-pow((stain - 0.50) / 0.045, 2.0));
        float stainMod = clamp(1.0 + (0.50 - stain) * 0.24 + tideRim * 0.26, 0.88, 1.30);
        vMelt *= stainMod;

        // Blend crisp bough strokes into melted flat wet-wash shapes (meltAmount = 0.68)
        vec3 absb = max(mix(dCrisp, dSoft * (max(vMelt, 0.0) / gSoft), 0.68), vec3(0.0));

        vec3 canopyLin = wcAbsorbToLinear(absb, 0.98, darkestLog);
        // Warm Toro stone-lantern glow on nearby boughs at Twilight
        canopyLin += reflectedLight.directDiffuse * duskFactor * 0.28 * pow(colLight, vec3(2.2));

        reflectedLight.directDiffuse = canopyLin;
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ====================================================================
        // Four-Season Beer-Lambert Ground, Snow (nh), Foliage & Garden Props
        // ====================================================================
        float blotchG = wcFbm3(vToonWPos / 1.85) - 0.5;
        float combinedSun = min(rawSunRatio * 1.40, deepSunVis);
        float inSun = smoothstep(0.24, 0.52, combinedSun + blotchG * 0.18);
        float shadowTideRim = exp(-pow((combinedSun + blotchG * 0.14 - 0.36) / 0.065, 2.0));

        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.72' : '0.68'});
        float aoShade = clamp((1.0 - skyAO) * 0.55 + (1.0 - rootContact) * 0.55, 0.0, 1.0);

        vec3 sumBase = diffuseColor.rgb;
        float baseGrey = dot(sumBase, vec3(0.299, 0.587, 0.114));

        ${(p.isGround || p.isGrass) ? /* glsl */ `
          float turfVar = clamp(0.88 + (baseGrey - 0.22) * 0.90, 0.76, 1.18);

          // Spring / Summer / Autumn Beer-Lambert Meadow Washes
          vec3 sprSunC = clamp(vec3(0.745, 0.865, 0.520) * turfVar * sunWarmth, 0.02, 0.99);
          vec3 sprShdC = clamp(vec3(0.385, 0.565, 0.575) * turfVar, 0.02, 0.98);

          vec3 sumSunC = clamp(vec3(0.640, 0.805, 0.430) * turfVar * sunWarmth, 0.02, 0.99);
          vec3 sumShdC = clamp(vec3(0.310, 0.505, 0.535) * turfVar, 0.02, 0.98);

          vec3 autSunC = clamp(vec3(0.845, 0.710, 0.445) * turfVar * sunWarmth, 0.02, 0.99);
          vec3 autShdC = clamp(vec3(0.420, 0.440, 0.565) * turfVar, 0.02, 0.98);

          float nonWinW = max(1e-4, 1.0 - uSeason.w);
          vec3 warmSunC = (sprSunC * uSeason.x + sumSunC * uSeason.y + autSunC * uSeason.z) / nonWinW;
          vec3 warmShdC = (sprShdC * uSeason.x + sumShdC * uSeason.y + autShdC * uSeason.z) / nonWinW;

          // Dusk indigo night glaze on non-winter turf
          warmSunC = mix(warmSunC, warmSunC * vec3(0.36, 0.44, 0.68), duskFactor * 0.78);
          warmShdC = mix(warmShdC, warmShdC * vec3(0.32, 0.39, 0.62), duskFactor * 0.82);

          vec3 dWarmG = mix(wcToAbsorb(warmShdC, 1.05), wcToAbsorb(warmSunC, 1.05), inSun)
                      * (1.0 + shadowTideRim * 0.28 + aoShade * 0.24 + blotchG * 0.16);

          // WILD Exact nh Winter Floor Snow Shader:
          // Sunlit snow has absb = 0 -> 100% pure #f5f3f0 cold-press cotton paper!
          // Cast spruce shadows & snow drifts pool in #7495d6 cobalt with darker snowRim!
          float drift = wcFbm3(vec3(vToonWPos.x * 0.14, 0.0, vToonWPos.z * 0.26)) - 0.5;
          float fray  = wcFbm3(vec3(vToonWPos.x * 0.68 + 4.1, 0.0, vToonWPos.z * 0.68 - 2.3)) - 0.5;
          float snowX = (1.0 - combinedSun) * 0.86 + (1.0 - skyAO) * 0.24 + drift * 0.30 + fray * 0.16;
          float wSnow = 0.15;
          float snowWash = smoothstep(0.46 - wSnow, 0.46 + wSnow, snowX);
          float snowRim  = snowWash * (1.0 - smoothstep(0.46 + wSnow * 0.30, 0.46 + wSnow + 0.18, snowX));
          // Subtle pale periwinkle snow-hollow drift even in open snow (~6% density)
          float driftTint = smoothstep(0.14, 0.42, drift * 0.7 + (1.0 - contactAO) * 0.5) * 0.14;

          vec3 winCastSrgb = mix(vec3(0.455, 0.584, 0.839), vec3(0.169, 0.216, 0.376), duskFactor);
          vec3 dWinSnow = wcToAbsorb(winCastSrgb, 1.05) * (snowWash * 0.96 + snowRim * 0.46 + driftTint)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.96);

          vec3 absbG = mix(dWarmG, dWinSnow, uSeason.w);
          vec3 surfWash = wcAbsorbToLinear(absbG, 0.98, darkestLog);
        ` : p.isFoliage ? /* glsl */ `
          vec3 baseSrgb = pow(clamp(sumBase, 0.01, 1.0), vec3(1.0 / 2.2));
          vec3 sprFol = mix(baseSrgb, vec3(0.95, 0.72, 0.80), 0.34);
          vec3 sumFol = baseSrgb;
          vec3 autFol = mix(vec3(0.62, 0.38, 0.20), vec3(0.94, 0.68, 0.30), clamp(baseGrey * 2.0, 0.0, 1.0));
          float nonWin = max(1e-3, 1.0 - uSeason.w);
          vec3 sPigment = (sprFol * uSeason.x + sumFol * uSeason.y + autFol * uSeason.z) / nonWin;

          vec3 folSunSrgb = clamp(sPigment * 1.12 * sunWarmth, 0.03, 0.98);
          vec3 folShdSrgb = clamp(mix(sPigment * 0.68, vec3(0.32, 0.46, 0.64), 0.42), 0.02, 0.96);
          folSunSrgb = mix(folSunSrgb, folSunSrgb * vec3(0.36, 0.44, 0.68), duskFactor * 0.78);
          folShdSrgb = mix(folShdSrgb, folShdSrgb * vec3(0.32, 0.39, 0.62), duskFactor * 0.82);

          vec3 dWarmFol = mix(wcToAbsorb(folShdSrgb, 1.05), wcToAbsorb(folSunSrgb, 1.05), inSun)
                        * (1.0 + shadowTideRim * 0.24 + aoShade * 0.22);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.24, 0.62, worldSurfN.y);
          vec3 twigSrgb = mix(vec3(0.46, 0.54, 0.72), vec3(0.98, 0.98, 0.99), snowCap * 0.90);
          vec3 twigShd  = mix(vec3(0.30, 0.42, 0.68), vec3(0.455, 0.584, 0.839), snowCap * 0.90);
          vec3 dWinFol  = mix(wcToAbsorb(twigShd, 1.05), wcToAbsorb(twigSrgb, 1.05), inSun)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.95);

          vec3 surfWash = wcAbsorbToLinear(mix(dWarmFol, dWinFol, uSeason.w), 0.98, darkestLog);
        ` : /* glsl */ `
          // Tree Bark, Soribashi Cedar Footbridge & Mossy Granite Tōrō Lanterns
          vec3 baseSrgb = pow(clamp(sumBase, 0.01, 1.0), vec3(1.0 / 2.2));
          vec3 propSunSrgb = clamp(baseSrgb * 1.10 * sunWarmth, 0.03, 0.98);
          vec3 propShdSrgb = clamp(mix(baseSrgb * 0.68, vec3(0.34, 0.46, 0.64), 0.40), 0.02, 0.96);
          propSunSrgb = mix(propSunSrgb, propSunSrgb * vec3(0.36, 0.44, 0.68), duskFactor * 0.78);
          propShdSrgb = mix(propShdSrgb, propShdSrgb * vec3(0.32, 0.39, 0.62), duskFactor * 0.82);

          vec3 dWarmProp = mix(wcToAbsorb(propShdSrgb, 1.05), wcToAbsorb(propSunSrgb, 1.05), inSun)
                         * (1.0 + shadowTideRim * 0.22 + aoShade * 0.25);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.32, 0.68, worldSurfN.y);
          vec3 winBarkSun = mix(mix(baseSrgb * 0.92, vec3(0.56, 0.65, 0.82), 0.48), vec3(0.99, 0.99, 1.0), snowCap * 0.92);
          vec3 winBarkShd = mix(mix(baseSrgb * 0.64, vec3(0.32, 0.44, 0.70), 0.58), vec3(0.455, 0.584, 0.839), snowCap * 0.90);
          vec3 dWinProp = mix(wcToAbsorb(winBarkShd, 1.05), wcToAbsorb(winBarkSun, 1.05), inSun)
                        * (1.0 + shadowTideRim * 0.20)
                        + wcToAbsorb(vec3(0.243, 0.294, 0.427), 1.00) * (duskFactor * 0.95);

          vec3 surfWash = wcAbsorbToLinear(mix(dWarmProp, dWinProp, uSeason.w), 0.98, darkestLog);
        `}

        // Warm Tōrō stone-lantern illumination on snow, bridge planks & mossy banks
        surfWash += reflectedLight.directDiffuse * duskFactor * 0.48 * mix(sumBase, vec3(0.96, 0.86, 0.72), uSeason.w);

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
    return `wild-beerlambert-v8-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
