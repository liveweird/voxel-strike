# v0.50 Large strategic missile battery acceptance

Experimental Large Desert Fine generator 1.60 with rules 1.21 adds a third operation when complete safe placement is available. The final generator pass starts from the complete 1.59 sortie, preserving the original two installation chains, wider pickups, checkpoint scenery, cargo and airfield response. The S-300PS uses its existing light armor and active SAM weapon; the Scud-B uses its existing light armor and authored passive launcher-target behavior. The radar and concrete barriers use the existing independent owned voxel modules. The new objective requires disabling both vehicles before extraction. It is emitted only with the complete site, and the tactical map labels the installation MISSILE SITE.

## Representative placement and ordinary engagement

The initial eight-seed probe accepted seven complete sites, safely omitting the maximum uint32 seed. Each emitted site includes two vehicle actors, one radar and two barriers. The fixed site-placement cap is 4,096 owned cells. The actual probe gives the following centers and newly owned cell counts.

| Seed | Site center (x, y, z) | Owned cells |
| --- | --- | --- |
| 0 | 339.25, 7, 193.5 | 337 |
| 5 | 237.75, 3, 344.5 | 252 |
| 8 | 236.75, 3, 155 | 248 |
| 11 | 314.75, 3, 264 | 314 |
| 42 | 155.5, 5, 301.75 | 318 |
| 43 | 152, 3, 249.75 | 250 |
| 67 | 311.25, 3, 238.5 | 249 |
| 4294967295 | Omitted safely | 0 |

The seed-42 Standard runtime regression used ordinary reference flight and combat commands, capturing a save after exactly one strategic target was disabled. The pilot disabled both battery targets, completed all five mission objectives and extracted. Restoring that partial battery save and applying the exact remaining command sequence produced the same terminal snapshot, world edit count and airfield state. The focused run passed in 27 seconds. The existing Large rules are reused for initial calibration.

The exact seed-42 comparison with generator 1.59 confirms every previously occupied voxel retains its material. The increment adds exactly 318 previously empty, uniquely owned cells. All original mission objectives, threats, equipment, structures, installations, landmarks, water, materials, supplies and other combat state are retained. The complete historical 1.59 metadata and occupied-voxel fingerprints are recorded in the compatibility suite. The eight independent actual placement cases passed, as did the exact additive comparison (24.5 seconds).

An independent review identified that the initial sweep validator treated intentional empty omission as a failure. The corrected validator distinguishes complete omission from orphan actors, structures or an installation; verifies exact emitted targets and site/radar identity; and requires both targets disabled. Seven focused validation cases passed; independent re-review found no remaining actionable defects.
