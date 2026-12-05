import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { makePaperTexture, makeBrushDabTexture } from './textures.js';

// ============================================================================
// WILD Authentic Stages 6 & 7 Mixed-Media Digital Canvas Composer
// (`src/postprocess.js`)
// Direct GPU implementation of `https://tree.by.wild.builders/` (`scene-EBRAOO5M.js`):
//   - Pass A (`WildStructureShader`, half-res `HalfFloatType` aux RT):
//     1. Sobel Structure Tensor `[Jxx, Jyy, Jxy]` (`UE`) smoothed across a
//        multi-tap kernel to extract coherent tangent brush-flow isophotes.
//     2. Morphologically simplified pigment-density field (`Rh`: close + smooth)
//        so tiny foliage notches merge into clean artist underdrawing contours.
//   - Pass B (`WatercolorPaperShader`, full-res final Beer-Lambert composite):
//     1. Stage 7 (`7 Brush Overlay` — `Ho` / `T0` / `VE`): Multi-scale dab
//        lattice + bidirectional LIC walk along structure-tensor flow + Vogel
//        spiral color integration + edge-preserving similarity weight
//        `w = clamp(alpha * exp(-dot(apart, apart) * edges), 0, 1)`.
//     2. Stage 6 (`6 Outline` — `Jh` + `Rh`): Ridged-noise tooth-broken thin
//        silhouette paper rim (`treeOutlineThin`) + 2-octave wobbly 2B graphite
//        pencil underdrawing (`#55585e`) catching cold-press bump tops (`paper.g`).
//     3. `sheetAt` (`Es`) + `A1` Beer-Lambert Subtractive Resolve:
//        `col = pap * exp(-absb)` on `#f5f3f0` 300gsm Worley cold-press paper
//        with top-left raking relief (`paper.b`) & valley granulation (`0.5 - paper.g`).
// ============================================================================

