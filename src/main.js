import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/cormorant-garamond/600.css';
import './style.css';
import { createForestBake } from './forestBake.js';
import { createWorld } from './world.js';
import { createGroundLayer } from './ground.js';
import { createStreaming } from './streaming.js';
import { createGrass } from './grass.js';
import { createTrees, updateTreeWind } from './trees.js';
import { createFoliage } from './foliage.js';
import { createParticles } from './particles.js';
import { createStream } from './stream.js';
import { createGarden } from './garden.js';
import { createComposer } from './postprocess.js';
import { toonify, toonifyMaterials, setToonForestBake } from './toon.js';
import { updateWind } from './wind.js';
import { streamCurve, levelAt, halfWidthAt, originalT } from './streamPath.js';
import { installGlobalRandom } from './rng.js';

installGlobalRandom();

const CAPTURE = new URLSearchParams(location.search).has('capture');
const MAX_PIXEL_RATIO = 1.5;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: CAPTURE });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1600);

function makeViewpoint(tCam, latCam, heightCam, tLook, latLook = 0, heightLook = 0.4) {
  const pc = streamCurve.getPointAt(tCam);
  const tc = streamCurve.getTangentAt(tCam);
  const bcx = -tc.z, bcz = tc.x;
  const bcl = Math.hypot(bcx, bcz) || 1;
  const pos = new THREE.Vector3(
    pc.x + (bcx / bcl) * latCam,
    levelAt(tCam) + heightCam,
    pc.z + (bcz / bcl) * latCam
  );

  const pl = streamCurve.getPointAt(tLook);
  const tl = streamCurve.getTangentAt(tLook);
  const blx = -tl.z, blz = tl.x;
  const bll = Math.hypot(blx, blz) || 1;
  const target = new THREE.Vector3(
    pl.x + (blx / bll) * latLook,
    levelAt(tLook) + heightLook,
    pl.z + (blz / bll) * latLook
  );
  return { pos, target };
}

// Default Cozy Country valley composition: looking gently uphill across the misty
// rocky whitewater cascade, pink lupine drifts on both grassy banks, airy golden
// broadleaves & tall dark pines on the right ridge, and the red barn on the left knoll!
const OPENING_VIEW = makeViewpoint(
  originalT(0.282),
  3.8,
  3.8,
  originalT(0.388),
  -2.6,
  2.7
);

camera.position.copy(OPENING_VIEW.pos);
camera.lookAt(OPENING_VIEW.target);

const forestBake = createForestBake();
setToonForestBake(forestBake);

const world = createWorld(scene, forestBake);

const RADIUS = {
  ground: 700,
  grass: 190,
  foliage: 230,
  treesNear: 330,
  treesFar: 700,
};

const streaming = createStreaming();
const ground = createGroundLayer(scene, { radius: RADIUS.ground });
streaming.register(ground.layer);
const grass = createGrass(scene, { radius: RADIUS.grass });
streaming.register(grass.layer);

const trees = createTrees(scene, forestBake);
streaming.register({ ...trees.layers[0], radius: RADIUS.treesNear });
streaming.register({ ...trees.layers[1], radius: RADIUS.treesFar, size: 350 });

const foliage = createFoliage(scene);
streaming.register({ ...foliage.layer, radius: RADIUS.foliage });

const stream = createStream(forestBake);
scene.add(stream.group);

forestBake.update(0.016, camera, world);

const garden = createGarden(scene);
const particles = createParticles(scene, camera, forestBake);

toonify(scene);
toonifyMaterials([
  ground.material, grass.material, ...trees.materials, ...foliage.materials,
]);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.copy(OPENING_VIEW.target);
controls.minDistance = 2;
controls.maxDistance = 260;
controls.maxPolarAngle = Math.PI * 0.56;
controls.update();

const composer = createComposer(renderer, scene, camera, forestBake);

const VIEWPOINTS = {
  lakeside: OPENING_VIEW,
  cascade: makeViewpoint(
    originalT(0.312),
    3.6,
    3.8,
    originalT(0.375),
    -1.2,
    1.2
  ),
  bridge: makeViewpoint(
    originalT(0.455),
    -(halfWidthAt(originalT(0.455)) * 0.55),
    3.4,
    originalT(0.498),
    0,
    1.0
  ),
  canopy: makeViewpoint(
    originalT(0.365),
    -20,
    18.5,
    originalT(0.43),
    2,
    1.5
  ),
};

let camAnim = null;
function flyTo(key) {
  const vp = VIEWPOINTS[key];
  if (!vp) return;
  camAnim = {
    startPos: camera.position.clone(),
    endPos: vp.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: vp.target.clone(),
    t: 0,
    duration: 1.25,
  };
}

