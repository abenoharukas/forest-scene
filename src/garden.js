import * as THREE from 'three';
import { streamCurve, levelAt, halfWidthAt, originalT } from './streamPath.js';
import { terrainHeight } from './terrain.js';
import { makeWoodTexture, makeRockTexture } from './textures.js';

// ============================================================================
// Cozy Country Pastoral Architecture (`src/garden.js`)
//   1. Iconic Rustic Red Gambrel Barn perched on the grassy left hilltop
//      overlooking the cascade valley (weathered red horizontal clapboards,
//      dark charcoal-slate gambrel roof, glazed pastoral window & stone plinth).
//   2. Rustic Split-Rail Wooden Pasture Fences trailing along the hilltop yard.
//   3. Low-cambered Weathered Timber Country Plank Footbridge across the brook.
// ============================================================================

export function createGarden(scene) {
  const group = new THREE.Group();
  const windowPanes = [];
  const windowLights = [];

  const redClapboardTex = makeWoodTexture({ base: '#a87c5c', grain: '#78553e', highlight: '#c69a78' });
  const weatheredTimberTex = makeWoodTexture({ base: '#7c7a70', grain: '#525149', highlight: '#99978c' });
  const darkTimberTex = makeWoodTexture({ base: '#3d3e3a', grain: '#262825', highlight: '#555650' });
  const slateRoofTex = makeWoodTexture({ base: '#2c3640', grain: '#1a222a', highlight: '#404e5b' });
  const stoneTex = makeRockTexture();

  const barnWallMat = new THREE.MeshStandardMaterial({
    map: redClapboardTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  const timberMat = new THREE.MeshStandardMaterial({
    map: weatheredTimberTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  const darkTimberMat = new THREE.MeshStandardMaterial({
    map: darkTimberTex,
    roughness: 0.92,
    metalness: 0.0,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: slateRoofTex,
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: new THREE.Color('#9ea5a9'),
    roughness: 0.94,
    metalness: 0.0,
  });
  const windowGlassMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4a54'),
    emissive: new THREE.Color('#ffb562'),
    emissiveIntensity: 0.08,
    roughness: 0.35,
    metalness: 0.1,
    userData: { noToon: true },
  });

  function frameAt(t) {
    const p = streamCurve.getPointAt(t);
    const tan = streamCurve.getTangentAt(t);
    const tl = Math.hypot(tan.x, tan.z) || 1;
    const tx = tan.x / tl, tz = tan.z / tl;
    const bx = -tz, bz = tx;
    return { p, tx, tz, bx, bz, lvl: levelAt(t), hw: halfWidthAt(t) };
  }

  // ---- 1. Cozy Country Gambrel-Roof Rustic Red Barn on the Grassy Knoll ----
  {
    const fBarn = frameAt(originalT(0.462));
    // Perch prominently on the upper-left grassy hilltop ridge silhouetted against the sky!
    const lat = -(fBarn.hw + 14.8);
    const bx = fBarn.p.x + fBarn.bx * lat;
    const bz = fBarn.p.z + fBarn.bz * lat;

    // Sample footprint corners so stone plinth embeds solidly into the slope
    const W = 6.6;
    const D = 8.4;
    let minY = Infinity, maxY = -Infinity;
    for (const dx of [-W * 0.45, W * 0.45]) {
      for (const dz of [-D * 0.45, D * 0.45]) {
        const th = terrainHeight(bx + dx, bz + dz);
        if (th < minY) minY = th;
        if (th > maxY) maxY = th;
      }
    }
    const floorY = maxY - 0.15;

    const barn = new THREE.Group();
    barn.position.set(bx, floorY, bz);
    // Face down-valley toward the camera & stream
    barn.rotation.y = Math.atan2(-fBarn.tx, -fBarn.tz) + 0.22;

    // Stone foundation plinth anchored deep into hillside
    const plinthH = Math.max(1.2, (floorY - minY) + 0.85);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.3, plinthH, D + 0.3), stoneMat);
    plinth.position.y = -plinthH * 0.5 + 0.06;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    barn.add(plinth);

    // Gambrel cross-section profile:
    // Ground wall (y: 0..2.75, half-width 3.3) -> steep lower gambrel (y: 2.75..5.15, x: 3.3 -> 2.15)
    // -> upper gambrel ridge (y: 5.15..6.35, x: 2.15 -> 0)
    const wallH = 2.75;
    const kneeY = 5.15;
    const kneeX = 2.15;
    const peakY = 6.35;
    const hw = W * 0.5;

    // Main lower box body
    const mainBody = new THREE.Mesh(new THREE.BoxGeometry(W, wallH, D), barnWallMat);
    mainBody.position.y = wallH * 0.5;
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    barn.add(mainBody);

    // Upper gambrel gable walls (extruded along Z)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-hw, wallH);
    gableShape.lineTo(-kneeX, kneeY);
    gableShape.lineTo(0, peakY);
    gableShape.lineTo(kneeX, kneeY);
    gableShape.lineTo(hw, wallH);
    gableShape.closePath();

    const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: D, bevelEnabled: false });
    gableGeo.translate(0, 0, -D * 0.5);
    const upperBarn = new THREE.Mesh(gableGeo, barnWallMat);
    upperBarn.castShadow = true;
    upperBarn.receiveShadow = true;
    barn.add(upperBarn);

    // Side lean-to eave bump-out on right side (exact silhouette from Cozy Country barn!)
    const leanW = 1.15;
    const leanH = 2.15;
    const lean = new THREE.Mesh(new THREE.BoxGeometry(leanW, leanH, D * 0.72), barnWallMat);
    lean.position.set(hw + leanW * 0.42, leanH * 0.5, -0.2);
    lean.castShadow = true;
    lean.receiveShadow = true;
    barn.add(lean);

    const leanRoofLen = Math.hypot(leanW + 0.35, 0.75);
    const leanRoof = new THREE.Mesh(new THREE.BoxGeometry(leanRoofLen, 0.14, D * 0.78), roofMat);
    leanRoof.position.set(hw + leanW * 0.45, leanH + 0.32, -0.2);
    leanRoof.rotation.z = -Math.atan2(0.75, leanW + 0.35);
    leanRoof.castShadow = true;
    barn.add(leanRoof);

    // 4-panel Gambrel Slate Roof with generous rustic overhang + dark fascia trim
    const roofD = D + 0.76;
    const eaveDrop = 0.24;
    const eaveOut = 0.42;
    const roofPanels = [
      [-hw - eaveOut, wallH - eaveDrop, -kneeX - 0.10, kneeY + 0.08],
      [-kneeX - 0.10, kneeY + 0.08, 0, peakY + 0.14],
      [0, peakY + 0.14, kneeX + 0.10, kneeY + 0.08],
      [kneeX + 0.10, kneeY + 0.08, hw + eaveOut, wallH - eaveDrop],
    ];
    for (const [x0, y0, x1, y1] of roofPanels) {
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.08;
      const panel = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.18, roofD), roofMat);
      panel.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, 0);
      panel.rotation.z = Math.atan2(y1 - y0, x1 - x0);
      panel.castShadow = true;
      panel.receiveShadow = true;
      barn.add(panel);
    }

    // Front gable window & timber door (facing down-valley)
    const frontZ = D * 0.5 + 0.04;
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(2.75, 1.85, 0.14), darkTimberMat);
    winFrame.position.set(-0.65, 1.38, frontZ);
    barn.add(winFrame);

    const winPane = new THREE.Mesh(new THREE.BoxGeometry(2.50, 1.62, 0.16), windowGlassMat);
    winPane.position.set(-0.65, 1.38, frontZ);
    barn.add(winPane);
    windowPanes.push(winPane);

    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.10, 1.68, 0.18), darkTimberMat);
    mullion.position.set(-0.65, 1.38, frontZ);
    barn.add(mullion);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.18, 0.14), darkTimberMat);
    door.position.set(1.85, 1.12, frontZ);
    barn.add(door);

    const barnLight = new THREE.PointLight('#ffb566', 0.2, 16, 1.8);
    barnLight.position.set(0, 1.6, frontZ + 0.6);
    barn.add(barnLight);
    windowLights.push(barnLight);

    group.add(barn);

    // ---- 2. Rustic Split-Rail Wooden Pasture Fence trailing from the Barn ----
    const postGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.15, 6);
    const railGeo = new THREE.BoxGeometry(2.55, 0.09, 0.06);
    const fenceSpans = 9;
    let fx = bx + fBarn.bx * 4.2 + fBarn.tx * 2.5;
    let fz = bz + fBarn.bz * 4.2 + fBarn.tz * 2.5;
    const stepX = fBarn.bx * 1.45 + fBarn.tx * 1.95;
    const stepZ = fBarn.bz * 1.45 + fBarn.tz * 1.95;
    const stepLen = Math.hypot(stepX, stepZ);
    const fenceYaw = Math.atan2(stepX, stepZ);

    for (let i = 0; i <= fenceSpans; i++) {
      const px = fx + (stepX / stepLen) * (i * 2.35);
      const pz = fz + (stepZ / stepLen) * (i * 2.35);
      const py = terrainHeight(px, pz);

      const post = new THREE.Mesh(postGeo, darkTimberMat);
      post.position.set(px, py + 0.48, pz);
      post.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.03;
      post.castShadow = true;
      post.receiveShadow = true;
      group.add(post);

      if (i < fenceSpans) {
        const nx = fx + (stepX / stepLen) * ((i + 1) * 2.35);
        const nz = fz + (stepZ / stepLen) * ((i + 1) * 2.35);
        const ny = terrainHeight(nx, nz);
        const mx = (px + nx) * 0.5;
        const mz = (pz + nz) * 0.5;
        const my = (py + ny) * 0.5;
        const pitch = -Math.atan2(ny - py, 2.35);

        for (const rh of [0.42, 0.82]) {
          const rail = new THREE.Mesh(railGeo, timberMat);
          rail.position.set(mx, my + rh, mz);
          rail.rotation.order = 'YXZ';
          rail.rotation.y = fenceYaw + Math.PI * 0.5;
          rail.rotation.z = -pitch;
          rail.castShadow = true;
          group.add(rail);
        }
      }
    }
  }

  // ---- 3. Rustic Cozy Country Weathered-Timber Plank Footbridge ----
  const bridgeT = originalT(0.495);
  {
    const { p, bx, bz, lvl, hw } = frameAt(bridgeT);
    const halfSpan = hw + 2.8;
    const span = halfSpan * 2;
    const width = 2.25;
    const camberH = 0.66;

    // Anchor both bridge ends flush onto the smooth C2 grassy riverbanks
    const hNeg = Math.max(lvl + 0.16, terrainHeight(p.x - bx * halfSpan, p.z - bz * halfSpan) + 0.04);
    const hPos = Math.max(lvl + 0.16, terrainHeight(p.x + bx * halfSpan, p.z + bz * halfSpan) + 0.04);
    const baseBridgeY = Math.min(hNeg, hPos);
    const deckYAt = (u) => {
      const f = u + 0.5;
      const bankLine = THREE.MathUtils.lerp(hNeg - baseBridgeY, hPos - baseBridgeY, f);
      return bankLine + Math.cos(u * Math.PI) * camberH;
    };

    const bridge = new THREE.Group();
    bridge.position.set(p.x, baseBridgeY, p.z);
    bridge.rotation.y = Math.atan2(bx, bz);

    // Twin rough-hewn timber stringer beams
    for (const side of [-1, 1]) {
      const gx = side * (width * 0.38);
      const pts = [];
      for (let s = 0; s <= 14; s++) {
        const u = s / 14 - 0.5;
        pts.push(new THREE.Vector3(gx, deckYAt(u) - 0.13, u * span));
      }
      const girder = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, 0.105, 6, false),
        darkTimberMat
      );
      girder.castShadow = true;
      girder.receiveShadow = true;
      bridge.add(girder);
    }

    // Irregular rustic timber deck planks
    const planks = 26;
    for (let i = 0; i < planks; i++) {
      const u = (i + 0.5) / planks - 0.5;
      const zPos = u * span;
      const yPos = deckYAt(u);
      const slope = (deckYAt(u + 0.01) - deckYAt(u - 0.01)) / (0.02 * span);
      const pW = width * (0.97 + ((i * 37) % 7) * 0.01);
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(pW, 0.085, (span / planks) * 0.84),
        i % 3 === 0 ? darkTimberMat : timberMat
      );
      plank.position.set(((i * 19) % 5 - 2) * 0.015, yPos, zPos);
      plank.rotation.x = -Math.atan(slope);
      plank.rotation.y = ((i * 23) % 5 - 2) * 0.008;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridge.add(plank);
    }

    // Simple rustic wooden handrail posts & rails
    const postGeo = new THREE.BoxGeometry(0.11, 0.96, 0.11);
    const pierGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.4, 7);
    const postIndices = [0, 6, 12, 19, 25];

    for (const side of [-1, 1]) {
      const xOff = side * (width * 0.5 - 0.11);
      const railPts = [];
      for (let s = 0; s <= 14; s++) {
        const u = s / 14 - 0.5;
        railPts.push(new THREE.Vector3(xOff, deckYAt(u) + 0.88, u * span));
      }

      for (const idx of postIndices) {
        const u = (idx + 0.5) / planks - 0.5;
        const zPos = u * span;
        const yPos = deckYAt(u);
        const post = new THREE.Mesh(postGeo, darkTimberMat);
        post.position.set(xOff, yPos + 0.46, zPos);
        post.castShadow = true;
        bridge.add(post);

        if (idx === 0 || idx === 25 || idx === 12) {
          const pier = new THREE.Mesh(pierGeo, darkTimberMat);
          pier.position.set(xOff * 0.88, yPos - 1.18, zPos * 0.95);
          pier.castShadow = true;
          bridge.add(pier);
        }
      }

      const topRail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 22, 0.048, 6, false),
        timberMat
      );
      topRail.castShadow = true;
      bridge.add(topRail);
    }

    group.add(bridge);
  }

  scene.add(group);

  return {
    group,
    update(t, lanternGlow = 0.15, season = null) {
      void t;
      void season;
      // Barn windows stay dark reflective slate in daylight, warming softly at twilight!
      const glow = Math.max(0, (lanternGlow - 0.65) * 0.85);
      windowGlassMat.emissiveIntensity = glow;
      for (const pt of windowLights) {
        pt.intensity = glow * 1.1;
      }
    },
  };
}
