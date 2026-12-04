import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Woodland Dust Motes & Articulated 155-Feather Birds (`src/particles.js`)
// Rebuilt around Yuri Artiukh's Codevember 2026 Day 24 ("Nest"):
//   1. ~155 individual 3D feathers per bird (8 slotted outer primaries, 14
//      secondaries, and 50 stacked dark coverts per wing + 11 fanned tail
//      rectrices on a sculpted avian body & head).
//   2. GPU 3-bone articulated wing wave (hand trails wrist & arm; deep slow
//      downstroke, shallow tucked upstroke with primary-feather shaft twist to
//      open aerodynamic slots) alternating with long banking glides!
//   3. Golden backlit feather translucency: flight & tail vanes glow warm
//      golden-amber against the sun with dark feather barring, while stacked
//      coverts stay dark so the bird keeps its crisp woodland silhouette.
//   4. Sunlit dust motes brighten inside volumetric sun-shafts & dim in shade.
// ============================================================================

export function createParticles(scene, camera, forestBake = null) {
  // ---- 1. Sunlit Woodland Dust Motes (twinkling in canopy sun-shafts!) ----
  const N = 320;
  const pos = new Float32Array(N * 3);
  const seedPhase = new Float32Array(N);
  const vel = new Float32Array(N * 3);
  const box = { x: 42, y: 16, z: 42, cx: camera.position.x, cy: 5.5, cz: camera.position.z };

  for (let i = 0; i < N; i++) {
    pos[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
    pos[i * 3 + 1] = box.cy + Math.random() * box.y;
    pos[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
    vel[i * 3] = (Math.random() - 0.5) * 0.24;
    vel[i * 3 + 1] = (Math.random() - 0.5) * 0.12 + 0.03;
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.24;
    seedPhase[i] = Math.random() * Math.PI * 2;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aMotePhase', new THREE.BufferAttribute(seedPhase, 1));

  const dustUniforms = {
    uMoteTime: { value: 0 },
    uDotMap: { value: dotTexture() },
    ...(forestBake ? forestBake.uniforms : {}),
  };

  const dustMat = new THREE.ShaderMaterial({
    uniforms: dustUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aMotePhase;
      uniform float uMoteTime;
      varying float vTwinkle;
      varying float vSunLit;
      ${forestBake ? GLSL_FOREST_BAKE_PARS : ''}

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mvPosition = viewMatrix * wp;
        float dist = max(1.0, -mvPosition.z);

        // Motes twinkle as tinyfacets tumble in air; brighter inside sun shafts!
        vTwinkle = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uMoteTime * 2.4 + aMotePhase * 3.0), 2.0);
        ${forestBake ? /* glsl */ `
          vec3 domM = sampleForestDeepSun(wp.xyz);
          vSunLit = mix(0.08, 1.0, domM.x);
        ` : 'vSunLit = 0.75;'}

        float nearFade = smoothstep(1.5, 5.5, dist) * (1.0 - smoothstep(26.0, 42.0, dist));
        vTwinkle *= nearFade;

        gl_PointSize = clamp(92.0 / dist, 1.5, 9.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDotMap;
      varying float vTwinkle;
      varying float vSunLit;
      void main() {
        vec4 tex = texture2D(uDotMap, gl_PointCoord);
        float a = tex.a * vTwinkle * vSunLit * 0.42;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vec3(1.0, 0.92, 0.72) * a, a);
      }
    `,
  });

  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- 2. Articulated Feathered Woodland Birds (Owl / Hawk habit) ----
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

    // First bird glides prominently through the sunlit valley corridor ahead of the eye!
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

      if (Math.hypot(birds[0].userData.cx - camX, birds[0].userData.cz - camZ + 20) > BIRD_REHOME_DIST) {
        birds.forEach((b, idx) => {
          b.userData.cx = camX + (idx === 0 ? -4 : 0);
          b.userData.cz = camZ + (idx === 0 ? -28 : -14);
        });
      }

      const arr = dustGeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        arr[i * 3] += vel[i * 3] * dt + Math.sin(t * 0.45 + i) * 0.008;
        arr[i * 3 + 1] += vel[i * 3 + 1] * dt;
        arr[i * 3 + 2] += vel[i * 3 + 2] * dt + Math.cos(t * 0.38 + i) * 0.008;
        if (arr[i * 3 + 1] > box.cy + box.y) {
          arr[i * 3 + 1] = box.cy;
          arr[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
          arr[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
        }
        if (Math.abs(arr[i * 3] - box.cx) > box.x / 2) arr[i * 3] = box.cx + (Math.random() - 0.5) * box.x;
        if (Math.abs(arr[i * 3 + 2] - box.cz) > box.z / 2) arr[i * 3 + 2] = box.cz + (Math.random() - 0.5) * box.z;
      }
      dustGeo.attributes.position.needsUpdate = true;

      // Update bird flight weave + natural flap-glide cycle ("two stretches with long glides between")
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const u = b.userData;
        u.phase += u.speed * dt;

        // Smooth figure-8 / woven woodland valley path
        const px = u.cx + Math.cos(u.phase) * u.radiusX;
        const pz = u.cz + Math.sin(u.phase) * u.radiusZ + Math.sin(u.phase * 2.0) * 4.5;
        const vx = -Math.sin(u.phase) * u.radiusX * u.speed;
        const vz = (Math.cos(u.phase) * u.radiusZ + 2.0 * Math.cos(u.phase * 2.0) * 4.5) * u.speed;

        // Flap-glide envelope: 3.5 slow deep wingbeats (~3.2s), then ~4.0s outstretched glide!
        const cycle = (t + u.beatOffset) % 7.4;
        const flapEnv = cycle < 3.4
          ? Math.sin((cycle / 3.4) * Math.PI)
          : 0.04; // subtle micro-trim during glide
        const beatPhase = (t + u.beatOffset) * 5.2;

        // Slight altitude lift during active wingbeats, gentle sink during glide
        const py = u.height + Math.sin(u.phase * 2.0) * 1.1 + flapEnv * 0.22 * Math.sin(beatPhase);

        b.position.set(px, py, pz);
        const heading = Math.atan2(vx, vz);
        // Natural aerodynamic bank into turns
        const curvature = Math.sin(u.phase) * 0.24;
        b.rotation.set(0.03 - flapEnv * 0.04, heading, curvature);

        u.uniforms.uFlapPhase.value = beatPhase;
        u.uniforms.uFlapAmp.value = flapEnv;
      }
    },
  };
}

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const grad = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,248,214,1)');
  grad.addColorStop(0.35, 'rgba(255,240,190,0.55)');
  grad.addColorStop(1, 'rgba(255,240,190,0)');
  x.fillStyle = grad;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Builds one complete 155-feather woodland raptor/owl geometry (+Z forward, ±X wings):
//   aWing = vec4(spanSigned, vaneTranslucency, barCoord, slotTwistWeight)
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

  // 1. Streamlined avian torso & breast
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
        // Dark tawny-umber back, warm buff-cream speckled breast underneath
        const belly = THREE.MathUtils.clamp(-v.y * 4.2 + 0.45, 0, 1);
        c.setRGB(
          THREE.MathUtils.lerp(0.20, 0.58, belly),
          THREE.MathUtils.lerp(0.15, 0.48, belly),
          THREE.MathUtils.lerp(0.11, 0.36, belly)
        );
      },
      () => [0, 0, 0, 0]
    );
  }

  // 2. Rounded owl/hawk head + facial disc + hooked beak
  {
    const head = new THREE.SphereGeometry(0.145, 10, 8);
    head.scale(0.96, 0.88, 1.08);
    head.translate(0, 0.06, 0.46);
    tagPart(
      head,
      (v, c) => {
        const face = THREE.MathUtils.clamp((v.z - 0.48) * 5.0, 0, 1);
        c.setRGB(
          THREE.MathUtils.lerp(0.22, 0.46, face),
          THREE.MathUtils.lerp(0.16, 0.37, face),
          THREE.MathUtils.lerp(0.12, 0.27, face)
        );
      },
      () => [0, 0, 0, 0]
    );

    const beak = new THREE.ConeGeometry(0.036, 0.12, 5);
    beak.rotateX(Math.PI * 0.58);
    beak.translate(0, 0.02, 0.62);
    tagPart(beak, (_, c) => c.setRGB(0.18, 0.16, 0.14), () => [0, 0, 0, 0]);
  }

  // Helper to build one individual arched, tapered 3D feather vane (6 triangles)
  function buildFeatherVane(length, width, camber = 0.025) {
    const segs = 3;
    const pos = [];
    const idx = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs; // 0 = quill base -> 1 = feather tip
      const w = width * Math.sin(Math.PI * Math.pow(t, 0.62) * 0.92 + 0.08);
      const yArch = Math.sin(t * Math.PI) * camber;
      // Asymmetric leading/trailing vane widths (real flight feather aerodynamics!)
      pos.push(-w * 0.36, yArch, -t * length);
      pos.push(0, yArch + width * 0.05 * (1 - t), -t * length); // stiff central rachis shaft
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

  // 3. Fanned 11-Feather Tail (translucent golden-barred vanes beyond dark tail coverts!)
  const TAIL_COUNT = 11;
  for (let k = 0; k < TAIL_COUNT; k++) {
    const u = (k / (TAIL_COUNT - 1)) * 2 - 1; // -1 .. +1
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
          THREE.MathUtils.lerp(0.22, 0.44, distFromRoot),
          THREE.MathUtils.lerp(0.16, 0.33, distFromRoot),
          THREE.MathUtils.lerp(0.11, 0.22, distFromRoot)
        );
      },
      (v) => {
        const distFromRoot = THREE.MathUtils.clamp((-v.z - 0.36) / len, 0, 1);
        const trans = THREE.MathUtils.smoothstep(distFromRoot, 0.26, 0.92) * 0.88;
        return [0, trans, distFromRoot * 4.2, 0];
      }
    );
  }

  // 4. Left & Right Articulated Feathered Wings (~72 individual feathers per wing!)
  const HALF_SPAN = 1.28;
  for (const side of [-1, 1]) {
    // Curved leading-edge arm spar (`shoulder -> wrist -> hand`)
    const leadingEdgeZ = (sAbs) => {
      // Forward wrist sweep at s=0.42, graceful swept-back hand tip
      return 0.14 + Math.sin(sAbs * Math.PI * 0.82) * 0.14 - Math.pow(sAbs, 2.2) * 0.28;
    };

    // (a) 14 Secondary + 8 Slotted Primary Flight Feathers (`22` flight feathers/wing)
    const FLIGHT_COUNT = 22;
    for (let f = 0; f < FLIGHT_COUNT; f++) {
      const sAbs = 0.11 + (f / (FLIGHT_COUNT - 1)) * 0.87; // 0.11 -> 0.98
      const isPrimary = f >= 14;
      const primFrac = isPrimary ? (f - 14) / 7 : 0;

      const rootX = side * sAbs * HALF_SPAN * (isPrimary ? 0.78 : 1.0);
      const rootZ = leadingEdgeZ(sAbs) - 0.04;
      const rootY = 0.03 * Math.sin(sAbs * Math.PI) + f * 0.0006;

      // Broad rounded owl/hawk wing chord + slotted outward-splaying primaries
      const len = isPrimary
        ? (0.58 - Math.pow(primFrac - 0.28, 2) * 0.42)
        : (0.48 + 0.10 * Math.sin((f / 14) * Math.PI));
      const width = isPrimary ? 0.082 : 0.098;

      const vane = buildFeatherVane(len, width, 0.022);
      if (side < 0) vane.scale(-1, 1, 1);

      // Primaries fan outward from the hand toward the wingtip!
      const splayYaw = isPrimary
        ? -side * (0.28 + primFrac * 0.96)
        : -side * (0.03 + sAbs * 0.10);
      vane.rotateY(splayYaw);
      vane.rotateZ(-side * (0.02 + primFrac * 0.05));
      vane.translate(rootX, rootY, rootZ);

      if (side < 0) {
        // Flip triangle winding after negative X mirror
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
            THREE.MathUtils.lerp(0.24, 0.48, chordDist),
            THREE.MathUtils.lerp(0.17, 0.36, chordDist),
            THREE.MathUtils.lerp(0.12, 0.23, chordDist)
          );
        },
        (v) => {
          const sNorm = side * Math.min(1.05, Math.abs(v.x) / HALF_SPAN);
          const chordDist = THREE.MathUtils.clamp((leadingEdgeZ(Math.abs(sNorm)) - v.z) / 0.54, 0, 1);
          // Translucent golden vane beyond the dark coverts!
          const trans = THREE.MathUtils.smoothstep(chordDist, 0.28, 0.90) * 0.95;
          const slotTwist = isPrimary ? (0.35 + 0.65 * primFrac) * chordDist : 0.0;
          return [sNorm, trans, chordDist * 5.0 + f * 0.35, slotTwist];
        }
      );
    }

    // (b) 3 Tiers of Stacked Dark Wing Coverts (`50` shingle covert feathers/wing)
    //     Keep leading edge & inner arm opaque and dark against bright sky!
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
            const shade = 0.17 + r * 0.03 + (k % 3) * 0.015;
            c.setRGB(shade * 1.15, shade * 0.86, shade * 0.65);
          },
          (v) => {
            const sNorm = side * Math.min(1.0, Math.abs(v.x) / HALF_SPAN);
            return [sNorm, 0.0, 0.0, 0.0]; // Coverts stay stacked & dark (`trans = 0`)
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
    roughness: 0.85,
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
           // 3-bone articulated wing wave: hand trails wrist & shoulder!
           float wavePhase = uFlapPhase - sAbs * 1.35;
           // Asymmetric avian stroke: deep powerful downstroke, tucked shallow upstroke
           float stroke = sin(wavePhase) - 0.22 * cos(wavePhase * 2.0);
           float upStroke = max(0.0, cos(wavePhase)); // > 0 on upward recovery

           // Wing folds inward slightly on upstroke ("on the way up the hand draws back")
           float wristTuck = upStroke * uFlapAmp * smoothstep(0.32, 0.95, sAbs) * 0.16;
           transformed.x *= (1.0 - wristTuck);
           transformed.z -= wristTuck * 0.22;

           // Smooth curved 3-segment elevation arc + gentle glide dihedral
           float armLift = (stroke * 0.58 * uFlapAmp + 0.06 * (1.0 - uFlapAmp)) * pow(sAbs, 1.38);
           transformed.y += armLift;
           transformed.x *= (1.0 - abs(armLift) * 0.14);

           // Outer primaries twist on their shafts during upstroke to open slots!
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

          // Subtle owl/hawk dark barring across flight & tail vanes
          float bars = smoothstep(-0.35, 0.45, sin(barCoord * 8.5));
          float barShade = mix(1.0, 0.58 + 0.42 * bars, step(0.02, transAmt));

          vec3 N = normalize(gl_FrontFacing ? vBirdWNrm : -vBirdWNrm);
          vec3 V = normalize(cameraPosition - vBirdWPos);

          ${hasForestBake ? /* glsl */ `
            vec3 domB = sampleForestDeepSun(vBirdWPos);
            float sunVis = domB.x;
            float ndl = clamp(dot(N, uSunBakeDir) * 0.5 + 0.5, 0.0, 1.0);
            vec3 litCol = diffuseColor.rgb * barShade * mix(
              vec3(0.24, 0.30, 0.36),
              uAtmoSunColor * 1.15,
              ndl * sunVis
            );

            // Golden backlit feather transmission ("Against the sun its flight and tail
            // feathers let the light through, golden... dark bars showing as shadows")
            float backSun = pow(clamp(dot(V, -uSunBakeDir), 0.0, 1.0), 1.8);
            vec3 goldGlow = vec3(1.18, 0.80, 0.28) * transAmt * (0.35 + 0.65 * bars)
                          * (0.28 + 0.85 * backSun) * (0.25 + 0.75 * sunVis);
            litCol += goldGlow * 0.78;

            outgoingLight = applyForestAirLight(litCol, vBirdWPos, gl_FragCoord.xy);
          ` : /* glsl */ `
            outgoingLight = diffuseColor.rgb * barShade;
          `}
        }
        #include <opaque_fragment>`
      );
  };

  mat.customProgramCacheKey = () => `feathered-owl-v2-${hasForestBake ? 'fb' : '0'}-${idx === 0 ? 'h' : 'f'}`;
  return mat;
}
