# Helicopter flight feel (v0.19)

## Pilot controls

WASD (or left stick) commands horizontal velocity in the camera-relative plane. Releasing movement permits a longer passive coast. Opposite input countersteers, and Space (or left bumper) engages low hover with strong braking and a deliberate descent. Aim remains independent of movement. Plan approaches early and use low hover to capture a pickup or extraction position.

Rules 1.3 introduced inertial steering. Current detailed sorties use rules 1.4, which retains the tuning and adds physical impact response. The mission panel identifies the active steering profile. Deploy a new sortie to use the current behavior; a saved or explicitly linked historical sortie retains its recorded rules. See the [collision investigation](flight-collisions.md) for the correction.

## Fixed-tick calibration

The controller runs at 60 ticks per second. The tuning changes only cruise acceleration, passive braking and yaw rate; the speed cap, hover tuning, rotor-clearance footprint and vertical handling retain their published values.

| Profile parameter | Rules 1.2 | Rules 1.3 |
| --- | ---: | ---: |
| Maximum speed (world units/s) | 24 | 24 |
| Horizontal acceleration (world units/s²) | 18 | 14 |
| Idle braking (world units/s²) | 12 | 6 |
| Hover acceleration/braking (world units/s²) | 30 | 30 |
| Hover speed (world units/s) | 4 | 4 |
| Yaw rate (degrees/s) | 270 | 180 |

The existing `stepFlight` controller was measured with identical flat terrain and starting velocity. Times cover simulated fixed ticks; floating-point convergence can add a final near-zero tick.

| Trajectory | Rules 1.2 | Rules 1.3 |
| --- | ---: | ---: |
| Time to reach 24 units/s | 1.33 s | 1.72 s |
| Passive coast from 12 units/s | 61 ticks / 5.9 units | 121 ticks / 11.9 units |
| Passive coast from 24 units/s | 2 s / 23.8 units | 4 s / 47.8 units |
| Explicit hover stop from 24 units/s | 0.8 s / 9.4 units | 0.8 s / 9.4 units |
| Old-axis velocity one second into a 90° turn from full speed (units/s) | 11.27 | 14.10 |
| Total old-axis travel through that turn (units) | 22.43 | 28.89 |

The maximum passive stopping distance is deliberately substantial within the 128-unit horizontal world. These numbers characterize unobstructed flight. The normal boundary and conservative swept rotor-clearance checks can stop horizontal movement sooner for terrain safety. Both fine cells pass the ridge and boundary regression tests.

Visual bank is limited to 0.30 radians (17.2°), pitch to 0.18 radians (10.3°), and the exponential response rate is 4.5/s. The rendered attitude follows heading-relative velocity. The authoritative root, aim, camera and collider semantics are independent of this presentation effect.

## Mission and compatibility evidence

The checked rules-1.3 reference pilot completed four mission layouts across Relaxed, Standard and Veteran at both fine densities. All 24 runs completed every objective, disabled four threats and kept 100 armor.

| Generator | Successful runs | Completion tick range | Deterministic SHA-256 |
| --- | ---: | ---: | --- |
| 1.6 Fine | 12/12 | 989–1,287 | `68d227835fd00315ef1d8cd06a37575607f0e0cb8a7d9e8e632d695ec563125b` |
| 1.7 Extra fine | 12/12 | 989–1,274 | `020971e010c00ec6907a02a77e73afd5cfa7e0a98b379dca35a897c07b362117` |

Raw [Fine](flight-feel-results/pilot-1.6-rules-1.3.json) and [Extra fine](flight-feel-results/pilot-1.7-rules-1.3.json) reports were captured before the package version bump. Reproduce in the container with:

```sh
docker compose run --rm game pnpm --filter @voxel-strike/simulation exec vitest run test/inertial-flight.test.ts
mkdir -p artifacts/performance
docker compose run --rm -v "$PWD/artifacts/performance:/output" game \
  pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.6.0 --rules 1.3.0 \
  --seeds 8,42,1,43 --difficulties relaxed,standard,veteran --output /output/inertial-fine.json
```

Choose generator 1.7.0 for the Extra fine comparison or an explicit rules 1.2.0 for historical tuning on either detailed generator. Human keyboard, pointer and physical-controller flight feel remain a playtest acceptance item.

## Browser training and sortie evidence

Pinned production Chromium at 1280 × 720 exercised the normal keyboard controls through the training range, with a controlled browser clock. Screenshots record 8.4 m/s while coasting, 11.4 m/s while turning with the bank apparent, and 0.0 m/s during stable low hover at approximately 3.3 m clearance.

| Coasting | Turning | Low hover |
| --- | --- | --- |
| ![Coasting after release](flight-feel-results/coasting.png) | ![Banking through a turn](flight-feel-results/turning.png) | ![Stopped in low hover](flight-feel-results/hover-brake.png) |

The paired seed-42 sortie browser tests reach comparable initial speed with ordinary keyboard input. After one second of released movement, rules 1.3 retain more than 5 m/s and move over 8 units; rules 1.2 retain less than 2.5 m/s and travel under 8 units. Replay fixtures save at tick 75 with nonzero velocity in both horizontal axes, then restore and continue through deliberate hover and rocket damage to tick 180. Both densities match their exact continued snapshots, world and replay signatures, including 16/164 removed cells.
