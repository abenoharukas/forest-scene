# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D mixed-media watercolor woodland & stream canvas built with Three.js (`r169`) and zero external art assets, implementing `@madebywild`'s 7-stage **Mixed Media on Digital Canvas** pipeline alongside layer-isolated GPU refraction and spatial streaming.

## 1. Mixed-Media Watercolor & Gouache Brush Assets (`src/textures.js`)

- **Expressive Brush-Stroke Sprites (`makeWatercolorStrokeTexture`)**: Synthesizes `512×512` sweeping conifer bough fans (`style: 'spruce'`) and rounded mop-brush foliage clusters (`style: 'broadleaf'`) via `drawSingleWatercolorDab`: 3-pass translucent glaze buildup, irregular puddle wobble, dry-brush bristle splits, internal water-bloom spots, wet-edge pigment meniscus darkening, and `14px` radial RGB dilation (`splitAlpha`) for clean mipmaps.
- **300gsm Cold-Press Cotton Paper Map (`makePaperTexture`)**: Tileable `512×512` linear texture encoding cold-press cotton dimples (`R`), fine directional cellulose tooth (`G` to break graphite pencil lines), and handmade sizing mottling (`B`).

## 2. `1 BASE MODEL → 2 POINTS → 3 STROKES` Woodland (`src/forestBake.js`, `src/trees.js`)

- **Deterministic Lattice (`TREE_CELL = 9.2m`)**: Pure coordinate-hashed tree sites (`getRawTreeSite`) populate tiered conical spruces (`spruce`, `tallSpruce`, `sapling`, `farSpruce` ~52%) alongside painterly broadleaves (`beech`, `ginkgo`, `mapleOrange`, `farBeech`, `farGold` ~48%) with neighbor Crown Shyness.
- **Scalloped Conifer Tiers & Broadleaf Clouds**:
  - `growWatercolorSpruceVariant`: 12–15 drooping horizontal bough whorls sweeping nearly to the ground plus upward-flicked spire apex strokes (`~270` bold brush strokes = `~540` tris/tree for `120fps` headroom).
  - `growWatercolorBroadleafVariant`: Pipe-Model tapered bole & bare inner limbs holding airy sub-crown clouds of sweeping mop-brush dabs (`~230` strokes/tree).
- **`5 FLATTENED` Seamless Volume Normals**: Stroke cards encode smooth macro-crown volume normals (`aMacroCrown` & `normal`) instead of flat card normals, eliminating 3D X-intersection seams so overlapping brush marks fuse into continuous 2D painted washes while retaining full 3D parallax.

## 3. `4 WET COLOR` Glazes, Pooled Cobalt Shadows & `Winter` Canvas (`src/toon.js`, `src/world.js`, `src/forestBake.js`)

- **3-Band Watercolor Glaze & Meniscus Ring**: Canopy and terrain shading quantizes smoothly into sunlit paper-reserve glazes, luminous mid washes, and cool ultramarine/cobalt shadow washes, accented by a wet-edge pigment meniscus darkening ring along wash & cast-shadow boundaries warped by `wcPaperBleed`.
- **Dual-Season `Winter` Canvas (`uWinterMix`)**: Boots directly into `@madebywild`'s snowy cold-press cotton paper palette (`#efede5` paper sky & snow banks, `#adc4e2 → #6f90bf → #3e5c94` periwinkle-cobalt spruces, `#7490bc` pooled cobalt snow cast shadows, snow-capped boulders/bridge/lanterns, and `1,250` falling opaque white gouache snow specks), and transitions smoothly to `Golden`, `Morning`, `Noon`, and `Twilight` watercolor washes.

## 4. `6 OUTLINE` + `7 PAPER OVERLAY` & GPU Efficiency (`src/postprocess.js`, `src/stream.js`, `src/streaming.js`)

- **`WatercolorPaperPass` (`src/postprocess.js`)**: Runs after `4× MSAA` `HalfFloatType` rendering, half-res `UnrealBloomPass`, and `OutputPass` to apply `~0.55px` capillary fiber bleed, wobbly hand-tremor `2B` graphite pencil contours (`#544d45`) broken by paper tooth (`paper.g`), cold-press valley pigment granulation (`paper.r`), and warm cotton-paper reserve highlights.
- **Layer-Isolated Brook Refraction (`REFRACT_LAYER = 1`)**: `stream.captureRefraction` frustum-checks the water ribbon and renders only wet riverbed ground tiles, boulders, and submerged cobbles (`98.2%` mesh reduction vs. full-scene redraw), paired with nearest-first negative `renderOrder` (`-92 .. -1`) for hardware Early-Z.

## 5. Gouache Particles, Snowy Owls & Garden Props (`src/particles.js`, `src/garden.js`)

- **155-Feather Articulated Woodland / Snowy Owls**: GPU 3-bone wing-wave kinematics, slotted outer primaries, flap-glide flight cycles, and seasonal plumage transition.
- **Cedar Footbridge & Granite Lanterns**: Arched structural girders, chamfered planks, *giboshi* finials, and lathe-carved *tōrō* stone lanterns.
