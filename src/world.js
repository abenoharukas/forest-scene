import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Watercolor-on-Paper Sky Washes & Atmosphere Presets (`src/world.js`)
// Includes luminous cotton-paper washes for Golden / Morning / Noon / Twilight
// PLUS `winter` reproducing `@madebywild`'s snowy cold-press canvas (#efede5)!
// ============================================================================

export const ATMOSPHERES = {
  golden: {
    label: 'Golden Wash',
    skyTop: new THREE.Color('#6f9ec4'),
    skyMid: new THREE.Color('#c4dce3'),
    skyBottom: new THREE.Color('#f4e2c6'),
    sun: new THREE.Color('#ffe2b0'),
    sunIntensity: 3.05,
    sunPos: new THREE.Vector3(68, 84, -110),
    ambSky: new THREE.Color('#b6cce6'),
    ambGround: new THREE.Color('#9a8f6c'),
    hemiIntensity: 1.24,
    ambientIntensity: 0.30,
    exposure: 1.12,
    lanternGlow: 0.85,
  },
  morning: {
    label: 'Morning Wash',
    skyTop: new THREE.Color('#86aec8'),
    skyMid: new THREE.Color('#d2e3e6'),
    skyBottom: new THREE.Color('#f3e8dc'),
    sun: new THREE.Color('#fff1dc'),
    sunIntensity: 2.75,
    sunPos: new THREE.Vector3(-82, 66, -108),
    ambSky: new THREE.Color('#c6d8e8'),
    ambGround: new THREE.Color('#8e9c80'),
    hemiIntensity: 1.30,
    ambientIntensity: 0.32,
    exposure: 1.10,
    lanternGlow: 0.45,
  },
  noon: {
    label: 'Clear Glaze',
    skyTop: new THREE.Color('#5d94c6'),
    skyMid: new THREE.Color('#b4d6ea'),
    skyBottom: new THREE.Color('#eaeee6'),
    sun: new THREE.Color('#fff9ee'),
    sunIntensity: 3.15,
    sunPos: new THREE.Vector3(42, 148, -76),
    ambSky: new THREE.Color('#bed6f0'),
    ambGround: new THREE.Color('#8c9874'),
    hemiIntensity: 1.20,
    ambientIntensity: 0.30,
    exposure: 1.08,
    lanternGlow: 0.15,
  },
  twilight: {
    label: 'Indigo Dusk',
    skyTop: new THREE.Color('#273963'),
    skyMid: new THREE.Color('#666d96'),
    skyBottom: new THREE.Color('#e09c7e'),
    sun: new THREE.Color('#ffad84'),
    sunIntensity: 1.55,
    sunPos: new THREE.Vector3(90, 34, -135),
    ambSky: new THREE.Color('#7486b4'),
    ambGround: new THREE.Color('#484c60'),
    hemiIntensity: 1.12,
    ambientIntensity: 0.34,
    exposure: 1.10,
    lanternGlow: 3.4,
  },
  winter: {
    label: 'Winter Canvas',
    skyTop: new THREE.Color('#e6e4dc'),
    skyMid: new THREE.Color('#edeae2'),
    skyBottom: new THREE.Color('#f3f0e8'),
    sun: new THREE.Color('#fffaf0'),
    sunIntensity: 2.95,
    // Upper-right sun casts long pooled cobalt spruce shadows leftward across the snow!
    sunPos: new THREE.Vector3(92, 64, 38),
    ambSky: new THREE.Color('#cbd8ec'),
    ambGround: new THREE.Color('#dedbd2'),
    hemiIntensity: 1.34,
    ambientIntensity: 0.36,
    exposure: 1.10,
    lanternGlow: 1.45,
  },
};

const PALETTE = {
  skyTop: ATMOSPHERES.winter.skyTop.clone(),
  skyMid: ATMOSPHERES.winter.skyMid.clone(),
  skyBottom: ATMOSPHERES.winter.skyBottom.clone(),
  sun: ATMOSPHERES.winter.sun.clone(),
  ambSky: ATMOSPHERES.winter.ambSky.clone(),
  ambGround: ATMOSPHERES.winter.ambGround.clone(),
};

const SHADOW_EXTENT = 96;
const SHADOW_BACK_OFF = 250;

export function createWorld(scene, forestBake = null) {
  scene.background = PALETTE.skyBottom.clone();

  const sky = makeSkyDome(forestBake);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(PALETTE.ambSky, PALETTE.ambGround, ATMOSPHERES.winter.hemiIntensity);
  hemi.layers.enable(REFRACT_LAYER);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(new THREE.Color('#d4dce8'), ATMOSPHERES.winter.ambientIntensity);
  ambient.layers.enable(REFRACT_LAYER);
  scene.add(ambient);

  const sunPos = ATMOSPHERES.winter.sunPos.clone();
  const sun = new THREE.DirectionalLight(PALETTE.sun, ATMOSPHERES.winter.sunIntensity);
  sun.layers.enable(REFRACT_LAYER);
  sun.castShadow = true;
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
  const targetPreset = { ...ATMOSPHERES.winter };
  let currentKey = 'winter';
  let currentLanternGlow = ATMOSPHERES.winter.lanternGlow;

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
    uSkySunDir: { value: ATMOSPHERES.winter.sunPos.clone().normalize() },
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
      void main() {
        vSkyDir = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSkyDir;
      uniform vec3 top;
      uniform vec3 mid;
      uniform vec3 bottom;
      uniform vec3 uSkySunDir;
      uniform vec3 uSkySunCol;
      ${forestBake ? GLSL_FOREST_BAKE_PARS : ''}

      void main() {
        vec3 dir = normalize(vSkyDir);
        float h = clamp(dir.y, 0.0, 1.0);

        // Soft wet-on-wet watercolor sky wash with organic brush mottling
        float brushWave = sin(dir.x * 7.0 + dir.z * 5.0) * cos(dir.y * 11.0 - dir.x * 4.0) * 0.025;
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.26, h + brushWave));
        c = mix(c, top, smoothstep(0.18, 0.64, h - brushWave));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        // Soft painted watercolor sun bloom (suppresses hard HDR disc in Winter paper mode)
        float sunCos = max(dot(dir, normalize(uSkySunDir)), 0.0);
        ${forestBake ? 'float winterSuppress = 1.0 - uWinterMix * 0.88;' : 'float winterSuppress = 1.0;'}
        c += uSkySunCol * pow(sunCos, 6.0) * 0.16 * winterSuppress;
        c += uSkySunCol * pow(sunCos, 36.0) * 0.28 * winterSuppress;

        // Pre-compensate ACES curve in Winter so raw cotton paper sky hits #efede5 cleanly!
        ${forestBake ? 'c *= mix(1.04, 1.34, uWinterMix);' : ''}

        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
