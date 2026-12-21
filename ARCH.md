# Architecture & Rendering Pipeline (`forest-scene`)

Procedural 3D pastoral meadow, woodland & mountain-brook scene built with Three.js (`r169`) and zero external 3D/texture assets, styled after the **HakimiHamizi (`@HakimiHamizi`) Ghibli / Kazuo Oga Painterly Gouache** aesthetic (`references/HakimiHamizi/`), with procedural NPR stylized **trees** targeting [Galad (`@im_galad`)](https://x.com/im_galad/status/2134783538012578254) (`references/im_galad/`).

## 1. Unified $C^2$ Smooth River-Valley Terrain (`src/streamPath.js`, `src/terrain.js`, `src/ground.js`)

- **100% Voronoi-Free Compact-Kernel & Softmin River Field (`smoothTerrainStreamField`)**:
  - Eliminates discrete `argmin` (`ti`) Voronoi discontinuities at river bends and lateral waterfall bank cliffs by evaluating compactly supported $C^2$ radial bell kernels $(1 - r^2 / R^2)^3$ (`R_MACRO = 145m`, `R_NEAR = 28m`) via an X-bucket spatial index, paired with a normalized Log-Sum-Exp Softmin distance (`BETA = 0.28`).
  - **Signed-Shoreline $C^2$ Cross-Section (`s = d - bed`)**: Meets the local waterline smoothly at `s = 0` (`lvlChannel - 0.04`), dishes gently down `1.18m–1.62m` into the wet cobble streambed for `s < 0`, and rises smoothly (`max dry-land slope = 0.375` / `20.5°`) across rolling grassy banks and upland knolls for `s > 0`.
- **Intimate Mountain Brook Scale**:
  - Half-width `3.5m–10.2m` (`NECK = 3.8`, `OPEN = 10.6`), framing both wildflower-dotted grassy banks, overhanging emerald shrubs, and streamside trees around the rocky cascades.

## 2. Painterly Gouache Shading, Deep Emerald Foliage & Lush Summer Grass (`src/toon.js`, `src/trees.js`, `src/foliage.js`, `src/grass.js`)

- **Soft-Quantized Gouache Value Bands (`src/toon.js`)**:
  - World-space `dabNoise` perturbs diffuse transitions into organic painterly brush steps rather than harsh cartoon bands, with cool cerulean-indigo ambient bounce in shadows.
  - **Deep Ink-Teal / Emerald / Viridian Canopy Palettes**: Broadleaves (`#0b241d -> #1e6844 -> #6eb65c`) and conifers (`#091b1a -> #154438 -> #3a7d56`) preserve deep shadowed interior pockets beneath vibrant summer crowns.
  - **Lush Summer Grass Carpet (`src/grass.js`)**: `225,000+` streamed `11`-blade curved grass tufts (`0.45m–0.88m`, `RADIUS.grass = 190m`), scaled cleanly inside `<begin_vertex>` for WebGL2 compatibility, with fresh Ghibli summer-green vertex tips and cool teal-green cast tree shadows.
- **True 3D Sculpted Botanical Undergrowth (`src/foliage.js`)**:
  - Zero 2D sticker cards — all undergrowth families are vertex-colored opaque 3D instanced meshes: periwinkle-lavender (`#6868a6 -> #a8a6de -> #e8e6fa`) and warm tangerine-marigold (`#c65014 -> #f08624 -> #ffc048`) 3D wildflower racemes, crisp white 6-petal daisies with orange-gold centers, lime-emerald streamside reeds/sedges, and deep viridian-emerald 180-leaf shrubs.

## 3. Ink-Dark Mountain Brook & Mottled Mossy-Slate River Boulders (`src/stream.js`)

- **Rounded River-Worn Gouache Boulders**:
  - Softened 12-plane river-worn cleavage (`sharp: 0.44..0.58`, `24%` face normal blend) shaded with a linear-space 3-step gouache blotch shader mixing cool blue-slate (`0.055..0.275`) and warm mossy olive-brown (`0.050..0.168`) plus damp dark-green moss pockets and dark wet waterline rims.
- **Ink-Charcoal/Indigo Brook & Hand-Painted White Flow Streaks**:
  - Deep refraction absorption (`REFRACT_LAYER = 1`) over dark indigo/charcoal water (`#0d1218` / `#16202a`) contrasted with crisp white linear directional flow dashes (`paintTicks`), lacy broken cascade foam (`cascadeFroth` / `plungeFroth` keeping dark water visible through rapids), delicate rock-collar wakes, and light spray mist (`0.12`).

## 4. Vivid Cerulean Sky, Cauliflower Cumulus Clouds & Anisotropic Kuwahara Post-Processing (`src/world.js`, `src/garden.js`, `src/postprocess.js`)

- **Cerulean Sky & Sculptural Cumulus Clouds (`src/world.js`)**:
  - Rich summer cerulean-cobalt gradient (`#085d94 -> #1882b8 -> #4ca6ce`, golden amber `#ffc068` against cobalt zenith in Golden Hour) with subtle gouache wash brushwork.
  - Domain-warped cauliflower cumulus cloud towers (`cumulusField` with multi-scale billow domes) shaded in linear-space 3-step gouache bands (cool slate-blue belly / silver mid / warm cream sunlit crest) plus high-altitude cirrus wisps.
- **Anisotropic Kuwahara Gouache Output — Zero Bloom (`src/postprocess.js`)**:
  - HalfFloat 4x MSAA `RenderPass` feeding `GouacheOutputShader`: Sobel structure tensor + anisotropic 4-quadrant Kuwahara brush filter (`82%` painted / `18%` crisp MSAA detail blend), subtle matte paper grain, and neutral-hue filmic tone mapping (`UnrealBloomPass` removed completely).
- **Pastoral Landmarks (`src/garden.js`)**:
  - Hilltop weathered red-ochre clapboard **Gambrel Barn** (`#9e4c3b` walls, `#232b34` slate gambrel roof, warm twilight window glow, split-rail pasture fence) and a weathered cool driftwood ash-grey (`#6e6b62`) cambered plank footbridge across the brook.

## 5. Tree Reference Direction (`src/trees.js`)

All procedural trees (conifers and deciduous/birch) should reference [Galad (`@im_galad`) — Procedural NPR Stylized Trees (X)](https://x.com/im_galad/status/2134783538012578254) (saved thumbnails: `references/im_galad/2134783538012578254_video1_thumb.jpg`, `references/im_galad/2134783538012578254_video2_thumb.jpg`):

- **Conifers / Spruces**: Asymmetrical tiered spire silhouettes with sweeping lateral boughs, clear negative space between tiers, feathered painterly dab/tuft edges (no spherical/conical blobs or stiff flat cards), and sturdy flared furrowed trunks.
- **Deciduous / Birch**: Slender slightly curved pale trunk with dark horizontal lenticels and flared root base, visibly forking into light-colored secondary/tertiary branches that support separated, airy, asymmetrically stacked foliage clumps with sky showing through between sub-crowns.
- **NPR Painterly Shading**: Crisp multi-step flat gouache value bands (deep shadow -> midtone -> sunlit highlight -> bright rim tips) that shift naturally with sky/lighting color (cool teal-blue pine under blue sky vs. olive-sage pine under warm neutral daylight).
