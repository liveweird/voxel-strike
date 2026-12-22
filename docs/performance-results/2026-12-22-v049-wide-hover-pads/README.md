# v0.49 Large installation hover pads

Experimental Large Desert Fine generator 1.59 uses rules 1.20 with the existing flight, interaction, combat and resource tuning. Earlier generator/rules identities remain available for established links and saves.

## Generation and interaction

The new pass starts from the complete 1.58 sortie. It searches up to 512 deterministic candidates per pickup, retaining the existing coordinate as the first candidate and ranking nearby alternatives by displacement. Each accepted pad has a level 9 × 9 physical-unit core and a 13 × 13 square rotor envelope. The core is filled upward by at most two units and its top surface receives the installation pad material. The envelope must contain no higher terrain or owned structures. The larger surface accommodates the existing rotor samples and allows an ordinary off-center low hover without changing the flight model.

The generator reserves water, the captured road network, complete actor footprints, structures, swept convoy and patrol paths, airfield response, supplies, explosive envelopes, spawn, extraction and the other pickup. At most two pads and 4,096 edits are applied in a single batch. Each site is independently optional; if the full placement cannot be validated, its original pickup and terrain are retained. The accepted objective and landmark share the same position, the landmark radius becomes 9.25, and convoy cargo exclusion circles are refreshed from the resulting landmarks.

The fixed reference seeds all accept both pads. Synthetic regressions cover the complete square envelope, a high outer cell, the flat painted core, reservation corners, world bounds, atomic fallback against water, road and structure ownership, and the total edit budget.

| Seed       | Rescue (x, y, z) | Retrieve (x, y, z) |
| ---------- | ---------------- | ------------------ |
| 0          | 322.5, 5, 322.5  | 66.5, 4.5, 224.5   |
| 5          | 128.5, 4, 160.5  | 292.5, 6.5, 362.5  |
| 8          | 380.5, 7, 232.5  | 300.5, 6.5, 304.5  |
| 11         | 301.5, 5, 57.5   | 194.5, 5, 344.5    |
| 42         | 142.5, 7, 192.5  | 222.5, 5, 364.5    |
| 43         | 276.5, 5, 418.5  | 368.5, 7, 226.5    |
| 67         | 294.5, 4, 436.5  | 158.5, 6, 222.5    |
| 4294967295 | 192.5, 5, 400.5  | 332.5, 6, 216.5    |

## Ordinary flight and interaction regression

The seed-42 runtime regression uses the ordinary reference pilot, changing only flight commands during the unlocked pickups to approach a point 2.1 units from each center (one cardinal, one diagonal offset). It enables interaction only within the measured 1.7–2.5-unit horizontal band and near the requested offset. Both pickups complete, the sortie succeeds, and the save restores the exact state and airfield response. The initial focused test passed in 26 seconds. This is measured authoritative simulation evidence.
