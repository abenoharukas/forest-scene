# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D pastoral meadow, woodland & mountain-brook scene built with Three.js (`r169`) and zero external 3D/texture assets.

## Visual References

- **Valley & Brook Mood**: [Protopop Games — *Cozy Country* (X)](https://x.com/protopop/status/2065613107729145977)
- **Procedural NPR Stylized Trees**: [Galad (`@im_galad`) — Procedural NPR Stylized Trees (X)](https://x.com/im_galad/status/2134783538012578254) (saved thumbnails in `references/im_galad/`)
- **Ghibli / Kazuo Oga Gouache Brushwork**: HakimiHamizi (`@HakimiHamizi`, `references/HakimiHamizi/`)
- **Anime Watercolor-Gouache Atmosphere & Sky Palette**: [Razer Axon — *The Jazz Hop Café: Second Collection*](https://axon.razer.com/sharing/collection?id=44)

---

## 1. Unified $C^2$ Smooth River-Valley Terrain (`src/streamPath.js`, `src/terrain.js`, `src/ground.js`)

- **100% Voronoi-Free Compact-Kernel & Softmin River Field (`smoothTerrainStreamField`)**:
  - Eliminates discrete `argmin` (`ti`) Voronoi discontinuities at river bends and lateral waterfall bank cliffs by evaluating compactly supported $C^2$ radial bell kernels $(1 - r^2 / R^2)^3$ (`R_MACRO = 145m`, `R_NEAR = 28m`) via an X-bucket spatial index, paired with a normalized Log-Sum-Exp Softmin distance (`BETA = 0.28`).
  - **Signed-Shoreline $C^2$ Cross-Section (`s = d - bed`)**: Meets the local waterline smoothly at `s = 0` (`lvlChannel - 0.04`), dishes gently down `1.18m–1.62m` into the wet cobble streambed for `s < 0`, and rises smoothly (`max dry-land slope = 0.375` / `20.5°`) across rolling grassy banks and upland knolls for `s > 0`.
- **Intimate Mountain Brook Scale**:
  - Half-width `3.5m–10.2m` (`NECK = 3.8`, `OPEN = 10.6`), framing wildflower-dotted grassy banks, overhanging emerald shrubs, and streamside weeping willows around the rocky cascades.

## 2. Anime Watercolor-Gouache Shading & 3D Flora (`src/toon.js`, `src/foliage.js`, `src/grass.js`)

- **Velvety Watercolor-Gouache Lighting (`src/toon.js`)**:
  - World-space Voronoi flat-brush dab perturbation (`gouacheDab2D`) combined with soft brushed gouache wash transitions (`band1 0.18..0.32`, `band2 0.46..0.62`, `band3 0.74..0.88`), deep cool teal-indigo shadows, subtle sky-rim tinting, and backlit warm edge glow.
  - **Cloud-Dappled Celadon Meadow Grass (`src/grass.js`)**: `225,000+` streamed `11`-blade curved grass tufts (`0.45m–0.88m`, `RADIUS.grass = 190m`), scaled inside `<begin_vertex>` for WebGL2 compatibility, with cool teal-sage bases, sunlit yellow-green tips, and soft moving cloud dapple.
- **True 3D Sculpted Botanical Undergrowth (`src/foliage.js`)**:
  - Zero 2D sticker cards — all undergrowth families are vertex-colored opaque 3D instanced meshes: periwinkle-lavender and warm tangerine-marigold 3D wildflower racemes, white 6-petal daisies with orange-gold centers, streamside reeds/sedges, and deep emerald shrubs.

## 3. Translucent Mountain Brook & River Boulders (`src/stream.js`)

- **Rounded River-Worn Gouache Boulders**:
  - Softened 12-plane river-worn cleavage shaded with a 3-step gouache blotch shader mixing cool blue-slate and warm mossy olive-brown with dark wet waterline rims.
- **Clear Translucent Brook & Streaky Cascade Rapids**:
  - Screen-space optical refraction (`REFRACT_LAYER = 1`) revealing wet riverbed cobbles beneath clear turquoise-teal water, paired with directional white flow dashes (`paintTicks`) and translucent streaky cascade rapids (`cascadeFroth * 0.46`, `plungeFroth * 0.26`).

## 4. Watercolor Sky, Sweeping FBM Clouds & Cold-Press Paper Output (`src/world.js`, `src/garden.js`, `src/postprocess.js`)

- **Cobalt-to-Cyan Sky & Shinkai Sunset (`src/world.js`)**:
  - Luminous cobalt-to-pale-cyan daytime sky shifting to Makoto Shinkai lavender-indigo & warm peach-apricot (`#1d4480 -> #6e72a4 -> #f2a274`) in Golden Hour.
  - Sweeping domain-warped FBM upper-sky clouds (`wBase`/`wPuff`/`wEdge`), sculpted cumulus towers with violet-indigo undersides & coral-apricot sunset rims, and a misty aerial-perspective distant mountain ridge.
- **Cold-Press Watercolor Paper & Pigment-Edge Pooling (`src/postprocess.js`)**:
  - HalfFloat 4x MSAA `RenderPass` feeding `GouacheOutputShader`: subtle watercolor pigment-edge pooling (`edgeGrad * 0.032`), cold-press paper tooth (`0.068`), and cool-shadow / warm-highlight anime split tone (**zero Bloom**, **zero blurry Kuwahara**).
- **Pastoral Landmarks (`src/garden.js`)**:
  - Hilltop weathered clapboard **Gambrel Barn** with warm twilight window glow and split-rail pasture fence, plus a weathered driftwood-grey cambered plank footbridge across the brook.

## 5. Procedural Tree Architecture & NPR Rendering (`src/trees.js`, `src/textures.js`, `src/forestBake.js`)

Guided by [Galad (`@im_galad`) — Procedural NPR Stylized Trees (X)](https://x.com/im_galad/status/2134783538012578254) (`references/im_galad/2134783538012578254_video1_thumb.jpg`, `references/im_galad/2134783538012578254_video2_thumb.jpg`):

### Core Rendering Technique (Full From Every Angle, Yet 3D & Sculptural)

1. **Smooth 3D Spline Wood Skeleton (`appendSplineBranch`)**:
   - Trunks, flared root bases, and forked limbs are swept along `CatmullRomCurve3` splines using Bishop parallel-transport frames (zero polygonal elbow kinks).
2. **Camera-Facing Volumetric Tuft Billboards (`applyCanopyCutoutShader`)**:
   - Each leaf-cluster quad stores its 3D branch attachment anchor (`position`), limb wind pivot (`aSprayPivot`), and local billboard dimensions + roll angle (`aCardOffset: width, height, rollAngle`).
   - In the vertex shader, world-space camera right and up axes are extracted directly from `viewMatrix` (`vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])` and `vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1])`), rotated by `rollAngle` + wind flutter, and transformed back into instance-local space via `transpose(mat3(modelMatrix) * instR)`.
   - Because every tuft quad continuously faces the camera, canopies stay lush and full from **every viewing angle** with zero razor-thin edge-on card artifacts.
3. **Transferred 3D Macro-Normals (`aMacroCrown` + `aCrownWash`)**:
   - To prevent camera-facing quads from shading like flat 2D stickers, each vertex bakes a transferred 3D volumetric normal (`aMacroCrown`) pointing outward from its sub-crown / tree canopy center (plus a slight per-corner rounded nudge), alongside interior occlusion (`hollowAO`), height lift, and tip mask (`aCrownWash`).
   - `src/toon.js` computes directional sunlight and rim lighting against `aMacroCrown` instead of the flat billboard normal, wrapping smooth watercolor-gouache light and shadow across the whole 3D crown volume while alpha-tested botanical textures preserve feathery painterly silhouettes.

### 6 Distinct Non-Spherical Species Morphologies

All spherical/ball-shaped canopies are strictly avoided; ecological zoning in `src/forestBake.js` distributes 6 distinct architectures:

- **Golden Ginkgo (`ginkgo` / `farGold` — `growGinkgoVariant`)**: Tall straight trunk with 6 whorls of ascending 42°–55° V-shaped boughs, horizontal bilobed fan-leaf shelves (`makeGinkgoFanTexture`), and a luminous honey-gold watercolor palette.
- **Streamside Weeping Willow (`willow` — `growWeepingWillowVariant`)**: Placed naturally along stream banks (`bankDist < 11.5m`); gnarled leaning trunk, high arching umbrella boughs, and arched-dome vertical hanging willow curtains (`makeWillowCurtainTexture`, near-zero roll angle so strands stream straight down) in silvery-celadon jade.
- **Multi-Stem Silver Birch (`birch` — `growSilverBirchVariant`)**: 2–3 slender curving white-barked lenticel trunks (`makeBirchBarkTexture`) from a shared root crown with high, airy spring-mint leaf clusters and generous negative space.
- **Sculptural Japanese Maple (`mapleOrange` / `farMaple` — `growJapaneseMapleVariant`)**: Low-forking sinuous twisting dark trunk with wide, softly billowing horizontal cascading palmate shelves (`makeMaplePalmateTexture`) in warm coral-vermilion accents.
- **Spreading Beech / Zelkova (`beech` / `farBeech` — `growCozyBroadleafVariant`)**: Wide dark-umber trunk with flattened umbrella-layered emerald-jade sub-crowns.
- **Sparse Japanese Cedar / Spruce (`spruce` / `tallSpruce` / `farSpruce` — `growCozyPineVariant`)**: Restricted to upper ridges (`bankDist > 22m`, `pineBias <= 0.15`, `farSpruce = 0.14`) as occasional tall vertical skyline accents rather than repetitive walls of triangles.
