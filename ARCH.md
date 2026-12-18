# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D pastoral meadow, woodland & mountain-brook scene built with Three.js (`r169`) and zero external 3D/texture assets, calibrated directly to the **Cozy Country** (*Protopop Games*) visual & 3D modeling benchmark.

## 1. Unified $C^2$ Smooth River-Valley Terrain (`src/streamPath.js`, `src/terrain.js`, `src/ground.js`)

- **100% Voronoi-Free Compact-Kernel & Softmin River Field (`smoothTerrainStreamField`)**:
  - Eliminates discrete `argmin` (`ti`) Voronoi discontinuities at river bends and lateral waterfall bank cliffs by evaluating compactly supported $C^2$ radial bell kernels $(1 - r^2 / R^2)^3$ (`R_MACRO = 145m`, `R_NEAR = 28m`) via an X-bucket spatial index, paired with a normalized Log-Sum-Exp Softmin distance (`BETA = 0.28`).
  - **Signed-Shoreline $C^2$ Cross-Section (`s = d - bed`)**: Meets the local waterline smoothly at `s = 0` (`lvlChannel - 0.04`), dishes gently down `1.18m–1.62m` into the wet cobble streambed for `s < 0`, and rises smoothly (`max dry-land slope = 0.375` / `20.5°`) across rolling grassy banks and upland knolls for `s > 0`.
- **Intimate Mountain Brook Scale**:
  - Half-width `3.5m–10.2m` (`NECK = 3.8`, `OPEN = 10.6`), bringing both flower-filled grassy banks, overhanging shrubs, and streamside trees into intimate framing around the foamy rocky cascades.

## 2. Studio-Grade 3D Tree Architecture (`src/trees.js`, `src/textures.js`, `src/forestBake.js`)

- **Smooth Catmull-Rom Spline Wood Limbs (`appendSplineBranch`)**:
  - Trunks, low-forking ascending broadleaf leaders, secondary limbs, and drooping pine boughs are swept along continuous `CatmullRomCurve3` splines using parallel-transport frames, root fluting, and smooth radius taper (zero rigid straight-pipe kinks).
- **3-Shell Fine-Leaf Multi-Puff Broadleaves (`beech`, `ginkgo`, `mapleOrange`, `sapling`, `farBeech`, `farGold`)**:
  - Slender dark-umber trunks (`trunkR = 0.070m–0.120m`) forking low (`1.3m–1.9m`) into curved inner branches visible inside deep shadow pockets.
  - 9–11 organic sub-puffs + 2 deep interior core puffs populated with compact `0.70m–1.10m` `2×2` cambered botanical sprig rosettes (`makeCozyBroadleafTexture`: ~95 ovate-pointed leaves with dilated RGB alpha-bleed, `alphaTest: 0.40`, `alphaToCoverage: true`) and **Puff-Dome Spherical Normal Proxies** (`aMacroCrown.xyz`):
    - **Inner Core Shell**: Deep dark-olive interior depth (`#23340d`, `hollow = 0.68..0.95`).
    - **Mid Cushion Shell**: Rich olive-meadow body (`#6c8324`).
    - **Feathery Rim Shell**: Sunlit golden-chartreuse individual outer leaves (`#b8c244`–`#c8cc52`) with subtle backlit subsurface translucency.
- **Plush 3D Drooping-Hood Conifer Pines (`spruce`, `tallSpruce`, `farSpruce`)**:
  - Positioned on mid-to-upper ridges (`bankDist > 16m`) with `14.4m–17.8m` straight dark-umber trunks peeking between staggered bough tiers.
  - Slender curved bough twigs stop at `76%` reach underneath **3D Arched Conifer Needle-Hoods** (cambered top pad + `±40°` drooping side needle skirts + spine crest tuft) clothed continuously from `0.24` to `0.86` reach in `makeCozyPineBoughTexture` (3-pass layered needle fans so mipmaps remain plush and velvety without bare horizontal sticks or noisy dots).

