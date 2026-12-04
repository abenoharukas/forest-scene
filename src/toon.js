import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Botanical Thin-Leaf Membrane & Woodland Shading (`src/toon.js`)
// Upgraded specifically for realistic translucent woodland leaves:
//   1. High Dynamic Contrast inside Crowns (~10:1): shaded inner leaf layers
//      drop to deep, velvety woodland hunter-green (`innerOcc` down to `0.18`)
//      instead of chalky pastel grey, so sunlit sprays pop crisply against dark
//      inner foliage and bare limbs!
//   2. True Two-Sided Thin-Leaf Chlorophyll Transmission + Waxy Cuticle Sheen:
//      - Upper sunlit blades catch crisp sky/sun waxy cuticle glints;
//      - Undersides of sunlit blades transmit warm golden-chartreuse sunlight;
//      - Mid-crown blades glow with emerald-filtered transmitted sun (`dom.y`).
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
  shadowTint: new THREE.Color('#8ea6c8'),
  warmSunTint: new THREE.Color('#ffe8be'),
  rimColor: new THREE.Color('#ffdf9e'),
  rimStrength: 0.30,
  rimPower: 3.0,
  sat: 1.08,
};

const done = new Set();

function toonifyOne(mat, p) {
  if (!mat || done.has(mat) || mat.userData?.skipToon || mat.userData?.noToon || !LIT.has(mat.type)) return;
  done.add(mat);
  const isCanopy = !!mat.userData?.canopy;
  const isBark = !!mat.userData?.isBark;
  patch(mat, { ...p, isCanopy, isBark });
  mat.roughness = isCanopy ? 0.56 : isBark ? 0.92 : 0.96;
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
      float leafTransBand = dom.y;
      float leafDepthTau = dom.z;

      vec4 gBake = sampleForestGroundBake(vToonWPos.xz);
      float skyAO = gBake.x;
      float contactAO = gBake.y;
      float canopyBounce = gBake.z;

      float dl = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float il = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float rawSunRatio = dl / (dl + il + 1e-4);

      ${p.isCanopy ? /* glsl */ `
        // ---- Thin-Walled Botanical Leaf Membrane BRDF ----
        vec3 viewToCam = normalize(cameraPosition - vToonWPos);
        // True world-space leaf normal from view-space geometryNormal
        vec3 worldLeafN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz);
        if (!gl_FrontFacing) worldLeafN = -worldLeafN;

        float nDotSun = dot(worldLeafN, uSunBakeDir);
        float topSun = clamp(nDotSun, 0.0, 1.0);
        // When looking up at the underside of a sunlit horizontal leaf plate, light
        // punches right through the thin chlorophyll lamina!
        float throughLeaf = clamp(-nDotSun * 0.7 + 0.35, 0.0, 1.0);

        // Crisp sunlit upper lamina
        vec3 directLeaf = reflectedLight.directDiffuse * (0.35 + 0.95 * deepSunVis) * ${c(p.warmSunTint)};

        // Two-sided translucent leaf glow (warm chartreuse-gold where sun reaches!)
        vec3 transHue = mix(diffuseColor.rgb * vec3(1.25, 1.48, 0.52), uAtmoSunColor * diffuseColor.rgb * 1.6, 0.42);
        float viewBackSun = pow(clamp(dot(viewToCam, -uSunBakeDir), 0.0, 1.0), 2.0);
        vec3 thinTrans = transHue * deepSunVis * (throughLeaf * 0.58 + viewBackSun * 0.82);

        // Multi-layer emerald filtered light deeper inside the crown ("green and dim")
        vec3 midCrownEmerald = diffuseColor.rgb * vec3(0.26, 0.58, 0.20) * (leafTransBand * 0.85);

        // Waxy leaf cuticle specular glint on sunlit upper blades
        vec3 Hleaf = normalize(uSunBakeDir + viewToCam);
        float cuticleSpec = pow(max(dot(worldLeafN, Hleaf), 0.0), 28.0) * deepSunVis * topSun * 0.22;
        vec3 sheen = mix(vec3(0.95, 1.0, 0.88), uAtmoSunColor, 0.45) * cuticleSpec;

        // Deep velvety dark interior woodland shade (gives ~10:1 crown contrast so
        // individual sunlit 4-leaf sprays stand out razor-sharp against dark inner boughs!)
        float innerOcc = clamp(exp(-leafDepthTau * 0.52), 0.18, 1.0);
        float skyDomeUp = clamp(worldLeafN.y * 0.45 + 0.55, 0.25, 1.0);
        vec3 skyShade = reflectedLight.indirectDiffuse * ${c(p.shadowTint)} * 0.76 * innerOcc * skyDomeUp;

        reflectedLight.directDiffuse = directLeaf + thinTrans + midCrownEmerald + sheen;
        reflectedLight.indirectDiffuse = skyShade;
      ` : /* glsl */ `
        // ---- Ground, Grass, Bark, Wildflowers & Timber/Stone Shading ----
        float canopyShadow = mix(0.15, 1.0, deepSunVis);
        reflectedLight.directDiffuse *= canopyShadow;

        float dlMod = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
        float sunK = smoothstep(0.08, 0.48, dlMod / (dlMod + il + 1e-4));

        vec3 litDirect = reflectedLight.directDiffuse * mix(0.82, 1.14, sunK) * ${c(p.warmSunTint)};

        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.85' : '0.82'});
        float ambientOcc = mix(0.46, 1.0, skyAO) * rootContact;

        vec3 coolShadow = reflectedLight.indirectDiffuse
                        * mix(${c(p.shadowTint)} * 1.12, vec3(1.02), sunK)
                        * ambientOcc;

        vec3 greenBounce = diffuseColor.rgb * vec3(0.18, 0.34, 0.14) * (canopyBounce * 0.30 + leafTransBand * 0.20) * rootContact;

        float rim = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), ${p.rimPower.toFixed(2)});
        vec3 rimAdd = ${c(p.rimColor)} * (rim * ${(p.rimStrength * 0.50).toFixed(3)} * sunK * deepSunVis) * diffuseColor.rgb;

        reflectedLight.directDiffuse = litDirect * mix(0.70, 1.0, rootContact) + rimAdd;
        reflectedLight.indirectDiffuse = coolShadow + greenBounce;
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
    ` + shader.vertexShader.replace(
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
       }`
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vToonWPos;
         varying float vToonLocalY;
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

  mat.customProgramCacheKey = function () {
    return `nat-toon-v4-${p.isCanopy ? 'c' : p.isBark ? 'b' : 'g'}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
