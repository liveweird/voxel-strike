# Directional aircraft shadows and combat presentation (v0.20 candidate)

## Shadow comparison

In v0.19.1 both ordinary flight and training already register opaque model geometry as directional light casters. A separate unlit elliptical disc sampled the single terrain column beneath the helicopter and dominated its ground shadow. It followed clearance but ignored heading, banking, the sun direction and the neighboring stepped geometry. The actual directional shadow was faint.

| Published v0.19.1, training turn | Initial candidate with the disc removed | Selected candidate |
| --- | --- | --- |
| ![Baseline training turn](baseline-turning.png) | ![Initial actual shadow](disc-removed-turning.png) | ![Directional aircraft silhouette](directional-turning.png) |

The matched browser scenes use pinned Chromium at 1280 × 720, the ordinary training range, camera and the inertial-control regression sequence. The selected candidate preserves the existing sun and sky, keeps a 2048 × 2048 directional shadow map and uses medium percentage-closer filtering with darkness 0.04 (Babylon darkness 0 is maximum occlusion). The existing main rotor radius is preserved; the four actual opaque blades use a slightly wider 0.24-unit chord for a more readable miniature silhouette. The [low-hover capture](directional-hover.png) shows the lower ground displacement at 3.3 units clearance, while the turning capture shows flight 10 units above the terrain. The caster list follows the real posed model, including its rotating blades, and the receiving surfaces follow current voxel mesh revisions.

### Compared configurations

| Shadow map and filter | Observation | Decision |
| --- | --- | --- |
| 2048, high PCF, darkness 0.22, ellipse removed | Fuselage and tail visible but too faint | Strengthen existing shadow pass |
| 2048, medium PCF, darkness 0.04 | Readable airframe and structure shadows; thin rotor trace | Keep as basis |
| 3072 and 4096, medium PCF | Little additional rotor readability at ordinary framing; respectively 2.25× and 4× shadow-map texels | Return to 2048 |
| 2048, low PCF | Sharper edges but more aliasing and fragmented blade edges | Retain medium |
| 2048, medium PCF, darkness 0.04, 0.24-unit blade chord | Better blade contribution while retaining the same map, opaque model topology and gameplay envelope | Selected |

The isolated training regression passed for every comparison. The full inertial browser suite passed for the initial tuned configuration. The published baseline is v0.19.1; the technical benchmark has its own unchanged lighting/presentation configuration. The real aircraft volume and authoritative rules remain at rules 1.4.

## Native baseline

The existing desktop Firefox 162 on Apple Silicon reports WebGL 2 ANGLE Metal, 18 logical processors and device pixel ratio 2. A separate maximized test window rendered 1488 × 840 CSS pixels at the ordinary 100% render resolution with ambient occlusion enabled. The native run used the published v0.19.1 server on an isolated origin, Relaxed seed 42, rules 1.4, no movement, and the same ordinary right-button input into the staging pad. Each export retains the latest 600 active frames. The two destruction records each include one rocket, 300 peak moving bodies and the cumulative peak synchronous rebuild/debris work. Frame samples may include settling and cannot isolate the short explosion itself. The recorded baseline was taken while some container verification was active, so compare trends and repeat material differences in isolation.

| Terrain, phase | Frame p95 / p99 (ms) | Game/render CPU p95 (ms) | Removed voxels | Peak destruction work (ms) | Raw export |
| --- | ---: | ---: | ---: | ---: | --- |
| Fine idle | 9 / 10 | 3 | 0 | 0 | [JSON](native-baseline-fine-idle.json) |
| Fine rocket | 10 / 15 | 5 | 460 | 22 | [JSON](native-baseline-fine-rocket.json) |
| Extra fine idle | 16 / 22 | 9 | 0 | 0 | [JSON](native-baseline-extra-idle.json) |
| Extra fine rocket | 14 / 17 | 9 | 3656 | 46 | [JSON](native-baseline-extra-rocket.json) |

The candidate comparison will use matching full-size scenes and current presentation resource diagnostics. Tracked voxel/body bytes exclude GPU allocation and render targets.

## Native shadow-only comparison

Repeated the idle portion in the same separately maximized Firefox viewport (1488 × 840 CSS pixels, seed and rules unchanged) using the isolated shadow-only candidate. Both retained 600 frames, equal geometry and no terrain edits. These exploratory samples show no observable idle frame-budget regression. Extra fine is especially sensitive to run-to-run variance in the concurrent development environment.

| Terrain | Frame p95 / p99 (ms) | CPU p95 (ms) | Raw export |
| --- | ---: | ---: | --- |
| Fine | 9 / 10 | 3 | [JSON](native-shadow-fine-idle.json) |
| Extra fine | 13 / 16 | 8 | [JSON](native-shadow-extra-idle.json) |
