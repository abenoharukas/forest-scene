import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { makePaperTexture } from './textures.js';

// ============================================================================
// Mixed-Media Digital Canvas Post-Processing (`src/postprocess.js`)
// Implements `@madebywild`'s Stages `6 OUTLINE` & `7 PAPER OVERLAY`:
//   1. Micro Capillary Bleed: 0.55px cotton-fiber UV warp softens hard CG
//      triangle edges into hand-painted wet paper boundaries.
//   2. `6 OUTLINE`: Wobbly hand-tremor graphite pencil contours (`#575048`)
//      broken by cellulose paper tooth (`paper.g`) so silhouettes & major wash
//      edges carry delicate, sketchy 2B-pencil linework (never heavy comic ink).
//   3. `7 PAPER OVERLAY`: 300gsm cold-press cotton paper dimple relief &
//      valley pigment granulation (`paper.r`) + warm reserve-white paper sheet.
// ============================================================================

export const WatercolorPaperShader = {
  uniforms: {
    tDiffuse: { value: null },
    uPaperMap: { value: null },
    uResolution: { value: new THREE.Vector2(1470, 774) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D uPaperMap;
    uniform vec2 uResolution;
    varying vec2 vUv;

    void main() {
      // Physical 1:1 cold-press paper scale anchored to canvas pixels
      vec2 paperUv = gl_FragCoord.xy / 384.0;
      vec3 paper = texture2D(uPaperMap, paperUv).rgb;
      vec3 paperMacro = texture2D(uPaperMap, paperUv * 0.27 + vec2(0.37, 0.61)).rgb;

      float dimple = paper.r;       // Cold-press cotton hills & valleys
      float tooth  = paper.g;       // Fine cellulose tooth (breaks pencil lines!)
      float sizing = paperMacro.b;  // Broad handmade wash mottling

      vec2 texel = 1.0 / max(uResolution, vec2(1.0));

      // 1. Subtle capillary wet-into-paper fiber bleed (~0.55px)
      vec2 bleedOff = (vec2(dimple, tooth) - 0.5) * texel * 1.10;
      vec2 uvCenter = clamp(vUv + bleedOff, vec2(0.001), vec2(0.999));
      vec4 baseSample = texture2D(tDiffuse, uvCenter);
      vec3 col = baseSample.rgb;

      // 2. Stage 6 OUTLINE: Sketchy Hand-Tremor Graphite Pencil Contours
      // Low-frequency hand-drawn wobble + paper-dimple deflection
      float wobbleA = sin(gl_FragCoord.x * 0.045 + gl_FragCoord.y * 0.031) * 0.45 + (dimple - 0.5) * 0.55;
      float wobbleB = cos(gl_FragCoord.y * 0.049 - gl_FragCoord.x * 0.027) * 0.45 + (tooth - 0.5) * 0.55;
      vec2 lineUv = clamp(vUv + vec2(wobbleA, wobbleB) * texel * 1.15, vec2(0.002), vec2(0.998));

      vec2 stepPx = texel * 1.25;
      vec3 cN = texture2D(tDiffuse, lineUv + vec2(0.0, stepPx.y)).rgb;
      vec3 cS = texture2D(tDiffuse, lineUv - vec2(0.0, stepPx.y)).rgb;
      vec3 cE = texture2D(tDiffuse, lineUv + vec2(stepPx.x, 0.0)).rgb;
      vec3 cW = texture2D(tDiffuse, lineUv - vec2(stepPx.x, 0.0)).rgb;

      float grad = length(cE - cW) + length(cN - cS);
      // Pencil catches only hilltop paper fibers (tooth), producing authentic dry sketchy strokes!
      float toothSkip = smoothstep(0.24, 0.78, tooth) * (0.68 + 0.32 * dimple);
      float pencilMask = smoothstep(0.11, 0.42, grad) * toothSkip * 0.36;
      vec3 graphiteInk = vec3(0.33, 0.30, 0.27);
      col = mix(col, graphiteInk, pencilMask);

      // 3. Stage 7 PAPER OVERLAY: 300gsm Cold-Press Cotton Paper & Pigment Granulation
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      // Transparent watercolor pigment settles slightly darker into cold-press valleys (1.0 - dimple)
      float pigmentLoad = smoothstep(0.96, 0.22, lum);
      float granulation = (0.5 - dimple) * 0.082 * pigmentLoad
                        + (sizing - 0.5) * 0.028;
      col -= col * granulation;

      // Bright glazes & unpainted snow/sky let warm cotton paper (#f5f2ea) & subtle dimple relief show through!
      vec3 rawCottonPaper = vec3(0.972, 0.962, 0.936) - vec3(1.0 - dimple) * 0.026;
      col *= mix(vec3(1.0), rawCottonPaper, smoothstep(0.25, 0.92, lum) * 0.85 + 0.15);

      // Gentle deckle-edge studio sheet warmth at outer corners
      vec2 q = vUv - 0.5;
      float sheetVignette = 1.0 - dot(q, q) * 0.065;
      col *= sheetVignette;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), baseSample.a);
    }
  `,
};

export function createComposer(renderer, scene, camera) {
  const maxSamples = renderer.capabilities.maxSamples || 4;
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, maxSamples),
  });

  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));

  const BLOOM_SCALE = 0.5;
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(Math.round(innerWidth * BLOOM_SCALE), Math.round(innerHeight * BLOOM_SCALE)),
    0.10, // soft watercolor glow without washing out pigment edges
    0.45,
    0.92
  );
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(
    Math.max(2, Math.round(w * BLOOM_SCALE)),
    Math.max(2, Math.round(h * BLOOM_SCALE))
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Final Mixed-Media Cold-Press Paper + Graphite Pencil Outline Pass
  const paperPass = new ShaderPass(WatercolorPaperShader);
  paperPass.uniforms.uPaperMap.value = makePaperTexture();
  paperPass.setSize = (w, h) => {
    paperPass.uniforms.uResolution.value.set(Math.max(1, w), Math.max(1, h));
  };
  composer.addPass(paperPass);

  composer.setSize(innerWidth, innerHeight);
  return composer;
}
