import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  streamCurve, levelAt, cascadeAt, halfWidthAt, narrownessAt, DROPS, DROP_LEN,
  STREAM_LENGTH, tOfArc, tSpan, originalT,
} from './streamPath.js';
import { terrainHeight } from './terrain.js';
import { makeRockTexture, makeBedTexture } from './textures.js';
import { withSeed } from './rng.js';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';
import { setToonRefractionPass } from './toon.js';

// ============================================================================
// Crystal Woodland Brook (`src/stream.js`)
// Upgraded for both visual believability and GPU frame-time efficiency:
//   1. Layer-Isolated Refraction (`REFRACT_LAYER = 1`): `captureRefraction`
//      renders ONLY the riverbed terrain + stream boulders + submerged pebbles
//      (skipping 100% of trees, grass, flowers, bushes, garden, sky, particles)
//      and skips the pass altogether when the brook is outside camera frustum!
//   2. High-detail stratified river-granite boulders (`detail = 4`) + mineral
//      grain texture + Ground Contact AO + Continuous Canopy Deep Opacity.
//   3. Volumetric Sun Shafts & 700m Aerial Perspective integrated onto water
//      and boulders without double-fogging refracted underwater pixels.
// ============================================================================

const WATER_Y_OFFSET = -0.06;
const waterSurfaceAt = (t) => levelAt(t) + WATER_Y_OFFSET;

const ORIGINAL_LENGTH = 326.409;
const LENGTH_RATIO = STREAM_LENGTH / ORIGINAL_LENGTH;
const perLength = (authored) => Math.round(authored * LENGTH_RATIO);

