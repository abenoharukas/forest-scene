import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  streamCurve, levelAt, cascadeAt, halfWidthAt, narrownessAt, DROPS, DROP_LEN,
  STREAM_LENGTH, tOfArc, tSpan, originalT,
} from './streamPath.js';
import { terrainHeight } from './terrain.js';
import { makeRockTexture } from './textures.js';
import { withSeed } from './rng.js';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';
import { setToonRefractionPass } from './toon.js';

// ============================================================================
// Cozy Country Foamy Mountain Brook & Weathered Limestone Boulders (`src/stream.js`)
//   1. Cool-neutral weathered limestone / slate-grey boulders, cascade sills,
//      shoreline cobbles, and grassy hillside rock outcrops (zero brown spheres!).
//   2. Clear cool mountain-slate brook water (no neon tropical turquoise) with
//      frothy whitewater rapids and rising cascade spray mist matching Cozy Country.
//   3. Layer-isolated refraction (`REFRACT_LAYER = 1`) for crisp underwater stones.
// ============================================================================

const WATER_Y_OFFSET = -0.06;
const waterSurfaceAt = (t) => levelAt(t) + WATER_Y_OFFSET;

const ORIGINAL_LENGTH = 326.409;
const LENGTH_RATIO = STREAM_LENGTH / ORIGINAL_LENGTH;
const perLength = (authored) => Math.round(authored * LENGTH_RATIO);

const DEFAULT_SUN_DIR = new THREE.Vector3(68, 106, -74).normalize();
const DEFAULT_SUN_COL = new THREE.Color('#fff6df');
const DEFAULT_SKY_COL = new THREE.Color('#8fb8d6');

