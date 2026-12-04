import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// Four-Season Watercolor Sky & Light Mood Engine (`src/world.js`)
// Supports 4 Seasons (`spring` | `summer` | `autumn` | `winter`) crossed with
// 3 Light Moods (`day` | `golden` | `twilight`) on cold-press cotton paper!
// ============================================================================

export const SEASONS = {
  spring: {
    label: 'Spring Blossom',
    day: {
      skyTop: '#82b2d6',
      skyMid: '#d2e5eb',
      skyBottom: '#f5ece4',
      sun: '#fff4e2',
      sunIntensity: 2.85,
      sunPos: [-74, 78, -96],
      ambSky: '#c6daeb',
      ambGround: '#9aa884',
      hemiIntensity: 1.28,
      ambientIntensity: 0.32,
      exposure: 1.10,
      lanternGlow: 0.35,
    },
    golden: {
      skyTop: '#769ec6',
      skyMid: '#d6dce2',
      skyBottom: '#f6d8c4',
      sun: '#ffe0b8',
      sunIntensity: 2.95,
      sunPos: [-86, 54, -108],
      ambSky: '#c2cde4',
      ambGround: '#9e8e78',
      hemiIntensity: 1.22,
      ambientIntensity: 0.30,
      exposure: 1.12,
      lanternGlow: 0.95,
    },
    twilight: {
      skyTop: '#2c3b68',
      skyMid: '#6d709c',
      skyBottom: '#e4a4a8',
      sun: '#ffb2a0',
      sunIntensity: 1.50,
      sunPos: [-92, 32, -130],
      ambSky: '#7c88b8',
      ambGround: '#4d4e64',
      hemiIntensity: 1.14,
      ambientIntensity: 0.34,
      exposure: 1.10,
      lanternGlow: 3.3,
    },
  },
  summer: {
    label: 'Summer Canopy',
    day: {
      skyTop: '#5290c8',
      skyMid: '#aed5eb',
      skyBottom: '#ecf1e6',
      sun: '#fff9ec',
      sunIntensity: 3.15,
      sunPos: [46, 134, -82],
      ambSky: '#bad6f0',
      ambGround: '#84986e',
      hemiIntensity: 1.22,
      ambientIntensity: 0.30,
      exposure: 1.09,
      lanternGlow: 0.15,
    },
    golden: {
      skyTop: '#689bc4',
      skyMid: '#c2dce2',
      skyBottom: '#f4dfbe',
      sun: '#ffe2ad',
      sunIntensity: 3.05,
      sunPos: [70, 80, -110],
      ambSky: '#b6cce6',
      ambGround: '#968d68',
      hemiIntensity: 1.24,
      ambientIntensity: 0.30,
      exposure: 1.12,
      lanternGlow: 0.85,
    },
    twilight: {
      skyTop: '#223660',
      skyMid: '#5f6b94',
      skyBottom: '#dc9678',
      sun: '#ffaa80',
      sunIntensity: 1.52,
      sunPos: [90, 34, -135],
      ambSky: '#7084b2',
      ambGround: '#444b5e',
      hemiIntensity: 1.12,
      ambientIntensity: 0.34,
      exposure: 1.10,
      lanternGlow: 3.4,
    },
  },
  autumn: {
    label: 'Autumn Foliage',
    day: {
      skyTop: '#6496c4',
      skyMid: '#c0dae4',
      skyBottom: '#f5e6cf',
      sun: '#ffeed2',
      sunIntensity: 3.00,
      sunPos: [76, 78, -96],
      ambSky: '#bcd2ea',
      ambGround: '#a28c68',
      hemiIntensity: 1.24,
      ambientIntensity: 0.31,
      exposure: 1.10,
      lanternGlow: 0.55,
    },
    golden: {
      skyTop: '#5c8ab8',
      skyMid: '#c6d4dc',
      skyBottom: '#f5cb8c',
      sun: '#ffd89c',
      sunIntensity: 3.10,
      sunPos: [88, 56, -108],
      ambSky: '#b4c6e2',
      ambGround: '#9e8058',
      hemiIntensity: 1.22,
      ambientIntensity: 0.30,
      exposure: 1.12,
      lanternGlow: 1.10,
    },
    twilight: {
      skyTop: '#28335b',
      skyMid: '#68648e',
      skyBottom: '#df8f6c',
      sun: '#ffa274',
      sunIntensity: 1.50,
      sunPos: [94, 30, -132],
      ambSky: '#7480ae',
      ambGround: '#4a4558',
      hemiIntensity: 1.12,
      ambientIntensity: 0.34,
      exposure: 1.10,
      lanternGlow: 3.5,
    },
  },
  winter: {
    label: 'Winter Canvas',
    day: {
      skyTop: '#e6e4dc',
      skyMid: '#edeae2',
      skyBottom: '#f3f0e8',
      sun: '#fffaf0',
      sunIntensity: 2.95,
      // Upper-right sun casts long pooled cobalt spruce shadows leftward across the snow!
      sunPos: [92, 64, 38],
      ambSky: '#cbd8ec',
      ambGround: '#dedbd2',
      hemiIntensity: 1.34,
      ambientIntensity: 0.36,
      exposure: 1.10,
      lanternGlow: 1.35,
    },
    golden: {
      skyTop: '#cfd8ea',
      skyMid: '#e6e0e2',
      skyBottom: '#f5dfd0',
      sun: '#ffe6ca',
      sunIntensity: 2.75,
      sunPos: [98, 44, 28],
      ambSky: '#c6d2ec',
      ambGround: '#d8cfd0',
      hemiIntensity: 1.28,
      ambientIntensity: 0.34,
      exposure: 1.10,
      lanternGlow: 1.95,
    },
    twilight: {
      skyTop: '#23345b',
      skyMid: '#4c608e',
      skyBottom: '#8c9bbe',
      sun: '#b8caf0',
      sunIntensity: 1.35,
      sunPos: [86, 36, 32],
      ambSky: '#6e84b8',
      ambGround: '#4c5878',
      hemiIntensity: 1.18,
      ambientIntensity: 0.36,
      exposure: 1.08,
      lanternGlow: 3.8,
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

        float brushWave = sin(dir.x * 7.0 + dir.z * 5.0) * cos(dir.y * 11.0 - dir.x * 4.0) * 0.025;
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.26, h + brushWave));
        c = mix(c, top, smoothstep(0.18, 0.64, h - brushWave));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        float sunCos = max(dot(dir, normalize(uSkySunDir)), 0.0);
        ${forestBake ? 'float winterDay = uSeason.w * smoothstep(0.45, 0.80, dot(bottom, vec3(0.333)));' : 'float winterDay = 0.0;'}
        float haloMask = 1.0 - winterDay * 0.88;
        c += uSkySunCol * pow(sunCos, 6.0) * 0.16 * haloMask;
        c += uSkySunCol * pow(sunCos, 36.0) * 0.28 * haloMask;

        // Pre-compensate ACES curve on bright raw cotton paper winter sky (#efede5) while keeping Twilight dark!
        c *= mix(1.04, 1.34, winterDay);

        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