// ---- HUD wiring ----
const viewBtns = document.querySelectorAll('[data-view]');
viewBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    viewBtns.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    flyTo(btn.dataset.view);
  });
});

const seasonBtns = document.querySelectorAll('[data-season]');
seasonBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    seasonBtns.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    world.setSeason(btn.dataset.season);
  });
});

const urlSeason = new URLSearchParams(location.search).get('season');
if (urlSeason) {
  const matchBtn = [...seasonBtns].find((b) => b.dataset.season === urlSeason);
  if (matchBtn) {
    seasonBtns.forEach((b) => b.classList.remove('is-active'));
    matchBtn.classList.add('is-active');
    world.setSeason(urlSeason);
    forestBake.uniforms.uSeason.value.set(
      urlSeason === 'spring' ? 1 : 0,
      urlSeason === 'summer' ? 1 : 0,
      urlSeason === 'autumn' ? 1 : 0,
      urlSeason === 'winter' ? 1 : 0
    );
    forestBake.uniforms.uWinterMix.value = urlSeason === 'winter' ? 1 : 0;
    world.updateAtmosphere(10, renderer);
  }
}

const lightBtns = document.querySelectorAll('[data-light]');
lightBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    lightBtns.forEach((b) => b.classList.remove('is-active'));
    btn.classList.add('is-active');
    world.setLightMood(btn.dataset.light);
  });
});

// ---- WASD movement ----
const keys = {};
addEventListener('keydown', (e) => { keys[e.code] = true; });
addEventListener('keyup', (e) => { keys[e.code] = false; });
const UP = new THREE.Vector3(0, 1, 0);
function move(dt) {
  const speed = (keys.ShiftLeft || keys.ShiftRight ? 26 : 13) * dt;
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1);
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  const m = new THREE.Vector3();
  if (keys.KeyW || keys.ArrowUp) m.add(fwd);
  if (keys.KeyS || keys.ArrowDown) m.sub(fwd);
  if (keys.KeyD || keys.ArrowRight) m.add(right);
  if (keys.KeyA || keys.ArrowLeft) m.sub(right);
  if (m.lengthSq() > 0) {
    camAnim = null;
    m.normalize().multiplyScalar(speed);
    camera.position.add(m);
    controls.target.add(m);
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
});

window.__scene = {
  scene, camera, renderer, controls, streaming, THREE, world, stream, garden, forestBake,
  flushStreaming() {
    for (let i = 0; i < 400 && streaming.pending() > 0; i++) streaming.update(camera);
    world.focusShadow(camera);
    renderer.shadowMap.needsUpdate = true;
  },
  snapView(key) {
    const vp = VIEWPOINTS[key];
    if (!vp) return;
    camAnim = null;
    camera.position.copy(vp.pos);
    controls.target.copy(vp.target);
    controls.update();
    viewBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.view === key));
    this.flushStreaming();
  },
  snapLight(lightKey) {
    world.setLightMood(lightKey);
    world.updateAtmosphere(12, renderer);
    lightBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.light === lightKey));
    world.focusShadow(camera);
    renderer.shadowMap.needsUpdate = true;
  },
};

let shadowDirty = true;
streaming.onCellLoaded(() => { shadowDirty = true; });
const lastShadowPos = new THREE.Vector3(Infinity, 0, Infinity);
const SHADOW_STEP = 8;

const clock = new THREE.Clock();
function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (camAnim) {
    camAnim.t += dt;
    const p = Math.min(camAnim.t / camAnim.duration, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
    controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
    if (p >= 1) camAnim = null;
  }

  move(dt);
  updateWind(t);
  updateTreeWind(t);
  world.updateAtmosphere(dt, renderer);
  forestBake.update(dt, camera, world);
  streaming.update(camera);
  world.followSky(camera);
  ground.update(dt);
  stream.update(dt, world);
  garden.update(t, world.getLanternGlow(), forestBake.uniforms.uSeason.value);
  particles.update(dt, t);
  controls.update();
  grass.update(camera);

  if (shadowDirty || lastShadowPos.distanceToSquared(camera.position) > SHADOW_STEP * SHADOW_STEP) {
    lastShadowPos.copy(camera.position);
    world.focusShadow(camera);
    renderer.shadowMap.needsUpdate = true;
    shadowDirty = false;
  }

  stream.captureRefraction(renderer, scene, camera);
  composer.render();
  requestAnimationFrame(animate);
}
animate();