export const WildStructureShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new THREE.Vector2(1 / 1470, 1 / 774) },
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
    uniform vec2 uTexel;
    varying vec2 vUv;

    vec3 toSrgb(vec2 uv) {
      vec3 lin = max(texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb, vec3(0.0));
      return pow(min(lin, vec3(1.0)), vec3(0.454545));
    }

    float inkDensity(vec3 srgb) {
      float lum = dot(srgb, vec3(0.299, 0.587, 0.114));
      return -log(max(lum, 0.03)) * 0.55;
    }

    void main() {
      vec2 tx = uTexel * 1.35;

      // 3x3 neighborhood in perceptual sRGB
      vec3 c00 = toSrgb(vUv + vec2(-tx.x, -tx.y));
      vec3 c10 = toSrgb(vUv + vec2( 0.0,  -tx.y));
      vec3 c20 = toSrgb(vUv + vec2( tx.x, -tx.y));
      vec3 c01 = toSrgb(vUv + vec2(-tx.x,  0.0));
      vec3 c11 = toSrgb(vUv);
      vec3 c21 = toSrgb(vUv + vec2( tx.x,  0.0));
      vec3 c02 = toSrgb(vUv + vec2(-tx.x,  tx.y));
      vec3 c12 = toSrgb(vUv + vec2( 0.0,   tx.y));
      vec3 c22 = toSrgb(vUv + vec2( tx.x,  tx.y));

      // Multi-channel Sobel structure tensor UE: [gx*gx, gy*gy, gx*gy]
      vec3 gx = (c20 + 2.0 * c21 + c22) - (c00 + 2.0 * c01 + c02);
      vec3 gy = (c02 + 2.0 * c12 + c22) - (c00 + 2.0 * c10 + c20);

      float Jxx = dot(gx, gx);
      float Jyy = dot(gy, gy);
      float Jxy = dot(gx, gy);

      // Outer ring taps for wider structure-tensor coherence + morphological closing (Rh)
      vec2 wTx = uTexel * 3.2;
      float dC = inkDensity(c11);
      float dN = inkDensity(toSrgb(vUv + vec2(0.0,  wTx.y)));
      float dS = inkDensity(toSrgb(vUv + vec2(0.0, -wTx.y)));
      float dE = inkDensity(toSrgb(vUv + vec2( wTx.x, 0.0)));
      float dW = inkDensity(toSrgb(vUv + vec2(-wTx.x, 0.0)));

      // Morphological closing approximation (suppresses isolated needle/grass pinholes
      // while preserving true bough & horizon contours, matching WILD Rh simplify!)
      float dMax = max(dC, max(max(dN, dS), max(dE, dW)));
      float dAvg = (dC * 2.0 + dN + dS + dE + dW) / 6.0;
      float simplifiedB = mix(dAvg, dMax, 0.35);

      gl_FragColor = vec4(Jxx, Jyy, Jxy, simplifiedB);
    }
  `,
};

export const WatercolorPaperShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAuxMap: { value: null },
    uPaperMap: { value: null },
    uBrushMap: { value: null },
    uResolution: { value: new THREE.Vector2(1470, 774) },
    uSeason: { value: new THREE.Vector4(0, 0, 0, 1) },
    uAtmoSunColor: { value: new THREE.Color('#fffcf6') },
    uAtmoSkyBottom: { value: new THREE.Color('#ffffff') },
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
    uniform sampler2D uAuxMap;
    uniform sampler2D uPaperMap;
    uniform sampler2D uBrushMap;
    uniform vec2 uResolution;
    uniform vec4 uSeason;
    uniform vec3 uAtmoSunColor;
    uniform vec3 uAtmoSkyBottom;
    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    vec3 samplePaperless(vec2 uv) {
      vec3 lin = max(texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999))).rgb, vec3(0.0005));
      return pow(min(lin, vec3(1.0)), vec3(0.454545));
    }

    // Smooth 5-tap structure tensor read + tangent flow extraction (Ho / T0)
    vec2 sampleBrushFlow(vec2 uv, vec2 texel) {
      vec2 s = texel * 3.0;
      vec3 t0 = texture2D(uAuxMap, uv).rgb * 0.36;
      t0 += texture2D(uAuxMap, clamp(uv + vec2( s.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.16;
      t0 += texture2D(uAuxMap, clamp(uv + vec2(-s.x,  0.0), vec2(0.001), vec2(0.999))).rgb * 0.16;
      t0 += texture2D(uAuxMap, clamp(uv + vec2( 0.0,  s.y), vec2(0.001), vec2(0.999))).rgb * 0.16;
      t0 += texture2D(uAuxMap, clamp(uv + vec2( 0.0, -s.y), vec2(0.001), vec2(0.999))).rgb * 0.16;

      float trace = t0.x + t0.y;
      float det2  = sqrt(max((t0.x - t0.y) * (t0.x - t0.y) + 4.0 * t0.z * t0.z, 0.0));
      float aniso = smoothstep(0.0015, 0.035, trace) * clamp(det2 / (trace + 1e-5), 0.0, 1.0);

      // Isophote tangent perpendicular to dominant gradient eigenvector
      float ang = 0.5 * atan(2.0 * t0.z, t0.x - t0.y + 1e-6) + 1.5707963;
      vec2 isoTan = vec2(cos(ang), sin(ang));
      // Keep consistent hemisphere so neighboring pixels don't flip 180 deg
      if (isoTan.x + isoTan.y * 0.35 < 0.0) isoTan = -isoTan;

      vec2 baseSweep = normalize(vec2(0.86, 0.51)); // loose horizontal-diagonal flat brush
      return normalize(mix(baseSweep, isoTan, aniso * 0.88));
    }

    // Evaluates one octave of WILD Step-7 LIC Flat Brush Dab Lattice (T0 + VE)
    vec4 evalBrushLayer(vec2 fragPx, vec2 uv, vec2 texel, vec2 flow, float gridPx, vec4 paper) {
      vec2 ortho = vec2(-flow.y, flow.x);

      // Walk bidirectional LIC flow (-2..+2 steps) to pick winning dab cell
      float bestScore = -1.0;
      vec2 bestCenterPx = fragPx;
      float bestSeed = 0.0;

      for (int s = -2; s <= 2; s++) {
        vec2 probePx = fragPx + flow * (float(s) * gridPx * 0.42);
        vec2 cell = floor(probePx / gridPx);
        float rnd = hash21(cell + gridPx * 0.13);
        vec2 jitter = (vec2(rnd, fract(rnd * 31.7)) - 0.5) * (gridPx * 0.55);
        vec2 cPx = (cell + 0.5) * gridPx + jitter;

        vec2 rel = fragPx - cPx;
        float along  = dot(rel, flow)  / (gridPx * 1.38);
        float across = dot(rel, ortho) / (gridPx * 0.56);
        float r2 = along * along + across * across;
        float score = (1.0 - r2) + rnd * 0.35;
        if (r2 < 1.0 && score > bestScore) {
          bestScore = score;
          bestCenterPx = cPx;
          bestSeed = rnd;
        }
      }

      if (bestScore < 0.0) return vec4(0.0);

      vec2 relWin = fragPx - bestCenterPx;
      vec2 dabUv = vec2(
        dot(relWin, flow)  / (gridPx * 2.76) + 0.5,
        dot(relWin, ortho) / (gridPx * 1.12) + 0.5
      );
      vec4 dab = texture2D(uBrushMap, clamp(dabUv, 0.0, 1.0));

      // Dry-brush paper tooth skip (wo uDryBrush = 0.45): brush skips deep valleys slightly
      float dryTooth = smoothstep(0.18, 0.64, paper.g * 0.72 + paper.a * 0.28);
      float alpha = dab.a * mix(1.0, dryTooth, 0.42) * (0.76 + 0.24 * dab.b);

      // 5-tap Vogel-spiral color gather around winning dab center (T0 / VE)
      vec2 cUv = bestCenterPx * texel;
      float radPx = gridPx * 0.36;
      vec3 avgCol = samplePaperless(cUv) * 0.28;
      for (int k = 0; k < 4; k++) {
        float fk = float(k) + 1.0;
        float theta = fk * 2.39996 + bestSeed * 6.28318;
        float r = sqrt(fk * 0.25) * radPx;
        vec2 off = (flow * cos(theta) * 1.25 + ortho * sin(theta) * 0.65) * r * texel;
        avgCol += samplePaperless(cUv + off) * 0.18;
      }

      // Subtle pooled edge rim along outer dab boundary (dab.g)
      avgCol *= (1.0 - dab.g * 0.055);
      return vec4(avgCol, clamp(alpha, 0.0, 1.0));
    }

    void main() {
      vec2 texel = 1.0 / max(uResolution, vec2(1.0));
      vec2 fragPx = gl_FragCoord.xy;

      // 1. Sample 300gsm Cold-Press Cotton Paper (Kc: R=fibre, G=height, B=reliefShade, A=absorb)
      vec2 paperUv = fragPx / 360.0;
      vec4 paper = texture2D(uPaperMap, paperUv);
      vec4 paperMacro = texture2D(uPaperMap, paperUv * 0.23 + vec2(0.37, 0.61));

      // Micro capillary wet-into-paper fiber bleed (~0.5px)
      vec2 bleedOff = (vec2(paper.g, paper.a) - 0.5) * texel * 0.95;
      vec2 uvCenter = clamp(vUv + bleedOff, vec2(0.001), vec2(0.999));

      vec4 rawHdr = texture2D(tDiffuse, uvCenter);
      vec3 lin = max(rawHdr.rgb, vec3(0.0005));

      // Separate true HDR specular/lantern glints (> 1.12) from Beer-Lambert pigment transmittance
      vec3 hdrGlint = max(lin - vec3(1.12), vec3(0.0));
      hdrGlint = hdrGlint / (vec3(1.0) + hdrGlint);

      vec3 pic = pow(min(lin, vec3(1.0)), vec3(0.454545));

      // ======================================================================
      // 2. Stage 7 (7 Brush Overlay — Ho / T0 / VE):
      //    Sobel Structure-Tensor Bidirectional LIC Flat Brush Dabs!
      // ======================================================================
      vec2 flow = sampleBrushFlow(uvCenter, texel);

      vec4 strokeBroad = evalBrushLayer(fragPx, uvCenter, texel, flow, 24.0, paper);
      vec4 strokeFine  = evalBrushLayer(fragPx + vec2(7.3, 11.1), uvCenter, texel, flow, 13.0, paper);

      // WILD VE edge-preserving color-similarity blend:
      // w = clamp(stroke.a * exp(-dot(apart, apart) * edges), 0.0, 1.0)
      // Flattens interior shading into overlapping brush marks while keeping
      // silhouettes, branches, and brook ripples razor-clean!
      float edgeProtect = 18.0;
      if (strokeBroad.a > 0.005) {
        vec3 apartB = strokeBroad.rgb - pic;
        float wB = clamp(strokeBroad.a * exp(-dot(apartB, apartB) * edgeProtect), 0.0, 1.0);
        pic = mix(pic, strokeBroad.rgb, wB * 0.52);
      }
      if (strokeFine.a > 0.005) {
        vec3 apartF = strokeFine.rgb - pic;
        float wF = clamp(strokeFine.a * exp(-dot(apartF, apartF) * edgeProtect), 0.0, 1.0);
        pic = mix(pic, strokeFine.rgb, wF * 0.44);
      }

      // ======================================================================
      // 3. Stage 6 (6 Outline — Jh Tooth-Broken Thin Rim + Rh Wobbly Pencil)
      // ======================================================================
      // 3a. Jh Tooth-Broken Thin Silhouette Paper Rim:
      // Along outer crown edges against brighter sky/snow (behindCol), ridged
      // noise + cold-press tooth reveals irregular unpainted paper breathing gaps!
      vec2 rimStep = texel * 2.4;
      vec3 cN0 = samplePaperless(uvCenter + vec2(0.0, rimStep.y));
      vec3 cS0 = samplePaperless(uvCenter - vec2(0.0, rimStep.y));
      vec3 cE0 = samplePaperless(uvCenter + vec2(rimStep.x, 0.0));
      vec3 cW0 = samplePaperless(uvCenter - vec2(rimStep.x, 0.0));
      vec3 behindCol = max(max(cN0, cS0), max(cE0, cW0));

      float lumDiff = dot(behindCol - pic, vec3(0.299, 0.587, 0.114));
      float r1 = 1.0 - abs(noise2(fragPx * 0.085) * 2.0 - 1.0);
      float r2 = 1.0 - abs(noise2(fragPx * 0.21 + 7.3) * 2.0 - 1.0);
      float ridgeSpike = pow(clamp(r1 * 0.70 + r2 * 0.30, 0.0, 1.0), 2.3);
      float thinTooth = smoothstep(0.10, 0.34, lumDiff)
                      * ridgeSpike
                      * smoothstep(0.32, 0.80, paper.g);
      pic = mix(pic, behindCol, thinTooth * 0.62);

      // 3b. Rh Morphologically Simplified Wobbly 2B Graphite Underdrawing (#55585e)
      // Advect screen coordinates by 2-octave hand-tremor drift (pencilWobble ~ 1.65px)
      vec2 drift = vec2(
        noise2(fragPx * 0.022 + vec2(1.7, 9.2)) - 0.5,
        noise2(fragPx * 0.022 + vec2(8.4, 3.1)) - 0.5
      ) * 1.55 + (vec2(paper.g, paper.r) - 0.5) * 0.75;

      vec2 pUv = clamp(vUv + drift * texel, vec2(0.002), vec2(0.998));
      vec2 pStep = texel * 1.35;
      float bN = texture2D(uAuxMap, clamp(pUv + vec2(0.0,  pStep.y), vec2(0.001), vec2(0.999))).a;
      float bS = texture2D(uAuxMap, clamp(pUv + vec2(0.0, -pStep.y), vec2(0.001), vec2(0.999))).a;
      float bE = texture2D(uAuxMap, clamp(pUv + vec2( pStep.x, 0.0), vec2(0.001), vec2(0.999))).a;
      float bW = texture2D(uAuxMap, clamp(pUv + vec2(-pStep.x, 0.0), vec2(0.001), vec2(0.999))).a;

      float gradB = length(vec2(bE - bW, bN - bS));
      // Hand-pressure modulation (pencilPressure = 0.5) + bump-top paper tooth!
      float pressure = 0.52 + 0.48 * noise2(fragPx * 0.011 + vec2(4.5, 2.3));
      float toothCatch = smoothstep(0.26, 0.78, paper.g) * (0.66 + 0.34 * paper.r);
      float pencilMask = smoothstep(0.075, 0.28, gradB * pressure) * toothCatch * 0.38;

      // ======================================================================
      // 4. Cold-Press Sheet (Es sheetAt) & Beer-Lambert Resolve (A1)
      // ======================================================================
      // Exact WILD #f5f3f0 300gsm cold-press cotton sheet, gently warmed in Golden Hour
      float sunWarm = clamp((uAtmoSunColor.r - uAtmoSunColor.b) * 0.35, 0.0, 0.04);
      vec3 baseSheet = vec3(0.961 + sunWarm * 0.4, 0.953, 0.941 - sunWarm * 0.5);

      // Top-left raking Worley dimple relief (paper.b, uRelief = 0.092) + fibre mottling
      vec3 pap = baseSheet * (1.0 + (paper.b - 0.5) * 0.092);
      pap += (paper.r - 0.5) * 0.014 + (paperMacro.a - 0.5) * 0.018;

      // Screen paper bump highlights (paperHighlights = 0.22)
      float papHi = smoothstep(0.60, 0.96, paper.b) * 0.042;
      pap = 1.0 - (1.0 - clamp(pap, 0.0, 1.0)) * (1.0 - papHi);

      // Subtractive 2B graphite pencil absorption (#55585e -> exp(-uPencilAbs * pencilMask))
      vec3 pencilAbsorb = vec3(0.63, 0.60, 0.55);
      pap *= exp(-pencilAbsorb * pencilMask);

      // Final Beer-Lambert Pigment-on-Paper Composite (col = pap * exp(-absb)):
      // Where pic == 1.0 (sunlit snow & paper sky), absb == 0 -> 100% crisp pap!
      vec3 absb = -log(max(pic, vec3(0.002)));
      float inkLoad = clamp(dot(absb, vec3(0.3333)) * 1.35, 0.0, 1.0);
      // Cold-press valley pigment granulation (oh: pigment pools in 0.5 - paper.g valleys!)
      float valleyGran = (0.5 - paper.g) * 0.54 * inkLoad + (paperMacro.a - 0.5) * 0.08 * inkLoad;
      absb = max(absb * (1.0 + valleyGran), vec3(0.0));

      vec3 finalSrgb = pap * exp(-absb) + hdrGlint * 0.82;

      // Subtle studio sheet corner vignette
      vec2 qVig = vUv - 0.5;
      finalSrgb *= (1.0 - dot(qVig, qVig) * 0.045);

      gl_FragColor = vec4(clamp(finalSrgb, 0.0, 1.0), 1.0);
    }
  `,
};

