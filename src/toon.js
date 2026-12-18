import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Cozy Country Rich-Contrast Subsurface Foliage & Meadow Shader (`src/toon.js`)
//   - Fixes WebGL2 `mvPosition` grass shader compilation error by scaling grass
//     height inside `<begin_vertex>` so all 75,000+ grass tufts render cleanly!
//   - Deepens interior canopy core shadows (`#212f0b` ~ `#324412`) and mid-olive
//     foliage (`#637820`) so sunlit golden-chartreuse outer sprigs (`#bcc446`)
//     have true 3D depth instead of looking pale/washed-out yellow!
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

const ROLE_PALETTES = {
  spruce: /* glsl */ `
    // Tall Conifer Pines: deep rich dark-pine core (#111e0a) -> forest pine (#29401a) -> sunlit needle rim (#516d2d)
    vec3 sprL = vec3(0.365, 0.495, 0.215), sprS = vec3(0.185, 0.295, 0.125), sprD = vec3(0.072, 0.125, 0.048);
    vec3 sumL = vec3(0.335, 0.455, 0.188), sumS = vec3(0.165, 0.265, 0.108), sumD = vec3(0.062, 0.112, 0.042);
    vec3 autL = vec3(0.325, 0.440, 0.195), autS = vec3(0.158, 0.255, 0.112), autD = vec3(0.060, 0.108, 0.045);
    float snowFrost = smoothstep(0.32, 0.85, worldFormN.y * 0.65 + heightLift * 0.45);
    vec3 winL = mix(vec3(0.285, 0.395, 0.235), vec3(0.92, 0.95, 0.98), snowFrost * 0.78);
    vec3 winS = mix(vec3(0.155, 0.245, 0.155), vec3(0.58, 0.68, 0.84), snowFrost * 0.65);
    vec3 winD = vec3(0.068, 0.118, 0.088);
  `,
  beech: /* glsl */ `
    // Cozy Country Hero Broadleaf: deep forest-olive shadow core (#212f0b) -> rich olive (#627720) -> sunlit golden-chartreuse (#bcc446)
    vec3 sprL = vec3(0.685, 0.775, 0.305), sprS = vec3(0.415, 0.545, 0.175), sprD = vec3(0.145, 0.228, 0.065);
    vec3 sumL = vec3(0.718, 0.752, 0.265), sumS = vec3(0.425, 0.515, 0.142), sumD = vec3(0.138, 0.205, 0.052);
    vec3 autL = vec3(0.885, 0.645, 0.215), autS = vec3(0.615, 0.345, 0.115), autD = vec3(0.255, 0.115, 0.055);
    vec3 winL = vec3(0.84, 0.88, 0.95), winS = vec3(0.52, 0.62, 0.78), winD = vec3(0.22, 0.30, 0.46);
  `,
  ginkgo: /* glsl */ `
    // Warm Golden-Olive Cozy Country Broadleaf
    vec3 sprL = vec3(0.925, 0.705, 0.785), sprS = vec3(0.725, 0.405, 0.525), sprD = vec3(0.365, 0.155, 0.255);
    vec3 sumL = vec3(0.748, 0.768, 0.258), sumS = vec3(0.452, 0.530, 0.140), sumD = vec3(0.148, 0.212, 0.050);
    vec3 autL = vec3(0.945, 0.785, 0.235), autS = vec3(0.755, 0.475, 0.105), autD = vec3(0.365, 0.175, 0.052);
    vec3 winL = vec3(0.84, 0.88, 0.95), winS = vec3(0.52, 0.62, 0.78), winD = vec3(0.22, 0.30, 0.46);
  `,
  maple: /* glsl */ `
    // Lush Deeper Olive-Meadow Broadleaf Companion
    vec3 sprL = vec3(0.635, 0.745, 0.285), sprS = vec3(0.375, 0.515, 0.162), sprD = vec3(0.128, 0.210, 0.058);
    vec3 sumL = vec3(0.642, 0.718, 0.242), sumS = vec3(0.372, 0.478, 0.132), sumD = vec3(0.122, 0.192, 0.048);
    vec3 autL = vec3(0.895, 0.435, 0.215), autS = vec3(0.665, 0.195, 0.110), autD = vec3(0.295, 0.072, 0.065);
    vec3 winL = vec3(0.84, 0.88, 0.95), winS = vec3(0.52, 0.62, 0.78), winD = vec3(0.22, 0.30, 0.46);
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
      float duskFactor = 1.0 - smoothstep(0.08, 0.34, mix(skyTopLum, skyMidLum, 0.55));

      vec3 sunSrgb = pow(clamp(uAtmoSunColor, vec3(0.05), vec3(1.2)), vec3(0.454545));
      vec3 sunWarmth = mix(vec3(1.0), sunSrgb * 1.03, 0.36 * (1.0 - uSeason.w * 0.6));
      vec3 duskTint = vec3(0.36, 0.43, 0.68);

      ${p.isCanopy ? /* glsl */ `
        // ====================================================================
        // Cozy Country High-Contrast Volumetric Puff Foliage + Subsurface Glow
        // ====================================================================
        vec3 worldFormN  = normalize(vMacroCrown.xyz);
        float heightLift = vMacroCrown.w;
        float hollowAO   = vCrownWash.x;
        float puffJitter = vCrownWash.z;
        float tipMask    = vCrownWash.w;

        ${roleGlsl}

        vec3 colLight = (sprL * uSeason.x + sumL * uSeason.y + autL * uSeason.z + winL * uSeason.w) * sunWarmth;
        vec3 colMid   = (sprS * uSeason.x + sumS * uSeason.y + autS * uSeason.z + winS * uSeason.w);
        vec3 colDeep  = (sprD * uSeason.x + sumD * uSeason.y + autD * uSeason.z + winD * uSeason.w);

        vec3 texSrgb = pow(clamp(diffuseColor.rgb, vec3(0.02), vec3(1.25)), vec3(0.454545));
        float texLum = dot(texSrgb, vec3(0.29, 0.59, 0.12));
        float twigMask = 1.0 - smoothstep(0.20, 0.38, texLum);
        float leafMicro = clamp(0.80 + (texLum - 0.54) * 0.72 + puffJitter * 0.05, 0.68, 1.18);

        float ndl = dot(worldFormN, uSunBakeDir);
        // Use real directional shadow + baked canopy depth so distant trees ALSO keep rich dark shadows!
        float realSun = smoothstep(0.16, 0.56, rawSunRatio);
        float effectiveSunVis = min(deepSunVis, mix(0.15, 1.0, realSun)) * (1.0 - duskFactor * 0.74);

        // Crisp puff sculpting: sunlit upper-front half vs deep olive shaded lower-back half!
        float wrapDiffuse = smoothstep(-0.14, 0.56, ndl + heightLift * 0.06 + puffJitter * 0.05);
        float sunReach = clamp(wrapDiffuse * (0.14 + 0.86 * effectiveSunVis) * (1.0 - hollowAO * 0.42), 0.0, 1.0);

        float innerDepth = clamp(
          hollowAO * 0.92 + max(0.0, -worldFormN.y) * 0.30 + (1.0 - heightLift) * 0.18 + (1.0 - exp(-leafDepthTau * 0.34)) * 0.24,
          0.0, 1.0
        );

        vec3 shdSrgb = mix(colMid, colDeep, smoothstep(0.05, 0.88, innerDepth));
        vec3 litSrgb = mix(colMid, colLight, smoothstep(0.18, 0.88, sunReach));
        vec3 leafSrgb = mix(shdSrgb, litSrgb, sunReach) * leafMicro;

        leafSrgb = mix(leafSrgb, vec3(0.17, 0.13, 0.09) * (0.55 + 0.45 * sunReach), twigMask * 0.82);

        // Delicate backlit golden-chartreuse rim translucency ONLY on outer sunlit tips
        vec3 V = normalize(cameraPosition - vToonWPos);
        float backSun = pow(clamp(dot(-V, uSunBakeDir), 0.0, 1.0), 2.8);
        float rimSun  = pow(1.0 - abs(dot(worldFormN, V)), 2.0) * max(0.0, ndl + 0.25);
        float sssAmt  = (backSun * 0.65 + rimSun * 0.35) * effectiveSunVis * tipMask * (1.0 - hollowAO * 0.80) * (1.0 - uSeason.w * 0.7);
        leafSrgb += colLight * vec3(1.08, 1.06, 0.68) * sssAmt * 0.22;

        leafSrgb = mix(leafSrgb, leafSrgb * duskTint, duskFactor * 0.80);

        vec3 canopyLin = pow(clamp(leafSrgb, vec3(0.003), vec3(1.12)), vec3(2.2));
        reflectedLight.directDiffuse = canopyLin;
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ====================================================================
        // Cozy Country Meadow Turf, 75k Tall Grass Blades, 3D Flowers & Bark
        // ====================================================================
        float nPatch = wcFbm3(vToonWPos / 3.8) - 0.5;
        float combinedSun = min(smoothstep(0.14, 0.52, rawSunRatio), deepSunVis) * (1.0 - duskFactor * 0.68);
        float inSun = smoothstep(0.16, 0.54, combinedSun + nPatch * 0.06);

        float nearSoil = 1.0 - smoothstep(0.08, 1.25, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.68' : '0.62'});
        float aoFactor = clamp(1.0 - ((1.0 - skyAO) * 0.36 + (1.0 - rootContact) * 0.38), 0.44, 1.0);

        vec3 sumBase = diffuseColor.rgb;
        vec3 baseSrgb = pow(clamp(sumBase, vec3(0.006), vec3(1.25)), vec3(0.454545));
        float baseGrey = dot(baseSrgb, vec3(0.299, 0.587, 0.114));

        ${(p.isGround || p.isGrass) ? /* glsl */ `
          float turfVar = clamp(baseGrey / 0.56, 0.62, 1.36);

          vec3 sprSunC = vec3(0.485, 0.665, 0.235) * turfVar * sunWarmth;
          vec3 sprShdC = vec3(0.195, 0.335, 0.118) * (0.74 + 0.26 * turfVar);

          // Cozy Country Summer Meadow: rich olive-chartreuse sunlit grass & deep olive shadows!
          vec3 sumSunC = vec3(0.542, 0.668, 0.202) * turfVar * sunWarmth;
          vec3 sumShdC = vec3(0.192, 0.302, 0.090) * (0.72 + 0.28 * turfVar);

          vec3 autSunC = vec3(0.655, 0.565, 0.225) * turfVar * sunWarmth;
          vec3 autShdC = vec3(0.275, 0.275, 0.135) * (0.72 + 0.28 * turfVar);

          vec3 winSunC = vec3(0.90, 0.93, 0.96);
          vec3 winShdC = vec3(0.56, 0.66, 0.82);

          vec3 meadowSun = sprSunC * uSeason.x + sumSunC * uSeason.y + autSunC * uSeason.z + winSunC * uSeason.w;
          vec3 meadowShd = sprShdC * uSeason.x + sumShdC * uSeason.y + autShdC * uSeason.z + winShdC * uSeason.w;

          meadowSun *= (1.0 + nPatch * 0.08 * (1.0 - uSeason.w));

          vec3 meadowSrgb = mix(meadowShd, meadowSun, inSun) * mix(0.76, 1.0, aoFactor);
          meadowSrgb = mix(meadowSrgb, meadowSrgb * duskTint, duskFactor * 0.80);

          vec3 surfWash = pow(clamp(meadowSrgb, vec3(0.004), vec3(1.12)), vec3(2.2));
        ` : p.isFoliage ? /* glsl */ `
          // 3D Sculpted Lupines, Daisies, Catkin Reeds & 3D Multi-Leaf Shrubs
          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float ndlFol = smoothstep(-0.35, 0.65, dot(worldSurfN, uSunBakeDir));
          float folLit = clamp((0.25 + 0.75 * ndlFol) * (0.22 + 0.78 * inSun), 0.0, 1.0);

          vec3 autFol = mix(baseSrgb, vec3(0.84, 0.56, 0.22), 0.30 * clamp(1.2 - abs(baseSrgb.r - baseSrgb.b) * 2.0, 0.0, 1.0));
          vec3 winFol = mix(baseSrgb * 0.75, vec3(0.88, 0.91, 0.96), 0.72);
          vec3 folBase = baseSrgb * (uSeason.x + uSeason.y) + autFol * uSeason.z + winFol * uSeason.w;

          vec3 folSun = folBase * 1.06 * sunWarmth;
          vec3 folShd = folBase * vec3(0.42, 0.48, 0.38);
          vec3 folSrgb = mix(folShd, folSun, folLit) * mix(0.76, 1.0, aoFactor);
          folSrgb = mix(folSrgb, folSrgb * duskTint, duskFactor * 0.80);

          vec3 surfWash = pow(clamp(folSrgb, vec3(0.004), vec3(1.12)), vec3(2.2));
        ` : /* glsl */ `
          vec3 propSun = baseSrgb * 1.04 * sunWarmth;
          vec3 propShd = baseSrgb * vec3(0.44, 0.46, 0.50);
          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float ndlProp = clamp(dot(worldSurfN, uSunBakeDir) * 0.5 + 0.5, 0.0, 1.0);
          float propLit = clamp(inSun * (0.32 + 0.68 * ndlProp), 0.0, 1.0);

          vec3 propSrgb = mix(propShd, propSun, propLit) * mix(0.74, 1.0, aoFactor);
          float snowCap = smoothstep(0.38, 0.72, worldSurfN.y) * uSeason.w;
          propSrgb = mix(propSrgb, mix(vec3(0.60, 0.70, 0.85), vec3(0.95, 0.96, 0.98), inSun), snowCap * 0.85);
          propSrgb = mix(propSrgb, propSrgb * duskTint, duskFactor * 0.80);

          vec3 surfWash = pow(clamp(propSrgb, vec3(0.003), vec3(1.12)), vec3(2.2));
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
      // Scale grass blade height cleanly inside <begin_vertex> BEFORE <project_vertex> declares mvPosition!
      vs = vs.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         transformed.y *= (0.96 * uSeason.x + 1.12 * uSeason.y + 0.86 * uSeason.z + 0.22 * uSeason.w);`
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
    return `cozy-country-v2-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
