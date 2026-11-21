import * as THREE from 'three';
import { terrainHeight } from './terrain.js';
import { streamAt, levelAt, halfWidthAt } from './streamPath.js';
import { makeGroundTexture, makeBedTexture } from './textures.js';
import { CELL } from './streaming.js';

// Smooth-shaded valley ground with a tiled mottled-meadow texture.
// Above the waterline: lush meadow grass & mossy banks.
// Below the waterline: the REAL terrain itself seamlessly transitions into a
// refracted river-pebble bed with animated sunlit caustics & depth absorption
// (zero separate/floating fake riverbed mesh!).

const meadowDeep = new THREE.Color('#4f6e22');
const meadowSun = new THREE.Color('#93ad3e');
export const GRASS_ROOT = 0.55;
const TEX_MEAN = new THREE.Color('#5a682f');

export function meadowColor(x, z, out) {
  const n = 0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.07) * Math.cos(x * 0.05 - z * 0.13);
  const m = 0.5 + 0.5 * Math.sin(x * 0.023 - z * 0.031 + 1.7);
  return out.copy(meadowDeep).lerp(meadowSun, n * 0.5 + m * 0.5);
}

const meadowGround = (x, z, out) => {
  meadowColor(x, z, out);
  out.r *= GRASS_ROOT / TEX_MEAN.r;
  out.g *= GRASS_ROOT / TEX_MEAN.g;
  out.b *= GRASS_ROOT / TEX_MEAN.b;
  return out;
};
const tmp = new THREE.Color();
const wetGravel = new THREE.Color('#5b644e');
const wetMoss = new THREE.Color('#526434');
const lushBank = new THREE.Color('#59702f');

const LOD_STEPS = [
  { within: 250, segments: 74 },
  { within: 450, segments: 36 },
  { within: Infinity, segments: 16 },
];

const segmentsFor = (dist) => LOD_STEPS.find((s) => dist <= s.within).segments;

const OVERLAP = 0.06;

const GLSL_BED_CAUSTICS = /* glsl */ `
  vec2 gHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  float gVoronoiCaustic(vec2 p, float t) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md1 = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = gHash22(n + g);
        o = 0.5 + 0.42 * sin(t * 1.55 + 6.2831 * o);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md1) {
          md2 = md1;
          md1 = d;
        } else if (d < md2) {
          md2 = d;
        }
      }
    }
    float edge = sqrt(md2) - sqrt(md1);
    return pow(1.0 - smoothstep(0.0, 0.24, edge), 1.85);
  }

  float gCaustics(vec2 xz, float t) {
    vec2 w1 = xz * 0.42 + vec2(t * 0.45, -t * 0.15);
    vec2 w2 = mat2(0.84, -0.54, 0.54, 0.84) * (xz * 0.62 + vec2(t * 0.68, t * 0.18));
    float c1 = gVoronoiCaustic(w1, t * 0.85);
    float c2 = gVoronoiCaustic(w2, t * 1.10 + 2.3);
    return clamp(c1 * 0.65 + c2 * 0.55 + c1 * c2 * 0.40, 0.0, 1.25);
  }
`;