## 3. True 3D Sculpted Botanical Undergrowth & Lush Silky Grass (`src/foliage.js`, `src/grass.js`)

- **Zero 2D Sticker Cards in `src/foliage.js`** — all 4 undergrowth families are pure 3D vertex-colored opaque instanced botanical meshes (`inStructureFootprint` keeps bridge planks & barn foundations clean):
  - **3D Pastel-Pink Lupine / Foxglove Racemes (`build3DLupineGeo`)**: 3 curved 3D olive stems + 5 V-folded basal lance leaves + `50` plump 3D 5-sided bell florets (`#b6629c -> #ef9fd6 -> #fff0fa`) in sweeping contour drifts along both grassy banks.
  - **3D 6-Petal Creamy-White Meadow Wildflowers (`build3DDaisyGeo`)**: 4 curved 3D stems topped with 6-petal 3D cupped white blossoms (`#fbfcf6`) around raised 3D golden pollen domes (`#f0ca44`).
  - **3D Arching Streamside Golden-Catkin Reeds & Sedges (`build3DCatkinReedGeo`, `build3DSedgeClumpGeo`)**: Curved 3D stalks with willow-lance leaves and 3D golden-ochre catkin buds (`#eee086`) leaning over the rocky brook.
  - **3D 180-Leaf Phyllotaxis Meadow Shrubs (`build3DLeafyShrubGeo`)**: 6 curved 3D woody stems + `180` individual 3D dihedral V-folded pointed leaves across 7 sub-rosettes in deep olive (`#1d300a -> #7ea030`) and sunlit chartreuse (`#314612 -> #adbc42`).
- **Continuous Tall Silky Grass Carpet (`src/grass.js`, `src/toon.js`)**:
  - `225,000+` streamed `11`-blade curved grass tufts (`0.45m–0.88m`, `RADIUS.grass = 190m`), scaled cleanly inside `<begin_vertex>` for WebGL2 compatibility, glowing warm golden-olive (`#8ba834`–`#b8cf4e`) in sun with crisp `#2c4414` cast tree shadows.

## 4. Chiseled Faceted Limestone Rocks, Clear Sky & Pastoral Landmarks (`src/stream.js`, `src/world.js`, `src/garden.js`, `src/postprocess.js`)

- **Chiseled Angular Limestone Boulders & Outcrops (`src/stream.js`)**:
  - 14-plane geological cleavage cuts + stepped sedimentary ledges (`buildSculptedRockGeo`) shaded by blending `74%` geometric triangle face normal (`cross(dFdx(vRockWPos), dFdy(vRockWPos))`) with `26%` vertex bevel normal across a 3-value cool ash-limestone ramp (`#b6bcbf` sunlit top -> `#7c868e` oblique -> `#525e68` cool shadow, smooth submerged transition without black waterline crush) and horizontal slab proportions.
  - Clear mountain-slate brook water (`REFRACT_LAYER = 1`), frothy whitewater rapids, and billowing cascade spray mist (`buildStreamMist`).
- **Clear Pastoral Sky & Crisp 4x MSAA Output (`src/world.js`, `src/forestBake.js`, `src/postprocess.js`)**:
  - Saturated pastoral blue sky (`#5187b4 -> #78a8ce -> #a6c8e0`) with **zero milky fog from `0m` to `180m`** so hilltop pines and broadleaves retain full dark-olive contrast against the sky.
  - HalfFloat 4x MSAA `RenderPass` + subtle water-glint-only `UnrealBloomPass` (`strength = 0.038, threshold = 1.12`) + neutral-hue `CozyOutputShader`.
- **Pastoral Landmarks (`src/garden.js`)**:
  - Hilltop weathered red clapboard **Gambrel Barn** (`#6b251f` walls, `#2c3136` 4-panel slate gambrel roof, dark glazed window, stone plinth, split-rail wooden pasture fence) perched on the upper-left grassy ridge, plus a bank-anchored weathered timber plank footbridge.