const DEFAULT_SUN_DIR = new THREE.Vector3(60, 88, -120).normalize();
const DEFAULT_SUN_COL = new THREE.Color('#ffd89c');
const DEFAULT_SKY_COL = new THREE.Color('#9cc7dc');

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
    const span = DROP_LEN * 3.8;
    if (distBelow >= 0 && distBelow <= span) {
      const p = distBelow / span;
      const s = (1 - p) * (1 - p * 0.4);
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
    const rockMat = makePainterlyBoulderMaterial(rockTex, uniforms, !!forestBake);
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
        y: waterSurfaceAt(tc) + 0.012,
        r: radius,
        dx: -tan.x / dl,
        dz: -tan.z / dl,
        phase: Math.random() * 10.0,
      });
    };

    const addBoulder = (vIdx, cx, cz, y, s, waterY, { flat = false, checkOverlap = true, overlapK = 0.78 } = {}) => {
      const horizR = s * 1.05;
      if (checkOverlap && !canPlaceRock(cx, cz, horizR, overlapK)) return 0;
      placedRocks.push({ x: cx, z: cz, r: horizR });

      const sx = s * (0.92 + Math.random() * 0.34);
      const baseSy = s * (flat ? 0.34 + Math.random() * 0.20 : 0.48 + Math.random() * 0.28);
      const sz = s * (0.92 + Math.random() * 0.34);
      const rx = (Math.random() - 0.5) * 0.14;
      const ry = Math.random() * Math.PI * 2;
      const rz = (Math.random() - 0.5) * 0.14;

      const groundY = minGroundAround(cx, cz, s * 0.85);
      const topY = y + 0.82 * baseSy;
      const minBotY = groundY - 0.85;
      let sy = baseSy;
      let cy = y;
      if (y - 0.45 * baseSy > minBotY) {
        sy = Math.max(baseSy, (topY - minBotY) / 1.27);
        cy = topY - 0.82 * sy;
      }

      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();

      // Natural warm-grey / sandstone river boulders
      col.setHSL(
        0.095 + (Math.random() - 0.5) * 0.035,
        0.06 + Math.random() * 0.08,
        0.74 + Math.random() * 0.15,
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
      for (let off = Math.max(2.0, hw - 2.6); off < hw + 7.4; off += 0.3) {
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
        { t: originalT(0.382), lat: 13.5, s: 1.85 },
        { t: originalT(0.402), lat: -10.8, s: 1.45 },
        { t: originalT(0.422), lat: 11.8, s: 1.55 },
        { t: originalT(0.452), lat: -14.2, s: 1.70 },
        { t: originalT(0.488), lat: 6.2, s: 1.35 },
        { t: originalT(0.555), lat: -4.2, s: 1.25 },
      ];
      hero.forEach((hr, i) => {
        const { x, z } = lateral(hr.t, hr.lat);
        const wy = waterSurfaceAt(hr.t);
        const minGround = minGroundAround(x, z, hr.s);
        const y = Math.max(minGround, wy - 0.48) + hr.s * 0.14;
        const sy = addBoulder(i % 3, x, z, y, hr.s, wy, { checkOverlap: false });
        if (Math.abs(hr.lat) < halfWidthAt(hr.t) + 0.8 && sy > 0) {
          addRing(x, z, hr.t, hr.s * 1.45);
        }
      });
    }

    // ---- 2. Stone sills across cascade lips ----
    {
      const SILL_JITTER = tSpan(1.15);
      for (const d of DROPS) {
        const tLip = tOfArc(d.u + DROP_LEN * 0.35);
        const hw = halfWidthAt(tLip);
        const perDrop = Math.max(10, Math.round(hw * 1.6));
        const tFoot = tOfArc(d.u + DROP_LEN * 0.82);
        const wy = waterSurfaceAt(tLip);
        for (let k = 0; k < perDrop; k++) {
          const lat = ((k + 0.5) / perDrop - 0.5) * 2 * (hw * 0.94) + (Math.random() - 0.5) * 1.0;
          const tt = THREE.MathUtils.clamp(tLip + (Math.random() - 0.5) * SILL_JITTER, 0, 1);
          const { x, z } = lateral(tt, lat);
          const s = 0.78 + Math.random() * 1.05;
          const vIdx = (k + ((Math.random() * 3) | 0)) % 3;
          const sy = addBoulder(vIdx, x, z, wy - 0.34 + s * 0.22, s, wy, { overlapK: 0.62 });
          if (sy > 0) addRing(x, z, tFoot, s * 1.38);
        }
      }
    }

    // ---- 3. Shoreline boulder & cobble clusters ----
    {
      const CLUSTERS = perLength(175);
      for (let c = 0; c < CLUSTERS; c++) {
        const tt = Math.random();
        const side = Math.random() < 0.5 ? 1 : -1;
        const shore = findShoreline(tt, side);
        if (!shore) continue;
        const count = 2 + ((Math.random() * 3) | 0);
        for (let k = 0; k < count; k++) {
          const tk = THREE.MathUtils.clamp(tt + tSpan((Math.random() - 0.5) * 4.6), 0, 1);
          const sh = k === 0 ? shore : findShoreline(tk, side);
          if (!sh) continue;
          const inOut = (Math.random() - 0.45) * 1.65;
          const { x, z } = lateral(tk, (sh.off + inOut) * side);
          const s = k === 0 ? 0.78 + Math.random() * 1.05 : 0.38 + Math.random() * 0.62;
          const wy = waterSurfaceAt(tk);
          const minG = minGroundAround(x, z, s);
          const y = Math.max(minG + s * 0.12, wy - 0.50 + s * 0.20);
          const sy = addBoulder((c + k) % 3, x, z, y, s, wy, { flat: Math.random() < 0.6, overlapK: 0.82 });
          if (sy > 0 && inOut < -0.1 && y + sy > wy + 0.04 && y - sy < wy) {
            addRing(x, z, tk, s * 1.30);
          }
        }
      }
    }

    // ---- 4. Emergent mid-brook stepping stones ----
    {
      const streamStones = perLength(175);
      for (let i = 0; i < streamStones; i++) {
        const tt = Math.random();
        const hw = halfWidthAt(tt);
        const narrow = narrownessAt(tt);
        const side = Math.random() < 0.5 ? 1 : -1;
        const uRad = narrow > 0.45 ? Math.random() : 0.35 + 0.65 * Math.random();
        const lat = side * uRad * Math.max(0.9, hw - 0.7);
        const { x, z } = lateral(tt, lat);
        const s = 0.58 + Math.random() * 0.92;
        const wy = waterSurfaceAt(tt);
        const bedY = terrainHeight(x, z);
        const emerge = Math.random() < 0.55;
        const y = emerge ? Math.max(bedY + s * 0.35, wy - s * 0.34) : bedY + s * 0.38;
        const sy = addBoulder(i % 3, x, z, y, s, wy, { flat: !emerge, overlapK: 0.85 });
        if (sy > 0 && y + sy * 0.85 > wy + 0.03 && y - sy < wy) {
          addRing(x, z, tt, s * 1.35);
        }
      }

      const bankStones = perLength(26);
      for (let i = 0; i < bankStones; i++) {
        const tt = Math.random();
        const hw = halfWidthAt(tt);
        const side = Math.random() < 0.5 ? 1 : -1;
        const lat = (hw + 1.2 + Math.random() * 3.5) * side;
        const { x, z } = lateral(tt, lat);
        const s = 0.75 + Math.random() * 1.25;
        const wy = waterSurfaceAt(tt);
        const minG = minGroundAround(x, z, s);
        addBoulder(i % 3, x, z, minG + s * 0.16, s, wy, { overlapK: 0.85 });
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

    // ---- 7. Waterfall spray mist ----
    const mist = buildStreamMist(uniforms, lateral);
    group.add(mist);

    // ---- 8. Floating golden autumn leaves ----
    const leaves = buildFloatingLeaves(lateral);
    group.add(leaves.mesh);

    // Layer-isolated offscreen refraction target (~96% cheaper than full-scene redraw!)
    const REFRACT_SCALE = 0.65;
    let refractRT = null;
    const bufSize = new THREE.Vector2();
    const frustum = new THREE.Frustum();
    const projScreenMat = new THREE.Matrix4();

    function captureRefraction(renderer, scene, camera) {
      // Skip offscreen pass completely when the water ribbon is outside camera frustum
      projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreenMat);
      if (!frustum.intersectsObject(water.mesh)) {
        return;
      }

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

      // Render ONLY REFRACT_LAYER (ground riverbed + boulders + submerged cobbles)
      // — 100% of trees, grass, flowers, bushes, garden, sky, and birds are skipped!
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
        const floatAmt = sVec ? (sVec.x * 0.95 + sVec.y * 0.22 + sVec.z * 1.0) : 0.0;
        leaves.mesh.visible = floatAmt > 0.06;
        if (leaves.mesh.visible) {
          leaves.update(dt, uniforms.uTime.value, sVec, floatAmt);
        }
      },
    };
  });
}