function loadWaterNormalMap() {
  const loader = new THREE.TextureLoader();
  const tex = loader.load('waternormals.jpg');
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function plungeInfoAt(t) {
  const u = t * STREAM_LENGTH;
  let bestS = 0;
  let bestP = 0;
  for (const d of DROPS) {
    const distBelow = (d.u - 0.30 * DROP_LEN) - u;
    const span = DROP_LEN * 4.2;
    if (distBelow >= 0 && distBelow <= span) {
      const p = distBelow / span;
      const s = (1 - p) * (1 - p * 0.35);
      if (s > bestS) {
        bestS = s;
        bestP = p;
      }
    }
  }
  return { strength: bestS, phase: bestP };
}

const GLSL_BROOK_COMMON = /* glsl */ `
  float wHash21(vec2 p) {
    p = fract(p * vec2(0.3183099, 0.3678794) + vec2(0.1, 0.17));
    p *= 17.0;
    return fract(p.x * p.y * (p.x + p.y));
  }

  vec2 wHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
  }

  vec3 wNoiseGrad(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = wHash21(i);
    float b = wHash21(i + vec2(1.0, 0.0));
    float c = wHash21(i + vec2(0.0, 1.0));
    float d = wHash21(i + vec2(1.0, 1.0));
    float k0 = a;
    float k1 = b - a;
    float k2 = c - a;
    float k3 = a - b - c + d;
    return vec3(
      k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y,
      du.x * (k1 + k3 * u.y),
      du.y * (k2 + k3 * u.x)
    );
  }

  float wFlowFbm(vec2 p, float tShift) {
    float v = 0.0;
    v += 0.56 * wNoiseGrad(p + vec2(tShift, 0.0)).x;
    v += 0.44 * wNoiseGrad(p * vec2(2.15, 2.45) + vec2(tShift * 1.70, 3.7)).x;
    return v;
  }

  float wVoronoiCaustic(vec2 p, float t) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md1 = 8.0;
    float md2 = 8.0;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = wHash22(n + g);
        o = 0.5 + 0.42 * sin(t * 1.65 + 6.2831 * o);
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

  float wCaustics(vec2 uv, float t) {
    vec2 warp = vec2(sin(uv.y * 1.4 + t * 0.8), cos(uv.x * 1.4 - t * 0.7)) * 0.20;
    float c1 = wVoronoiCaustic(uv * 1.65 + vec2(t * 0.68, -t * 0.20) + warp, t * 0.90);
    return clamp(c1 * 1.15, 0.0, 1.35);
  }

  float wSunShadow(ReflectedLight rl) {
    float dl = dot(rl.directDiffuse, vec3(0.2126, 0.7152, 0.0722));
    float il = dot(rl.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
    return smoothstep(0.11, 0.30, dl / (dl + il + 1e-4));
  }

  // Hard-edged Voronoi flat-brush gouache dab (matches ref 33 polygonal rock brushwork!)
  vec2 wBrushCell(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float md = 8.0;
    vec2 bestCell = n;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 o = 0.14 + 0.72 * wHash22(n + g);
        vec2 r = g + o - f;
        float d = dot(r, r);
        if (d < md) {
          md = d;
          bestCell = n + g;
        }
      }
    }
    return wHash22(bestCell * 1.43 + vec2(3.7, 9.1));
  }
`;

export function createStream(forestBake = null) {
  return withSeed(20250615, () => {
    const group = new THREE.Group();
    const normalMap = loadWaterNormalMap();

    const uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: DEFAULT_SUN_DIR.clone() },
      uSunColor: { value: DEFAULT_SUN_COL.clone() },
      uSkyColor: { value: DEFAULT_SKY_COL.clone() },
      uNormalMap: { value: normalMap },
      uSceneTex: { value: null },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uHasRefraction: { value: 0.0 },
      uInRefract: { value: 0.0 },
      ...(forestBake ? forestBake.uniforms : {}),
    };

    const water = buildWaterRibbon(uniforms, !!forestBake);
    group.add(water.mesh);

    const rockTex = makeRockTexture();
    const rockMat = makeCozyBoulderMaterial(rockTex, uniforms, !!forestBake);
    const variants = [
      buildSculptedRockGeo(0, 4),
      buildSculptedRockGeo(1, 4),
      buildSculptedRockGeo(2, 4),
    ];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    const rockBuckets = variants.map(() => []);
    const placedRocks = [];
    const foamRings = [];

    const canPlaceRock = (x, z, r, minFactor = 0.78) => {
      for (let i = 0; i < placedRocks.length; i++) {
        const pr = placedRocks[i];
        const dx = x - pr.x, dz = z - pr.z;
        const minD = (r + pr.r) * minFactor;
        if (dx * dx + dz * dz < minD * minD) return false;
      }
      return true;
    };

    const minGroundAround = (x, z, r) => {
      const d = r * 0.65;
      return Math.min(
        terrainHeight(x, z),
        terrainHeight(x - d, z),
        terrainHeight(x + d, z),
        terrainHeight(x, z - d),
        terrainHeight(x, z + d)
      );
    };

    const addRing = (x, z, t, radius) => {
      const tc = THREE.MathUtils.clamp(t, 0, 1);
      const tan = streamCurve.getTangentAt(tc);
      const dl = Math.hypot(tan.x, tan.z) || 1;
      foamRings.push({
        x,
        z,
        y: waterSurfaceAt(tc) + 0.014,
        r: radius,
        dx: -tan.x / dl,
        dz: -tan.z / dl,
        phase: Math.random() * 10.0,
      });
    };

    const addBoulder = (vIdx, cx, cz, y, s, waterY, { flat = false, outcrop = false, checkOverlap = true, overlapK = 0.78 } = {}) => {
      const horizR = s * (outcrop ? 1.38 : 1.12);
      if (checkOverlap && !canPlaceRock(cx, cz, horizR, overlapK)) return 0;
      placedRocks.push({ x: cx, z: cz, r: horizR });

      // Keep authentic low, broad, horizontal-bedded Cozy Country limestone slab proportions
      // (NEVER vertically stretched into tall cones!)
      const sx = s * (outcrop ? 1.40 + Math.random() * 0.55 : 1.08 + Math.random() * 0.42);
      const sy = s * (outcrop ? 0.46 + Math.random() * 0.24 : flat ? 0.34 + Math.random() * 0.16 : 0.45 + Math.random() * 0.20);
      const sz = s * (outcrop ? 1.12 + Math.random() * 0.45 : 1.04 + Math.random() * 0.38);
      const rx = (Math.random() - 0.5) * 0.12;
      const ry = Math.random() * Math.PI * 2;
      const rz = (Math.random() - 0.5) * 0.12;

      const groundY = minGroundAround(cx, cz, s * 0.75);
      const cy = Math.max(groundY + sy * 0.22, Math.min(y, groundY + sy * 0.85));

      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();

      // Exact Cozy Country cool-neutral weathered ash / slate-grey limestone!
      col.setHSL(
        0.56 + (Math.random() - 0.5) * 0.05,
        0.03 + Math.random() * 0.05,
        0.70 + Math.random() * 0.15,
        THREE.SRGBColorSpace
      );

      rockBuckets[vIdx].push({
        matrix: dummy.matrix.clone(),
        color: col.clone(),
        waterY,
      });
      return sy;
    };

    const lateral = (t, lat) => {
      const tc = THREE.MathUtils.clamp(t, 0, 1);
      const p = streamCurve.getPointAt(tc);
      const tan = streamCurve.getTangentAt(tc);
      const bx = -tan.z, bz = tan.x;
      const bl = Math.hypot(bx, bz) || 1;
      return { x: p.x + (bx / bl) * lat, z: p.z + (bz / bl) * lat };
    };

    const findShoreline = (t, side) => {
      const tc = THREE.MathUtils.clamp(t, 0, 1);
      const p = streamCurve.getPointAt(tc);
      const tan = streamCurve.getTangentAt(tc);
      const bx = -tan.z, bz = tan.x;
      const bl = Math.hypot(bx, bz) || 1;
      const wy = waterSurfaceAt(tc);
      const hw = halfWidthAt(tc);
      for (let off = Math.max(1.8, hw - 2.2); off < hw + 6.4; off += 0.28) {
        const x = p.x + (bx / bl) * off * side;
        const z = p.z + (bz / bl) * off * side;
        if (terrainHeight(x, z) >= wy - 0.02) {
          return { x, z, off, wy };
        }
      }
      return null;
    };

    // ---- 1. Hand-placed hero boulders ----
    {
      const hero = [
        { t: originalT(0.288), lat: 3.8,  s: 1.45 },
        { t: originalT(0.305), lat: -3.6, s: 1.50 },
        { t: originalT(0.335), lat: 4.4,  s: 1.55 },
        { t: originalT(0.376), lat: -8.2, s: 2.25, outcrop: true },
        { t: originalT(0.402), lat: -6.8, s: 1.40 },
        { t: originalT(0.422), lat: 7.4,  s: 1.50 },
        { t: originalT(0.452), lat: -8.6, s: 1.65 },
        { t: originalT(0.488), lat: 4.6,  s: 1.30 },
        { t: originalT(0.555), lat: -3.5, s: 1.25 },
      ];
      hero.forEach((hr, i) => {
        const { x, z } = lateral(hr.t, hr.lat);
        const wy = waterSurfaceAt(hr.t);
        const minGround = minGroundAround(x, z, hr.s);
        const y = Math.max(minGround, wy - 0.42) + hr.s * 0.14;
        const sy = addBoulder(i % 3, x, z, y, hr.s, wy, { flat: true, outcrop: !!hr.outcrop, checkOverlap: false });
        if (Math.abs(hr.lat) < halfWidthAt(hr.t) + 0.8 && sy > 0) {
          addRing(x, z, hr.t, hr.s * 1.42);
        }
      });
    }

    // ---- 2. Stone sills across cascade lips ----
    {
      const SILL_JITTER = tSpan(1.35);
      for (const d of DROPS) {
        const tLip = tOfArc(d.u + DROP_LEN * 0.28);
        const hw = halfWidthAt(tLip);
        const perDrop = Math.max(8, Math.round(hw * 1.65));
        const tFoot = tOfArc(d.u + DROP_LEN * 0.82);
        const wy = waterSurfaceAt(tLip);
        for (let k = 0; k < perDrop; k++) {
          const lat = ((k + 0.5) / perDrop - 0.5) * 2 * (hw * 0.96) + (Math.random() - 0.5) * 0.9;
          const tt = THREE.MathUtils.clamp(tLip + (Math.random() - 0.5) * SILL_JITTER, 0, 1);
          const { x, z } = lateral(tt, lat);
          const s = 0.68 + Math.random() * 0.92;
          const vIdx = (k + ((Math.random() * 3) | 0)) % 3;
          const sy = addBoulder(vIdx, x, z, wy - 0.22 + s * 0.14, s, wy, { flat: true, overlapK: 0.62 });
          if (sy > 0) addRing(x, z, tFoot, s * 1.35);
        }
      }
    }

    // ---- 3. Shoreline boulder & cobble clusters ----
    {
      const CLUSTERS = perLength(195);
      for (let c = 0; c < CLUSTERS; c++) {
        const tt = Math.random();
        const side = Math.random() < 0.5 ? 1 : -1;
        const shore = findShoreline(tt, side);
        if (!shore) continue;
        const count = 2 + ((Math.random() * 4) | 0);
        for (let k = 0; k < count; k++) {
          const tk = THREE.MathUtils.clamp(tt + tSpan((Math.random() - 0.5) * 4.8), 0, 1);
          const sh = k === 0 ? shore : findShoreline(tk, side);
          if (!sh) continue;
          const inOut = (Math.random() - 0.45) * 1.75;
          const { x, z } = lateral(tk, (sh.off + inOut) * side);
          const s = k === 0 ? 0.80 + Math.random() * 1.05 : 0.38 + Math.random() * 0.62;
          const wy = waterSurfaceAt(tk);
          const minG = minGroundAround(x, z, s);
          const y = Math.max(minG + s * 0.10, wy - 0.50 + s * 0.18);
          const sy = addBoulder((c + k) % 3, x, z, y, s, wy, { flat: Math.random() < 0.72, overlapK: 0.80 });
          if (sy > 0 && inOut < -0.1 && y + sy > wy + 0.04 && y - sy < wy) {
            addRing(x, z, tk, s * 1.32);
          }
        }
      }
    }

    // ---- 4. Emergent mid-brook stepping stones & Cozy Country hillside rock outcrops ----
    {
      const streamStones = perLength(185);
      for (let i = 0; i < streamStones; i++) {
        const tt = Math.random();
        const hw = halfWidthAt(tt);
        const narrow = narrownessAt(tt);
        const side = Math.random() < 0.5 ? 1 : -1;
        const uRad = narrow > 0.45 ? Math.random() : 0.32 + 0.68 * Math.random();
        const lat = side * uRad * Math.max(0.9, hw - 0.6);
        const { x, z } = lateral(tt, lat);
        const s = 0.56 + Math.random() * 0.90;
        const wy = waterSurfaceAt(tt);
        const bedY = terrainHeight(x, z);
        const emerge = Math.random() < 0.56;
        const y = emerge ? Math.max(bedY + s * 0.32, wy - s * 0.32) : bedY + s * 0.36;
        const sy = addBoulder(i % 3, x, z, y, s, wy, { flat: true, overlapK: 0.84 });
        if (sy > 0 && y + sy * 0.85 > wy + 0.03 && y - sy < wy) {
          addRing(x, z, tt, s * 1.35);
        }
      }

      // Weathered grey limestone outcrops nestled in the grassy slopes (like behind the cows & upper-right hill!)
      const hillsideOutcrops = perLength(62);
      for (let i = 0; i < hillsideOutcrops; i++) {
        const tt = Math.random();
        const hw = halfWidthAt(tt);
        const side = Math.random() < 0.5 ? 1 : -1;
        const isLargeOutcrop = i % 4 === 0;
        const lat = (hw + (isLargeOutcrop ? 4.5 + Math.random() * 20.0 : 1.5 + Math.random() * 9.0)) * side;
        const { x, z } = lateral(tt, lat);
        const s = isLargeOutcrop ? 1.55 + Math.random() * 1.35 : 0.72 + Math.random() * 0.95;
        const wy = waterSurfaceAt(tt);
        const minG = minGroundAround(x, z, s);
        addBoulder(i % 3, x, z, minG + s * 0.14, s, wy, { flat: true, outcrop: isLargeOutcrop, overlapK: 0.82 });
      }
    }

    variants.forEach((baseGeo, vIdx) => {
      const list = rockBuckets[vIdx];
      if (!list.length) return;
      const geo = baseGeo.clone();
      const waterYArr = new Float32Array(list.length);
      const mesh = new THREE.InstancedMesh(geo, rockMat, list.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.layers.enable(REFRACT_LAYER);
      for (let i = 0; i < list.length; i++) {
        mesh.setMatrixAt(i, list[i].matrix);
        mesh.setColorAt(i, list[i].color);
        waterYArr[i] = list[i].waterY;
      }
      geo.setAttribute('aWaterY', new THREE.InstancedBufferAttribute(waterYArr, 1));
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    });

    // ---- 5. Submerged brook cobbles ----
    const pebbles = buildSubmergedPebbles(buildSculptedRockGeo(3, 2), rockTex, uniforms, lateral);
    pebbles.layers.enable(REFRACT_LAYER);
    group.add(pebbles);

    // ---- 6. Waterline wakes ----
    const wakes = foamRings.length ? buildWakeMesh(foamRings, uniforms) : null;
    if (wakes) group.add(wakes);

    // ---- 7. Cozy Country waterfall & rapid spray mist ----
    const mist = buildStreamMist(uniforms, lateral);
    group.add(mist);

    // ---- 8. Floating autumn/spring leaves ----
    const leaves = buildFloatingLeaves(lateral);
    group.add(leaves.mesh);

    const REFRACT_SCALE = 0.65;
    let refractRT = null;
    const bufSize = new THREE.Vector2();
    const frustum = new THREE.Frustum();
    const projScreenMat = new THREE.Matrix4();

    function captureRefraction(renderer, scene, camera) {
      projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMat);
      if (!frustum.intersectsObject(water.mesh)) return;

      renderer.getDrawingBufferSize(bufSize);
      const bw = Math.max(1, Math.round(bufSize.x));
      const bh = Math.max(1, Math.round(bufSize.y));
      const rw = Math.max(2, Math.round(bw * REFRACT_SCALE));
      const rh = Math.max(2, Math.round(bh * REFRACT_SCALE));
      if (!refractRT) {
        refractRT = new THREE.WebGLRenderTarget(rw, rh, {
          type: THREE.HalfFloatType,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: true,
        });
      } else if (refractRT.width !== rw || refractRT.height !== rh) {
        refractRT.setSize(rw, rh);
      }

      const prevTarget = renderer.getRenderTarget();
      const prevMask = camera.layers.mask;

      setToonRefractionPass(true);
      uniforms.uInRefract.value = 1.0;
      camera.layers.set(REFRACT_LAYER);

      renderer.setRenderTarget(refractRT);
      renderer.clear();
      renderer.render(scene, camera);

      camera.layers.mask = prevMask;
      uniforms.uInRefract.value = 0.0;
      setToonRefractionPass(false);
      renderer.setRenderTarget(prevTarget);

      uniforms.uSceneTex.value = refractRT.texture;
      uniforms.uResolution.value.set(bw, bh);
      uniforms.uHasRefraction.value = 1.0;
    }

    if (forestBake) {
      forestBake.registerBoulders(placedRocks);
    }

    return {
      group,
      placedRocks,
      captureRefraction,
      update(dt, world) {
        uniforms.uTime.value += dt;
        if (world) {
          if (world.sunDir) uniforms.uSunDir.value.copy(world.sunDir);
          if (world.PALETTE) {
            uniforms.uSunColor.value.copy(world.PALETTE.sun);
            uniforms.uSkyColor.value.copy(world.PALETTE.skyMid);
          }
        }
        const sVec = forestBake ? forestBake.uniforms.uSeason.value : null;
        const floatAmt = sVec ? (sVec.x * 0.90 + sVec.y * 0.12 + sVec.z * 1.0) : 0.0;
        leaves.mesh.visible = floatAmt > 0.06;
        if (leaves.mesh.visible) {
          leaves.update(dt, uniforms.uTime.value, sVec, floatAmt);
        }
      },
    };
  });
}

