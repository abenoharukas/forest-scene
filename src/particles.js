import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Four-Season Gouache Particle Field & 155-Feather Woodland Birds
// (`src/particles.js`)
//   - Spring (`uSeason.x`): Fluttering blush-pink & ivory Sakura cherry petals!
//   - Summer (`uSeason.y`): Sunlit golden pollen / dapple motes in air shafts!
//   - Autumn (`uSeason.z`): Swirling gamboge-gold & vermilion-sienna leaves!
//   - Winter (`uSeason.w`): Crisp white opaque gouache snow specks (`@madebywild`)!
// ============================================================================

export function createParticles(scene, camera, forestBake = null) {
  const N = 1250;
  const pos = new Float32Array(N * 3);
  const seedPhase = new Float32Array(N);
  const speckScale = new Float32Array(N);
  const vel = new Float32Array(N * 3);
  const box = { x: 54, y: 22, z: 54, cx: camera.position.x, cy: 3.5, cz: camera.position.z };

  for (let i = 0; i < N; i++) {
    pos[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
    pos[i * 3 + 1] = box.cy + Math.random() * box.y;
    pos[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
    vel[i * 3] = (Math.random() - 0.5) * 0.30;
    vel[i * 3 + 1] = (Math.random() - 0.5) * 0.12 + 0.04;
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.30;
    seedPhase[i] = Math.random() * Math.PI * 2;
    speckScale[i] = 0.48 + Math.pow(Math.random(), 2.1) * 1.45;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aMotePhase', new THREE.BufferAttribute(seedPhase, 1));
  dustGeo.setAttribute('aSpeckScale', new THREE.BufferAttribute(speckScale, 1));

  const dustUniforms = {
    uMoteTime: { value: 0 },
    uDotMap: { value: gouacheSpeckTexture() },
    ...(forestBake ? forestBake.uniforms : {}),
  };

  const dustMat = new THREE.ShaderMaterial({
    uniforms: dustUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aMotePhase;
      attribute float aSpeckScale;
      uniform float uMoteTime;
      varying float vTwinkle;
      varying float vSunLit;
      varying float vPhase;
      varying vec4 vSeason;
      ${forestBake ? GLSL_FOREST_BAKE_PARS : ''}

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mvPosition = viewMatrix * wp;
        float dist = max(1.0, -mvPosition.z);

        ${forestBake ? 'vec4 sW = uSeason;' : 'vec4 sW = vec4(0.0, 0.0, 0.0, 1.0);'}
        vSeason = sW;
        vPhase = aMotePhase;

        float shimmer = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(uMoteTime * 2.1 + aMotePhase * 3.0), 1.6);
        float solidFade = 0.86 + 0.14 * sin(uMoteTime * 1.8 + aMotePhase * 2.0);
        vTwinkle = mix(shimmer, solidFade, clamp(sW.x + sW.z + sW.w, 0.0, 1.0));

        ${forestBake ? /* glsl */ `
          vec3 domM = sampleForestDeepSun(wp.xyz);
          vSunLit = mix(0.20, 1.0, domM.x);
        ` : 'vSunLit = 0.85;'}

        float maxRange = 42.0 * sW.y + 54.0 * (sW.x + sW.z) + 56.0 * sW.w;
        float nearFade = smoothstep(1.2, 4.2, dist) * (1.0 - smoothstep(maxRange * 0.68, maxRange, dist));
        vTwinkle *= nearFade;

        float basePx = (142.0 * sW.x + 76.0 * sW.y + 154.0 * sW.z + 128.0 * sW.w) * aSpeckScale;
        float maxPx = 13.0 * sW.x + 7.5 * sW.y + 14.0 * sW.z + 12.5 * sW.w;
        gl_PointSize = clamp(basePx / dist, 1.8, maxPx);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDotMap;
      uniform float uMoteTime;
      varying float vTwinkle;
      varying float vSunLit;
      varying float vPhase;
      varying vec4 vSeason;

      void main() {
        vec4 tex = texture2D(uDotMap, gl_PointCoord);

        // Tumbling petal / leaf silhouette for Spring Sakura & Autumn Leaves
        vec2 p = (gl_PointCoord - 0.5) * 2.0;
        float ang = uMoteTime * 1.5 + vPhase * 2.3;
        float ca = cos(ang), sa = sin(ang);
        vec2 pr = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
        float tilt = 0.55 + 0.45 * abs(sin(uMoteTime * 2.2 + vPhase));
        float ovalR = length(vec2(pr.x, pr.y / max(0.32, tilt)) * vec2(0.95, 1.38));
        float petalMask = 1.0 - smoothstep(0.52, 0.92, ovalR);

        float sprAlpha = petalMask * vTwinkle * 0.88 * (0.65 + 0.35 * vSunLit);
        float sumAlpha = tex.a * vTwinkle * vSunLit * 0.46;
        float autAlpha = petalMask * vTwinkle * 0.90 * (0.60 + 0.40 * vSunLit);
        float winAlpha = smoothstep(0.18, 0.62, tex.a) * vTwinkle * 0.94;

        float a = sprAlpha * vSeason.x + sumAlpha * vSeason.y + autAlpha * vSeason.z + winAlpha * vSeason.w;
        if (a < 0.008) discard;

        float toneVar = 0.5 + 0.5 * sin(vPhase * 5.1);
        // ACES-calibrated luminous gouache pigments
        vec3 sprCol = mix(vec3(1.24, 0.86, 0.92), vec3(1.14, 0.56, 0.70), toneVar);
        vec3 sumCol = vec3(1.16, 1.04, 0.72);
        vec3 autCol = mix(vec3(1.18, 0.70, 0.14), vec3(0.98, 0.25, 0.10), toneVar);
        vec3 winCol = vec3(1.24, 1.22, 1.16);

        vec3 col = sprCol * vSeason.x + sumCol * vSeason.y + autCol * vSeason.z + winCol * vSeason.w;
        gl_FragColor = vec4(col, a);
      }
    `,
  });

  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 6;
  scene.add(dust);

  // ---- 2. Articulated 155-Feather Woodland / Snowy Owls ----
  const sharedBirdGeo = buildFeatheredBirdGeo();
  const birds = [];
  const BIRD_COUNT = 5;

  for (let i = 0; i < BIRD_COUNT; i++) {
    const birdUniforms = {
      uFlapPhase: { value: 0 },
      uFlapAmp: { value: 1.0 },
      ...(forestBake ? forestBake.uniforms : {}),
    };
    const mat = createFeatheredBirdMaterial(birdUniforms, !!forestBake, i);
    const mesh = new THREE.Mesh(sharedBirdGeo, mat);
    mesh.castShadow = true;
    mesh.scale.setScalar(0.92 + (i % 3) * 0.14);

    const isHero = i === 0;
    Object.assign(mesh.userData, {
      uniforms: birdUniforms,
      radiusX: isHero ? 20 : 24 + Math.random() * 18,
      radiusZ: isHero ? 30 : 22 + Math.random() * 18,
      speed: isHero ? 0.21 : 0.16 + Math.random() * 0.09,
      phase: isHero ? 1.15 : (i / BIRD_COUNT) * Math.PI * 2,
      height: isHero ? 13.8 : 15.5 + Math.random() * 6.5,
      cx: camera.position.x + (isHero ? -4 : 0),
      cz: camera.position.z + (isHero ? -28 : -14),
      beatOffset: i * 2.1,
    });
    scene.add(mesh);
    birds.push(mesh);
  }

  const BIRD_REHOME_DIST = 64;

  return {
    update(dt, t) {
      dustUniforms.uMoteTime.value = t;
      const camX = camera.position.x;
      const camZ = camera.position.z;
      box.cx = camX;
      box.cz = camZ;
      box.cy = Math.max(1.5, camera.position.y - 9.0);

      if (Math.hypot(birds[0].userData.cx - camX, birds[0].userData.cz - camZ + 20) > BIRD_REHOME_DIST) {
        birds.forEach((b, idx) => {
          b.userData.cx = camX + (idx === 0 ? -4 : 0);
          b.userData.cz = camZ + (idx === 0 ? -28 : -14);
        });
      }

      const sW = forestBake ? forestBake.uniforms.uSeason.value : { x: 0, y: 0, z: 0, w: 1 };
      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const sc = speckScale[i];
        const vySpr = -0.82 - sc * 0.35;
        const vySum = vel[i * 3 + 1];
        const vyAut = -1.25 - sc * 0.52;
        const vyWin = -1.85 - sc * 0.85;
        const vy = vySpr * sW.x + vySum * sW.y + vyAut * sW.z + vyWin * sW.w;

        const windX = 0.55 * sW.x + 0.0 * sW.y + 0.92 * sW.z + 0.42 * sW.w;
        const swirl = 0.026 * sW.x + 0.008 * sW.y + 0.032 * sW.z + 0.022 * sW.w;

        arr[i * 3] += (vel[i * 3] + windX) * dt + Math.sin(t * 1.1 + i) * swirl;
        arr[i * 3 + 1] += vy * dt;
        arr[i * 3 + 2] += vel[i * 3 + 2] * dt + Math.cos(t * 0.9 + i) * swirl;

        if (arr[i * 3 + 1] > box.cy + box.y) {
          arr[i * 3 + 1] = box.cy;
          arr[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
          arr[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
        } else if (arr[i * 3 + 1] < box.cy - 1.5) {
          arr[i * 3 + 1] = box.cy + box.y;
          arr[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
          arr[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
        }
        if (Math.abs(arr[i * 3] - box.cx) > box.x / 2) arr[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
        if (Math.abs(arr[i * 3 + 2] - box.cz) > box.z / 2) arr[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
      }
      dustGeo.attributes.position.needsUpdate = true;

      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const u = b.userData;
        u.phase += u.speed * dt;

        const px = u.cx + Math.cos(u.phase) * u.radiusX;
        const pz = u.cz + Math.sin(u.phase) * u.radiusZ + Math.sin(u.phase * 2.0) * 4.5;
        const vx = -Math.sin(u.phase) * u.radiusX * u.speed;
        const vz = (Math.cos(u.phase) * u.radiusZ + 2.0 * Math.cos(u.phase * 2.0) * 4.5) * u.speed;

        const cycle = (t + u.beatOffset) % 7.4;
        const flapEnv = cycle < 3.4 ? Math.sin((cycle / 3.4) * Math.PI) : 0.04;
        const beatPhase = (t + u.beatOffset) * 5.2;
        const py = u.height + Math.sin(u.phase * 2.0) * 1.1 + flapEnv * 0.22 * Math.sin(beatPhase);

        b.position.set(px, py, pz);
        const heading = Math.atan2(vx, vz);
        const curvature = Math.sin(u.phase) * 0.24;
        b.rotation.set(0.03 - flapEnv * 0.04, heading, curvature);

        u.uniforms.uFlapPhase.value = beatPhase;
        u.uniforms.uFlapAmp.value = flapEnv;
      }
    },
  };
}

function gouacheSpeckTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function buildFeatheredBirdGeo() {
  const parts = [];

  const tagPart = (geo, colFn, wingFn) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const wing = new Float32Array(pos.count * 4);
    const v = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      colFn(v, c);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
      const w = wingFn(v);
      wing[i * 4] = w[0];
      wing[i * 4 + 1] = w[1];
      wing[i * 4 + 2] = w[2];
      wing[i * 4 + 3] = w[3];
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setAttribute('aWing', new THREE.Float32BufferAttribute(wing, 4));
    g.computeVertexNormals();
    parts.push(g);
  };

  {
    const torso = new THREE.SphereGeometry(0.20, 12, 10);
    const p = torso.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const taper = z < 0 ? 1 + z * 1.45 : 1 - z * 0.55;
      p.setXYZ(i, x * 0.92 * Math.max(0.28, taper), y * 0.78 * Math.max(0.32, taper), z * 2.35);
    }
    tagPart(
      torso,
      (v, c) => {
        const belly = THREE.MathUtils.clamp(-v.y * 4.2 + 0.45, 0, 1);
        c.setRGB(
          THREE.MathUtils.lerp(0.24, 0.62, belly),
          THREE.MathUtils.lerp(0.19, 0.54, belly),
          THREE.MathUtils.lerp(0.15, 0.42, belly)
        );
      },
      () => [0, 0, 0, 0]
    );
  }

  {
    const head = new THREE.SphereGeometry(0.145, 10, 8);
    head.scale(0.96, 0.88, 1.08);
    head.translate(0, 0.06, 0.46);
    tagPart(
      head,
      (v, c) => {
        const face = THREE.MathUtils.clamp((v.z - 0.48) * 5.0, 0, 1);
        c.setRGB(
          THREE.MathUtils.lerp(0.26, 0.50, face),
          THREE.MathUtils.lerp(0.20, 0.42, face),
          THREE.MathUtils.lerp(0.16, 0.32, face)
        );
      },
      () => [0, 0, 0, 0]
    );

    const beak = new THREE.ConeGeometry(0.036, 0.12, 5);
    beak.rotateX(Math.PI * 0.58);
    beak.translate(0, 0.02, 0.62);
    tagPart(beak, (_, c) => c.setRGB(0.22, 0.20, 0.18), () => [0, 0, 0, 0]);
  }

  function buildFeatherVane(length, width, camber = 0.025) {
    const segs = 3;
    const pos = [];
    const idx = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = width * Math.sin(Math.PI * Math.pow(t, 0.62) * 0.92 + 0.08);
      const yArch = Math.sin(t * Math.PI) * camber;
      pos.push(-w * 0.36, yArch, -t * length);
      pos.push(0, yArch + width * 0.05 * (1 - t), -t * length);
      pos.push(w * 0.64, yArch, -t * length);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = s * 3, r1 = (s + 1) * 3;
      idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      idx.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }

  const TAIL_COUNT = 11;
  for (let k = 0; k < TAIL_COUNT; k++) {
    const u = (k / (TAIL_COUNT - 1)) * 2 - 1;
    const len = 0.56 * (1 - 0.16 * u * u);
    const vane = buildFeatherVane(len, 0.095, 0.015);
    vane.rotateY(u * 0.38);
    vane.rotateX(-0.04);
    vane.translate(u * 0.06, 0.01 + Math.abs(u) * 0.004, -0.36);

    tagPart(
      vane,
      (v, c) => {
        const distFromRoot = THREE.MathUtils.clamp((-v.z - 0.36) / len, 0, 1);
        c.setRGB(
          THREE.MathUtils.lerp(0.26, 0.48, distFromRoot),
          THREE.MathUtils.lerp(0.20, 0.37, distFromRoot),
          THREE.MathUtils.lerp(0.15, 0.26, distFromRoot)
        );
      },
      (v) => {
        const distFromRoot = THREE.MathUtils.clamp((-v.z - 0.36) / len, 0, 1);
        const trans = THREE.MathUtils.smoothstep(distFromRoot, 0.26, 0.92) * 0.88;
        return [0, trans, distFromRoot * 4.2, 0];
      }
    );
  }

  const HALF_SPAN = 1.28;
  for (const side of [-1, 1]) {
    const leadingEdgeZ = (sAbs) => 0.14 + Math.sin(sAbs * Math.PI * 0.82) * 0.14 - Math.pow(sAbs, 2.2) * 0.28;

    const FLIGHT_COUNT = 22;
    for (let f = 0; f < FLIGHT_COUNT; f++) {
      const sAbs = 0.11 + (f / (FLIGHT_COUNT - 1)) * 0.87;
      const isPrimary = f >= 14;
      const primFrac = isPrimary ? (f - 14) / 7 : 0;

      const rootX = side * sAbs * HALF_SPAN * (isPrimary ? 0.78 : 1.0);
      const rootZ = leadingEdgeZ(sAbs) - 0.04;
      const rootY = 0.03 * Math.sin(sAbs * Math.PI) + f * 0.0006;

      const len = isPrimary
        ? (0.58 - Math.pow(primFrac - 0.28, 2) * 0.42)
        : (0.48 + 0.10 * Math.sin((f / 14) * Math.PI));
      const width = isPrimary ? 0.082 : 0.098;

      const vane = buildFeatherVane(len, width, 0.022);
      if (side < 0) vane.scale(-1, 1, 1);

      const splayYaw = isPrimary
        ? -side * (0.28 + primFrac * 0.96)
        : -side * (0.03 + sAbs * 0.10);
      vane.rotateY(splayYaw);
      vane.rotateZ(-side * (0.02 + primFrac * 0.05));
      vane.translate(rootX, rootY, rootZ);

      if (side < 0) {
        const idx = vane.index.array;
        for (let t = 0; t < idx.length; t += 3) {
          const tmp = idx[t + 1];
          idx[t + 1] = idx[t + 2];
          idx[t + 2] = tmp;
        }
      }

      tagPart(
        vane,
        (v, c) => {
          const spanNorm = Math.min(1, Math.abs(v.x) / HALF_SPAN);
          const chordDist = THREE.MathUtils.clamp((leadingEdgeZ(spanNorm) - v.z) / 0.56, 0, 1);
          c.setRGB(
            THREE.MathUtils.lerp(0.28, 0.52, chordDist),
            THREE.MathUtils.lerp(0.21, 0.40, chordDist),
            THREE.MathUtils.lerp(0.16, 0.28, chordDist)
          );
        },
        (v) => {
          const sNorm = side * Math.min(1.05, Math.abs(v.x) / HALF_SPAN);
          const chordDist = THREE.MathUtils.clamp((leadingEdgeZ(Math.abs(sNorm)) - v.z) / 0.54, 0, 1);
          const trans = THREE.MathUtils.smoothstep(chordDist, 0.28, 0.90) * 0.95;
          const slotTwist = isPrimary ? (0.35 + 0.65 * primFrac) * chordDist : 0.0;
          return [sNorm, trans, chordDist * 5.0 + f * 0.35, slotTwist];
        }
      );
    }

    const COVERT_ROWS = [
      { count: 18, len: 0.24, w: 0.088, zOff: 0.01, yOff: 0.018 },
      { count: 17, len: 0.17, w: 0.082, zOff: 0.04, yOff: 0.026 },
      { count: 15, len: 0.12, w: 0.076, zOff: 0.06, yOff: 0.032 },
    ];
    for (let r = 0; r < COVERT_ROWS.length; r++) {
      const row = COVERT_ROWS[r];
      for (let k = 0; k < row.count; k++) {
        const sAbs = 0.08 + (k / (row.count - 1)) * 0.72;
        const rx = side * sAbs * HALF_SPAN;
        const rz = leadingEdgeZ(sAbs) + row.zOff;
        const ry = 0.03 * Math.sin(sAbs * Math.PI) + row.yOff;

        const cov = buildFeatherVane(row.len, row.w, 0.018);
        if (side < 0) cov.scale(-1, 1, 1);
        cov.rotateY(-side * sAbs * 0.22);
        cov.translate(rx, ry, rz);

        if (side < 0) {
          const idx = cov.index.array;
          for (let t = 0; t < idx.length; t += 3) {
            const tmp = idx[t + 1];
            idx[t + 1] = idx[t + 2];
            idx[t + 2] = tmp;
          }
        }

        tagPart(
          cov,
          (_, c) => {
            const shade = 0.20 + r * 0.03 + (k % 3) * 0.015;
            c.setRGB(shade * 1.15, shade * 0.90, shade * 0.70);
          },
          (v) => {
            const sNorm = side * Math.min(1.0, Math.abs(v.x) / HALF_SPAN);
            return [sNorm, 0.0, 0.0, 0.0];
          }
        );
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  merged.computeBoundingSphere();
  if (merged.boundingSphere) merged.boundingSphere.radius = 2.2;
  return merged;
}

function createFeatheredBirdMaterial(birdUniforms, hasForestBake, idx) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  mat.userData.skipToon = true;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, birdUniforms);

    shader.vertexShader = `
      attribute vec4 aWing;
      uniform float uFlapPhase;
      uniform float uFlapAmp;
      varying vec3 vBirdWPos;
      varying vec3 vBirdWNrm;
      varying vec3 vFeatherData;
    ` + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       {
         float sSigned = aWing.x;
         float sAbs = abs(sSigned);
         vFeatherData = aWing.yzw;

         if (sAbs > 0.01) {
           float wavePhase = uFlapPhase - sAbs * 1.35;
           float stroke = sin(wavePhase) - 0.22 * cos(wavePhase * 2.0);
           float upStroke = max(0.0, cos(wavePhase));

           float wristTuck = upStroke * uFlapAmp * smoothstep(0.32, 0.95, sAbs) * 0.16;
           transformed.x *= (1.0 - wristTuck);
           transformed.z -= wristTuck * 0.22;

           float armLift = (stroke * 0.58 * uFlapAmp + 0.06 * (1.0 - uFlapAmp)) * pow(sAbs, 1.38);
           transformed.y += armLift;
           transformed.x *= (1.0 - abs(armLift) * 0.14);

           float slotTwist = aWing.w * upStroke * uFlapAmp * 0.42;
           transformed.y -= slotTwist * 0.14;
         }

         vBirdWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         vBirdWNrm = normalize(mat3(modelMatrix) * objectNormal);
       }`
    );

    shader.fragmentShader = `
      varying vec3 vBirdWPos;
      varying vec3 vBirdWNrm;
      varying vec3 vFeatherData;
    ` + shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         ${hasForestBake ? GLSL_FOREST_BAKE_PARS : ''}`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float transAmt = vFeatherData.x;
          float barCoord = vFeatherData.y;
          float bars = smoothstep(-0.35, 0.45, sin(barCoord * 8.5));
          float barShade = mix(1.0, 0.62 + 0.38 * bars, step(0.02, transAmt));

          vec3 N = normalize(gl_FrontFacing ? vBirdWNrm : -vBirdWNrm);
          vec3 V = normalize(cameraPosition - vBirdWPos);

          ${hasForestBake ? /* glsl */ `
            vec3 domB = sampleForestDeepSun(vBirdWPos);
            float sunVis = domB.x;
            float ndl = clamp(dot(N, uSunBakeDir) * 0.5 + 0.5, 0.0, 1.0);

            vec3 basePlumage = mix(
              diffuseColor.rgb * barShade,
              mix(vec3(0.28, 0.40, 0.65), vec3(0.96, 0.96, 0.94), 0.55 + 0.45 * bars),
              uSeason.w
            );

            vec3 litCol = basePlumage * mix(
              vec3(0.32, 0.40, 0.54),
              uAtmoSunColor * 1.18,
              ndl * sunVis
            );

            float backSun = pow(clamp(dot(V, -uSunBakeDir), 0.0, 1.0), 1.8);
            vec3 goldGlow = mix(vec3(1.15, 0.82, 0.34), vec3(0.75, 0.86, 1.05), uSeason.w)
                          * transAmt * (0.35 + 0.65 * bars)
                          * (0.28 + 0.80 * backSun) * (0.25 + 0.75 * sunVis);
            litCol += goldGlow * 0.72;

            outgoingLight = applyForestAirLight(litCol, vBirdWPos, gl_FragCoord.xy);
          ` : /* glsl */ `
            outgoingLight = diffuseColor.rgb * barShade;
          `}
        }
        #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => `wc-feathered-owl-v4-${hasForestBake ? 'fb' : '0'}-${idx === 0 ? 'h' : 'f'}`;
  return mat;
}