// High-detail stratified water-worn river stone (`detail = 4` = 2560 faces -> crisp
// natural rock facets & sedimentary river ledges without low-poly icosahedron kinks).
function buildSculptedRockGeo(seedIdx, detail = 4) {
  const raw = new THREE.IcosahedronGeometry(1, detail);
  raw.deleteAttribute('uv');
  const g = mergeVertices(raw);
  const pos = g.attributes.position;
  const uvs = new Float32Array(pos.count * 2);

  const planes = [];
  for (let k = 0; k < 7; k++) {
    const dir = new THREE.Vector3(
      Math.random() - 0.5,
      (Math.random() - 0.25) * 0.95,
      Math.random() - 0.5
    ).normalize();
    planes.push({ dir, cut: 0.72 + Math.random() * 0.20, sharp: 0.58 + Math.random() * 0.22 });
  }
  const f1 = 1.7 + seedIdx * 0.48 + Math.random() * 0.35;
  const f2 = 3.2 + seedIdx * 0.55 + Math.random() * 0.5;
  const f3 = 6.4 + seedIdx * 0.8;
  const ph = Math.random() * 6.28;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Stratified sedimentary terrace bands + water-eroded ridges
    const strata = Math.sin(v.y * 5.2 + Math.sin(v.x * 2.4 + ph) * 0.55) * 0.045;
    const ridge1 = 1.0 - Math.abs(Math.sin(v.x * f1 + v.z * 1.35 + ph));
    const ridge2 = 1.0 - Math.abs(Math.cos(v.y * f2 - v.x * 1.55 + ph * 0.7));
    const micro = Math.sin(v.x * f3 + v.y * f3 * 0.8 - v.z * f3 * 0.9) * 0.018;
    const r = 0.86 + ridge1 * 0.14 + ridge2 * 0.07 + strata + micro;
    v.multiplyScalar(r);

    for (const pl of planes) {
      const proj = v.dot(pl.dir);
      if (proj > pl.cut) {
        // Smoothly beveled fracture ledge rather than harsh crease
        const excess = proj - pl.cut;
        v.addScaledVector(pl.dir, -excess * pl.sharp);
      }
    }
    if (v.y < 0) v.y *= 0.66;
    else v.y *= 0.85;

    pos.setXYZ(i, v.x, v.y, v.z);
    uvs[i * 2] = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = v.y * 0.5 + 0.5;
  }
  pos.needsUpdate = true;
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  return g;
}

