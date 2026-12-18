import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Cozy Country Crisp Pastoral Sky & Sunlight Engine (`src/world.js`)
//   - Rich clear pastoral cerulean sky right down to the hilltops (`#5288b5`
//     -> `#78a8ce` -> `#a4c6df`), eliminating the milky white horizon haze!
// ============================================================================

export const SEASONS = {
  spring: {
    label: 'Spring Meadow',
    day: {
      skyTop: '#548bb8',
      skyMid: '#80b0d4',
      skyBottom: '#aecde2',
      sun: '#fff5e4',
      sunIntensity: 2.90,
      sunPos: [-70, 96, -86],
      ambSky: '#a4c8e4',
      ambGround: '#728e42',
      hemiIntensity: 1.18,
      ambientIntensity: 0.25,
      exposure: 1.02,
      lanternGlow: 0.30,
    },
    golden: {
      skyTop: '#5480b4',
      skyMid: '#b4c4d6',
      skyBottom: '#eec8aa',
      sun: '#ffdca8',
      sunIntensity: 2.85,
      sunPos: [-86, 54, -104],
      ambSky: '#a8bade',
      ambGround: '#827450',
      hemiIntensity: 1.14,
      ambientIntensity: 0.24,
      exposure: 1.02,
      lanternGlow: 0.90,
    },
    twilight: {
      skyTop: '#213058',
      skyMid: '#555d8a',
      skyBottom: '#c28a92',
      sun: '#ffa690',
      sunIntensity: 1.40,
      sunPos: [-92, 32, -128],
      ambSky: '#6876a8',
      ambGround: '#3d4154',
      hemiIntensity: 1.08,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.1,
    },
  },
  summer: {
    label: 'Cozy Summer',
    day: {
      // Crisp, rich Cozy Country cerulean sky (zero milky grey-white horizon washout!)
      skyTop: '#5187b4',
      skyMid: '#78a8ce',
      skyBottom: '#a6c8e0',
      sun: '#fff6de',
      sunIntensity: 3.05,
      sunPos: [68, 104, -74],
      ambSky: '#9ec4e0',
      ambGround: '#6c8834',
      hemiIntensity: 1.16,
      ambientIntensity: 0.24,
      exposure: 1.02,
      lanternGlow: 0.15,
    },
    golden: {
      skyTop: '#4e7fb0',
      skyMid: '#acc4d4',
      skyBottom: '#eccba0',
      sun: '#ffdc9c',
      sunIntensity: 2.88,
      sunPos: [76, 62, -102],
      ambSky: '#a4bae0',
      ambGround: '#807648',
      hemiIntensity: 1.15,
      ambientIntensity: 0.25,
      exposure: 1.02,
      lanternGlow: 0.85,
    },
    twilight: {
      skyTop: '#1d2e54',
      skyMid: '#4c5b84',
      skyBottom: '#bc7f66',
      sun: '#ff9e72',
      sunIntensity: 1.40,
      sunPos: [90, 34, -132],
      ambSky: '#5e72a4',
      ambGround: '#384050',
      hemiIntensity: 1.08,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.2,
    },
  },
  autumn: {
    label: 'Autumn Valley',
    day: {
      skyTop: '#5086b8',
      skyMid: '#8cb6d4',
      skyBottom: '#d4d6ce',
      sun: '#ffefd4',
      sunIntensity: 2.88,
      sunPos: [76, 82, -92],
      ambSky: '#a6c2e0',
      ambGround: '#867248',
      hemiIntensity: 1.16,
      ambientIntensity: 0.25,
      exposure: 1.02,
      lanternGlow: 0.50,
    },
    golden: {
      skyTop: '#4d7dae',
      skyMid: '#b6c5d2',
      skyBottom: '#f2c07e',
      sun: '#ffd28c',
      sunIntensity: 2.90,
      sunPos: [88, 54, -106],
      ambSky: '#a4b8dc',
      ambGround: '#8a6c44',
      hemiIntensity: 1.16,
      ambientIntensity: 0.26,
      exposure: 1.02,
      lanternGlow: 1.10,
    },
    twilight: {
      skyTop: '#202b50',
      skyMid: '#54527c',
      skyBottom: '#c27c5c',
      sun: '#ff9868',
      sunIntensity: 1.38,
      sunPos: [94, 30, -130],
      ambSky: '#64709e',
      ambGround: '#3e3a4c',
      hemiIntensity: 1.06,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.3,
    },
  },
  winter: {
    label: 'Winter Frost',
    day: {
      skyTop: '#6c98be',
      skyMid: '#a6c4dc',
      skyBottom: '#dce8f0',
      sun: '#fffaf0',
      sunIntensity: 2.75,
      sunPos: [88, 66, -46],
      ambSky: '#c0d4ea',
      ambGround: '#d6dce4',
      hemiIntensity: 1.24,
      ambientIntensity: 0.30,
      exposure: 1.02,
      lanternGlow: 1.15,
    },
    golden: {
      skyTop: '#6e8fb8',
      skyMid: '#d2d4e2',
      skyBottom: '#f6dec8',
      sun: '#ffe4c4',
      sunIntensity: 2.65,
      sunPos: [96, 44, -38],
      ambSky: '#c4d0ea',
      ambGround: '#dcd4d6',
      hemiIntensity: 1.22,
      ambientIntensity: 0.30,
      exposure: 1.02,
      lanternGlow: 1.85,
    },
    twilight: {
      skyTop: '#232f4d',
      skyMid: '#374568',
      skyBottom: '#4b5c80',
      sun: '#b8caf0',
      sunIntensity: 1.32,
      sunPos: [86, 36, -34],
      ambSky: '#6e82b4',
      ambGround: '#3e4b6d',
      hemiIntensity: 1.15,
      ambientIntensity: 0.34,
      exposure: 1.00,
      lanternGlow: 3.5,
    },
  },
};

