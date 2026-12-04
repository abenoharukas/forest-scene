# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D woodland & brook engine built with Three.js (`r169`) and zero external art assets, architected around physical light transport, botanical growth rules, and GPU overdraw/fragment discipline inspired by Yuri Artiukh's Codevember 2026 Day 24 (*Nest*).

## 1. Ecological Lattice & Crown Shyness (`src/forestBake.js`, `src/trees.js`)

- **Deterministic Spatial Lattice (`TREE_CELL = 8.8m`)**: Tree sites (`getRawTreeSite(gx, gz)`) are derived purely from integer lattice coordinates rather than sequential global RNG draws. Streaming chunks, shadow/AO bakers, and neighbor queries see identical world coordinates independent of build order.
- **Crown Shyness**: Each tree queries its surrounding lattice neighbors (`getNeighborSites`). Sub-crown limb clouds and trunk lean vectors pull back from shared Voronoi midplanes between adjacent crowns, preserving `0.7m–1.3m` ragged open sky channels where volumetric sun shafts enter the woods.

## 2. Pipe-Model Botanical Trees & Morph LOD (`src/trees.js`, `src/textures.js`)

- **Leonardo da Vinci Pipe Model (`r_parent² = ∑ r_child²`)**: Trees grow recursively from a buttress-flared bole up to a primary fork, spiraling `5–8` ascending primary limbs and `2–3` orders of progressively flattening lateral shoots. Post-order cross-section summation produces natural continuous taper from trunk foot to distal shoots.
- **Bare Inner Limbs & 3D Pleated Leaf-Spray Plates**: Inner `45%` of every primary limb stays bare wood so dark branching boughs read inside the crown. Outer shoots hold `512×512` multi-leaf branchlet sprays (`makeLeafSprayTexture` with pleated midribs, parallel beech veins / ginkgo clefts / palmate maple veins, and dilated `splitAlpha` mipmaps) on V-pleated `4`-triangle 3D plates rather than camera-spinning coin billboards.
- **Seamless Distance Morph LOD (`22m → 54m`)**: In the vertex shader, `56%` of leaf sprays (`keepRank > 0.44`) smoothly retract into their shoot attachment pivot `aSprayPivot` to zero area, while the remaining `44%` expand `1.42×` to preserve optical crown density with zero popping.

## 3. Continuous Deep Opacity, Ground Contact AO & Volumetric Air (`src/forestBake.js`, `src/toon.js`, `src/world.js`)

- **4-Channel Continuous Deep Opacity Map (`uDeepSunMap`, `256×256` `RGBA16F`)**: Splatted in `< 10ms` in sun-ray orthographic space (`[zEntry, zExit, leafOpticalDepth, barkOpticalDepth]`, with 1-texel boundary dilation for clean hardware bilinear filtering).
  - Outer leaves receive crisp warm sunlight; mid/inner crown leaves receive chlorophyll-filtered emerald transmitted light (`dom.y`) plus subsurface golden backlight; trunks, grass, boulders, and brook water receive continuous dappled canopy shadows.
- **Ground Sky-AO & Contact-AO Map (`uGroundBakeMap`, `256×256` `RGBA8`)**: Encodes overhead canopy sky occlusion (`skyAO`), tight trunk-flare & boulder-footprint contact darkening (`contactAO`), and green canopy bounce so trunks, stones, grass roots, and wildflowers sit rooted in the soil.
- **Volumetric Sun Shafts & Aerial Perspective (`applyForestAirLight`)**: Leaves the first `8.0m` from the camera crystal-clear to preserve foreground contrast, marches `10` interleaved-gradient-noise jittered steps (`8m → 128m`) through height-thinning drifting mist sampling `uDeepSunMap` once per step with Henyey-Greenstein forward scattering (`g = 0.66`), and blends distant `32m → 700m` ridges into directional horizon haze.

## 4. GPU Frame Budget, MSAA & Layer-Isolated Refraction (`src/postprocess.js`, `src/stream.js`, `src/streaming.js`)

- **WebGL2 `4× MSAA` + `alphaToCoverage`**: `EffectComposer` renders into a `4×` multisampled `HalfFloatType` target while all `alphaTest` foliage enables `alphaToCoverage: true`, eliminating binary cutout aliasing while keeping hardware Early-Z active.
- **Nearest-First Chunk Ordering (`src/streaming.js`)**: Loaded cells update negative `renderOrder` (`-92 .. -1`) outward from the camera so near trunks, crowns, and terrain prime the depth buffer before distant cells shade.
- **Layer-Isolated Brook Refraction (`REFRACT_LAYER = 1`)**: `stream.captureRefraction` frustum-checks the water mesh first and renders **only** wet riverbed ground tiles, boulders, and submerged cobbles on `REFRACT_LAYER`, skipping `100%` of trees, grass, wildflowers, shrubs, garden architecture, sky, and particles (`> 90%` mesh & draw-call reduction vs. full-scene refraction).

## 5. Feathered Woodland Birds & Crafted Props (`src/particles.js`, `src/garden.js`)

- **155-Feather Articulated Birds (`src/particles.js`)**: Built from `22` slotted primaries/secondaries and `50` stacked dark coverts per wing plus `11` fanned tail rectrices. A GPU 3-bone travelling wave drives slow deep downstrokes, tucked upstrokes with primary-shaft slotting, and long banking glides, with golden backlit feather transmission and dark barring.
- **Japanese Cedar Bridge & Granite Lanterns (`src/garden.js`)**: Twin arched structural girders, woodgrain planks, abutment piers, bronze *giboshi* finials, and lathe-carved mossy granite *tōrō* lanterns.
