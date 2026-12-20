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

The shadow-only candidate comparison below uses the matching full-size scenes. Presentation resource diagnostics are included in the combined candidate exports. Tracked voxel/body bytes exclude GPU allocation and render targets.

## Native shadow-only comparison

Repeated the idle portion in the same separately maximized Firefox viewport (1488 × 840 CSS pixels, seed and rules unchanged) using the isolated shadow-only candidate. Both retained 600 frames, equal geometry and no terrain edits. These exploratory samples show no observable idle frame-budget regression. Extra fine is especially sensitive to run-to-run variance in the concurrent development environment.

| Terrain | Frame p95 / p99 (ms) | CPU p95 (ms) | Raw export |
| --- | ---: | ---: | --- |
| Fine | 9 / 10 | 3 | [JSON](native-shadow-fine-idle.json) |
| Extra fine | 13 / 16 | 8 | [JSON](native-shadow-extra-idle.json) |

## Combat effects comparison

An ordinary right-button rocket into the staging pad (Relaxed seed 42, rules 1.4, camera at its initial position, pointer 605 × 500 in a 1280 × 720 viewport) compares the published v0.19.1 production build with the complete v0.20 candidate. Pinned Chromium and its WebGL2 software renderer use a controlled browser clock to capture the same action and visible phases of the blast. The frame and CPU timings in these fixed-clock exports are unsuitable for performance comparison.

| Phase | Published baseline | Candidate |
| --- | --- | --- |
| Fine, impact | ![Baseline impact](baseline-fine-impact.png) | ![Candidate impact](candidate-fine-impact.png) |
| Fine, rising smoke | ![Baseline smoke](baseline-fine-smoke-0.4s.png) | ![Candidate smoke](candidate-fine-smoke-0.4s.png) |
| Extra fine, impact | | ![Extra fine impact](candidate-extra-impact.png) |
| Extra fine, rising smoke | | ![Extra fine smoke](candidate-extra-smoke-0.4s.png) |
| Rocket exhaust | | ![Rocket exhaust](candidate-rocket-exhaust.png) |

Both comparisons produce the same removed-voxel count, final occupied voxels, render/collision geometry and peak allocated/moving bodies. The visual adapter adds a bright expanding core, separately directed sparks, warm-gray rising smoke and pale exhaust behind the rendered rocket. The existing physical fragment budget and voxel destruction remain authoritative.

| Terrain | Removed voxels | Render triangles | Collider triangles | Peak moving bodies | Raw exports |
| --- | ---: | ---: | ---: | ---: | --- |
| Fine | 536 | 27,840 | 26,696 | 300 | [Baseline](fixed-clock-baseline-fine.json), [Candidate](fixed-clock-candidate-fine.json) |
| Extra fine | 4,222 | 106,966 | 105,098 | 300 | [Baseline](fixed-clock-baseline-extra.json), [Candidate](fixed-clock-candidate-extra.json) |

The candidate exports retain two draining explosion particle systems and 212 engine-reported active particle slots after the short blast core disappears. These counters describe allocated active slots, including draining particles. A production WebGL2 browser regression verifies trail emission while the rocket is airborne, increased effect resources at impact, stable paused counters, the draining smoke phase, expiry and exact scene resource reset on restart. The [ordinary-control scout regression](candidate-scout-wreck.png) verifies temporary wreck smoke after disabling a moving scout and an already-settled wreck without newly emitted smoke after save restoration. A separate unit test covers player destruction at the actual aircraft position. The effects own their scene resources and use bounded emitter slots and lifetimes. The ordinary technical benchmark retains its existing workload and effects.

The desktop Firefox window became unavailable before the combined native effects comparison. The native shadow-only measurements above and the controlled visual comparisons support the preview release; measure the combined representative gameplay workload at full viewport size under VS-007 before final hardware budgeting.
