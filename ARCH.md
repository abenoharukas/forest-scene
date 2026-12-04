# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D four-season mixed-media watercolor woodland & stream canvas built with Three.js (`r169`) and zero external art assets, implementing `@madebywild`'s 7-stage **Mixed Media on Digital Canvas** pipeline across **Spring, Summer, Autumn, and Winter**.

## 1. Mixed-Media Watercolor & Gouache Brush Assets (`src/textures.js`)

- **Expressive Brush-Stroke Sprites (`makeWatercolorStrokeTexture`)**: Synthesizes `512×512` sweeping conifer bough fans (`style: 'spruce'`) and rounded mop-brush foliage clusters (`style: 'broadleaf'`) via `drawSingleWatercolorDab`: 3-pass translucent glaze buildup, irregular puddle wobble, dry-brush bristle splits, internal water-bloom spots, wet-edge pigment meniscus darkening, and `14px` radial RGB dilation (`splitAlpha`).
- **300gsm Cold-Press Cotton Paper Map (`makePaperTexture`)**: Tileable `512×512` linear texture encoding cold-press cotton dimples (`R`), fine directional cellulose tooth (`G` to break graphite pencil lines), and handmade sizing mottling (`B`).

## 2. `1 BASE MODEL → 2 POINTS → 3 STROKES` Woodland (`src/forestBake.js`, `src/trees.js`)

- **Deterministic Lattice (`TREE_CELL = 9.2m`)**: Pure coordinate-hashed tree sites (`getRawTreeSite`) populate tiered conical spruces (`spruce`, `tallSpruce`, `sapling`, `farSpruce` ~52%) alongside Pipe-Model broadleaves (`beech`, `ginkgo`, `mapleOrange`, `farBeech`, `farGold` ~48%) with neighbor Crown Shyness.
- **Scalloped Conifer Tiers & Broadleaf Clouds**:
  - `growWatercolorSpruceVariant`: 12–15 drooping horizontal bough whorls sweeping nearly to the ground plus upward-flicked spire apex strokes (`~270` bold brush strokes = `~540` tris/tree for `120fps` headroom).
  - `growWatercolorBroadleafVariant`: Tapered bole & bare inner limbs holding airy sub-crown clouds of sweeping mop-brush dabs (`~230` strokes/tree), gently thinning (`0.72×`) in Winter to reveal snow-dusted limbs.
- **`5 FLATTENED` Seamless Volume Normals**: Stroke cards encode smooth macro-crown volume normals (`aMacroCrown` & `normal`) instead of flat card normals, eliminating 3D X-intersection seams so overlapping brush marks fuse into continuous 2D painted washes while retaining full 3D parallax.

## 3. Four-Season `4 WET COLOR` Glazes & Light Moods (`src/toon.js`, `src/world.js`, `src/forestBake.js`)

- **Continuous Four-Season Vector (`uSeason = vec4(spring, summer, autumn, winter)`)**: Crossed with three light moods (`Day`, `Golden`, `Twilight` with warm *tōrō* stone-lantern point lighting):
  - **Spring**: Mountain Sakura blush-pink & coral blossoms (`ginkgo` / `maple` roles), tender sprout celadon-chartreuse beeches, misty jade-pine spruces, sakura petals floating on the brook, and fluttering sakura cherry petals in the air.
  - **Summer**: Plein-air Ghibli sap-green, viridian & emerald crowns, lush wildflowers & blooming waterlilies, deep Prussian-blue/teal pooled cast shadows, and sunlit golden pollen motes.
  - **Autumn**: Gamboge-gold ginkgos, fiery vermilion/crimson maples, warm amber beeches, smoky slate-indigo spruces, golden-ochre turf, and swirling autumn leaves on air and water.
  - **Winter**: `@madebywild`'s snowy cold-press cotton paper palette (`#efede5` paper sky & snow banks, `#adc4e2 → #6f90bf → #3e5c94` periwinkle-cobalt spruces, `#7490bc` pooled cobalt snow shadows, snow-capped boulders/bridge/lanterns, and `1,250` falling opaque white gouache snow specks).
- **3-Band Glaze & Wet-Edge Meniscus Ring**: Shades canopies and terrain into sunlit paper-reserve glazes, mid washes, and cool mineral shadows with a wet-edge pigment darkening ring warped by `wcPaperBleed`.

## 4. `6 OUTLINE` + `7 PAPER OVERLAY` & GPU Efficiency (`src/postprocess.js`, `src/stream.js`, `src/streaming.js`)

- **`WatercolorPaperPass` (`src/postprocess.js`)**: Runs after `4× MSAA` `HalfFloatType` rendering, half-res `UnrealBloomPass`, and `OutputPass` to apply `~0.55px` capillary fiber bleed, wobbly hand-tremor `2B` graphite pencil contours (`#544d45`) broken by paper tooth (`paper.g`), cold-press valley pigment granulation (`paper.r`), and warm cotton-paper reserve highlights.
- **Layer-Isolated Brook Refraction (`REFRACT_LAYER = 1`)**: `stream.captureRefraction` frustum-checks the water ribbon and renders only wet riverbed ground tiles, boulders, and submerged cobbles (`98.2%` mesh reduction vs. full-scene redraw), paired with nearest-first negative `renderOrder` (`-92 .. -1`) for hardware Early-Z.
