import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Mixed-Media Watercolor Glaze & Flattened Wash Shader (`src/toon.js`)
// Implements `@madebywild`'s Stages `4 WET COLOR` & `5 FLATTENED`:
//   1. `5 FLATTENED` Seamless Canopy Fusion: shades brush-stroke cards purely
//      from smooth macro-volume normals (`vMacroCrown`), eliminating 3D card
//      intersection seams so overlapping strokes fuse into continuous 2D washes!
//   2. `4 WET COLOR` Meniscus Rings (`水渍边`): models pigment pooling along
//      drying wash transitions and cast-shadow perimeters, warped organically
//      by `wcPaperBleed`.
//   3. Dual Season Support (`uWinterMix`): smoothly transitions the entire
//      valley from sunlit mineral watercolor glazes into `@madebywild`'s snowy
//      periwinkle-cerulean/cobalt-indigo spruce & cotton-paper snow canvas!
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
  shadowTint: new THREE.Color('#7c98c4'),
  warmSunTint: new THREE.Color('#fff0d2'),
  sat: 1.06,
};

const done = new Set();

function toonifyOne(mat, p) {
  if (!mat || done.has(mat) || mat.userData?.skipToon || mat.userData?.noToon || !LIT.has(mat.type)) return;
  done.add(mat);
  const isCanopy = !!mat.userData?.canopy;
  const isBark = !!mat.userData?.isBark;
  const isGround = !!mat.userData?.isGround;
  const isGrass = !!mat.userData?.isGrass;
  patch(mat, { ...p, isCanopy, isBark, isGround, isGrass });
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
  const c = (col) => `vec3(${col.r.toFixed(4)}, ${col.g.toFixed(4)}, ${col.b.toFixed(4)})`;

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

      ${p.isCanopy ? /* glsl */ `
        // ---- Stage 4 WET COLOR + Stage 5 FLATTENED Canopy Brush-Wash Shading ----
        // Shade strictly from smooth macro-crown volume normal (never per-card face
        // normal or gl_FrontFacing), so intersecting 3D stroke cards fuse seamlessly
        // into flat, overlapping 2D watercolor glazes!
        vec3 macroN = normalize(vMacroCrown.xyz);
        float heightLift = vMacroCrown.w;
        float macroNdl = dot(macroN, uSunBakeDir) * 0.5 + 0.5;

        float puddleWarp = wcPaperBleed(vToonWPos.xz * 0.82 + vec2(vToonWPos.y * 0.62, -vToonWPos.y * 0.44));
        float washSignal = clamp(
          macroNdl * (0.40 + 0.60 * deepSunVis) + heightLift * 0.14 + puddleWarp * 0.09,
          0.0, 1.0
        );

        // 3 soft translucent watercolor glaze washes
        float wMid = smoothstep(0.29, 0.45, washSignal);
        float wSun = smoothstep(0.57, 0.74, washSignal);

        // Wet-edge pigment meniscus darkening ring (water-stain rim) along glaze boundaries!
        float meniscus = exp(-pow((washSignal - 0.36) / 0.055, 2.0)) * 0.15
                       + exp(-pow((washSignal - 0.65) / 0.060, 2.0)) * 0.11;

        // 1) Warm Woodland Watercolor Palette (Golden / Morning / Noon / Twilight)
        vec3 basePigment = diffuseColor.rgb;
        // Cool ultramarine/cobalt shadow wash (watercolor shadows are luminous, never black!)
        vec3 sumShade = mix(basePigment * 0.50, vec3(0.065, 0.130, 0.265), 0.42);
        vec3 sumMid   = basePigment * 0.98;
        // Sunlit strokes let warm cotton paper reserve-white glow through from underneath
        vec3 sumSun   = mix(basePigment * 1.38 * uAtmoSunColor, vec3(1.02, 0.98, 0.86), 0.18);
        float flatOcc = clamp(exp(-leafDepthTau * 0.18), 0.74, 1.0);
        vec3 colSummer = mix(mix(sumShade, sumMid, wMid), sumSun, wSun) * flatOcc;

        // 2) @madebywild Winter Canvas Palette (powdery periwinkle-cerulean -> deep cobalt-indigo)
        float lumBase = dot(basePigment, vec3(0.299, 0.587, 0.114));
        float strokeRelief = clamp(0.78 + (lumBase - 0.18) * 1.32, 0.68, 1.28);
        vec3 winShade = vec3(0.058, 0.128, 0.365) * strokeRelief;
        vec3 winMid   = vec3(0.195, 0.335, 0.630) * strokeRelief;
        vec3 winSun   = mix(vec3(0.500, 0.660, 0.940), vec3(0.88, 0.92, 1.00), smoothstep(0.56, 0.98, heightLift))
                      * mix(1.0, strokeRelief, 0.62);
        vec3 colWinter = mix(mix(winShade, winMid, wMid), winSun, wSun);

        reflectedLight.directDiffuse = mix(colSummer, colWinter, uWinterMix) * (1.0 - meniscus);
        reflectedLight.indirectDiffuse = vec3(0.0);
      ` : /* glsl */ `
        // ---- Painterly Ground, Grass, Bark, Wildflower & Prop Watercolor Washes ----
        float paperWobble = wcPaperBleed(vToonWPos.xz * 1.32) * 0.085;
        float combinedSun = min(rawSunRatio * 1.38, deepSunVis) + paperWobble;
        float inSun = smoothstep(0.25, 0.49, combinedSun);

        // Wet-edge pigment drying ring right along cast shadow boundaries!
        float shadowMeniscus = exp(-pow((combinedSun - 0.36) / 0.075, 2.0)) * 0.16;

        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.72' : '0.68'});
        float softAO = mix(0.66, 1.0, skyAO) * mix(0.76, 1.0, rootContact);

        // Summer / Golden watercolor wash with cool pooled cobalt-teal cast shadows
        vec3 sumBase = diffuseColor.rgb;
        vec3 sumShadow = mix(sumBase * 0.56, ${c(p.shadowTint)} * 0.36, 0.42) * softAO;
        vec3 sumSun = mix(sumBase * 1.24 * uAtmoSunColor * ${c(p.warmSunTint)}, vec3(1.05, 1.01, 0.90), 0.12)
                    * mix(0.84, 1.0, rootContact);
        vec3 surfSummer = mix(sumShadow, sumSun, inSun) * (1.0 - shadowMeniscus);

        // Winter Canvas wash: warm cream cotton-paper snow (#efede5) + pooled cobalt shadows (#7490bc)!
        ${(p.isGround || p.isGrass) ? /* glsl */ `
          vec3 snowSun = vec3(1.18, 1.14, 1.04) + vec3(paperWobble * 0.16);
          vec3 snowShadow = vec3(0.210, 0.332, 0.620) * mix(0.86, 1.04, skyAO) * (1.0 - shadowMeniscus * 1.15);
          vec3 surfWinter = mix(snowShadow, snowSun, inSun);
        ` : /* glsl */ `
          vec3 worldSurfN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
          float snowCap = smoothstep(0.30, 0.66, worldSurfN.y);
          float baseGrey = dot(sumBase, vec3(0.299, 0.587, 0.114));
          vec3 mutedWin = mix(vec3(baseGrey) * 0.66, vec3(0.15, 0.25, 0.46), 0.56);
          vec3 propSun = mix(mutedWin * 1.35, vec3(1.16, 1.12, 1.02), snowCap * 0.90);
          vec3 propShade = mix(mutedWin * 0.78, vec3(0.21, 0.33, 0.62), snowCap * 0.88);
          vec3 surfWinter = mix(propShade, propSun, inSun) * (1.0 - shadowMeniscus * 0.75);
        `}

        reflectedLight.directDiffuse = mix(surfSummer, surfWinter, uWinterMix);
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
      ${p.isGrass ? 'uniform float uWinterMix;' : ''}
    ` + shader.vertexShader.replace(
      '#include <project_vertex>',
      `${p.isGrass ? 'transformed.y *= mix(1.0, 0.20, uWinterMix);\nmvPosition = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif' : ''}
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

  const tag = p.isCanopy ? 'c' : p.isBark ? 'b' : p.isGrass ? 'gr' : p.isGround ? 'gd' : 'p';
  mat.customProgramCacheKey = function () {
    return `wc-glaze-v5-${tag}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
