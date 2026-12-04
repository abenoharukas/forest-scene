import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

export const ATMOSPHERES = {
  golden: {
    label: 'Golden Hour',
    skyTop: new THREE.Color('#3b7cb8'),
    skyMid: new THREE.Color('#9cc7dc'),
    skyBottom: new THREE.Color('#f4c57c'),
    sun: new THREE.Color('#ffd89c'),
    sunIntensity: 3.15,
    sunPos: new THREE.Vector3(60, 88, -120),
    ambSky: new THREE.Color('#9db7e0'),
    ambGround: new THREE.Color('#7a6e45'),
    hemiIntensity: 1.18,
    ambientIntensity: 0.26,
    exposure: 1.16,
    lanternGlow: 0.85,
  },
  morning: {
    label: 'Morning Mist',
    skyTop: new THREE.Color('#5a8fb8'),
    skyMid: new THREE.Color('#bdd8df'),
    skyBottom: new THREE.Color('#f0d8c4'),
    sun: new THREE.Color('#ffeed6'),
    sunIntensity: 2.65,
    sunPos: new THREE.Vector3(-82, 62, -112),
    ambSky: new THREE.Color('#b4cce0'),
    ambGround: new THREE.Color('#6c7c5e'),
    hemiIntensity: 1.28,
    ambientIntensity: 0.30,
    exposure: 1.14,
    lanternGlow: 0.45,
  },
  noon: {
    label: 'Sunlit Noon',
    skyTop: new THREE.Color('#2c6fb5'),
    skyMid: new THREE.Color('#82bce2'),
    skyBottom: new THREE.Color('#d2eaf2'),
    sun: new THREE.Color('#fff7e8'),
    sunIntensity: 3.3,
    sunPos: new THREE.Vector3(35, 158, -78),
    ambSky: new THREE.Color('#accbf0'),
    ambGround: new THREE.Color('#6f7e50'),
    hemiIntensity: 1.15,
    ambientIntensity: 0.28,
    exposure: 1.10,
    lanternGlow: 0.15,
  },
  twilight: {
    label: 'Twilight',
    skyTop: new THREE.Color('#16203f'),
    skyMid: new THREE.Color('#454a73'),
    skyBottom: new THREE.Color('#d48364'),
    sun: new THREE.Color('#ff996b'),
    sunIntensity: 1.45,
    sunPos: new THREE.Vector3(90, 30, -140),
    ambSky: new THREE.Color('#5c6e9e'),
    ambGround: new THREE.Color('#353746'),
    hemiIntensity: 1.05,
    ambientIntensity: 0.32,
    exposure: 1.12,
    lanternGlow: 3.4,
  },
};

const PALETTE = {
  skyTop: ATMOSPHERES.golden.skyTop.clone(),
  skyMid: ATMOSPHERES.golden.skyMid.clone(),
  skyBottom: ATMOSPHERES.golden.skyBottom.clone(),
  sun: ATMOSPHERES.golden.sun.clone(),
  ambSky: ATMOSPHERES.golden.ambSky.clone(),
  ambGround: ATMOSPHERES.golden.ambGround.clone(),
};

const SHADOW_EXTENT = 96;
const SHADOW_BACK_OFF = 250;