function resolvePreset(seasonKey, lightKey) {
  const s = SEASONS[seasonKey] || SEASONS.summer;
  const l = s[lightKey] || s.day;
  return {
    skyTop: new THREE.Color(l.skyTop),
    skyMid: new THREE.Color(l.skyMid),
    skyBottom: new THREE.Color(l.skyBottom),
    sun: new THREE.Color(l.sun),
    sunIntensity: l.sunIntensity,
    sunPos: new THREE.Vector3(...l.sunPos),
    ambSky: new THREE.Color(l.ambSky),
    ambGround: new THREE.Color(l.ambGround),
    hemiIntensity: l.hemiIntensity,
    ambientIntensity: l.ambientIntensity,
    exposure: l.exposure,
    lanternGlow: l.lanternGlow,
  };
}

const INITIAL = resolvePreset('summer', 'day');

const PALETTE = {
  skyTop: INITIAL.skyTop.clone(),
  skyMid: INITIAL.skyMid.clone(),
  skyBottom: INITIAL.skyBottom.clone(),
  sun: INITIAL.sun.clone(),
  ambSky: INITIAL.ambSky.clone(),
  ambGround: INITIAL.ambGround.clone(),
};

const SHADOW_EXTENT = 96;
const SHADOW_BACK_OFF = 240;

export function createWorld(scene, forestBake = null) {
  scene.background = PALETTE.skyBottom.clone();

  const sky = makeSkyDome(forestBake);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(PALETTE.ambSky, PALETTE.ambGround, INITIAL.hemiIntensity);
  hemi.layers.enable(REFRACT_LAYER);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(new THREE.Color('#d8e4ec'), INITIAL.ambientIntensity);
  ambient.layers.enable(REFRACT_LAYER);
  scene.add(ambient);

  const sunPos = INITIAL.sunPos.clone();
  const sun = new THREE.DirectionalLight(PALETTE.sun, INITIAL.sunIntensity);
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
  sun.shadow.bias = -0.00032;
  sun.shadow.normalBias = 0.05;
  scene.add(sun);
  scene.add(sun.target);

  const sunDir = sunPos.clone().normalize();
  let currentSeason = 'summer';
  let currentLight = 'day';
  let targetPreset = resolvePreset(currentSeason, currentLight);
  let currentLanternGlow = INITIAL.lanternGlow;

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
    aim.copy(camera.position).addScaledVector(fwd, SHADOW_EXTENT * 0.50);
    aim.y = 0;
    sun.target.position.copy(aim);
    sun.target.updateMatrixWorld();
    sun.position.copy(aim).addScaledVector(sunDir, SHADOW_BACK_OFF);
    sun.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix();
  }

  function setSeason(seasonKey) {
    if (!SEASONS[seasonKey]) return;
    currentSeason = seasonKey;
    targetPreset = resolvePreset(currentSeason, currentLight);
  }

  function setLightMood(lightKey) {
    if (!['day', 'golden', 'twilight'].includes(lightKey)) return;
    currentLight = lightKey;
    targetPreset = resolvePreset(currentSeason, currentLight);
  }

  function setAtmosphere(key) {
    if (SEASONS[key]) setSeason(key);
    else if (key === 'noon' || key === 'morning' || key === 'day') setLightMood('day');
    else if (key === 'golden' || key === 'twilight') setLightMood(key);
  }

  function updateAtmosphere(dt, renderer) {
    const k = 1 - Math.exp(-dt * 3.0);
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
    setSeason,
    setLightMood,
    setAtmosphere,
    updateAtmosphere,
    getSeasonKey: () => currentSeason,
    getLightKey: () => currentLight,
    getAtmosphereKey: () => currentSeason,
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
    uSkySunDir: { value: INITIAL.sunPos.clone().normalize() },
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

        // Rich blue Cozy Country sky right down to the hilltop horizon
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.14, h));
        c = mix(c, top, smoothstep(0.12, 0.56, h));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        float sunCos = max(dot(dir, normalize(uSkySunDir)), 0.0);
        c += uSkySunCol * pow(sunCos, 12.0) * 0.06;
        c += uSkySunCol * pow(sunCos, 52.0) * 0.12;

        gl_FragColor = vec4(clamp(c, 0.0, 1.12), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
