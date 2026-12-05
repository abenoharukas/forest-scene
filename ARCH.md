# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D four-season mixed-media watercolor woodland & stream canvas built with Three.js (`r169`) and zero external art assets, faithfully implementing the 7-stage **Mixed-Media Digital Watercolor** pipeline from `https://tree.by.wild.builders/` (`@madebywild`) generalized across **Spring, Summer, Autumn, and Winter** and **Day, Golden, and Twilight**.

## 1. Beer-Lambert Subtractive Pigment Optics (`src/forestBake.js`, `src/toon.js`, `src/postprocess.js`)

- **Optical Absorption Density (`wcToAbsorb` & `wcAbsorbToLinear`)**: Colors are authored and mixed as physical optical absorption density `d = -log(max(srgb, 0.01)) / inkStrength` rather than additive RGB. Overlapping strokes and cast shadows add absorption density and resolve via subtractive Beer-Lambert transmittance `color = sheetAt(px) * exp(-absb)` with hue-preserving dark rolloff `absb *= uDarkest * (1.0 - exp(-grey / uDarkest)) / grey`.
- **Reserve-White Cold-Press Paper (`#f5f3f0`)**: Unpainted sunlit snow and winter sky carry `absb ≈ 0` (`exp(-absb) = 1.0`), revealing 100% crisp 300gsm cold-press cotton paper without ACESFilmic highlight greying.

## 2. Stage 1: Closed 3D Bough-Clump Volumes, `formNormal` & Rough Perlin Displacement (`src/trees.js`)

- **Zero Billboard Cards on Tree Crowns**:
  - **Conifer Spruces (`spruce`, `tallSpruce`, `sapling`, `farSpruce`)**: Watertight closed 3D drooping scalloped bough-skirt whorls (`13` near tiers, `8` far tiers) + inner shadow core + hand-sculpted spire leader shoots (`~2,500` opaque tris near, Early-Z friendly with zero `alphaTest` overdraw).
  - **Four-Season Broadleaves (`beech`, `ginkgo`, `mapleOrange`, `farBeech`, `farGold`)**: Sculptural Pipe-Model trunks & forked limbs crowned with overlapping closed 3D foliage-cloud lobes that smoothly contract (`0.44×`) in Winter to expose snow-dusted branches.
- **Spatially Smoothed `formNormal` (`aMacroCrown.xyz`)**: 3D spatial-hash normal smoothing (`radius = 0.14..0.18 * bboxDiag`, linear weight `1 - dist / r`) unifies individual bough skirts and cloud lobes into cohesive volumetric watercolor washes (`uForm`).
- **Rough 2-Octave 3D Gradient Perlin Displacement (`perlin3`)**: Welds coincident seam vertices (`1mm` spatial key) and displaces outward along smooth normals using horizontally stretched (`horizStretch = 0.46..0.58`) 2-octave 3D Perlin noise, then recomputes crisp post-displacement `normal` — producing ragged hand-painted silhouettes from every 3D camera angle.

## 3. Stages 3–5: Dual Surface Strokes, Edge Pooling & `5 Flattened` Wash Melt (`src/toon.js`, `src/world.js`)

- **Four-Season 4-Tier Density Palettes (`Light`, `Shade`, `Deep`, `Cast`)**:
  - **Spring**: Mountain Sakura blush-carmine & coral blossoms, sprout celadon-chartreuse beeches, misty jade-pine spruces, and floating/falling sakura petals.
  - **Summer**: Sunlit viridian & sap-green canopies glazing into cool Prussian-blue hollows and cobalt-teal cast meadow shadows.
  - **Autumn**: Gamboge-gold ginkgos, vermilion/quinacridone-crimson maples, burnt-amber beeches, and smoky slate-indigo spruces.
  - **Winter**: Exact `@madebywild` palette — `#f5f3f0` paper, `#b9c8e6 / #7d9cd6 / #3d5ea4 / #7495d6` cobalt-ultramarine spruces & anisotropic `drift + fray` snow-drift shadow washes with darker meniscus drying rims (`snowRim`), shifting in Twilight to `#3e4b6d / #2b3760` night washes lit by warm *tōrō* stone lanterns.
- **Constant-Line-Integral Brush Marks & Edge Pooling (`wcSurfaceBrushMark`)**: Evaluates `1 / (PI * sqrt(max(1 - q^2, 0.05)))` flat brush profiles in dual lit/shaded states with outer pigment-gradient pooling and highlight thinning.
- **Stage 5 (`5 Flattened` Wash Melt & Coffee-Stain Tide Rings)**: Melts crisp displaced bough detail (`70%`) toward macro `formNormal` density boosted around crown-mean density, quantized into soft posterized wash shapes (`meltShapes = 0.34`), and modulated by 3D domain-warped stains plus sharp `exp(-pow((stain - 0.50) / 0.042, 2.0))` coffee-stain tide rings.

## 4. Stages 6 & 7: Outline, LIC Brush Overlay & Brook Refraction (`src/textures.js`, `src/postprocess.js`, `src/stream.js`)

- **4-Channel Worley Cold-Press Paper (`makePaperTexture`)**: Seamless `512×512` RGBA texture encoding cotton `fibre` (`R`), dual-scale Worley + FBM `height` (`G`), top-left raking relief `shade` (`B`, `L = normalize(-0.55, 0.60, 0.60)`), and capillary `absorb` (`A`).
- **`WildDigitalCanvasPass` (`src/postprocess.js`)**:
  1. **Half-Res Structure Tensor & Simplified Contour Pre-Pass (`WildStructureShader`)**: Computes multi-channel Sobel structure tensor `[Jxx, Jyy, Jxy]` and morphologically closed ink-density field (`simplifiedB`).
  2. **Stage 7 (`7 Brush Overlay`)**: Extracts coherent isophote tangent flow from the smoothed structure tensor, walks a bidirectional LIC multi-scale dab lattice (`24px` + `13px`) with 5-tap Vogel-spiral color integration, and blends via edge-preserving color similarity `exp(-dot(apart, apart) * 18.0)`.
  3. **Stage 6 (`6 Outline`)**: Applies ridged-noise + paper-tooth thin silhouette breathing gaps (`thinTooth`) along outer crown edges and 2-octave hand-tremor `2B` graphite underdrawing (`#55585e`) catching cold-press bump tops (`paper.g`) + valley granulation (`0.5 - paper.g`).
- **Layer-Isolated Brook Refraction (`REFRACT_LAYER = 1`)**: `stream.captureRefraction` frustum-checks the water ribbon and renders only wet riverbed tiles, boulders, and submerged cobbles (`98.2%` mesh reduction).
