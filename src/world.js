import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Four-Season Beer-Lambert Watercolor Sky & Light Engine (`src/world.js`)
// Calibrated for `sheetAt` cold-press paper transmittance (`col = pap * exp(-d)`):
//   - Unpainted sky (`#ffffff` transmittance = `absb = 0`) reveals 100% pure
//     `#f5f3f0` 300gsm cotton paper in Winter Day (`@madebywild`), while
//     Winter Twilight glazes into WILD's exact `#3e4b6d` indigo night wash!
// ============================================================================

export const SEASONS = {
  spring: {
    label: 'Spring Blossom',
    day: {
      skyTop: '#5c9ad0',
      skyMid: '#acd3ea',
      skyBottom: '#e8e6de',
      sun: '#fff4e2',
      sunIntensity: 2.75,
      sunPos: [-74, 78, -96],
      ambSky: '#b8d2ea',
      ambGround: '#7e9468',
      hemiIntensity: 1.18,
      ambientIntensity: 0.26,
      exposure: 1.00,
      lanternGlow: 0.35,
    },
    golden: {
      skyTop: '#5c88be',
      skyMid: '#c6cad8',
      skyBottom: '#f2ccb0',
      sun: '#ffdcac',
      sunIntensity: 2.80,
      sunPos: [-86, 54, -108],
      ambSky: '#b2c0de',
      ambGround: '#887862',
      hemiIntensity: 1.15,
      ambientIntensity: 0.25,
      exposure: 1.00,
      lanternGlow: 0.95,
    },
    twilight: {
      skyTop: '#22305a',
      skyMid: '#585e8c',
      skyBottom: '#c88c94',
      sun: '#ffa692',
      sunIntensity: 1.40,
      sunPos: [-92, 32, -130],
      ambSky: '#6876a8',
      ambGround: '#3e4056',
      hemiIntensity: 1.08,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.2,
    },
  },
  summer: {
    label: 'Summer Canopy',
    day: {
      skyTop: '#3e84c4',
      skyMid: '#96c8e8',
      skyBottom: '#dce6dc',
      sun: '#fff8ea',
      sunIntensity: 2.90,
      sunPos: [46, 134, -82],
      ambSky: '#a8ccf0',
      ambGround: '#6c8656',
      hemiIntensity: 1.16,
      ambientIntensity: 0.25,
      exposure: 1.00,
      lanternGlow: 0.15,
    },
    golden: {
      skyTop: '#5286b8',
      skyMid: '#b6ccd8',
      skyBottom: '#f0cfa4',
      sun: '#ffdc9e',
      sunIntensity: 2.85,
      sunPos: [70, 80, -110],
      ambSky: '#a8bee0',
      ambGround: '#827854',
      hemiIntensity: 1.16,
      ambientIntensity: 0.25,
      exposure: 1.00,
      lanternGlow: 0.85,
    },
    twilight: {
      skyTop: '#1c2d54',
      skyMid: '#4c5a84',
      skyBottom: '#be7e64',
      sun: '#ff9e72',
      sunIntensity: 1.38,
      sunPos: [90, 34, -135],
      ambSky: '#5e72a4',
      ambGround: '#383f52',
      hemiIntensity: 1.06,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.3,
    },
  },
  autumn: {
    label: 'Autumn Foliage',
    day: {
      skyTop: '#4c88be',
      skyMid: '#a8cde0',
      skyBottom: '#ece0cc',
      sun: '#ffeed2',
      sunIntensity: 2.80,
      sunPos: [76, 78, -96],
      ambSky: '#b0c8e4',
      ambGround: '#8c7652',
      hemiIntensity: 1.18,
      ambientIntensity: 0.26,
      exposure: 1.00,
      lanternGlow: 0.55,
    },
    golden: {
      skyTop: '#4c7cae',
      skyMid: '#b8c6d2',
      skyBottom: '#f2bf7c',
      sun: '#ffd28c',
      sunIntensity: 2.90,
      sunPos: [88, 56, -108],
      ambSky: '#a4b8dc',
      ambGround: '#8a6c46',
      hemiIntensity: 1.16,
      ambientIntensity: 0.25,
      exposure: 1.00,
      lanternGlow: 1.10,
    },
    twilight: {
      skyTop: '#202b50',
      skyMid: '#54527c',
      skyBottom: '#c27c5c',
      sun: '#ff9868',
      sunIntensity: 1.38,
      sunPos: [94, 30, -132],
      ambSky: '#64709e',
      ambGround: '#3e3a4c',
      hemiIntensity: 1.06,
      ambientIntensity: 0.28,
      exposure: 1.00,
      lanternGlow: 3.4,
    },
  },
  winter: {
    label: 'Winter Canvas',
    day: {
      // Unpainted reserve-white sky (`absb ≈ 0`) so `sheetAt` cold-press `#f5f3f0`
      // paper shines at 100% luminosity just like `https://tree.by.wild.builders/`!
      skyTop: '#f3f2ef',
      skyMid: '#f9f8f6',
      skyBottom: '#ffffff',
      sun: '#fffcf6',
      sunIntensity: 2.75,
      sunPos: [92, 64, 38],
      ambSky: '#d2deee',
      ambGround: '#e8e6e0',
      hemiIntensity: 1.30,
      ambientIntensity: 0.34,
      exposure: 1.00,
      lanternGlow: 1.25,
    },
    golden: {
      skyTop: '#dce4f2',
      skyMid: '#f2ecec',
      skyBottom: '#fceddf',
      sun: '#ffe8ce',
      sunIntensity: 2.65,
      sunPos: [98, 44, 28],
      ambSky: '#ccd6ee',
      ambGround: '#e2d8d8',
      hemiIntensity: 1.24,
      ambientIntensity: 0.32,
      exposure: 1.00,
      lanternGlow: 1.90,
    },
    twilight: {
      // Exact WILD Night watercolor wash (`#3e4b6d` / `#2b3760`)!
      skyTop: '#26314e',
      skyMid: '#374468',
      skyBottom: '#46557a',
      sun: '#b8caf0',
      sunIntensity: 1.32,
      sunPos: [86, 36, 32],
      ambSky: '#6e82b4',
      ambGround: '#3e4b6d',
      hemiIntensity: 1.15,
      ambientIntensity: 0.34,
      exposure: 1.00,
      lanternGlow: 3.6,
    },
  },
};