export function createWorld(scene, forestBake = null) {
  scene.background = PALETTE.skyBottom.clone();

  const sky = makeSkyDome(forestBake);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(PALETTE.ambSky, PALETTE.ambGround, ATMOSPHERES.golden.hemiIntensity);
  hemi.layers.enable(REFRACT_LAYER);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(new THREE.Color('#c8d2e8'), ATMOSPHERES.golden.ambientIntensity);
  ambient.layers.enable(REFRACT_LAYER);
  scene.add(ambient);

  const sunPos = ATMOSPHERES.golden.sunPos.clone();
  const sun = new THREE.DirectionalLight(PALETTE.sun, ATMOSPHERES.golden.sunIntensity);
  sun.layers.enable(REFRACT_LAYER);
  sun.castShadow = true;
  // Crisp 2048 shadow map (~9.3cm per texel) + tight normalBias eliminates floating/peter-panning
  sun.shadow.mapSize.set(2048, 2048);
  const s = SHADOW_EXTENT;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = SHADOW_BACK_OFF * 2;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);

  const sunDir = sunPos.clone().normalize();
  const targetPreset = { ...ATMOSPHERES.golden };
  let currentKey = 'golden';
  let currentLanternGlow = ATMOSPHERES.golden.lanternGlow;

  const aim = new THREE.Vector3();
  const fwd = new THREE.Vector3();

  function followSky(camera) {
    sky.position.set(camera.position.x, 0, camera.position.z);
  }

  function focusShadow(camera) {
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    aim.copy(camera.position).addScaledVector(fwd, SHADOW_EXTENT * 0.52);
    aim.y = 0;
    sun.target.position.copy(aim);
    sun.target.updateMatrixWorld();
    sun.position.copy(aim).addScaledVector(sunDir, SHADOW_BACK_OFF);
    sun.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix();
  }

  function setAtmosphere(key) {
    if (!ATMOSPHERES[key]) return;
    currentKey = key;
    Object.assign(targetPreset, ATMOSPHERES[key]);
  }

  function updateAtmosphere(dt, renderer) {
    const k = 1 - Math.exp(-dt * 2.8);
    PALETTE.skyTop.lerp(targetPreset.skyTop, k);
    PALETTE.skyMid.lerp(targetPreset.skyMid, k);
    PALETTE.skyBottom.lerp(targetPreset.skyBottom, k);
    PALETTE.sun.lerp(targetPreset.sun, k);
    PALETTE.ambSky.lerp(targetPreset.ambSky, k);
    PALETTE.ambGround.lerp(targetPreset.ambGround, k);

    scene.background.copy(PALETTE.skyBottom);
    sky.material.uniforms.top.value.copy(PALETTE.skyTop);
    sky.material.uniforms.mid.value.copy(PALETTE.skyMid);
    sky.material.uniforms.bottom.value.copy(PALETTE.skyBottom);
    sky.material.uniforms.uSkySunDir.value.copy(sunDir);
    sky.material.uniforms.uSkySunCol.value.copy(PALETTE.sun);

    sun.color.copy(PALETTE.sun);
    sun.intensity = THREE.MathUtils.lerp(sun.intensity, targetPreset.sunIntensity, k);
    sunPos.lerp(targetPreset.sunPos, k);
    sunDir.copy(sunPos).normalize();

    hemi.color.copy(PALETTE.ambSky);
    hemi.groundColor.copy(PALETTE.ambGround);
    hemi.intensity = THREE.MathUtils.lerp(hemi.intensity, targetPreset.hemiIntensity, k);
    ambient.intensity = THREE.MathUtils.lerp(ambient.intensity, targetPreset.ambientIntensity, k);
    if (renderer) {
      renderer.toneMappingExposure = THREE.MathUtils.lerp(renderer.toneMappingExposure, targetPreset.exposure, k);
    }
    currentLanternGlow = THREE.MathUtils.lerp(currentLanternGlow, targetPreset.lanternGlow, k);
  }

  return {
    sun,
    sunPos,
    sunDir,
    hemi,
    PALETTE,
    focusShadow,
    followSky,
    setAtmosphere,
    updateAtmosphere,
    getAtmosphereKey: () => currentKey,
    getLanternGlow: () => currentLanternGlow,
    SHADOW_EXTENT,
  };
}

const SKY_RADIUS = 1200;

function makeSkyDome(forestBake) {
  const geo = new THREE.SphereGeometry(SKY_RADIUS, 40, 20);
  const uniforms = {
    top: { value: PALETTE.skyTop },
    mid: { value: PALETTE.skyMid },
    bottom: { value: PALETTE.skyBottom },
    uSkySunDir: { value: ATMOSPHERES.golden.sunPos.clone().normalize() },
    uSkySunCol: { value: PALETTE.sun },
    ...(forestBake ? forestBake.uniforms : {}),
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      varying vec3 vSkyWPos;
      void main() {
        vSkyDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vSkyWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSkyDir;
      varying vec3 vSkyWPos;
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 bottom;
      uniform vec3 uSkySunDir;
      uniform vec3 uSkySunCol;
      ${forestBake ? GLSL_FOREST_BAKE_PARS : ''}

      void main() {
        vec3 dir = normalize(vSkyDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.22, h));
        c = mix(c, top, smoothstep(0.14, 0.58, h));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        // Warm solar Mie aureole + crisp solar disc glow
        float sunCos = max(dot(dir, normalize(uSkySunDir)), 0.0);
        c += uSkySunCol * pow(sunCos, 8.0) * 0.22;
        c += uSkySunCol * pow(sunCos, 64.0) * 0.48;
        c += vec3(1.0, 0.98, 0.92) * smoothstep(0.9985, 0.9997, sunCos) * 1.35;

        ${forestBake ? /* glsl */ `
          // March volumetric sun-shafts across open sky channels between crowns!
          if (dir.y < 0.62 && dir.y > -0.12) {
            vec3 airEnd = cameraPosition + dir * 135.0;
            vec3 marched = applyForestAirLight(c, airEnd, gl_FragCoord.xy);
            float shaftBlend = 1.0 - smoothstep(0.32, 0.62, dir.y);
            c = mix(c, marched, shaftBlend * 0.72);
          }
        ` : ''}

        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