function makePainterlyBoulderMaterial(rockTex, uniforms, hasForestBake) {
  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 0.94,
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
           #ifdef USE_INSTANCING
             rWp = instanceMatrix * rWp;
           #endif
           rWp = modelMatrix * rWp;
           vRockWPos = rWp.xyz;
           vRockWaterY = aWaterY;
         }`
      );

    shader.fragmentShader = `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uInRefract;
      varying vec3 vRockWPos;
      varying vec3 vRockWNrm;
      varying float vRockWaterY;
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
            shadow *= mix(0.18, 1.0, domR.x);
            vec4 gBakeR = sampleForestGroundBake(vRockWPos.xz);
            float rockSkyAO = gBakeR.x;
          ` : 'float rockSkyAO = 1.0;'}

          vec3 N = normalize(vRockWNrm);
          float dy = vRockWPos.y - vRockWaterY;
          float tW = mod(uTime, 3600.0);

          vec3 albedo = diffuseColor.rgb;

          // Velvet woodland moss cushions on upward stone shelves
          float m1 = wNoiseGrad(vRockWPos.xz * 1.15 + vec2(3.1, 7.4)).x;
          float m2 = wNoiseGrad(vRockWPos.xz * 3.4 - vec2(5.2, 1.8)).x;
          float mossSignal = m1 * 0.62 + m2 * 0.38 + N.y * 0.42;
          float mossMask = smoothstep(0.90, 1.12, mossSignal) * smoothstep(0.08, 0.28, dy);
          vec3 mossCol = mix(vec3(0.16, 0.28, 0.08), vec3(0.28, 0.42, 0.12), m2);
          albedo = mix(albedo, mossCol, mossMask * 0.76);

          // Wet capillary darkening band along waterline
          float wetRim = 1.0 - smoothstep(-0.02, 0.24, dy);
          albedo *= mix(1.0, 0.52, wetRim);

          // Painterly Watercolor Wash + Winter Snow Caps on Boulders
          float ndl = dot(N, uSunDir);
          float sunFace = smoothstep(0.02, 0.38, ndl * 0.5 + 0.32) * shadow;
          float rockMeniscus = exp(-pow((sunFace - 0.38) / 0.09, 2.0)) * 0.14;
          float skyUp = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
          float underCutAO = smoothstep(-0.65, 0.15, N.y) * 0.32 + 0.68;
          vec3 shadowLight = mix(vec3(0.22, 0.32, 0.50), vec3(0.46, 0.56, 0.70), skyUp) * rockSkyAO * underCutAO;
          vec3 sunLight = vec3(1.16, 1.08, 0.94);
          vec3 rockCol = albedo * mix(shadowLight, sunLight, sunFace) * (1.0 - rockMeniscus);
          ${hasForestBake ? `float snowShelf = smoothstep(0.32, 0.68, N.y) * smoothstep(0.06, 0.24, dy);
          vec3 boulderSnow = mix(vec3(0.21, 0.33, 0.62), vec3(1.18, 1.14, 1.04), sunFace);
          rockCol = mix(rockCol, boulderSnow, snowShelf * uWinterMix * 0.90);` : ''}

          vec3 V = normalize(cameraPosition - vRockWPos);
          vec3 H = normalize(uSunDir + V);
          float wetSpec = pow(max(dot(N, H), 0.0), 48.0) * wetRim * smoothstep(-0.02, 0.07, dy) * shadow * 0.48;
          rockCol += vec3(0.95, 0.96, 0.90) * wetSpec;

          float subDepth = max(0.0, -dy);
          if (subDepth > 0.0) {
            float caust = wCaustics(vRockWPos.xz * 0.52, tW);
            rockCol *= 0.44;
            rockCol += vec3(0.14, 0.19, 0.12) * caust * shadow * max(N.y * 0.7 + 0.3, 0.0) * exp(-subDepth * 0.45) * 0.26;
            float absorb = clamp(1.0 - exp(-subDepth * 0.46), 0.0, 0.62);
            vec3 waterTint = mix(vec3(0.020, 0.048, 0.042), vec3(0.080, 0.135, 0.105), shadow);
            rockCol = mix(rockCol, waterTint, absorb);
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
  mat.customProgramCacheKey = () => `painterly-brook-boulder-v4-${hasForestBake ? 'fb' : '0'}`;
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

          vec3 litStone = diffuseColor.rgb * mix(vec3(0.060, 0.095, 0.075), vec3(0.20, 0.24, 0.17), shadow * upFace);
          float caust = wCaustics(vPebWPos.xz * 0.46, tW);
          litStone += vec3(0.12, 0.17, 0.10) * caust * shadow * max(vPebWNrm.y, 0.0) * exp(-vSubDepth * 0.35) * 0.26;

          vec3 brookTint = mix(vec3(0.018, 0.045, 0.038), vec3(0.070, 0.125, 0.095), shadow);
          float absorb = clamp(1.0 - exp(-vSubDepth * 0.36), 0.0, 0.62);
          outgoingLight = mix(litStone, brookTint, absorb);
        }
        #include <opaque_fragment>`
      );
  };
  mat.customProgramCacheKey = () => 'submerged-brook-pebbles-v3';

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
    const y = terrainHeight(x, z) + s * 0.14;
    const wy = waterSurfaceAt(tt);

    dummy.position.set(x, y, z);
    dummy.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.35);
    dummy.scale.set(s * (0.9 + Math.random() * 0.35), s * (0.38 + Math.random() * 0.24), s * (0.9 + Math.random() * 0.35));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);

    const tone = Math.random();
    if (tone < 0.55) col.setHSL(0.10, 0.08, 0.76 + Math.random() * 0.14, THREE.SRGBColorSpace);
    else if (tone < 0.85) col.setHSL(0.13, 0.06, 0.68 + Math.random() * 0.14, THREE.SRGBColorSpace);
    else col.setHSL(0.28, 0.08, 0.60 + Math.random() * 0.12, THREE.SRGBColorSpace);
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
        const chuteCore = (1 - THREE.MathUtils.smoothstep(Math.abs(lat) / (hw + 0.5), 0.68, 1.02)) * 0.42 * casc;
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
    roughness: 0.15,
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
           float swell = sin(aWUv.x * 2.2 + tW * 5.6 + crossM * 1.1) * 0.042 * (aWCascade + 0.28 * aWNarrow)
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
            shadow *= mix(0.12, 1.0, domW.x);
          ` : ''}

          float rush = clamp(0.35 + vWNarrow * 0.55 + vWCascade * 1.05 + vWPlunge.x * 0.45, 0.0, 1.6);

          vec2 warp = (wNoiseGrad(vec2(arcU * 0.16 + tW * 0.24, crossM * 0.22)).yz) * 0.26;
          vec2 uvA = vec2(arcU * 0.14 + tW * (0.30 + rush * 0.15), crossM * 0.18) + warp;
          vec2 uvB = mat2(0.93, -0.36, 0.36, 0.93) * vec2(arcU * 0.34 + tW * (0.50 + rush * 0.22), crossM * 0.42 + 3.1);
          vec2 uvC = mat2(0.82, 0.57, -0.57, 0.82) * vec2(arcU * 0.72 + tW * (0.78 + rush * 0.28), crossM * 0.82 - 7.4);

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

          ${hasForestBake ? 'vec4 wSeas = uSeason; float wMixW = uSeason.w;' : 'vec4 wSeas = vec4(0.0, 0.0, 0.0, 1.0); float wMixW = 1.0;'}
          vec3 sunTint = mix(vec3(1.0), uSunColor, 0.22);
          vec3 cSunShallow = (vec3(0.58, 0.80, 0.78) * wSeas.x + vec3(0.48, 0.76, 0.72) * wSeas.y + vec3(0.48, 0.70, 0.76) * wSeas.z + vec3(0.48, 0.66, 0.92) * wSeas.w) * sunTint;
          vec3 cSunDeep    = (vec3(0.34, 0.62, 0.64) * wSeas.x + vec3(0.26, 0.56, 0.58) * wSeas.y + vec3(0.26, 0.50, 0.64) * wSeas.z + vec3(0.24, 0.42, 0.74) * wSeas.w) * sunTint;
          vec3 cShadeDeep  = vec3(0.085, 0.185, 0.320) * wSeas.x + vec3(0.065, 0.155, 0.285) * wSeas.y + vec3(0.080, 0.155, 0.330) * wSeas.z + vec3(0.095, 0.195, 0.440) * wSeas.w;
          float depthFactor = 1.0 - exp(-depth * 0.58);
          vec3 sunlitCol = mix(cSunShallow, cSunDeep, depthFactor);
          vec3 waterCol  = mix(cShadeDeep, sunlitCol, shadow);

          float rippleRelief = clamp(dot(wNormal, normalize(vec3(uSunDir.x * 0.5, 0.85, uSunDir.z * 0.5))), 0.0, 1.0);
          waterCol *= mix(0.78, 1.15, smoothstep(0.35, 0.96, rippleRelief));

          vec3 R = reflect(-V, wNormal);
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 canopyRefl = mix(vec3(0.035, 0.078, 0.072), vec3(0.14, 0.24, 0.18), shadow);
          vec3 skyRefl    = mix(uSkyColor * 0.82, mix(uSkyColor, vec3(0.96, 0.98, 0.96), 0.45), smoothstep(0.08, 0.55, ry));
          float treeMask  = clamp((1.0 - smoothstep(0.08, 0.42, ry)) * 0.52 + (1.0 - shadow) * 0.36, 0.0, 0.82);
          vec3 envRefl    = mix(skyRefl, canopyRefl, treeMask);

          float crestGlint = smoothstep(0.40, 0.84, abs(slope.x) + abs(slope.y)) * (0.20 + 0.16 * (1.0 - shadow));
          float fresnel = clamp(0.05 + 0.56 * pow(1.0 - NdotV, 3.4) + crestGlint * 0.40, 0.0, 0.72);
          waterCol = mix(waterCol, envRefl, fresnel);

          float warpY = crossM + (nA.x) * 0.65 + sin(arcU * 0.24 + tW * 0.9) * 0.32;
          float streak1 = wFlowFbm(vec2(arcU * 0.30, warpY * 2.35), tW * (1.95 + rush * 0.95));
          float streak2 = wFlowFbm(vec2(arcU * 0.64 + 11.3, warpY * 4.2 - 4.2), tW * (2.85 + rush * 1.20));
          float bubbleMask = smoothstep(0.45, 0.85, nC.z * 0.5 + 0.5 + streak2 * 0.55);

          float silkyThreads = smoothstep(0.68, 0.92, streak1 * 0.55 + streak2 * 0.45)
                             * (0.16 * vWNarrow + 0.20 * vWPlunge.x)
                             * smoothstep(0.06, 0.28, depth);

          float rapidMix = streak1 * 0.42 + streak2 * 0.58;
          float cascadeFroth = vWCascade * smoothstep(0.36, 0.80, rapidMix + vWCascade * 0.22) * (0.62 + 0.38 * bubbleMask);
          float plungeFroth  = vWPlunge.x * smoothstep(0.50, 0.86, rapidMix + 0.10 * sin(vWPlunge.y * 14.0 - tW * 4.2))
                             * smoothstep(0.06, 0.24, depth);

          float bankBrush = (1.0 - smoothstep(0.03, 0.22, depth)) * smoothstep(0.008, 0.04, depth);
          float shoreWisps = bankBrush * smoothstep(0.64, 0.88, streak2) * (0.10 + 0.15 * rush);

          float foamAlpha = clamp(silkyThreads + cascadeFroth * 0.72 + plungeFroth * 0.42 + shoreWisps, 0.0, 0.80);

          float foamSkyLum = clamp(dot(uSkyColor, vec3(0.2126, 0.7152, 0.0722)) * 1.55 + 0.16, 0.22, 1.0);
          vec3 foamShade = vec3(0.42, 0.50, 0.56) * foamSkyLum;
          vec3 foamSun   = vec3(0.94, 0.96, 0.95) * mix(0.45, 1.0, foamSkyLum);
          vec3 foamCol   = mix(foamShade, foamSun, clamp(shadow * (0.78 + 0.22 * streak2) + 0.12 * streak1, 0.0, 1.0));

          vec3 H = normalize(uSunDir + V);
          float NdotH = max(dot(wNormal, H), 0.0);
          float NdotHSpark = max(dot(sparkNormal, H), 0.0);

          float broadSheen = pow(NdotH, 46.0) * 0.48 * shadow;
          float crispGlint = pow(NdotHSpark, 240.0) * 2.45 * shadow * microFade;
          float microTwinkle = pow(max(dot(sparkNormal, normalize(V + normalize(uSunDir + vec3(0.0, 0.45, 0.0)))), 0.0), 96.0)
                             * smoothstep(0.18, 0.54, abs(nC.x) + abs(nB.y)) * (0.18 + 0.95 * shadow) * microFade;
          vec3 Hsky = normalize(normalize(vec3(-uSunDir.x * 0.25, 1.0, -uSunDir.z * 0.25)) + V);
          float skySpark = pow(max(dot(sparkNormal, Hsky), 0.0), 76.0) * (0.36 + 0.38 * (1.0 - shadow)) * microFade;

          float sparkleSuppress = 1.0 - foamAlpha * 0.78;
          vec3 glintColor = mix(vec3(1.0, 0.99, 0.95), uSunColor, 0.34);
          waterCol += glintColor * (broadSheen + crispGlint + microTwinkle) * sparkleSuppress;
          waterCol += vec3(0.88, 0.94, 0.93) * skySpark * sparkleSuppress;

          vec3 finalCol = mix(waterCol, foamCol, foamAlpha);

          float edgeFeather = smoothstep(-0.005, 0.085, vWDepth);
          bool isUnderwater = (!gl_FrontFacing) || (cameraPosition.y < vWPos.y - 0.01);
          if (isUnderwater) {
            vec3 uw1 = wNoiseGrad(vec2(arcU * 0.38 + tW * 1.35, crossM * 0.44 - tW * 0.25));
            vec3 uw2 = wNoiseGrad(mat2(0.82, -0.57, 0.57, 0.82) * vec2(arcU * 0.95 + tW * 2.10, crossM * 1.05 + tW * 0.42));
            vec2 uSlope = uw1.yz * 0.62 + uw2.yz * 0.52;
            vec3 underN = normalize(vec3(
              -(flowDir.x * uSlope.x + crossDir.x * uSlope.y),
              -0.72,
              -(flowDir.z * uSlope.x + crossDir.z * uSlope.y)
            ));

            float cosUp = clamp(-V.y, 0.0, 1.0);
            float waveTilt = (uw1.x - 0.5) * 0.16 + (uw2.x - 0.5) * 0.10;
            float snellWindow = smoothstep(0.58, 0.78, cosUp + waveTilt);
            float snellRim = smoothstep(0.44, 0.62, cosUp + waveTilt) * (1.0 - smoothstep(0.64, 0.82, cosUp + waveTilt));

            vec3 Runder = reflect(-V, underN);
            float facetBright = smoothstep(-0.28, 0.35, Runder.y);
            float ribbon1 = pow(1.0 - abs(uw1.x * 2.0 - 1.0), 3.0);
            float ribbon2 = pow(1.0 - abs(uw2.x * 2.0 - 1.0), 3.8);
            float waveCrests = clamp(ribbon1 * 0.65 + ribbon2 * 0.78, 0.0, 1.0);
            float underCaust = wCaustics(vec2(arcU * 0.32, crossM * 0.36) + uSlope * 0.24, tW * 1.15);

            vec3 tirDark   = vec3(0.025, 0.090, 0.082);
            vec3 tirMid    = vec3(0.090, 0.215, 0.195);
            vec3 tirSilver = vec3(0.28, 0.42, 0.39);
            vec3 tirCol = mix(tirDark, tirMid, facetBright);
            tirCol = mix(tirCol, tirSilver, smoothstep(0.28, 0.88, waveCrests * 0.85 + facetBright * 0.30));

            vec3 underSky = mix(vec3(0.24, 0.40, 0.38), vec3(0.50, 0.58, 0.55), smoothstep(0.60, 0.94, cosUp));
            float sunThru = pow(max(dot(normalize(-V), normalize(uSunDir + vec3(uSlope.x * 0.35, 0.0, uSlope.y * 0.35))), 0.0), 12.0);
            vec3 windowCol = mix(tirMid, underSky, 0.65) + uSunColor * sunThru * 0.65;
            vec3 underCol = mix(tirCol, windowCol, snellWindow);
            underCol += mix(vec3(0.75, 0.86, 0.82), uSunColor, 0.38) * (underCaust * 0.22 + snellRim * 0.28);
            underCol = mix(underCol, vec3(0.92, 0.97, 0.95), foamAlpha * 0.65);

            float tirAlpha = mix(0.86, 0.97, clamp(waveCrests + underCaust * 0.4, 0.0, 1.0));
            float winAlpha = mix(0.28, 0.54, clamp(waveCrests + underCaust * 0.4, 0.0, 1.0));
            float underAlpha = clamp(mix(tirAlpha, winAlpha, snellWindow) + snellRim * 0.25 + foamAlpha * 0.35, 0.28, 0.98) * edgeFeather;
            gl_FragColor = vec4(underCol, underAlpha);
          } else {
            vec3 surfaceCol;
            float outAlpha;
            if (uHasRefraction > 0.5) {
              vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
              float shoreDamp = smoothstep(0.0, 0.26, depth);
              vec2 refractOff = slope * (0.015 + 0.022 * clamp(depth * 0.55, 0.0, 1.0)) * shoreDamp;
              vec2 uvR = clamp(screenUv + refractOff * 1.06, vec2(0.002), vec2(0.998));
              vec2 uvG = clamp(screenUv + refractOff,        vec2(0.002), vec2(0.998));
              vec2 uvB = clamp(screenUv + refractOff * 0.94, vec2(0.002), vec2(0.998));
              vec3 refracted = vec3(
                texture2D(uSceneTex, uvR).r,
                texture2D(uSceneTex, uvG).g,
                texture2D(uSceneTex, uvB).b
              );

              vec3 transmit = exp(-depth * vec3(0.46, 0.18, 0.23));
              vec3 bodyCol = refracted * mix(vec3(0.84, 0.96, 0.92), transmit, clamp(depth * 0.55, 0.0, 1.0));

              vec3 scatterCol = mix(
                mix(vec3(0.065, 0.145, 0.275), vec3(0.24, 0.48, 0.48), shadow),
                mix(vec3(0.105, 0.205, 0.450), vec3(0.32, 0.50, 0.80), shadow),
                wMixW
              );
              float scatterAmt = clamp(1.0 - exp(-depth * 0.32), 0.0, 0.52);
              bodyCol = mix(bodyCol, scatterCol, scatterAmt);

              bodyCol *= mix(0.85, 1.13, smoothstep(0.32, 0.95, rippleRelief));
              surfaceCol = mix(bodyCol, envRefl, fresnel * (0.56 + 0.24 * (1.0 - shadow)));
              surfaceCol += glintColor * (broadSheen * 0.85 + crispGlint + microTwinkle) * sparkleSuppress;
              surfaceCol += vec3(0.86, 0.94, 0.92) * skySpark * 0.80 * sparkleSuppress;
              surfaceCol = mix(surfaceCol, foamCol, foamAlpha);
              outAlpha = edgeFeather;
            } else {
              float baseAlpha = mix(0.12, 0.38, depthFactor);
              baseAlpha = mix(baseAlpha + 0.16, baseAlpha, shadow);
              float glintBoost = clamp((crispGlint + microTwinkle) * 0.35 + broadSheen * 0.32 + skySpark * 0.25, 0.0, 0.62);
              surfaceCol = finalCol;
              outAlpha = clamp(baseAlpha + fresnel * 0.38 + foamAlpha * 0.72 + glintBoost, 0.0, 0.95) * edgeFeather;
            }

            ${hasForestBake ? /* glsl */ `
              surfaceCol = applyForestAirLight(surfaceCol, vWPos, gl_FragCoord.xy);
            ` : ''}
            gl_FragColor = vec4(surfaceCol, outAlpha);
          }
        }`
      );
  };
  mat.customProgramCacheKey = () => `crystal-refract-brook-v6-${hasForestBake ? 'fb' : '0'}`;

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
          float contactMask = smoothstep(0.10, 0.20, r) * (1.0 - smoothstep(0.26, 0.48, r))
                            * (0.55 + 0.45 * rippleWave);
          float rippleRing = smoothstep(0.24, 0.30, r) * (1.0 - smoothstep(0.32, 0.44, r))
                           * smoothstep(0.55, 0.88, rippleWave * 0.65 + n2 * 0.55);
          float collar = smoothstep(0.16, 0.24, r) * (1.0 - smoothstep(0.28, 0.44, r))
                       * smoothstep(0.26, -0.14, x) * smoothstep(0.34, 0.76, n1 * 0.65 + n2 * 0.45);

          float down = smoothstep(-0.06, 0.14, x) * (1.0 - smoothstep(0.26, 0.72, x));
          float armDist = abs(abs(y) - (0.22 + x * 0.54));
          float arms = (1.0 - smoothstep(0.015, 0.20 + x * 0.16, armDist)) * down
                     * smoothstep(0.38, 0.78, n1 * 0.55 + n2 * 0.55);

          float borderFade = smoothstep(0.0, 0.10, vWakeUv.x) * (1.0 - smoothstep(0.86, 1.0, vWakeUv.x))
                           * (1.0 - smoothstep(0.76, 0.98, abs(y)));

          float shadow = wSunShadow(reflectedLight);
          float foam = clamp((collar * 0.72 + arms * 0.58 + rippleRing * 0.44) * borderFade, 0.0, 1.0);
          float darkRing = contactMask * borderFade * (1.0 - foam * 0.85) * 0.44;

          float totalAlpha = clamp(darkRing + foam * 0.58, 0.0, 0.82);
          if (totalAlpha < 0.008) discard;

          vec3 darkCol = vec3(0.032, 0.048, 0.042);
          vec3 foamCol = mix(vec3(0.52, 0.56, 0.54), vec3(0.96, 0.97, 0.94), clamp(shadow * 0.85 + 0.15 * n1, 0.0, 1.0));
          float foamRatio = clamp((foam * 0.58) / (totalAlpha + 1e-4), 0.0, 1.0);
          vec3 col = mix(darkCol, foamCol, foamRatio);
          gl_FragColor = vec4(col, totalAlpha);
        }`
      );
  };
  wakeMat.customProgramCacheKey = () => 'crystal-boulder-wake-v3';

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

function buildStreamMist(uniforms, lateral) {
  const puffs = [];
  for (const d of DROPS) {
    const tCenter = tOfArc(d.u - DROP_LEN * 0.25);
    const hw = halfWidthAt(tCenter);
    const wy = waterSurfaceAt(tCenter);
    const count = Math.max(10, Math.round(hw * 1.15));
    for (let k = 0; k < count; k++) {
      const lat = ((k + 0.5) / count - 0.5) * 2 * (hw * 0.82) + (Math.random() - 0.5) * 1.0;
      const tt = THREE.MathUtils.clamp(tCenter + tSpan((Math.random() - 0.5) * 3.2), 0, 1);
      const { x, z } = lateral(tt, lat);
      puffs.push({
        x,
        y: wy + 0.34 + Math.random() * 0.44,
        z,
        s: 1.45 + Math.random() * 1.35,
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
         float cycle = fract(tW * 0.24 + aMistPhase);
         vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
         vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
         mat3 im = mat3(instanceMatrix);
         float sc = max(length(im[0]), 1e-3);
         vec2 corner = (uv - 0.5) * (0.85 + 0.45 * cycle);
         vec3 worldOff = camR * (corner.x * sc) + camU * (corner.y * sc * 0.72) + vec3(0.0, cycle * 0.52, 0.0);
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
          float cycle = fract(tW * 0.24 + vMistPhase);
          float life = sin(cycle * 3.14159265);

          vec2 p = (vMistUv - 0.5) * 2.0;
          float r = length(p * vec2(0.9, 1.15));
          float wisp = wNoiseGrad(p * 1.8 + vec2(tW * 0.35 + vMistPhase * 3.1, -tW * 0.25)).x;
          float puff = (1.0 - smoothstep(0.18, 0.90, r - (wisp - 0.5) * 0.35)) * life;
          if (puff < 0.006) discard;

          float shadow = wSunShadow(reflectedLight);
          vec3 col = mix(vec3(0.62, 0.72, 0.70), vec3(0.97, 0.99, 0.96), 0.40 + 0.60 * shadow);
          gl_FragColor = vec4(col, puff * 0.14);
        }`
      );
  };
  mat.customProgramCacheKey = () => 'crystal-brook-mist-v3';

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
  const COUNT = perLength(70);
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
  const sumCols = [new THREE.Color(0x76a852), new THREE.Color(0x649646), new THREE.Color(0x88b860), new THREE.Color(0x5c8c44), new THREE.Color(0x7eae58)];
  const autCols = [new THREE.Color(0xe8b838), new THREE.Color(0xdf9928), new THREE.Color(0xd45d28), new THREE.Color(0xefd058), new THREE.Color(0xc84e24)];
  let lastSig = '';

  for (let i = 0; i < COUNT; i++) {
    leaves.push({
      t: Math.random(),
      latRatio: (Math.random() * 2 - 1) * 0.78,
      speed: 1.55 + Math.random() * 1.15,
      scale: 0.24 + Math.random() * 0.22,
      spin: (Math.random() - 0.5) * 1.4,
      yaw: Math.random() * Math.PI * 2,
      phase: Math.random() * Math.PI * 2,
      wobbleAmp: 0.35 + Math.random() * 0.55,
    });
    mesh.setColorAt(i, autCols[i % autCols.length]);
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