function resolvePreset(seasonKey, lightKey) {
  const s = SEASONS[seasonKey] || SEASONS.winter;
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

const INITIAL = resolvePreset('winter', 'day');

const PALETTE = {
  skyTop: INITIAL.skyTop.clone(),
  skyMid: INITIAL.skyMid.clone(),
  skyBottom: INITIAL.skyBottom.clone(),
  sun: INITIAL.sun.clone(),
  ambSky: INITIAL.ambSky.clone(),
  ambGround: INITIAL.ambGround.clone(),
};

const SHADOW_EXTENT = 96;
const SHADOW_BACK_OFF = 250;

export function createWorld(scene, forestBake = null) {
  scene.background = PALETTE.skyBottom.clone();

  const sky = makeSkyDome(forestBake);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(PALETTE.ambSky, PALETTE.ambGround, INITIAL.hemiIntensity);
  hemi.layers.enable(REFRACT_LAYER);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(new THREE.Color('#d4dce8'), INITIAL.ambientIntensity);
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
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);

  const sunDir = sunPos.clone().normalize();
  let currentSeason = 'winter';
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
    aim.copy(camera.position).addScaledVector(fwd, SHADOW_EXTENT * 0.52);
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
    if (SEASONS[key]) {
      setSeason(key);
    } else if (key === 'noon' || key === 'morning' || key === 'day') {
      setLightMood('day');
    } else if (key === 'golden' || key === 'twilight') {
      setLightMood(key);
    }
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

        // Soft wet-in-wet sky wash mottling on paper
        float brushWave = sin(dir.x * 6.0 + dir.z * 4.5) * cos(dir.y * 9.0 - dir.x * 3.5) * 0.032;
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.28, h + brushWave));
        c = mix(c, top, smoothstep(0.20, 0.68, h - brushWave));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        float sunCos = max(dot(dir, normalize(uSkySunDir)), 0.0);
        ${forestBake ? 'float winterDay = uSeason.w * smoothstep(0.55, 0.90, dot(bottom, vec3(0.333)));' : 'float winterDay = 0.0;'}
        float haloMask = 1.0 - winterDay * 0.92;
        c += uSkySunCol * pow(sunCos, 8.0) * 0.12 * haloMask;
        c += uSkySunCol * pow(sunCos, 42.0) * 0.18 * haloMask;

        gl_FragColor = vec4(clamp(c, 0.0, 1.15), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
