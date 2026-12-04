import * as THREE from 'three';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Stylized Natural Woodland Shading (`src/toon.js`)
// Replaces the old flat-plateau division (`1.16 * k / max(t, 0.14)`) with:
//   1. Smooth Dimensional Half-Lambert + Warm Sun / Cool Sky Split (preserves
//      3D cylindrical bark roundness, hillside undulation, and limb clouds).
//   2. Continuous Deep Opacity Map (`sampleForestDeepSun`):
//      - Outer crown leaves blaze with warm sunlit gold;
//      - Inner crown leaves glow with dim chlorophyll-filtered emerald light
//        ("gets the light that has come through several leaves, green and dim");
//      - Backlit leaves transmit warm golden subsurface light toward the sun;
//      - Tree trunks, grass, wildflowers, and garden props receive crisp
//        dappled forest sun flecks & crown-shyness shafts!
//   3. Ground Sky-AO & Root/Boulder Contact-AO (`sampleForestGroundBake`) so
//      every trunk flare, grass root, flower stem, and stone sits in the earth.
//   4. Volumetric Sun-Shafts (`first 8m clear`) + 700m Aerial Perspective.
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
  shadowTint: new THREE.Color('#9fb4d4'),
  warmSunTint: new THREE.Color('#ffe9c2'),
  rimColor: new THREE.Color('#ffdfaa'),
  rimStrength: 0.34,
  rimPower: 2.8,
  sat: 1.06,
};

const done = new Set();

function toonifyOne(mat, p) {
  if (!mat || done.has(mat) || mat.userData?.skipToon || mat.userData?.noToon || !LIT.has(mat.type)) return;
  done.add(mat);
  const isCanopy = !!mat.userData?.canopy;
  const isBark = !!mat.userData?.isBark;
  patch(mat, { ...p, isCanopy, isBark });
  mat.roughness = isBark ? 0.92 : 0.96;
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

      // Combine Three.js shadowmap with continuous Deep Opacity canopy filtering
      float dl = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float il = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
      float rawSunRatio = dl / (dl + il + 1e-4);

      ${p.isCanopy ? /* glsl */ `
        // ---- Botanical Leaf-Spray Shading + Multi-Layer Chlorophyll Transmission ----
        float sunReach = clamp(deepSunVis * (0.35 + 0.65 * smoothstep(0.04, 0.42, rawSunRatio)), 0.0, 1.0);
        // Smooth painterly turn rather than flat posterized disc
        float softBand = smoothstep(0.06, 0.58, rawSunRatio) * (0.28 + 0.72 * deepSunVis);
        vec3 directLeaf = reflectedLight.directDiffuse * mix(0.55, 1.18, softBand) * ${c(p.warmSunTint)} * (0.22 + 0.88 * deepSunVis);

        // Deep-crown green/gold filtered sunlight ("light that has come through several leaves, green and dim")
        vec3 transTint = mix(vec3(0.32, 0.66, 0.24), uAtmoSunColor * vec3(0.75, 0.92, 0.42), 0.45);
        vec3 deepCrownGlow = diffuseColor.rgb * transTint * (leafTransBand * 0.95 + 0.16 * exp(-leafDepthTau * 0.55));

        // Subsurface golden backlight when looking up toward the sun through leaves
        vec3 viewToCam = normalize(cameraPosition - vToonWPos);
        float backAlign = pow(clamp(dot(viewToCam, -uSunBakeDir), 0.0, 1.0), 2.6);
        vec3 sssGlow = diffuseColor.rgb * mix(vec3(0.68, 0.95, 0.32), uAtmoSunColor, 0.55)
                     * backAlign * (0.25 + 0.85 * deepSunVis) * 0.72;

        // Cool sky-lit shadow underside, deeper toward inner/lower boughs
        float innerOcc = clamp(exp(-leafDepthTau * 0.22), 0.46, 1.0);
        vec3 skyShade = reflectedLight.indirectDiffuse * mix(${c(p.shadowTint)} * 1.12, vec3(1.0), softBand) * innerOcc;

        float rim = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), ${p.rimPower.toFixed(2)});
        vec3 rimGlow = ${c(p.rimColor)} * (rim * ${(p.rimStrength * 0.85).toFixed(3)} * sunReach) * diffuseColor.rgb;

        reflectedLight.directDiffuse = directLeaf + deepCrownGlow + sssGlow + rimGlow;
        reflectedLight.indirectDiffuse = skyShade;
      ` : /* glsl */ `
        // ---- Ground, Grass, Bark, Wildflowers & Timber/Stone Shading ----
        // Apply continuous dappled canopy shadow onto trunks, grass, ground & props!
        float canopyShadow = mix(0.18, 1.0, deepSunVis);
        reflectedLight.directDiffuse *= canopyShadow;

        float dlMod = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
        float sunK = smoothstep(0.08, 0.48, dlMod / (dlMod + il + 1e-4));

        // Preserve smooth 3D Half-Lambert curvature while giving sunlit surfaces warm golden lift
        vec3 litDirect = reflectedLight.directDiffuse * mix(0.82, 1.14, sunK) * ${c(p.warmSunTint)};

        // Root-collar & ground-contact AO: strongest near ground (localY < 1.2m), fading up trunks
        float nearSoil = 1.0 - smoothstep(0.08, 1.35, max(0.0, vToonLocalY));
        float rootContact = mix(1.0, contactAO, ${p.isBark ? 'nearSoil * 0.85' : '0.82'});
        float ambientOcc = mix(0.52, 1.0, skyAO) * rootContact;

        vec3 coolShadow = reflectedLight.indirectDiffuse
                        * mix(${c(p.shadowTint)} * 1.16, vec3(1.02), sunK)
                        * ambientOcc;

        // Subtle emerald-gold bounce light under sunlit tree canopies
        vec3 greenBounce = diffuseColor.rgb * vec3(0.20, 0.36, 0.16) * (canopyBounce * 0.32 + leafTransBand * 0.22) * rootContact;

        float rim = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), ${p.rimPower.toFixed(2)});
        vec3 rimAdd = ${c(p.rimColor)} * (rim * ${(p.rimStrength * 0.55).toFixed(3)} * sunK * deepSunVis) * diffuseColor.rgb;

        reflectedLight.directDiffuse = litDirect * mix(0.72, 1.0, rootContact) + rimAdd;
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
    return `nat-toon-v3-${p.isCanopy ? 'c' : p.isBark ? 'b' : 'g'}-${prevKey ? prevKey.call(this) : mat.type}`;
  };
  mat.needsUpdate = true;
}