class WildDigitalCanvasPass extends Pass {
  constructor(forestBake = null) {
    super();
    this.needsSwap = true;

    this.auxRT = new THREE.WebGLRenderTarget(735, 387, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });

    this.structUniforms = THREE.UniformsUtils.clone(WildStructureShader.uniforms);
    this.structMat = new THREE.ShaderMaterial({
      uniforms: this.structUniforms,
      vertexShader: WildStructureShader.vertexShader,
      fragmentShader: WildStructureShader.fragmentShader,
      depthWrite: false,
      depthTest: false,
    });
    this.structQuad = new FullScreenQuad(this.structMat);

    this.compUniforms = THREE.UniformsUtils.clone(WatercolorPaperShader.uniforms);
    this.compUniforms.uAuxMap.value = this.auxRT.texture;
    this.compUniforms.uPaperMap.value = makePaperTexture();
    this.compUniforms.uBrushMap.value = makeBrushDabTexture();

    if (forestBake && forestBake.uniforms) {
      this.compUniforms.uSeason = forestBake.uniforms.uSeason;
      this.compUniforms.uAtmoSunColor = forestBake.uniforms.uAtmoSunColor;
      this.compUniforms.uAtmoSkyBottom = forestBake.uniforms.uAtmoSkyBottom;
    }

