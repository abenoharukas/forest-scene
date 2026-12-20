import * as THREE from 'three';
import { REFRACT_LAYER, GLSL_FOREST_BAKE_PARS } from './forestBake.js';

// ============================================================================
// HakimiHamizi Ghibli Gouache Sky, Towering Cumulus Clouds & Sunlight Engine
//   - Vivid summer cerulean/cobalt sky (`#0b629b -> #1c85bc -> #4ca8d0`) with
//     subtle matte gouache brush mottling.
//   - Sculptural layered cumulus cloud towers rising from the horizon with
//     quantized painterly shading (warm cream crests + cool slate-blue bellies).
// ============================================================================

export const SEASONS = {
  spring: {
    label: 'Spring Gouache',
    day: {
      skyTop: '#1472ab',
      skyMid: '#3096c8',
      skyBottom: '#6ec0de',
      sun: '#fff6e4',
      sunIntensity: 2.95,
      sunPos: [-70, 96, -86],
      ambSky: '#7ab8dc',
      ambGround: '#346842',
      hemiIntensity: 1.16,
      ambientIntensity: 0.24,
      exposure: 1.02,
      lanternGlow: 0.28,
    },
    golden: {
      skyTop: '#1d568c',
      skyMid: '#4c88b4',
      skyBottom: '#e8b882',
      sun: '#ffc676',
      sunIntensity: 3.10,
      sunPos: [-86, 46, -104],
      ambSky: '#789ec8',
      ambGround: '#584e38',
      hemiIntensity: 1.12,
      ambientIntensity: 0.22,
      exposure: 1.02,
      lanternGlow: 0.90,
    },
    twilight: {
      skyTop: '#102248',
      skyMid: '#2b4776',
      skyBottom: '#b07a84',
      sun: '#ff9c82',
      sunIntensity: 1.45,
      sunPos: [-92, 30, -128],
      ambSky: '#4f689c',
      ambGround: '#243044',
      hemiIntensity: 1.06,
      ambientIntensity: 0.26,
      exposure: 1.00,
      lanternGlow: 3.1,
    },
  },
  summer: {
    label: 'Ghibli Summer',
    day: {
      // Rich HakimiHamizi Prussian-cerulean summer sky (refs 30, 31, 46 — never neon cyan!)
      skyTop: '#075284',
      skyMid: '#1270a3',
      skyBottom: '#2b8ab8',
      sun: '#fff6e2',
      sunIntensity: 3.05,
      sunPos: [68, 102, -74],
      ambSky: '#5ca0c8',
      ambGround: '#1e4830',
      hemiIntensity: 1.12,
      ambientIntensity: 0.24,
      exposure: 1.00,
      lanternGlow: 0.15,
    },
    golden: {
      // Crisp late-afternoon warm amber sun against deep cobalt sky (ref 04)
      skyTop: '#164d84',
      skyMid: '#3a79ac',
      skyBottom: '#e8b674',
      sun: '#ffc068',
      sunIntensity: 3.18,
      sunPos: [78, 44, -104],
      ambSky: '#6e96c6',
      ambGround: '#564c34',
      hemiIntensity: 1.10,
      ambientIntensity: 0.22,
      exposure: 1.02,
      lanternGlow: 0.88,
    },
    twilight: {
      skyTop: '#0e2044',
      skyMid: '#284572',
      skyBottom: '#b2745e',
      sun: '#ff9266',
      sunIntensity: 1.42,
      sunPos: [90, 32, -132],
      ambSky: '#4a6498',
      ambGround: '#203042',
      hemiIntensity: 1.06,
      ambientIntensity: 0.26,
      exposure: 1.00,
      lanternGlow: 3.2,
    },
  },
  autumn: {
    label: 'Autumn Gouache',
    day: {
      skyTop: '#11639c',
      skyMid: '#348ec0',
      skyBottom: '#78b8d4',
      sun: '#ffeed0',
      sunIntensity: 2.95,
      sunPos: [76, 82, -92],
      ambSky: '#78b0d6',
      ambGround: '#5c5234',
      hemiIntensity: 1.14,
      ambientIntensity: 0.24,
      exposure: 1.02,
      lanternGlow: 0.50,
    },
    golden: {
      skyTop: '#184b80',
      skyMid: '#4c7ea8',
      skyBottom: '#f0b66c',
      sun: '#ffc472',
      sunIntensity: 3.05,
      sunPos: [88, 46, -106],
      ambSky: '#7496c2',
      ambGround: '#644a30',
      hemiIntensity: 1.12,
      ambientIntensity: 0.24,
      exposure: 1.02,
      lanternGlow: 1.10,
    },
    twilight: {
      skyTop: '#121f44',
      skyMid: '#32406e',
      skyBottom: '#ba7254',
      sun: '#ff8e5c',
      sunIntensity: 1.38,
      sunPos: [94, 30, -130],
      ambSky: '#4f6294',
      ambGround: '#2a2a3e',
      hemiIntensity: 1.04,
      ambientIntensity: 0.26,
      exposure: 1.00,
      lanternGlow: 3.3,
    },
  },
  winter: {
    label: 'Winter Gouache',
    day: {
      skyTop: '#266a9e',
      skyMid: '#5c98c2',
      skyBottom: '#a6cde2',
      sun: '#fffaf0',
      sunIntensity: 2.80,
      sunPos: [88, 66, -46],
      ambSky: '#9ac0de',
      ambGround: '#8fa4ba',
      hemiIntensity: 1.20,
      ambientIntensity: 0.28,
      exposure: 1.02,
      lanternGlow: 1.15,
    },
    golden: {
      skyTop: '#2c5f94',
      skyMid: '#789cc0',
      skyBottom: '#f0ceae',
      sun: '#ffdca8',
      sunIntensity: 2.75,
      sunPos: [96, 44, -38],
      ambSky: '#9ab4d6',
      ambGround: '#9e9ca8',
      hemiIntensity: 1.18,
      ambientIntensity: 0.28,
      exposure: 1.02,
      lanternGlow: 1.85,
    },
    twilight: {
      skyTop: '#132242',
      skyMid: '#263a62',
      skyBottom: '#425980',
      sun: '#b0c6ee',
      sunIntensity: 1.32,
      sunPos: [86, 36, -34],
      ambSky: '#5872a8',
      ambGround: '#2c3c5c',
      hemiIntensity: 1.12,
      ambientIntensity: 0.32,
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

  const ambient = new THREE.AmbientLight(new THREE.Color('#c8dce8'), INITIAL.ambientIntensity);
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
  const geo = new THREE.SphereGeometry(SKY_RADIUS, 48, 28);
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

      float skyHash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float skyNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(skyHash21(i), skyHash21(i + vec2(1.0, 0.0)), u.x),
          mix(skyHash21(i + vec2(0.0, 1.0)), skyHash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float skyFbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * skyNoise(p);
          p = rot * p * 2.08 + vec2(3.7, 1.9);
          a *= 0.50;
        }
        return v;
      }

      vec2 skyHash22(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      // Voronoi flat-brush gouache dab cell: returns vec3(cellCenter.x, cellCenter.y, cellRand)
      vec3 skyVoronoi(vec2 p) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float md = 8.0;
        vec2 bestCenter = p;
        vec2 bestCell = n;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = 0.15 + 0.70 * skyHash22(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < md) {
              md = d;
              bestCell = n + g;
              bestCenter = n + g + o;
            }
          }
        }
        return vec3(bestCenter, skyHash21(bestCell * 1.7 + vec2(3.1, 8.7)));
      }

      // Sculpted circular cauliflower cumulus puffs (refs 30, 31, 14, 46 — discrete round puffs, NEVER a flat ramp!)
      float cloudPuff(vec2 p, vec2 c, vec2 r) {
        vec2 d = (p - c) / r;
        return 1.0 - dot(d, d);
      }

      float cumulusCluster(float az, float el, float drift) {
        // Wrap azimuth seamlessly into [-PI, PI]
        float a = mod(az + drift + 3.14159265, 6.2831853) - 3.14159265;
        vec2 p = vec2(a, el);
        float d = -1.0;

        // Tower 1 (Hero multi-lobed HakimiHamizi cauliflower cumulus right-center in valley view)
        d = max(d, cloudPuff(p, vec2(-1.42, 0.075), vec2(0.11, 0.055)));
        d = max(d, cloudPuff(p, vec2(-1.29, 0.115), vec2(0.12, 0.070)));
        d = max(d, cloudPuff(p, vec2(-1.17, 0.175), vec2(0.095, 0.068)));
        d = max(d, cloudPuff(p, vec2(-1.06, 0.235), vec2(0.085, 0.065)));
        d = max(d, cloudPuff(p, vec2(-1.01, 0.285), vec2(0.058, 0.048)));
        d = max(d, cloudPuff(p, vec2(-0.96, 0.205), vec2(0.088, 0.064)));
        d = max(d, cloudPuff(p, vec2(-0.87, 0.145), vec2(0.105, 0.066)));
        d = max(d, cloudPuff(p, vec2(-0.77, 0.095), vec2(0.100, 0.055)));
        d = max(d, cloudPuff(p, vec2(-1.12, 0.110), vec2(0.140, 0.075)));
        d = max(d, cloudPuff(p, vec2(-0.95, 0.105), vec2(0.135, 0.072)));

        // Tower 2 (Left-mid cumulus behind valley ridge)
        d = max(d, cloudPuff(p, vec2(0.48, 0.085), vec2(0.11, 0.055)));
        d = max(d, cloudPuff(p, vec2(0.60, 0.145), vec2(0.095, 0.065)));
        d = max(d, cloudPuff(p, vec2(0.69, 0.210), vec2(0.078, 0.060)));
        d = max(d, cloudPuff(p, vec2(0.79, 0.150), vec2(0.092, 0.062)));
        d = max(d, cloudPuff(p, vec2(0.89, 0.095), vec2(0.105, 0.055)));
        d = max(d, cloudPuff(p, vec2(0.68, 0.100), vec2(0.130, 0.068)));

        // Tower 3 (Far back-right cumulus)
        d = max(d, cloudPuff(p, vec2(-2.36, 0.090), vec2(0.11, 0.055)));
        d = max(d, cloudPuff(p, vec2(-2.22, 0.155), vec2(0.095, 0.064)));
        d = max(d, cloudPuff(p, vec2(-2.12, 0.210), vec2(0.072, 0.055)));
        d = max(d, cloudPuff(p, vec2(-2.02, 0.125), vec2(0.095, 0.060)));

        // Tower 4 (Opposite horizon cumulus)
        d = max(d, cloudPuff(p, vec2(2.12, 0.095), vec2(0.11, 0.055)));
        d = max(d, cloudPuff(p, vec2(2.26, 0.165), vec2(0.092, 0.062)));
        d = max(d, cloudPuff(p, vec2(2.38, 0.110), vec2(0.100, 0.058)));

        if (d < -0.58) return 0.0;

        // Crisp multi-scale cauliflower gouache billow edge (refs 30, 31, 46!)
        vec2 np = vec2(a * 14.0, el * 30.0);
        float sc1 = 1.0 - abs(skyNoise(np) * 2.0 - 1.0);
        float sc2 = 1.0 - abs(skyNoise(np * 2.4 + vec2(3.1, 1.7)) * 2.0 - 1.0);
        float detail = (sc1 * 0.58 + sc2 * 0.42 - 0.50) * 0.56;

        float botClip = smoothstep(0.020, 0.048, el);
        return smoothstep(-0.06, 0.14, d + detail) * botClip;
      }

      void main() {
        vec3 dir = normalize(vSkyDir);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 sDir = normalize(uSkySunDir);
        float az = atan(dir.z, dir.x);

        // 1. Rich HakimiHamizi Prussian-cerulean sky with authentic dry-brush gouache wash mottling (refs 30, 31, 46)
        vec3 c = mix(bottom, mid, smoothstep(0.0, 0.16, h));
        c = mix(c, top, smoothstep(0.14, 0.58, h));
        c = mix(c, bottom, smoothstep(0.0, -0.05, dir.y));

        vec2 skyUv = vec2(az * 4.5, h * 13.0);
        float washBroad  = skyFbm(vec2(cos(az) * 3.8 + sin(az) * 2.2, h * 8.5)) - 0.5;
        float washSponge = skyFbm(skyUv * 3.6 + vec2(7.2, 3.1)) - 0.5;
        float washFine   = skyNoise(skyUv * 12.5 - vec2(3.4, 8.1)) - 0.5;
        float skyPaintTex = washBroad * 0.20 + washSponge * 0.14 + washFine * 0.05;
        c *= (1.0 + skyPaintTex);

        float sunCos = max(dot(dir, sDir), 0.0);
        c += uSkySunCol * pow(sunCos, 12.0) * 0.04;
        c += uSkySunCol * pow(sunCos, 54.0) * 0.10;

        // 2. Sculpted Billowing Cumulus Towers with Crisp 5-Step Gouache Value Bands (refs 30, 31, 14, 46)
        float tSlow = ${forestBake ? 'mod(uAtmoTime, 3600.0) * 0.0025' : '0.0'};
        vec2 edgeWobble = (vec2(skyNoise(vec2(az * 48.0, h * 110.0)), skyNoise(vec2(az * 48.0 + 9.2, h * 110.0 - 4.7))) - 0.5) * vec2(0.005, 0.003);
        float qAz = az + edgeWobble.x;
        float qEl = h + edgeWobble.y;

        float cloudMask = cumulusCluster(qAz, qEl, tSlow);
        if (cloudMask > 0.22 && dir.y > 0.0) {
          float sunAz = atan(sDir.z, sDir.x);
          float azShift = sign(sin(sunAz - qAz)) * 0.045;
          float cAbove = cumulusCluster(qAz + azShift, qEl + 0.024, tSlow);
          float cHigh  = cumulusCluster(qAz + azShift * 1.9, qEl + 0.052, tSlow);

          // Strong sculpted shadow bellies + bright sunlit cauliflower crests (refs 30, 31, 46!)
          float internalPuff = skyFbm(vec2(qAz * 15.0, qEl * 34.0));
          float fineDab = skyVoronoi(vec2(qAz * 46.0, qEl * 120.0)).z - 0.5;
          float litRaw = clamp(
            (cloudMask - cAbove * 0.72 - cHigh * 0.32) * 1.15
            + qEl * 0.62
            + (internalPuff - 0.50) * 0.72
            + fineDab * 0.14,
            0.0, 1.0
          );

          // 5-step exact ref 30/31/46 linear-space gouache cloud palette (cool slate bellies -> warm cream rims)
          float skyLum = clamp(dot(mid, vec3(0.2126, 0.7152, 0.0722)) * 2.8, 0.22, 1.0);
          vec3 c0 = mix(vec3(0.07, 0.12, 0.20), vec3(0.18, 0.29, 0.42), skyLum); // cool slate-blue belly
          vec3 c1 = mix(vec3(0.15, 0.22, 0.32), vec3(0.32, 0.43, 0.54), skyLum); // mid cool blue-grey
          vec3 c2 = mix(vec3(0.28, 0.33, 0.40), vec3(0.49, 0.56, 0.60), skyLum); // dove-grey transition
          vec3 c3 = mix(vec3(0.46, 0.46, 0.47), vec3(0.69, 0.72, 0.71), skyLum); // chalky off-white
          vec3 c4 = mix(vec3(0.64, 0.58, 0.52), vec3(0.84, 0.86, 0.82), skyLum) * mix(vec3(1.0), uSkySunCol * 1.04, 0.24);

          vec3 cloudCol = c0;
          cloudCol = mix(cloudCol, c1, smoothstep(0.16, 0.22, litRaw));
          cloudCol = mix(cloudCol, c2, smoothstep(0.36, 0.42, litRaw));
          cloudCol = mix(cloudCol, c3, smoothstep(0.58, 0.64, litRaw));
          cloudCol = mix(cloudCol, c4, smoothstep(0.76, 0.82, litRaw));

          c = mix(c, cloudCol, smoothstep(0.26, 0.38, cloudMask));
        }

        // 3. Organic Dark Ink-Green Forested Mountain Ridge Silhouette (refs 30, 46 — zero staircase blocks!)
        if (dir.y > -0.02 && dir.y < 0.26) {
          // Smooth sweeping mountain profile + organic rounded treetop crown undulations along ridge
          float mBase = 0.052
            + 0.045 * (0.5 + 0.5 * sin(az * 2.0 + 0.85))
            + 0.042 * smoothstep(0.30, 0.82, skyFbm(vec2(az * 2.6 + 1.5, 0.5)));
          // Organic scalloped tree-crown silhouette along the top of the ridge
          float crownScallop = 0.011 * (1.0 - abs(skyNoise(vec2(az * 24.0, 2.3)) * 2.0 - 1.0))
                             + 0.005 * (1.0 - abs(skyNoise(vec2(az * 54.0, 6.1)) * 2.0 - 1.0));
          float valleyNotch = 1.0 - 0.46 * exp(-pow(sin((az + 1.15) * 0.5), 2.0) * 9.0);
          float ridgeH = (mBase + crownScallop) * valleyNotch;

          if (dir.y < ridgeH) {
            float mFoliage = skyFbm(vec2(az * 26.0, dir.y * 78.0));
            float mDab = skyVoronoi(vec2(az * 52.0, dir.y * 140.0)).z;
            float mVal = clamp(mFoliage * 0.65 + mDab * 0.22 + (dir.y / max(ridgeH, 0.01)) * 0.24, 0.0, 1.0);
            float skyLumM = clamp(dot(mid, vec3(0.2126, 0.7152, 0.0722)) * 2.8, 0.22, 1.0);
            // Rich HakimiHamizi charcoal-emerald forested mountain slope (#0b1c16 -> #153628 -> #245038)
            vec3 mDark = vec3(0.007, 0.017, 0.014) * (0.45 + 0.55 * skyLumM);
            vec3 mMid  = vec3(0.015, 0.039, 0.028) * (0.45 + 0.55 * skyLumM);
            vec3 mLit  = vec3(0.028, 0.068, 0.044) * (0.45 + 0.55 * skyLumM);
            vec3 mCol = mix(mDark, mMid, smoothstep(0.38, 0.46, mVal));
            mCol = mix(mCol, mLit, smoothstep(0.66, 0.74, mVal));
            float edge = smoothstep(ridgeH, ridgeH - 0.0035, dir.y);
            c = mix(c, mCol, edge);
          }
        }

        gl_FragColor = vec4(clamp(c, 0.0, 1.05), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -100;
  return mesh;
}
