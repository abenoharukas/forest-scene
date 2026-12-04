import * as THREE from 'three';
import { streamCurve, levelAt, halfWidthAt, originalT } from './streamPath.js';
import { terrainHeight } from './terrain.js';
import { makeWoodTexture, makeRockTexture } from './textures.js';

// Crafted Japanese Woodland Architecture (`src/garden.js`):
//   - Arched cedar footbridge with curved structural arch girders, chamfered
//     woodgrain planks, abutment piers rooted in the banks, and Giboshi finials.
//   - Carved mossy granite Kasuga/Yukimi Tōrō stone lanterns with curved eaves.

export function createGarden(scene) {
  const group = new THREE.Group();
  const lanternCores = [];
  const lanternLights = [];
  const lilyPads = [];

  const cedarTex = makeWoodTexture({ base: '#785236', grain: '#492e1b', highlight: '#9d7250' });
  const darkCedarTex = makeWoodTexture({ base: '#513622', grain: '#2e1c10', highlight: '#6e4c33' });
  const graniteTex = makeRockTexture();

  const woodMat = new THREE.MeshStandardMaterial({
    map: cedarTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: darkCedarTex,
    roughness: 0.90,
    metalness: 0.0,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: graniteTex,
    color: new THREE.Color('#b6b2a6'),
    roughness: 0.93,
    metalness: 0.0,
  });
  const mossStoneMat = new THREE.MeshStandardMaterial({
    map: graniteTex,
    color: new THREE.Color('#8e9c7c'),
    roughness: 0.95,
    metalness: 0.0,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3b4238'),
    roughness: 0.55,
    metalness: 0.35,
  });
  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fff3d1'),
    emissive: new THREE.Color('#ffb658'),
    emissiveIntensity: 0.9,
    roughness: 0.4,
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

  // ---- 1. Crafted Arched Japanese Cedar Footbridge (Soribashi) ----
  const bridgeT = originalT(0.495);
  {
    const { p, bx, bz, lvl, hw } = frameAt(bridgeT);
    const span = (hw + 2.6) * 2;
    const width = 2.4;
    const archHeight = 1.62;
    const bridge = new THREE.Group();
    bridge.position.set(p.x, lvl + 0.24, p.z);
    bridge.rotation.y = Math.atan2(bx, bz);

    // Twin curved main structural arch girders beneath deck
    for (const side of [-1, 1]) {
      const gx = side * (width * 0.42);
      const girderPts = [];
      for (let s = 0; s <= 16; s++) {
        const u = s / 16 - 0.5;
        girderPts.push(new THREE.Vector3(gx, Math.cos(u * Math.PI) * archHeight - 0.14, u * span));
      }
      const girderCurve = new THREE.CatmullRomCurve3(girderPts);
      const girderGeo = new THREE.TubeGeometry(girderCurve, 28, 0.11, 8, false);
      const girder = new THREE.Mesh(girderGeo, darkWoodMat);
      girder.castShadow = true;
      girder.receiveShadow = true;
      bridge.add(girder);
    }

    // Timber deck planks + transverse crossbeams
    const planks = 24;
    const plankGeo = new THREE.BoxGeometry(width, 0.09, (span / planks) * 0.88);
    const crossGeo = new THREE.BoxGeometry(width * 0.96, 0.11, 0.14);
    for (let i = 0; i < planks; i++) {
      const u = (i + 0.5) / planks - 0.5;
      const zPos = u * span;
      const yPos = Math.cos(u * Math.PI) * archHeight;
      const slope = -Math.sin(u * Math.PI) * ((archHeight * Math.PI) / span);
      const rotX = -Math.atan(slope);

      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(0, yPos, zPos);
      plank.rotation.x = rotX;
      plank.castShadow = true;
      plank.receiveShadow = true;
      bridge.add(plank);

      if (i % 4 === 0) {
        const beam = new THREE.Mesh(crossGeo, darkWoodMat);
        beam.position.set(0, yPos - 0.08, zPos);
        beam.rotation.x = rotX;
        beam.castShadow = true;
        bridge.add(beam);
      }
    }

    // Railing posts with Giboshi bronze cap finials + top & middle rails + bank piers
    const postGeo = new THREE.CylinderGeometry(0.075, 0.085, 1.06, 8);
    const capGeo = new THREE.SphereGeometry(0.092, 10, 8);
    capGeo.scale(1, 1.28, 1);
    const pierGeo = new THREE.CylinderGeometry(0.11, 0.13, 2.2, 8);
    const postIndices = [0, 5, 11, 12, 18, 23];

    for (const side of [-1, 1]) {
      const xOff = side * (width * 0.5 - 0.13);
      const topRailPts = [];
      const midRailPts = [];

      for (let s = 0; s <= 16; s++) {
        const u = s / 16 - 0.5;
        const zPos = u * span;
        const yPos = Math.cos(u * Math.PI) * archHeight;
        topRailPts.push(new THREE.Vector3(xOff, yPos + 0.96, zPos));
        midRailPts.push(new THREE.Vector3(xOff, yPos + 0.52, zPos));
      }

      for (const idx of postIndices) {
        const u = (idx + 0.5) / planks - 0.5;
        const zPos = u * span;
        const yPos = Math.cos(u * Math.PI) * archHeight;

        const post = new THREE.Mesh(postGeo, darkWoodMat);
        post.position.set(xOff, yPos + 0.52, zPos);
        post.castShadow = true;
        post.receiveShadow = true;
        bridge.add(post);

        const cap = new THREE.Mesh(capGeo, bronzeMat);
        cap.position.set(xOff, yPos + 1.09, zPos);
        cap.castShadow = true;
        bridge.add(cap);

        // Anchor abutment timber piles firmly into both riverbanks
        if (idx === 0 || idx === 23) {
          const pier = new THREE.Mesh(pierGeo, darkWoodMat);
          pier.position.set(xOff * 0.92, yPos - 1.05, zPos * 0.94);
          pier.castShadow = true;
          pier.receiveShadow = true;
          bridge.add(pier);
        }
      }

      const topRail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topRailPts), 28, 0.052, 8, false),
        woodMat
      );
      topRail.castShadow = true;
      bridge.add(topRail);

      const midRail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(midRailPts), 28, 0.032, 6, false),
        darkWoodMat
      );
      midRail.castShadow = true;
      bridge.add(midRail);
    }

    group.add(bridge);
  }

  // ---- 2. Carved Mossy Granite Stone Lanterns (Tōrō) ----
  const roofProfile = [
    new THREE.Vector2(0.001, 0.48),
    new THREE.Vector2(0.14, 0.36),
    new THREE.Vector2(0.38, 0.16),
    new THREE.Vector2(0.72, 0.04),
    new THREE.Vector2(0.70, 0.0),
    new THREE.Vector2(0.001, 0.0),
  ];
  const kasagiGeo = new THREE.LatheGeometry(roofProfile, 6);
  kasagiGeo.computeVertexNormals();

  function addLantern(x, z, scale = 1.0, addLight = false) {
    const y = terrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y - 0.04, z);
    g.scale.setScalar(scale);

    // Embedded mossy stone plinth + lotus pedestal (Kiso & Chūdai)
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.62, 0.32, 6), mossStoneMat);
    plinth.position.y = 0.16;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.14, 8), stoneMat);
    collar.position.y = 0.38;
    collar.castShadow = true;
    g.add(collar);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 1.02, 10), stoneMat);
    pillar.position.y = 0.94;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    g.add(pillar);

    const chudai = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.26, 0.22, 6), mossStoneMat);
    chudai.position.y = 1.54;
    chudai.castShadow = true;
    g.add(chudai);

    // Warm paper-screen firebox (Hibukuro) with corner stone mullions
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.40, 6), coreMat);
    core.position.y = 1.85;
    g.add(core);
    lanternCores.push(core);

    const mullionGeo = new THREE.BoxGeometry(0.055, 0.42, 0.055);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const m = new THREE.Mesh(mullionGeo, stoneMat);
      m.position.set(Math.cos(a) * 0.26, 1.85, Math.sin(a) * 0.26);
      m.rotation.y = -a;
      m.castShadow = true;
      g.add(m);
    }

    // Curved pagoda eave roof (Kasagi) + Hōju sacred jewel finial
    const roof = new THREE.Mesh(kasagiGeo, mossStoneMat);
    roof.position.y = 2.05;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    const hoju = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), stoneMat);
    hoju.scale.set(1, 1.35, 1);
    hoju.position.y = 2.60;
    g.add(hoju);

    if (addLight) {
      const pt = new THREE.PointLight('#ffb866', 0.8, 18, 1.8);
      pt.position.set(0, 1.85, 0);
      g.add(pt);
      lanternLights.push(pt);
    }

    group.add(g);
  }

  {
    const fBridge = frameAt(bridgeT);
    const off = fBridge.hw + 3.4;
    addLantern(fBridge.p.x + fBridge.bx * off + fBridge.tx * 2.2, fBridge.p.z + fBridge.bz * off + fBridge.tz * 2.2, 0.95, true);
    addLantern(fBridge.p.x - fBridge.bx * off - fBridge.tx * 2.2, fBridge.p.z - fBridge.bz * off - fBridge.tz * 2.2, 0.95, true);

    const fLake = frameAt(originalT(0.42));
    addLantern(fLake.p.x - fLake.bx * (fLake.hw + 3.6), fLake.p.z - fLake.bz * (fLake.hw + 3.6), 1.05, true);

    const fPool = frameAt(originalT(0.365));
    addLantern(fPool.p.x - fPool.bx * (fPool.hw + 3.2), fPool.p.z - fPool.bz * (fPool.hw + 3.2), 0.9, false);
  }

  // ---- 3. Natural Mossy Stepping-Stone Garden Path ----
  {
    const stoneGeo = new THREE.CylinderGeometry(0.62, 0.72, 0.16, 10);
    const steps = 16;
    const stones = new THREE.InstancedMesh(stoneGeo, mossStoneMat, steps);
    stones.receiveShadow = true;
    stones.castShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < steps; i++) {
      const t = THREE.MathUtils.lerp(originalT(0.38), originalT(0.49), i / (steps - 1));
      const f = frameAt(t);
      const lat = -(f.hw + 2.8 + Math.sin(i * 0.9) * 0.7);
      const x = f.p.x + f.bx * lat;
      const z = f.p.z + f.bz * lat;
      const y = terrainHeight(x, z);
      dummy.position.set(x, y + 0.02, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.06, Math.random() * Math.PI, (Math.random() - 0.5) * 0.06);
      const s = 0.85 + Math.random() * 0.38;
      dummy.scale.set(s, 1, s * (0.76 + Math.random() * 0.32));
      dummy.updateMatrix();
      stones.setMatrixAt(i, dummy.matrix);
    }
    stones.instanceMatrix.needsUpdate = true;
    group.add(stones);
  }

  // ---- 4. Crafted Cedar Viewing Bench ----
  {
    const f = frameAt(originalT(0.42));
    const lat = -(f.hw + 4.4);
    const bx = f.p.x + f.bx * lat;
    const bz = f.p.z + f.bz * lat;
    const by = terrainHeight(bx, bz);
    const bench = new THREE.Group();
    bench.position.set(bx, by - 0.03, bz);
    bench.rotation.y = Math.atan2(f.bx, f.bz);

    for (let k = -1; k <= 1; k++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.075, 0.21), woodMat);
      slat.position.set(0, 0.52, k * 0.24);
      slat.castShadow = true;
      slat.receiveShadow = true;
      bench.add(slat);
    }

    const back = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.36, 0.075), woodMat);
    back.position.set(0, 0.88, -0.34);
    back.rotation.x = -0.15;
    back.castShadow = true;
    bench.add(back);

    const legGeo = new THREE.BoxGeometry(0.13, 0.56, 0.62);
    for (const sx of [-0.96, 0.96]) {
      const leg = new THREE.Mesh(legGeo, darkWoodMat);
      leg.position.set(sx, 0.26, 0);
      leg.castShadow = true;
      leg.receiveShadow = true;
      bench.add(leg);
    }
    group.add(bench);
  }

  // ---- 5. Floating Waterlilies & Lotus Blossoms ----
  {
    const padGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.022, 16, 1, false, 0, Math.PI * 1.82);
    const padMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3a6f3c'),
      roughness: 0.72,
    });
    const lotusMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f5bccd'),
      emissive: new THREE.Color('#5c1f32'),
      emissiveIntensity: 0.10,
      roughness: 0.5,
    });
    const petalGeo = new THREE.ConeGeometry(0.075, 0.22, 6);

    const clusters = [
      { t: originalT(0.415), lat: -4.8, count: 7 },
      { t: originalT(0.435), lat: 5.2, count: 6 },
      { t: originalT(0.16), lat: 2.2, count: 5 },
      { t: originalT(0.70), lat: -3.5, count: 6 },
    ];

    for (const cl of clusters) {
      const f = frameAt(cl.t);
      for (let i = 0; i < cl.count; i++) {
        const px = f.p.x + f.bx * cl.lat + (Math.random() - 0.5) * 3.8;
        const pz = f.p.z + f.bz * cl.lat + (Math.random() - 0.5) * 3.8;
        const padGroup = new THREE.Group();
        const baseY = f.lvl + 0.022;
        padGroup.position.set(px, baseY, pz);
        padGroup.rotation.y = Math.random() * Math.PI * 2;
        const sc = 0.75 + Math.random() * 0.62;
        padGroup.scale.setScalar(sc);

        const pad = new THREE.Mesh(padGeo, padMat);
        pad.receiveShadow = true;
        padGroup.add(pad);

        let flower = null;
        if (i % 2 === 0) {
          flower = new THREE.Group();
          flower.position.y = 0.04;
          for (let p = 0; p < 8; p++) {
            const ang = (p / 8) * Math.PI * 2;
            const petal = new THREE.Mesh(petalGeo, lotusMat);
            petal.position.set(Math.cos(ang) * 0.06, 0.06, Math.sin(ang) * 0.06);
            petal.rotation.z = -Math.cos(ang) * 0.55;
            petal.rotation.x = Math.sin(ang) * 0.55;
            flower.add(petal);
          }
          padGroup.add(flower);
        }

        group.add(padGroup);
        lilyPads.push({ mesh: padGroup, flower, baseScale: sc, baseY, phase: Math.random() * Math.PI * 2 });
      }
    }
  }

  scene.add(group);

  return {
    group,
    update(t, lanternGlow = 0.85, season = null) {
      coreMat.emissiveIntensity = lanternGlow;
      for (const pt of lanternLights) {
        pt.intensity = lanternGlow * 0.95;
      }
      const sSpr = season ? season.x : 0;
      const sSum = season ? season.y : 0;
      const sAut = season ? season.z : 0;
      const sWin = season ? season.w : 1;
      const padVisScale = 0.92 * sSpr + 1.0 * sSum + 0.78 * sAut + 0.0 * sWin;
      const bloomScale = THREE.MathUtils.clamp(sSpr * 0.95 + sSum * 1.0, 0, 1);

      for (const lp of lilyPads) {
        lp.mesh.visible = padVisScale > 0.04;
        if (!lp.mesh.visible) continue;
        lp.mesh.scale.setScalar(lp.baseScale * padVisScale);
        lp.mesh.position.y = lp.baseY + Math.sin(t * 1.6 + lp.phase) * 0.014;
        lp.mesh.rotation.z = Math.sin(t * 1.2 + lp.phase) * 0.022;
        if (lp.flower) {
          lp.flower.visible = bloomScale > 0.05;
          if (lp.flower.visible) lp.flower.scale.setScalar(bloomScale);
        }
      }
    },
  };
}