// Crisp chiseled angular-faceted limestone boulder geometry matching Cozy Country rocks
function buildSculptedRockGeo(seedIdx, detail = 3) {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  const pos = g.attributes.position;
  const uvs = new Float32Array(pos.count * 2);

  // Soft river-worn boulder planes (HakimiHamizi ref 33 & 36: weighty, rounded river stones)
  const planes = [];
  for (let k = 0; k < 12; k++) {
    const az = (k / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const elev = k < 3 ? (0.70 + Math.random() * 0.24) : ((Math.random() - 0.16) * 0.80);
    const dir = new THREE.Vector3(
      Math.cos(az) * Math.sqrt(Math.max(0.05, 1 - elev * elev)),
      elev,
      Math.sin(az) * Math.sqrt(Math.max(0.05, 1 - elev * elev))
    ).normalize();
    planes.push({
      dir,
      cut: (k < 3 ? 0.66 : 0.72) + Math.random() * 0.18,
      sharp: 0.44 + Math.random() * 0.14,
    });
  }
  const f1 = 1.9 + seedIdx * 0.48 + Math.random() * 0.35;
  const f2 = 3.6 + seedIdx * 0.55 + Math.random() * 0.5;
  const ph = Math.random() * 6.28;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Stepped sedimentary limestone ledges
    const shelf = Math.floor((v.y + 1.1) * 3.4) * 0.028;
    const ridge1 = 1.0 - Math.abs(Math.sin(v.x * f1 + v.z * 1.45 + ph));
    const ridge2 = 1.0 - Math.abs(Math.cos(v.y * f2 - v.x * 1.55 + ph * 0.7));
    const r = 0.88 + ridge1 * 0.16 + ridge2 * 0.08 + shelf;
    v.multiplyScalar(r);

    for (const pl of planes) {
      const proj = v.dot(pl.dir);
      if (proj > pl.cut) {
        const excess = proj - pl.cut;
        v.addScaledVector(pl.dir, -excess * pl.sharp);
      }
    }
    if (v.y < 0) v.y *= 0.62;
    else v.y *= 0.82;

    pos.setXYZ(i, v.x, v.y, v.z);
    uvs[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = v.y * 0.5 + 0.5;
  }
  pos.needsUpdate = true;
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function makeCozyBoulderMaterial(rockTex, uniforms, hasForestBake) {
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  mat.userData.skipToon = true;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = `
      attribute float aWaterY;
      varying vec3 vRockWPos;
      varying vec3 vRockWNrm;
      varying float vRockWaterY;
      varying vec2 vRockOrigin;
    ` + shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         {
           mat3 rIm = mat3(1.0);
           #ifdef USE_INSTANCING
             rIm = mat3(instanceMatrix);
           #endif
           vRockWNrm = normalize(mat3(modelMatrix) * rIm * objectNormal);
         }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         {
           vec4 rWp = vec4(transformed, 1.0);
           vec4 rOrg = vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             rWp = instanceMatrix * rWp;
             rOrg = instanceMatrix * rOrg;
           #endif
           rWp = modelMatrix * rWp;
           rOrg = modelMatrix * rOrg;
           vRockWPos = rWp.xyz;
           vRockWaterY = aWaterY;
           vRockOrigin = rOrg.xz;
         }`
      );

    shader.fragmentShader = `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uInRefract;
      varying vec3 vRockWPos;
      varying vec3 vRockWNrm;
      varying float vRockWaterY;
      varying vec2 vRockOrigin;
    ` + shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         ${GLSL_BROOK_COMMON}
         ${hasForestBake ? GLSL_FOREST_BAKE_PARS : ''}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float shadow = wSunShadow(reflectedLight);
          ${hasForestBake ? /* glsl */ `
            vec3 domR = sampleForestDeepSun(vRockWPos);
            shadow *= mix(0.38, 1.0, domR.x);
            vec4 gBakeR = sampleForestGroundBake(vRockWPos.xz);
            float rockSkyAO = mix(0.76, 1.0, gBakeR.x);
          ` : 'float rockSkyAO = 1.0;'}

          // Soft river-worn boulder shading with subtle gouache plane facets (refs 33, 36)
          vec3 smoothN = normalize(vRockWNrm);
          vec3 dpx = dFdx(vRockWPos);
          vec3 dpy = dFdy(vRockWPos);
          vec3 faceN = cross(dpx, dpy);
          float faceLen = length(faceN);
          if (faceLen > 1e-7) {
            faceN /= faceLen;
            if (dot(faceN, smoothN) < 0.0) faceN = -faceN;
          } else {
            faceN = smoothN;
          }
          vec3 N = normalize(mix(smoothN, faceN, 0.24));

          float dy = vRockWPos.y - vRockWaterY;
          float tW = mod(uTime, 3600.0);

          // Authentic HakimiHamizi ref 33 cohesive per-boulder gouache brushwork (ZERO military camo!)
          vec2 rockUv = vRockWPos.xz + vec2(vRockWPos.y * 0.92, -vRockWPos.y * 0.78);
          vec2 cellMed  = wBrushCell(rockUv * 2.40 + vec2(4.2, 1.9));
          vec2 cellFine = wBrushCell(rockUv * 5.20 - vec2(2.7, 6.1));

          // Each individual boulder has ONE cohesive base hue: cool blue-slate OR warm khaki-olive (ref 33)
          float rockId = wHash21(vRockOrigin * 0.37 + vec2(1.9, 4.3));
          float isWarmRock = smoothstep(0.44, 0.56, rockId);
          float dabTone = floor(clamp(cellMed.x * 0.58 + cellFine.x * 0.42, 0.0, 0.99) * 4.0) / 3.0;

          // Subtle, harmonious tonal dabs within that single rock's own gouache pigment family
          vec3 slateStone = mix(vec3(0.155, 0.205, 0.225), vec3(0.275, 0.335, 0.355), dabTone);
          vec3 oliveStone = mix(vec3(0.135, 0.132, 0.092), vec3(0.240, 0.232, 0.168), dabTone);
          vec3 coolStone  = mix(slateStone, oliveStone, isWarmRock);
          // Gentle temperature variation per dab so stones feel hand-painted without looking like camo
          coolStone *= mix(vec3(0.95, 0.99, 1.04), vec3(1.04, 1.01, 0.94), cellMed.y);

          // Subtle olive-moss dabbing only on upper crevices
          float mossDab = step(0.84, cellFine.y) * smoothstep(0.25, 0.55, N.y) * smoothstep(0.16, 0.45, dy);
          coolStone = mix(coolStone, vec3(0.088, 0.145, 0.068), mossDab * 0.50);

          // Dark wet waterline rim contrasting sharply with crisp white collar rings (ref 33)
          float wetRim = (1.0 - smoothstep(0.0, 0.22, dy)) * smoothstep(-0.22, 0.02, dy);
          coolStone *= mix(1.0, 0.56, wetRim);

          float ndl = dot(N, uSunDir);
          float litRaw = clamp(ndl * 0.64 + 0.36 + (cellMed.x - 0.5) * 0.18 + (cellFine.x - 0.5) * 0.10, 0.0, 1.0) * shadow;
          // Crisp 3-band gouache rock lighting
          float band1 = smoothstep(0.26, 0.33, litRaw);
          float band2 = smoothstep(0.60, 0.67, litRaw);
          float skyUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
          float underCutAO = smoothstep(-0.65, 0.22, N.y) * 0.36 + 0.64;

          vec3 deepShd = mix(vec3(0.14, 0.17, 0.24), vec3(0.32, 0.39, 0.48), skyUp) * rockSkyAO * underCutAO;
          vec3 midLit  = vec3(0.76, 0.79, 0.80) * rockSkyAO;
          vec3 hiLit   = vec3(1.06, 1.05, 1.00);
          vec3 lightC  = mix(deepShd, midLit, band1);
          lightC       = mix(lightC, hiLit, band2);
          vec3 rockCol = coolStone * lightC;

          ${hasForestBake ? `float snowShelf = smoothstep(0.35, 0.70, N.y) * smoothstep(0.08, 0.26, dy);
          vec3 boulderSnow = mix(vec3(0.45, 0.57, 0.76), vec3(1.05, 1.07, 1.09), band1);
          rockCol = mix(rockCol, boulderSnow, snowShelf * uWinterMix * 0.88);` : ''}

          vec3 V = normalize(cameraPosition - vRockWPos);
          vec3 H = normalize(uSunDir + V);
          float wetSpec = pow(max(dot(N, H), 0.0), 42.0) * wetRim * shadow * 0.28;
          rockCol += vec3(0.92, 0.96, 0.98) * wetSpec;

          float subDepth = max(0.0, -dy);
          if (subDepth > 0.02) {
            float subMask = smoothstep(0.02, 0.24, subDepth);
            vec3 subCol = rockCol * 0.78;
            float caust = wCaustics(vRockWPos.xz * 0.48, tW);
            subCol += vec3(0.16, 0.22, 0.23) * caust * shadow * max(N.y, 0.0) * exp(-subDepth * 0.45) * 0.30;
            float absorb = clamp(1.0 - exp(-subDepth * 0.40), 0.0, 0.56);
            vec3 waterTint = mix(vec3(0.08, 0.14, 0.18), vec3(0.24, 0.36, 0.42), shadow);
            subCol = mix(subCol, waterTint, absorb);
            rockCol = mix(rockCol, subCol, subMask);
          }

          ${hasForestBake ? /* glsl */ `
            if (uInRefract < 0.5) {
              rockCol = applyForestAirLight(rockCol, vRockWPos, gl_FragCoord.xy);
            }
          ` : ''}

          outgoingLight = rockCol;
        }
        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => `cozy-limestone-boulder-v2-${hasForestBake ? 'fb' : '0'}`;
  return mat;
}

function buildSubmergedPebbles(baseGeo, rockTex, uniforms, lateral) {
  const COUNT = perLength(1900);
  const geo = baseGeo.clone();
  const depthArr = new Float32Array(COUNT);

  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 1.0,
    metalness: 0.0,
  });
  mat.userData.skipToon = true;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = `
      attribute float aSubDepth;
      varying vec3 vPebWPos;
      varying vec3 vPebWNrm;
      varying float vSubDepth;
    ` + shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         {
           mat3 pIm = mat3(1.0);
           #ifdef USE_INSTANCING
             pIm = mat3(instanceMatrix);
           #endif
           vPebWNrm = normalize(mat3(modelMatrix) * pIm * objectNormal);
         }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         {
           vec4 pWp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             pWp = instanceMatrix * pWp;
           #endif
           pWp = modelMatrix * pWp;
           vPebWPos = pWp.xyz;
           vSubDepth = aSubDepth;
         }`
      );

    shader.fragmentShader = `
      uniform float uTime;
      varying vec3 vPebWPos;
      varying vec3 vPebWNrm;
      varying float vSubDepth;
    ` + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_BROOK_COMMON}`)
      .replace(
        '#include <opaque_fragment>',
        `{
          float shadow = wSunShadow(reflectedLight);
          float tW = mod(uTime, 3600.0);
          float upFace = clamp(vPebWNrm.y * 0.5 + 0.5, 0.0, 1.0);

          vec3 litStone = diffuseColor.rgb * mix(vec3(0.075, 0.098, 0.112), vec3(0.22, 0.25, 0.27), shadow * upFace);
          float caust = wCaustics(vPebWPos.xz * 0.46, tW);
          litStone += vec3(0.12, 0.16, 0.17) * caust * shadow * max(vPebWNrm.y, 0.0) * exp(-vSubDepth * 0.35) * 0.24;

          vec3 brookTint = mix(vec3(0.032, 0.055, 0.065), vec3(0.090, 0.138, 0.152), shadow);
          float absorb = clamp(1.0 - exp(-vSubDepth * 0.36), 0.0, 0.62);
          outgoingLight = mix(litStone, brookTint, absorb);
        }
        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'cozy-submerged-pebbles-v1';

  const pebbles = new THREE.InstancedMesh(geo, mat, COUNT);
  pebbles.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < COUNT; i++) {
    const tt = Math.random();
    const hw = halfWidthAt(tt);
    const lat = (Math.random() * 2 - 1) * (hw - 0.25);
    const { x, z } = lateral(tt, lat);
    const s = 0.26 + Math.random() * 0.62;
    const wy = waterSurfaceAt(tt);
    const y = Math.min(wy - 0.14, terrainHeight(x, z) + s * 0.12);

    dummy.position.set(x, y, z);
    dummy.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.35);
    dummy.scale.set(s * (0.9 + Math.random() * 0.35), s * (0.38 + Math.random() * 0.24), s * (0.9 + Math.random() * 0.35));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);

    col.setHSL(0.56 + (Math.random() - 0.5) * 0.06, 0.04 + Math.random() * 0.05, 0.64 + Math.random() * 0.18, THREE.SRGBColorSpace);
    pebbles.setColorAt(i, col);

    depthArr[i] = Math.max(0.04, wy - y);
  }

  geo.setAttribute('aSubDepth', new THREE.InstancedBufferAttribute(depthArr, 1));
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.computeBoundingSphere();
  return pebbles;
}

