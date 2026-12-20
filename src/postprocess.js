import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// ============================================================================
// HakimiHamizi Crisp Matte Gouache Output (`src/postprocess.js`)
//   - Zero blurry Kuwahara smearing & zero Bloom: preserves razor-sharp
//     hand-painted flat-brush Voronoi facets, crisp leaf silhouettes, individual
//     grass blades, and fine white water dashes (refs 30, 31, 33, 36, 46).
//   - Matte gouache tonal compression (lifts pure black to ink-charcoal #0f1518,
//     caps pure white to chalky gouache off-white #f0f0ea) + cold-press paper tooth.
// ============================================================================

export const GouacheOutputShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(innerWidth, innerHeight) },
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
    uniform vec2 uResolution;
    varying vec2 vUv;

    vec3 gouacheFilmic(vec3 x) {
      vec3 c = max(vec3(0.0), x);
      return (c * (2.38 * c + 0.07)) / (c * (2.34 * c + 0.52) + 0.088);
    }

    vec3 toSrgb(vec3 lin) {
      vec3 m = gouacheFilmic(max(lin, vec3(0.0)) * 0.96);
      return pow(clamp(m, 0.0, 1.0), vec3(1.0 / 2.2));
    }

    float paperHash(vec2 p) {
      p = fract(p * vec2(127.1, 311.7));
      p += dot(p, p + 34.23);
      return fract(p.x * p.y);
    }

    float paperNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(paperHash(i), paperHash(i + vec2(1.0, 0.0)), u.x),
        mix(paperHash(i + vec2(0.0, 1.0)), paperHash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec3 c = toSrgb(texture2D(tDiffuse, vUv).rgb);

      // Subtle 1px painterly edge crispness (no vaseline blur!)
      vec3 n = toSrgb(texture2D(tDiffuse, clamp(vUv + vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb);
      vec3 s = toSrgb(texture2D(tDiffuse, clamp(vUv - vec2(0.0, texel.y), vec2(0.001), vec2(0.999))).rgb);
      vec3 e = toSrgb(texture2D(tDiffuse, clamp(vUv + vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb);
      vec3 w = toSrgb(texture2D(tDiffuse, clamp(vUv - vec2(texel.x, 0.0), vec2(0.001), vec2(0.999))).rgb);
      vec3 avg = 0.25 * (n + s + e + w);
      c = clamp(c + (c - avg) * 0.18, 0.0, 1.0);

      // Matte gouache pigment range: ink-charcoal shadow floor + chalky off-white ceiling
      c = vec3(0.042, 0.052, 0.058) + c * vec3(0.915, 0.910, 0.892);

      // Cold-press gouache paper tooth (fine fiber + subtle watercolor wash blotch)
      vec2 px = gl_FragCoord.xy;
      float toothFine  = paperNoise(px * 0.65) - 0.5;
      float toothMed   = paperNoise(px * 0.18 + vec2(13.7, 5.3)) - 0.5;
      float toothBroad = paperNoise(px * 0.045 - vec2(7.1, 19.4)) - 0.5;
      float paper = toothFine * 0.42 + toothMed * 0.36 + toothBroad * 0.22;
      c *= (1.0 + paper * 0.055);

      // Gentle earthy gouache saturation control (never neon digital!)
      float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(lum), c, 0.96);

      vec2 qUv = vUv - 0.5;
      c *= (1.0 - dot(qUv, qUv) * 0.045);

      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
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

  const outputPass = new ShaderPass(GouacheOutputShader);
  const dpr = renderer.getPixelRatio();
  outputPass.uniforms.uResolution.value.set(innerWidth * dpr, innerHeight * dpr);
  composer.addPass(outputPass);

  const origSetSize = composer.setSize.bind(composer);
  composer.setSize = (w, h) => {
    origSetSize(w, h);
    const pr = renderer.getPixelRatio();
    outputPass.uniforms.uResolution.value.set(w * pr, h * pr);
  };

  composer.setSize(innerWidth, innerHeight);
  return composer;
}
