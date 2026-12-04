import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createComposer(renderer, scene, camera) {
  // WebGL2 4x MSAA HalfFloat render target — works hand-in-hand with
  // `alphaToCoverage: true` on all leaf-spray and wildflower materials to
  // eliminate jagged cutout edges while preserving hardware Early-Z!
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
    0.18, // subtle natural halation on water sparkles & sun shafts (no washout)
    0.52,
    0.90
  );
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(
    Math.max(2, Math.round(w * BLOOM_SCALE)),
    Math.max(2, Math.round(h * BLOOM_SCALE))
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Sync renderTarget1/renderTarget2 and passes cleanly to (innerWidth * pixelRatio)
  composer.setSize(innerWidth, innerHeight);
  return composer;
}