function buildWaterRibbon(uniforms, hasForestBake) {
  const SEGS = Math.round(2.0 * STREAM_LENGTH);
  const COLS = 44;
  const positions = [];
  const uvs = [];
  const depthAttr = [];
  const cascadeAttr = [];
  const plungeAttr = [];
  const narrowAttr = [];
  const widthAttr = [];
  const flowAttr = [];
  const index = [];

  for (let i = 0; i <= SEGS; i++) {
    const t = i / SEGS;
    const p = streamCurve.getPointAt(t);
    const tan = streamCurve.getTangentAt(t);
    const dl = Math.hypot(tan.x, tan.z) || 1;
    const fx = -tan.x / dl, fz = -tan.z / dl;
    const bx = -tan.z / dl, bz = tan.x / dl;

    const hw = halfWidthAt(t);
    const w = hw + 2.7;
    const wy = waterSurfaceAt(t);
    const casc = cascadeAt(t);
    const narrow = narrownessAt(t);
    const plunge = plungeInfoAt(t);

    for (let k = 0; k <= COLS; k++) {
      const v = k / COLS;
      const lat = (v * 2 - 1) * w;
      const wx = p.x + bx * lat;
      const wz = p.z + bz * lat;

      const th = terrainHeight(wx, wz);
      let realDepth = wy - th;
      if (casc > 0.05) {
        const chuteCore = (1 - THREE.MathUtils.smoothstep(Math.abs(lat) / (hw + 0.5), 0.68, 1.02)) * 0.45 * casc;
        realDepth = Math.max(realDepth, chuteCore);
      }

      positions.push(wx, wy, wz);
      uvs.push(t * STREAM_LENGTH, v);
      depthAttr.push(realDepth);
      cascadeAttr.push(casc);
      plungeAttr.push(plunge.strength, plunge.phase);
      narrowAttr.push(narrow);
      widthAttr.push(w);
      flowAttr.push(fx, fz);
    }
    if (i < SEGS) {
      const row = COLS + 1;
      for (let k = 0; k < COLS; k++) {
        const a = i * row + k;
        index.push(a, a + 1, a + row, a + row, a + 1, a + row + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aWUv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aWDepth', new THREE.Float32BufferAttribute(depthAttr, 1));
  geo.setAttribute('aWCascade', new THREE.Float32BufferAttribute(cascadeAttr, 1));
  geo.setAttribute('aWPlunge', new THREE.Float32BufferAttribute(plungeAttr, 2));
  geo.setAttribute('aWNarrow', new THREE.Float32BufferAttribute(narrowAttr, 1));
  geo.setAttribute('aWWidth', new THREE.Float32BufferAttribute(widthAttr, 1));
  geo.setAttribute('aWFlow', new THREE.Float32BufferAttribute(flowAttr, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    roughness: 0.14,
    metalness: 0.0,
  });
  mat.userData.skipToon = true;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = `
      attribute vec2 aWUv;
      attribute float aWDepth;
      attribute float aWCascade;
      attribute vec2 aWPlunge;
      attribute float aWNarrow;
      attribute float aWWidth;
      attribute vec2 aWFlow;

      varying vec3 vWPos;
      varying vec3 vWGeomNrm;
      varying vec2 vWUv;
      varying float vWDepth;
      varying float vWCascade;
      varying vec2 vWPlunge;
      varying float vWNarrow;
      varying float vWWidth;
      varying vec2 vWFlow;

      uniform float uTime;
    ` + shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         vWGeomNrm = normalize(mat3(modelMatrix) * objectNormal);`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vWUv = aWUv;
         vWDepth = aWDepth;
         vWCascade = aWCascade;
         vWPlunge = aWPlunge;
         vWNarrow = aWNarrow;
         vWWidth = aWWidth;
         vWFlow = aWFlow;
         {
           float tW = mod(uTime, 3600.0);
           float crossM = (aWUv.y * 2.0 - 1.0) * aWWidth;
           float depthMask = smoothstep(0.03, 0.22, aWDepth);
           float swell = sin(aWUv.x * 2.2 + tW * 5.8 + crossM * 1.1) * 0.046 * (aWCascade + 0.30 * aWNarrow)
                       + cos(aWUv.x * 0.85 + tW * 2.7 - crossM * 0.65) * 0.018 * depthMask
                       + sin(aWUv.x * 1.65 + tW * 3.8 + crossM * 1.45) * 0.011 * depthMask;
           transformed.y += swell;
           vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         }`
      );

    shader.fragmentShader = `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform sampler2D uNormalMap;
      uniform sampler2D uSceneTex;
      uniform vec2 uResolution;
      uniform float uHasRefraction;

      varying vec3 vWPos;
      varying vec3 vWGeomNrm;
      varying vec2 vWUv;
      varying float vWDepth;
      varying float vWCascade;
      varying vec2 vWPlunge;
      varying float vWNarrow;
      varying float vWWidth;
      varying vec2 vWFlow;
    ` + shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         ${GLSL_BROOK_COMMON}
         ${hasForestBake ? GLSL_FOREST_BAKE_PARS : ''}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          if (vWDepth < -0.01) discard;

          float tW = mod(uTime, 3600.0);
          float arcU = vWUv.x;
          float crossM = (vWUv.y * 2.0 - 1.0) * vWWidth;
          float depth = max(0.0, vWDepth);
          float shadow = wSunShadow(reflectedLight);
          ${hasForestBake ? /* glsl */ `
            vec3 domW = sampleForestDeepSun(vWPos);
            shadow *= mix(0.16, 1.0, domW.x);
          ` : ''}

          float rush = clamp(0.38 + vWNarrow * 0.58 + vWCascade * 1.15 + vWPlunge.x * 0.55, 0.0, 1.75);

          vec2 warp = (wNoiseGrad(vec2(arcU * 0.16 + tW * 0.24, crossM * 0.22)).yz) * 0.26;
          vec2 uvA = vec2(arcU * 0.14 + tW * (0.32 + rush * 0.16), crossM * 0.18) + warp;
          vec2 uvB = mat2(0.93, -0.36, 0.36, 0.93) * vec2(arcU * 0.34 + tW * (0.52 + rush * 0.24), crossM * 0.42 + 3.1);
          vec2 uvC = mat2(0.82, 0.57, -0.57, 0.82) * vec2(arcU * 0.72 + tW * (0.80 + rush * 0.30), crossM * 0.82 - 7.4);

          vec3 nA = texture2D(uNormalMap, uvA).xyz * 2.0 - 1.0;
          vec3 nB = texture2D(uNormalMap, uvB).xyz * 2.0 - 1.0;
          vec3 nC = texture2D(uNormalMap, uvC).xyz * 2.0 - 1.0;

          float camDistW = length(cameraPosition - vWPos);
          float microFade = 1.0 - smoothstep(35.0, 140.0, camDistW);

          vec2 slope = nA.xy * 0.52 + nB.xy * 0.44 + nC.xy * (0.30 * microFade);
          vec3 flowDir = normalize(vec3(vWFlow.x, 0.0, vWFlow.y));
          vec3 crossDir = vec3(-flowDir.z, 0.0, flowDir.x);

          float rippleStrength = (0.50 + 0.25 * rush) * smoothstep(0.0, 0.12, depth);
          vec3 wNormal = normalize(vWGeomNrm + flowDir * slope.x * rippleStrength
                                             + crossDir * slope.y * rippleStrength);

          vec2 microSlope = nB.xy * 0.62 + nC.xy * (0.72 * microFade);
          vec3 sparkNormal = normalize(vWGeomNrm + flowDir * microSlope.x * (0.58 + 0.22 * rush)
                                                 + crossDir * microSlope.y * (0.58 + 0.22 * rush));

          vec3 V = normalize(cameraPosition - vWPos);
          float NdotV = clamp(dot(wNormal, V), 0.0, 1.0);

          // Crystal-clear, translucent cool mountain-slate brook with underwater refraction & sunlit sparkles
          vec3 cSunShallow = vec3(0.44, 0.58, 0.63);
          vec3 cSunDeep    = vec3(0.22, 0.36, 0.45);
          vec3 cShadeDeep  = vec3(0.075, 0.140, 0.195);
          float depthFactor = 1.0 - exp(-depth * 0.56);
          vec3 sunlitCol = mix(cSunShallow, cSunDeep, depthFactor);
          vec3 waterCol  = mix(cShadeDeep, sunlitCol, shadow);

          float rippleRelief = clamp(dot(wNormal, normalize(vec3(uSunDir.x * 0.5, 0.85, uSunDir.z * 0.5))), 0.0, 1.0);
          waterCol *= mix(0.82, 1.12, smoothstep(0.35, 0.96, rippleRelief));

          vec3 R = reflect(-V, wNormal);
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 canopyRefl = mix(vec3(0.045, 0.095, 0.068), vec3(0.14, 0.25, 0.16), shadow);
          vec3 skyRefl    = mix(uSkyColor * 0.82, mix(uSkyColor, vec3(0.92, 0.96, 0.98), 0.42), smoothstep(0.08, 0.55, ry));
          float treeMask  = clamp((1.0 - smoothstep(0.08, 0.40, ry)) * 0.48 + (1.0 - shadow) * 0.32, 0.0, 0.76);
          vec3 envRefl    = mix(skyRefl, canopyRefl, treeMask);

          float crestGlint = smoothstep(0.42, 0.84, abs(slope.x) + abs(slope.y)) * (0.18 + 0.14 * (1.0 - shadow));
          float fresnel = clamp(0.06 + 0.52 * pow(1.0 - NdotV, 3.4) + crestGlint * 0.34, 0.0, 0.68);
          waterCol = mix(waterCol, envRefl, fresnel);

          // Crisp silky whitewater rapids + natural frothy cascade chute & plunge boil
          float warpY = crossM + (nA.x) * 0.58 + sin(arcU * 0.24 + tW * 0.9) * 0.28;
          float streak1 = wFlowFbm(vec2(arcU * 0.30, warpY * 2.45), tW * (2.05 + rush * 1.0));
          float streak2 = wFlowFbm(vec2(arcU * 0.64 + 11.3, warpY * 4.4 - 4.2), tW * (2.95 + rush * 1.25));
          float bubbleMask = smoothstep(0.40, 0.84, nC.z * 0.5 + 0.5 + streak2 * 0.58);

          float silkyThreads = smoothstep(0.62, 0.88, streak1 * 0.55 + streak2 * 0.45)
                             * (0.24 * vWNarrow + 0.28 * vWPlunge.x + 0.06)
                             * smoothstep(0.05, 0.25, depth);

          float rapidMix = streak1 * 0.42 + streak2 * 0.58;
          float cascadeFroth = vWCascade * smoothstep(0.28, 0.76, rapidMix + vWCascade * 0.26) * (0.68 + 0.32 * bubbleMask);
          float plungeFroth  = vWPlunge.x * smoothstep(0.40, 0.82, rapidMix + 0.10 * sin(vWPlunge.y * 14.0 - tW * 4.2))
                             * smoothstep(0.05, 0.22, depth);

          float bankBrush = (1.0 - smoothstep(0.03, 0.24, depth)) * smoothstep(0.008, 0.04, depth);
          float shoreWisps = bankBrush * smoothstep(0.58, 0.85, streak2) * (0.14 + 0.18 * rush);

          float foamAlpha = clamp(silkyThreads * 0.78 + cascadeFroth * 0.60 + plungeFroth * 0.40 + shoreWisps, 0.0, 0.82);

          float foamSkyLum = clamp(dot(uSkyColor, vec3(0.2126, 0.7152, 0.0722)) * 1.65 + 0.18, 0.28, 1.0);
          vec3 foamShade = vec3(0.52, 0.60, 0.65) * foamSkyLum;
          vec3 foamSun   = vec3(0.95, 0.97, 0.98) * mix(0.52, 1.0, foamSkyLum);
          vec3 foamCol   = mix(foamShade, foamSun, clamp(shadow * (0.80 + 0.20 * streak2) + 0.14 * streak1, 0.0, 1.0));

          vec3 H = normalize(uSunDir + V);
          float NdotH = max(dot(wNormal, H), 0.0);
          float NdotHSpark = max(dot(sparkNormal, H), 0.0);

          float broadSheen = pow(NdotH, 48.0) * 0.38 * shadow;
          float crispGlint = pow(NdotHSpark, 240.0) * 1.85 * shadow * microFade;
          float sparkleSuppress = 1.0 - foamAlpha * 0.82;
          vec3 glintColor = mix(vec3(1.0, 0.99, 0.96), uSunColor, 0.30);

          float edgeFeather = smoothstep(-0.005, 0.085, vWDepth);
          vec3 surfaceCol;
          float outAlpha;
          if (uHasRefraction > 0.5) {
            vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
            float shoreDamp = smoothstep(0.0, 0.26, depth);
            vec2 refractOff = slope * (0.015 + 0.022 * clamp(depth * 0.55, 0.0, 1.0)) * shoreDamp;
            vec3 refracted = vec3(
              texture2D(uSceneTex, clamp(screenUv + refractOff * 1.05, vec2(0.002), vec2(0.998))).r,
              texture2D(uSceneTex, clamp(screenUv + refractOff,        vec2(0.002), vec2(0.998))).g,
              texture2D(uSceneTex, clamp(screenUv + refractOff * 0.95, vec2(0.002), vec2(0.998))).b
            );

            // Crystal-clear underwater transmission so riverbed & stones remain vividly visible
            vec3 transmit = exp(-depth * vec3(0.44, 0.26, 0.24));
            vec3 bodyCol = refracted * mix(vec3(0.88, 0.94, 0.95), transmit, clamp(depth * 0.55, 0.0, 1.0));

            vec3 scatterCol = mix(vec3(0.08, 0.14, 0.19), vec3(0.22, 0.36, 0.43), shadow);
            float scatterAmt = clamp(1.0 - exp(-depth * 0.30), 0.0, 0.46);
            bodyCol = mix(bodyCol, scatterCol, scatterAmt);

            bodyCol *= mix(0.86, 1.12, smoothstep(0.32, 0.95, rippleRelief));
            surfaceCol = mix(bodyCol, envRefl, fresnel * (0.52 + 0.20 * (1.0 - shadow)));
            surfaceCol += glintColor * (broadSheen * 0.85 + crispGlint) * sparkleSuppress;
            surfaceCol = mix(surfaceCol, foamCol, foamAlpha);
            outAlpha = edgeFeather;
          } else {
            float baseAlpha = mix(0.16, 0.44, depthFactor);
            surfaceCol = mix(waterCol + glintColor * (broadSheen + crispGlint) * sparkleSuppress, foamCol, foamAlpha);
            outAlpha = clamp(baseAlpha + fresnel * 0.38 + foamAlpha * 0.78, 0.0, 0.96) * edgeFeather;
          }

          ${hasForestBake ? /* glsl */ `
            surfaceCol = applyForestAirLight(surfaceCol, vWPos, gl_FragCoord.xy);
          ` : ''}
          gl_FragColor = vec4(surfaceCol, outAlpha);
        }`
      );
  };
  mat.customProgramCacheKey = () => `cozy-refract-brook-v1-${hasForestBake ? 'fb' : '0'}`;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  return { mesh, uniforms };
}

function buildWakeMesh(foamRings, uniforms) {
  const wakeGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  wakeGeo.rotateX(-Math.PI / 2);

  const phaseArr = new Float32Array(foamRings.length);
  const wakeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  wakeMat.userData.skipToon = true;

  wakeMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = `
      attribute float aWakePhase;
      varying vec2 vWakeUv;
      varying float vWakePhase;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vWakeUv = uv;
       vWakePhase = aWakePhase;`
    );

    shader.fragmentShader = `
      uniform float uTime;
      varying vec2 vWakeUv;
      varying float vWakePhase;
    ` + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_BROOK_COMMON}`)
      .replace(
        '#include <opaque_fragment>',
        `{
          float x = vWakeUv.x - 0.30;
          float y = (vWakeUv.y - 0.5) * 2.0;
          float tW = mod(uTime, 3600.0) + vWakePhase;

          float r = length(vec2(x * 1.25, y * 0.94));
          float n1 = wFlowFbm(vec2(x * 3.4, y * 4.8), -tW * 2.5);
          float n2 = wNoiseGrad(vec2(x * 7.2 - tW * 3.4, y * 6.4)).x;

          float rippleWave = sin(r * 28.0 - tW * 4.8 + n1 * 4.5) * 0.5 + 0.5;
          // Razor-thin crisp hand-painted white waterline ring hugging rocks (ref 33)
          float collar = smoothstep(0.20, 0.22, r) * (1.0 - smoothstep(0.24, 0.27, r))
                       * smoothstep(0.24, -0.22, x) * smoothstep(0.36, 0.48, n1 * 0.6 + n2 * 0.5);
          float rippleRing = smoothstep(0.25, 0.27, r) * (1.0 - smoothstep(0.285, 0.305, r))
                           * smoothstep(0.58, 0.70, rippleWave * 0.55 + n2 * 0.55);

          float borderFade = smoothstep(0.0, 0.10, vWakeUv.x) * (1.0 - smoothstep(0.86, 1.0, vWakeUv.x))
                           * (1.0 - smoothstep(0.76, 0.98, abs(y)));

          float shadow = wSunShadow(reflectedLight);
          float foam = clamp((collar * 0.95 + rippleRing * 0.48) * borderFade, 0.0, 1.0);
          float totalAlpha = clamp(smoothstep(0.30, 0.42, foam) * 0.92, 0.0, 0.94);
          if (totalAlpha < 0.008) discard;

          vec3 foamCol = mix(vec3(0.72, 0.78, 0.82), vec3(0.99, 0.99, 0.98), clamp(shadow * 0.78 + 0.22, 0.0, 1.0));
          gl_FragColor = vec4(foamCol, totalAlpha);
        }`
      );
  };
  wakeMat.customProgramCacheKey = () => 'cozy-boulder-wake-v1';

  const wakes = new THREE.InstancedMesh(wakeGeo, wakeMat, foamRings.length);
  wakes.receiveShadow = true;
  wakes.renderOrder = 3;

  const dummy = new THREE.Object3D();
  foamRings.forEach((r, i) => {
    dummy.position.set(r.x + r.dx * r.r * 0.46, r.y, r.z + r.dz * r.r * 0.46);
    dummy.rotation.set(0, Math.atan2(-r.dz, r.dx), 0);
    dummy.scale.set(r.r * 2.45, 1, r.r * 1.65);
    dummy.updateMatrix();
    wakes.setMatrixAt(i, dummy.matrix);
    phaseArr[i] = r.phase;
  });

  wakeGeo.setAttribute('aWakePhase', new THREE.InstancedBufferAttribute(phaseArr, 1));
  wakes.instanceMatrix.needsUpdate = true;
  wakes.computeBoundingSphere();
  return wakes;
}