    this.compMat = new THREE.ShaderMaterial({
      uniforms: this.compUniforms,
      vertexShader: WatercolorPaperShader.vertexShader,
      fragmentShader: WatercolorPaperShader.fragmentShader,
      depthWrite: false,
      depthTest: false,
    });
    this.compQuad = new FullScreenQuad(this.compMat);
  }

  setSize(width, height) {
    const w = Math.max(2, Math.round(width));
    const h = Math.max(2, Math.round(height));
    const hw = Math.max(2, Math.round(w * 0.5));
    const hh = Math.max(2, Math.round(h * 0.5));
    this.auxRT.setSize(hw, hh);
    this.structUniforms.uTexel.value.set(1 / w, 1 / h);
    this.compUniforms.uResolution.value.set(w, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    // 1. Half-res Sobel Structure Tensor + Simplified Contour Field
    this.structUniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.auxRT);
    this.structQuad.render(renderer);

    // 2. Full-res LIC Brush Overlay + Wobbly Pencil + Thin Rim + Beer-Lambert Paper
    this.compUniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this.compQuad.render(renderer);
  }

  dispose() {
    this.auxRT.dispose();
    this.structMat.dispose();
    this.structQuad.dispose();
    this.compMat.dispose();
    this.compQuad.dispose();
  }
}

export function createComposer(renderer, scene, camera, forestBake = null) {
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
    0.08, // gentle bloom solely on bright water glints & twilight lantern cores
    0.42,
    1.05
  );
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(
    Math.max(2, Math.round(w * BLOOM_SCALE)),
    Math.max(2, Math.round(h * BLOOM_SCALE))
  );
  composer.addPass(bloom);

  const wildCanvasPass = new WildDigitalCanvasPass(forestBake);
  composer.addPass(wildCanvasPass);

  composer.setSize(innerWidth, innerHeight);
  return composer;
}
