import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// ============================================================================
// Cozy Country Crisp 4x MSAA Filmic Post-Processing (`src/postprocess.js`)
//   - Removes cold-press watercolor paper grain, 2B graphite outlines, and LIC
//     brush blur so individual leaf silhouettes, silky grass blades, wildflowers,
//     and faceted limestone boulders stay razor-crisp like Cozy Country!
//   - Keeps bloom strictly subtle (`strength = 0.038`, `threshold = 1.12`) solely
//     for bright water-foam specular glints.
// ============================================================================

export const CozyOutputShader = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;

    // Neutral-hue filmic highlight compression (zero ACES greying on bright sky/foam!)
    vec3 cozyFilmic(vec3 x) {
      vec3 c = max(vec3(0.0), x);
      return (c * (2.38 * c + 0.09)) / (c * (2.32 * c + 0.52) + 0.085);
    }

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 lin = max(tex.rgb, vec3(0.0));

      vec3 mapped = cozyFilmic(lin * 0.96);
      vec3 srgb = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));

      // Gentle natural pastoral micro-contrast & minimal corner framing
      vec2 q = vUv - 0.5;
      srgb *= (1.0 - dot(q, q) * 0.045);

      gl_FragColor = vec4(clamp(srgb, 0.0, 1.0), 1.0);
    }
  `,
};

export function createComposer(renderer, scene, camera, forestBake = null) {
  void forestBake;
  const maxSamples = renderer.capabilities.maxSamples || 4;
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, {
    type: THREE.HalfFloatType,
    samples: Math.min(4, maxSamples),
  });

  const composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));

  // Very subtle highlight-only bloom (water glints only, zero hazy glow on trees/sky)
  const BLOOM_SCALE = 0.5;
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(Math.round(innerWidth * BLOOM_SCALE), Math.round(innerHeight * BLOOM_SCALE)),
    0.038,
    0.35,
    1.12
  );
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(
    Math.max(2, Math.round(w * BLOOM_SCALE)),
    Math.max(2, Math.round(h * BLOOM_SCALE))
  );
  composer.addPass(bloom);

  const outputPass = new ShaderPass(CozyOutputShader);
  composer.addPass(outputPass);

  composer.setSize(innerWidth, innerHeight);
  return composer;
}
