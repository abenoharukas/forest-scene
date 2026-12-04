import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Four-Season Mixed-Media Watercolor Glaze & Flattened Wash Shader (`src/toon.js`)
//   - Spring (`uSeason.x`): Mountain Sakura blush-pink blossoms + tender sprout
//     celadon-chartreuse broadleaves + misty jade-pine spruces.
//   - Summer (`uSeason.y`): Plein-air Ghibli sap-green, viridian & emerald
//     crowns + cool Prussian-blue/ultramarine pooled tree shadows.
//   - Autumn (`uSeason.z`): Gamboge-gold ginkgos + vermilion/burnt-sienna
//     maples + amber beeches + smoky slate-indigo spruces on ochre turf.
//   - Winter (`uSeason.w`): `@madebywild`'s snowy cotton-paper canvas (#efede5)
//     + powdery periwinkle-cobalt spruces + pooled cobalt snow shadows (#7490bc).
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
  sat: 1.06,
};

// Pre-calibrated 3-stop Watercolor Pigment Palettes (Shade / Mid / Sun in linear RGB)
const ROLE_PALETTES = {
  spruce: /* glsl */ `
    vec3 sprShade = vec3(0.045, 0.145, 0.175), sprMid = vec3(0.135, 0.345, 0.315), sprSun = vec3(0.420, 0.680, 0.560);
    vec3 sumShade = vec3(0.032, 0.115, 0.165), sumMid = vec3(0.095, 0.285, 0.275), sumSun = vec3(0.340, 0.580, 0.480);
    vec3 autShade = vec3(0.042, 0.105, 0.185), autMid = vec3(0.115, 0.255, 0.305), autSun = vec3(0.340, 0.520, 0.520);
    vec3 winShade = vec3(0.058, 0.128, 0.365), winMid = vec3(0.195, 0.335, 0.630),
         winSun   = mix(vec3(0.500, 0.660, 0.940), vec3(0.880, 0.920, 1.000), smoothstep(0.56, 0.98, heightLift));
  `,
  beech: /* glsl */ `
    vec3 sprShade = vec3(0.075, 0.205, 0.165), sprMid = vec3(0.250, 0.520, 0.220), sprSun = vec3(0.680, 0.860, 0.420);
    vec3 sumShade = vec3(0.045, 0.148, 0.135), sumMid = vec3(0.155, 0.395, 0.165), sumSun = vec3(0.480, 0.720, 0.280);
    vec3 autShade = vec3(0.145, 0.085, 0.095), autMid = vec3(0.480, 0.275, 0.095), autSun = vec3(0.920, 0.620, 0.240);
    vec3 winShade = vec3(0.110, 0.190, 0.420), winMid = vec3(0.340, 0.460, 0.720), winSun = vec3(0.800, 0.850, 0.960);
  `,
  ginkgo: /* glsl */ `
    // Spring: Mountain Sakura Blush-Pink Watercolor -> Summer: Viridian -> Autumn: Gamboge Gold!
    vec3 sprShade = vec3(0.240, 0.125, 0.225), sprMid = vec3(0.680, 0.360, 0.460), sprSun = vec3(1.080, 0.790, 0.850);
    vec3 sumShade = vec3(0.042, 0.142, 0.140), sumMid = vec3(0.140, 0.380, 0.175), sumSun = vec3(0.440, 0.700, 0.300);
    vec3 autShade = vec3(0.215, 0.110, 0.065), autMid = vec3(0.720, 0.440, 0.085), autSun = vec3(1.140, 0.840, 0.280);
    vec3 winShade = vec3(0.120, 0.200, 0.440), winMid = vec3(0.360, 0.480, 0.740), winSun = vec3(0.840, 0.880, 0.970);
  `,
  maple: /* glsl */ `
    // Spring: Coral-Sakura Blossom -> Summer: Olive-Jade -> Autumn: Fiery Vermilion & Crimson!
    vec3 sprShade = vec3(0.220, 0.110, 0.205), sprMid = vec3(0.610, 0.305, 0.400), sprSun = vec3(1.050, 0.720, 0.780);
    vec3 sumShade = vec3(0.048, 0.140, 0.125), sumMid = vec3(0.168, 0.375, 0.150), sumSun = vec3(0.500, 0.680, 0.260);
    vec3 autShade = vec3(0.180, 0.055, 0.095), autMid = vec3(0.620, 0.160, 0.100), autSun = vec3(1.080, 0.420, 0.200);
    vec3 winShade = vec3(0.105, 0.185, 0.410), winMid = vec3(0.325, 0.445, 0.705), winSun = vec3(0.780, 0.835, 0.950);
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

      // Respond naturally to Day / Golden / Twilight mood + warm Toro lantern point lights!
      float skyLum = dot(uAtmoSkyMid, vec3(0.2126, 0.7152, 0.0722));
      float duskFactor = 1.0 - smoothstep(0.18, 0.48, skyLum);
      vec3 lightMood = mix(vec3(1.0), uAtmoSunColor * 1.06, 0.36);

      ${p.isCanopy ? /* glsl */ `
        // ---- Four-Season Stage 4 WET COLOR + Stage 5 FLATTENED Canopy Washes ----
        vec3 macroN = normalize(vMacroCrown.xyz);
        float heightLift = vMacroCrown.w;
        float macroNdl = dot(macroN, uSunBakeDir) * 0.5 + 0.5;

        float puddleWarp = wcPaperBleed(vToonWPos.xz * 0.82 + vec2(vToonWPos.y * 0.62, -vToonWPos.y * 0.44));
        float washSignal = clamp(
          macroNdl * (0.40 + 0.60 * deepSunVis) + heightLift * 0.14 + puddleWarp * 0.09,
          0.0, 1.0
        );

        float wMid = smoothstep(0.29, 0.45, washSignal);
        float wSun = smoothstep(0.57, 0.74, washSignal);

        // Wet-edge pigment meniscus darkening ring (water-stain rim) along glaze boundaries
        float meniscus = exp(-pow((washSignal - 0.36) / 0.055, 2.0)) * 0.15
                       + exp(-pow((washSignal - 0.65) / 0.060, 2.0)) * 0.11;

        float lumBase = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float strokeRelief = clamp(0.78 + (lumBase - 0.18) * 1.32, 0.68, 1.28);

        ${roleGlsl}

        vec3 pShade = (sprShade * uSeason.x + sumShade * uSeason.y + autShade * uSeason.z + winShade * uSeason.w) * strokeRelief;
        vec3 pMid   = (sprMid   * uSeason.x + sumMid   * uSeason.y + autMid   * uSeason.z + winMid   * uSeason.w) * strokeRelief;
        vec3 pSun   = (sprSun   * uSeason.x + sumSun   * uSeason.y + autSun   * uSeason.z + winSun   * uSeason.w) * mix(1.0, strokeRelief, 0.65) * lightMood;

        float flatOcc = mix(clamp(exp(-leafDepthTau * 0.16), 0.76, 1.0), 1.0, uSeason.w);
        vec3 canopyWash = mix(mix(pShade, pMid, wMid), pSun, wSun) * flatOcc * (1.0 - meniscus);

        // Indigo dusk dimming + warm stone-lantern glow on nearby boughs
        canopyWash = mix(canopyWash, canopyWash * vec3(0.36, 0.45, 0.72), duskFactor * 0.66);
        canopyWash += reflectedLight.directDiffuse * duskFactor * 0.35 * pMid;

        reflectedLight.directDiffuse = canopyWash;
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ---- Four-Season Ground, Grass, Wildflowers, Bark & Garden Architecture ----
        float paperWobble = wcPaperBleed(vToonWPos.xz * 1.32) * 0.085;
        float combinedSun = min(rawSunRatio * 1.38, deepSunVis) + paperWobble;
        float inSun = smoothstep(0.25, 0.49, combinedSun);
        float shadowMeniscus = exp(-pow((combinedSun - 0.36) / 0.075, 2.0)) * 0.16;

        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.72' : '0.68'});
        float softAO = mix(0.68, 1.0, skyAO) * mix(0.78, 1.0, rootContact);

        vec3 sumBase = diffuseColor.rgb;
        float baseGrey = dot(sumBase, vec3(0.299, 0.587, 0.114));

        ${(p.isGround || p.isGrass) ? /* glsl */ `
          // 4-Season Watercolor Meadow & Snow Blanket Washes
          float turfRel = clamp(0.82 + (baseGrey - 0.20) * 1.15, 0.72, 1.24);

          vec3 sprSunG = vec3(0.54, 0.72, 0.30) * turfRel * lightMood;
          vec3 sprShdG = vec3(0.12, 0.26, 0.30) * turfRel * softAO;

          vec3 sumSunG = vec3(0.40, 0.62, 0.21) * turfRel * lightMood;
          vec3 sumShdG = vec3(0.085, 0.205, 0.265) * turfRel * softAO;

          vec3 autSunG = vec3(0.68, 0.50, 0.22) * turfRel * lightMood;
          vec3 autShdG = vec3(0.16, 0.18, 0.31) * turfRel * softAO;

          vec3 winSunG = (vec3(1.18, 1.14, 1.04) + vec3(paperWobble * 0.16)) * mix(vec3(1.0), lightMood, 0.35);
          vec3 winShdG = vec3(0.210, 0.332, 0.620) * mix(0.86, 1.04, skyAO);

          vec3 gSun = sprSunG * uSeason.x + sumSunG * uSeason.y + autSunG * uSeason.z + winSunG * uSeason.w;
          vec3 gShd = sprShdG * uSeason.x + sumShdG * uSeason.y + autShdG * uSeason.z + winShdG * uSeason.w;
          vec3 surfWash = mix(gShd, gSun, inSun) * (1.0 - shadowMeniscus);
        ` : p.isFoliage ? /* glsl */ `
          // 4-Season Undergrowth Wildflowers, Sedges & Shrub Mounds
          vec3 sprFol = mix(sumBase, vec3(0.92, 0.64, 0.74) * (0.55 + baseGrey), 0.32);
          vec3 sumFol = sumBase;
          // In Autumn, shift summer greens/pinks into warm goldenrod, russet & dry heather!
          vec3 autFol = mix(vec3(0.42, 0.24, 0.12), vec3(0.88, 0.56, 0.20), clamp(baseGrey * 2.1, 0.0, 1.0));
          float nonWin = max(1e-3, 1.0 - uSeason.w);
          vec3 seasonPigment = (sprFol * uSeason.x + sumFol * uSeason.y + autFol * uSeason.z) / nonWin;

          vec3 folSun3 = mix(seasonPigment * 1.24 * lightMood, vec3(1.02, 0.98, 0.90), 0.12);
          vec3 folShd3 = mix(seasonPigment * 0.54, vec3(0.09, 0.17, 0.32), 0.38) * softAO;
          vec3 warmFol = mix(folShd3, folSun3, inSun) * (1.0 - shadowMeniscus);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.28, 0.64, worldSurfN.y);
          vec3 mutedWin = mix(vec3(baseGrey) * 0.64, vec3(0.15, 0.25, 0.46), 0.58);
          vec3 winFolSun = mix(mutedWin * 1.35, vec3(1.16, 1.12, 1.02), snowCap * 0.92);
          vec3 winFolShd = mix(mutedWin * 0.78, vec3(0.21, 0.33, 0.62), snowCap * 0.90);
          vec3 winFol = mix(winFolShd, winFolSun, inSun) * (1.0 - shadowMeniscus * 0.75);

          vec3 surfWash = mix(warmFol, winFol, uSeason.w);
        ` : /* glsl */ `
          // Tree Bark, Cedar Bridge & Carved Granite Lanterns
          vec3 propSun3 = mix(sumBase * 1.22 * lightMood, vec3(1.04, 1.00, 0.92), 0.10) * mix(0.84, 1.0, rootContact);
          vec3 propShd3 = mix(sumBase * 0.56, vec3(0.11, 0.19, 0.34), 0.40) * softAO;
          vec3 prop3 = mix(propShd3, propSun3, inSun) * (1.0 - shadowMeniscus);

          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.32, 0.68, worldSurfN.y);
          vec3 mutedWin = mix(vec3(baseGrey) * 0.68, vec3(0.15, 0.25, 0.45), 0.52);
          vec3 propWinSun = mix(mutedWin * 1.35, vec3(1.16, 1.12, 1.02), snowCap * 0.90);
          vec3 propWinShd = mix(mutedWin * 0.78, vec3(0.21, 0.33, 0.62), snowCap * 0.88);
          vec3 propWin = mix(propWinShd, propWinSun, inSun) * (1.0 - shadowMeniscus * 0.75);

          vec3 surfWash = mix(prop3, propWin, uSeason.w);
        `}

        // Indigo dusk dimming + warm stone-lantern glow on snow, bridge & banks
        surfWash = mix(surfWash, surfWash * vec3(0.35, 0.44, 0.70), duskFactor * 0.68);
        surfWash += reflectedLight.directDiffuse * duskFactor * 0.52 * mix(sumBase, vec3(0.95, 0.88, 0.78), uSeason.w);

        reflectedLight.directDiffuse = surfWash;
        reflectedLight.indirectDiffuse = vec3(0.0);
      `}

      vec3 tot = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
      float grey = dot(tot, vec3(0.2126, 0.7152, 0.0722));
      reflectedLight.directDiffuse = max(mix(vec3(grey), tot, ${p.sat.toFixed(3)}), vec3(0.0));
      reflectedLight.indirectDiffuse = vec3(0.0);
    }
  `;

  const prevCompile = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);

    if (sharedBakeUniforms) {
      Object.assign(shader.uniforms, sharedBakeUniforms);
    }
    shader.uniforms.uIsRefractionPass = refractionFlag;

    shader.vertexShader = `
      varying vec3 vToonWPos;
      varying float vToonLocalY;
      ${p.isCanopy ? 'attribute vec4 aMacroCrown;\nvarying vec4 vMacroCrown;' : ''}
      ${p.isGrass ? 'uniform vec4 uSeason;' : ''}
    ` + shader.vertexShader.replace(
      '#include <project_vertex>',
      `${p.isGrass ? 'transformed.y *= (1.00 * uSeason.x + 1.14 * uSeason.y + 0.84 * uSeason.z + 0.20 * uSeason.w);\nmvPosition = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif' : ''}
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
         ` : ''}
       }`
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vToonWPos;
         varying float vToonLocalY;
         ${p.isCanopy ? 'varying vec4 vMacroCrown;' : ''}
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
    return `wc-4season-v6-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