// Cozy Country billowing whitewater cascade mist hovering over rocky drops
function buildStreamMist(uniforms, lateral) {
  const puffs = [];
  for (const d of DROPS) {
    const tCenter = tOfArc(d.u - DROP_LEN * 0.18);
    const hw = halfWidthAt(tCenter);
    const wy = waterSurfaceAt(tCenter);
    const count = Math.max(16, Math.round(hw * 1.65));
    for (let k = 0; k < count; k++) {
      const lat = ((k + 0.5) / count - 0.5) * 2 * (hw * 0.88) + (Math.random() - 0.5) * 1.2;
      const tt = THREE.MathUtils.clamp(tCenter + tSpan((Math.random() - 0.5) * 4.4), 0, 1);
      const { x, z } = lateral(tt, lat);
      puffs.push({
        x,
        y: wy + 0.36 + Math.random() * 0.72,
        z,
        s: 1.85 + Math.random() * 1.75,
        phase: Math.random() * 6.28,
      });
    }
  }

  const geo = new THREE.PlaneGeometry(1, 1);
  const phaseArr = new Float32Array(puffs.length);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  mat.userData.skipToon = true;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = `
      attribute float aMistPhase;
      varying vec2 vMistUv;
      varying float vMistPhase;
      uniform float uTime;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vMistUv = uv;
       vMistPhase = aMistPhase;
       {
         float tW = mod(uTime, 3600.0);
         float cycle = fract(tW * 0.22 + aMistPhase);
         vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
         vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
         mat3 im = mat3(instanceMatrix);
         float sc = max(length(im[0]), 1e-3);
         vec2 corner = (uv - 0.5) * (0.88 + 0.48 * cycle);
         vec3 worldOff = camR * (corner.x * sc) + camU * (corner.y * sc * 0.68) + vec3(0.0, cycle * 0.65, 0.0);
         transformed = transpose(im) * worldOff / (sc * sc);
       }`
    );

    shader.fragmentShader = `
      uniform float uTime;
      varying vec2 vMistUv;
      varying float vMistPhase;
    ` + shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL_BROOK_COMMON}`)
      .replace(
        '#include <opaque_fragment>',
        `{
          float tW = mod(uTime, 3600.0);
          float cycle = fract(tW * 0.22 + vMistPhase);
          float life = sin(cycle * 3.14159265);

          vec2 p = (vMistUv - 0.5) * 2.0;
          float r = length(p * vec2(0.86, 1.18));
          float wisp = wNoiseGrad(p * 1.9 + vec2(tW * 0.35 + vMistPhase * 3.1, -tW * 0.25)).x;
          float puff = (1.0 - smoothstep(0.15, 0.92, r - (wisp - 0.5) * 0.38)) * life;
          if (puff < 0.006) discard;

          float shadow = wSunShadow(reflectedLight);
          vec3 col = mix(vec3(0.76, 0.84, 0.88), vec3(0.98, 0.99, 1.0), 0.50 + 0.50 * shadow);
          gl_FragColor = vec4(col, puff * 0.12);
        }`
      );
  };
  mat.customProgramCacheKey = () => 'cozy-brook-mist-v1';

  const mesh = new THREE.InstancedMesh(geo, mat, puffs.length);
  mesh.receiveShadow = true;
  mesh.renderOrder = 4;

  const dummy = new THREE.Object3D();
  puffs.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    phaseArr[i] = p.phase;
  });

  geo.setAttribute('aMistPhase', new THREE.InstancedBufferAttribute(phaseArr, 1));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

function buildFloatingLeaves(lateral) {
  const COUNT = perLength(56);
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.quadraticCurveTo(0.42, -0.1, 0, 0.55);
  shape.quadraticCurveTo(-0.42, -0.1, 0, -0.5);
  const geo = new THREE.ShapeGeometry(shape, 5);
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.userData.skipToon = true;

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;

  const leaves = [];
  const col = new THREE.Color();
  const sprCols = [new THREE.Color(0xf9d2de), new THREE.Color(0xf4b2c6), new THREE.Color(0xfce4ec), new THREE.Color(0xef9eb6), new THREE.Color(0xf7c4d4)];
  const sumCols = [new THREE.Color(0xa8b842), new THREE.Color(0x8ea234), new THREE.Color(0xc0c650), new THREE.Color(0x7c922c), new THREE.Color(0xb6be4a)];
  const autCols = [new THREE.Color(0xe8b838), new THREE.Color(0xdf9928), new THREE.Color(0xd45d28), new THREE.Color(0xefd058), new THREE.Color(0xc84e24)];
  let lastSig = '';

  for (let i = 0; i < COUNT; i++) {
    leaves.push({
      t: Math.random(),
      latRatio: (Math.random() * 2 - 1) * 0.78,
      speed: 1.55 + Math.random() * 1.15,
      scale: 0.22 + Math.random() * 0.20,
      spin: (Math.random() - 0.5) * 1.4,
      yaw: Math.random() * Math.PI * 2,
      phase: Math.random() * Math.PI * 2,
      wobbleAmp: 0.35 + Math.random() * 0.55,
    });
    mesh.setColorAt(i, sumCols[i % sumCols.length]);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();

  function update(dt, elapsed, sVec = null, floatAmt = 1.0) {
    if (sVec) {
      const sig = `${sVec.x.toFixed(2)},${sVec.y.toFixed(2)},${sVec.z.toFixed(2)}`;
      if (sig !== lastSig) {
        lastSig = sig;
        const wTot = Math.max(1e-3, sVec.x + sVec.y + sVec.z);
        const wx = sVec.x / wTot, wy = sVec.y / wTot, wz = sVec.z / wTot;
        for (let i = 0; i < COUNT; i++) {
          const k = i % 5;
          col.setRGB(
            sprCols[k].r * wx + sumCols[k].r * wy + autCols[k].r * wz,
            sprCols[k].g * wx + sumCols[k].g * wy + autCols[k].g * wz,
            sprCols[k].b * wx + sumCols[k].b * wy + autCols[k].b * wz
          );
          mesh.setColorAt(i, col);
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    const scMul = Math.min(1.0, floatAmt * 1.15);
    for (let i = 0; i < COUNT; i++) {
      const lf = leaves[i];
      const rushBoost = 1.0 + narrownessAt(lf.t) * 0.8 + cascadeAt(lf.t) * 1.6;
      lf.t -= (lf.speed * rushBoost * dt) / STREAM_LENGTH;
      if (lf.t < 0.005) lf.t += 0.99;
      lf.yaw += lf.spin * dt;
      const hw = halfWidthAt(lf.t);
      const lat = lf.latRatio * (hw - 0.8) + Math.sin(elapsed * 0.9 + lf.phase) * lf.wobbleAmp;
      const { x, z } = lateral(lf.t, lat);
      const y = waterSurfaceAt(lf.t) + 0.022 + Math.sin(elapsed * 3.4 + lf.phase) * 0.012;

      dummy.position.set(x, y, z);
      dummy.rotation.set(
        Math.sin(elapsed * 2.6 + lf.phase) * 0.14,
        lf.yaw,
        Math.cos(elapsed * 2.2 + lf.phase) * 0.14
      );
      dummy.scale.setScalar(lf.scale * scMul);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  update(0, 0);
  mesh.computeBoundingSphere();

  return { mesh, update };
}