export function createGroundLayer(scene, { radius }) {
  const tex = makeGroundTexture();
  const perUnit = 48 / 300;
  tex.repeat.set(CELL * perUnit, CELL * perUnit);

  const bedTex = makeBedTexture();
  const uniforms = {
    uTime: { value: 0 },
    uBedMap: { value: bedTex },
  };

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    vertexColors: true,
    roughness: 1.0,
    metalness: 0.0,
  });

  // Blend real riverbed gravel & animated underwater caustics directly onto the real terrain
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBedMap = uniforms.uBedMap;

    shader.vertexShader = `
      attribute float aWaterDepth;
      varying float vWaterDepth;
      varying vec3 vGroundWPos;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vWaterDepth = aWaterDepth;
       vGroundWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

    shader.fragmentShader = `
      uniform float uTime;
      uniform sampler2D uBedMap;
      varying float vWaterDepth;
      varying vec3 vGroundWPos;
    ` + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_BED_CAUSTICS}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         if (vWaterDepth > 0.005) {
           float tW = mod(uTime, 3600.0);
           float wetMask = smoothstep(0.005, 0.28, vWaterDepth);
           vec2 bedUv = vGroundWPos.xz * 0.24 + vec2(sin(vGroundWPos.z * 0.9 + tW * 1.8), cos(vGroundWPos.x * 0.9 - tW * 1.5)) * (0.018 * clamp(vWaterDepth * 0.5, 0.2, 1.0));
           vec3 pebbleCol = texture2D(uBedMap, bedUv).rgb;
           // Natural mossy-riverstone bed blended seamlessly onto the real terrain
           vec3 bedTint = pebbleCol * vec3(0.46, 0.54, 0.42);
           diffuseColor.rgb = mix(diffuseColor.rgb, bedTint, wetMask * 0.88);
         }`
      )
      .replace(
        '#include <opaque_fragment>',
        `if (vWaterDepth > 0.01) {
           float tW = mod(uTime, 3600.0);
           float subMask = smoothstep(0.01, 0.22, vWaterDepth);
           float dl = dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
           float il = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
           float sunK = smoothstep(0.10, 0.30, dl / (dl + il + 1e-4));

           // Crisp underwater caustics + natural clear-spring depth absorption (zero overexposure)
           float caust = gCaustics(vGroundWPos.xz, tW);
           vec3 caustAdd = vec3(0.14, 0.20, 0.13) * caust * sunK * exp(-vWaterDepth * 0.35) * 0.32;
           vec3 deepTint = mix(vec3(0.018, 0.048, 0.042), vec3(0.085, 0.145, 0.115), sunK);
           float absorb = clamp(1.0 - exp(-vWaterDepth * 0.42), 0.0, 0.58);
           outgoingLight = mix(outgoingLight, mix(outgoingLight * 0.78 + caustAdd, deepTint, absorb), subMask);
         }
         #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'real-terrain-riverbed-v1';

  return {
    material: mat,
    update(dt) {
      uniforms.uTime.value += dt;
    },
    layer: {
      id: 'ground',
      radius,
      lod: segmentsFor,
      build(cell) {
        return buildTile(scene, mat, cell, cell.lod);
      },
      dispose(mesh) {
        scene.remove(mesh);
        mesh.geometry.dispose();
      },
    },
  };
}

function buildTile(scene, mat, cell, seg) {
  const size = cell.size + OVERLAP * 2;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const waterDepths = new Float32Array(pos.count);
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cell.cx;
    const z = pos.getZ(i) + cell.cz;
    const h = terrainHeight(x, z);
    pos.setX(i, x);
    pos.setZ(i, z);
    pos.setY(i, h);

    const { d: sd, t } = streamAt(x, z);
    const lvl = levelAt(t);
    const hw = halfWidthAt(t);
    const wy = lvl - 0.06;
    const dy = h - wy;
    waterDepths[i] = Math.max(0, wy - h);

    if (dy < -0.08) {
      c.copy(wetGravel);
    } else if (dy < 0.22) {
      const k = THREE.MathUtils.smoothstep(dy, -0.08, 0.22);
      c.copy(wetGravel).lerp(wetMoss, k);
    } else if (sd < hw + 1.5) {
      const k = THREE.MathUtils.clamp((sd - hw) / 1.5, 0, 1);
      c.copy(lushBank).lerp(meadowGround(x, z, tmp), k * k * (3 - 2 * k));
    } else {
      meadowGround(x, z, c);
    }

    const v = 0.92 + 0.16 * hashNoise(x, z);
    colors[i * 3] = c.r * v;
    colors[i * 3 + 1] = c.g * v;
    colors[i * 3 + 2] = c.b * v;
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aWaterDepth', new THREE.Float32BufferAttribute(waterDepths, 1));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function hashNoise(x, z) {
  const q = 0.01;
  const xi = Math.round(x / q) | 0;
  const zi = Math.round(z / q) | 0;
  let h = Math.imul(xi, 0x27d4eb2d) ^ Math.imul(zi, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
