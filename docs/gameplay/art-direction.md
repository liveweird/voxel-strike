# Desert diorama art direction

Voxel Strike depicts a compact tactical desert operation from an elevated orthographic camera. The battlefield should read like a miniature terrain model with visible block layers, recognizable military silhouettes, warm sand, muted equipment and crisp objective markers.

## Scale and palette

Each voxel edge is one world unit. Structures are volumetric assemblies of the same cells used by collision and destruction. The helicopter model, helipads, supply crates and turret emplacements use consistent world-space dimensions. The current gameplay camera frames approximately 44 vertical world units, allowing the pilot to read nearby cover and anticipate movement.

| Surface or signal | Visual treatment |
| --- | --- |
| Sand | Warm ochre with small tonal variations and visible stepped relief |
| Rock | Darker muted brown, irregular silhouettes and more resistant cells |
| Concrete | Weathered gray-green, flat recognizable military structures |
| Equipment and metal | Olive, slate and subdued green |
| Hostile threat | Coral-red indicator and attack windup |
| Field objective | Amber marker and explicit interaction/progress label |
| Supply | Teal ring and crate silhouette |
| Extraction | Green feedback with a distinct helipad marker |

The directional sun supplies readable shadows and a warm color cast. A softer sky light maintains detail in shadowed terrain. The game uses a ground footprint shadow to retain helicopter position and height readability during low hover.

## Presentation rules

- Keep gameplay silhouettes legible at the normal camera scale and avoid microscopic decorative text.
- Use actual voxel occupancy for landscape and structures, including visible blast holes, support loss, and changed sightlines.
- Render the pilot, objective subjects, projectiles and threats as original procedural models with concise markers. Color cues are paired with shape, labels or explicit status.
- Use transient tracer, impact and dust effects to communicate events. GPU particles handle small effects and the gameplay physical debris budget is capped at 300 bodies. Low-hover wash remains translucent and responds to the live terrain surface.
- Preserve the stable aiming camera during visual effects and keep presentation outside authoritative simulation decisions.

## Reference scenes

Deploy seed 42 for the normal staging scene and the full sortie. Seed 99 provides a second reference for low-hover clearance and extraction area framing. The browser tests capture `sortie-start.png`, `sortie-destruction.png`, `sortie-low-hover.png` and `sortie-complete.png` as visual evidence. Compare these on the target desktop browser as part of the performance and art review.

All game artwork is original procedural geometry or synthesized texture data. See [asset sources and runtime notices](../assets.md) for the corresponding source paths.


The helicopter model includes restrained engine and side-panel detail plus translucent main and tail rotor sweeps. The sweep meshes are fixed presentation geometry and do not cast shadows. Gameplay explosions use soft procedural dust with warm translucent color and a fading alpha lifecycle. The technical range retains its fixed revision-2 particle appearance for controlled measurements. Player damage adds a short bounded edge vignette driven by authoritative damage events. Reduced-motion mode limits the effect and removes its CSS transition.
