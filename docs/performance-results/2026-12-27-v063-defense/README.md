# v0.63 timed relay defense

Expanded Desert Fine generator 1.72.0 and rules 1.33.0 can assign defense of Allied Relay Cedar. Approach within 10 world units to start a 30-second hold. Two raiders arrive at the start, then another pair 10 and 20 seconds into the hold. Each breach costs 25 of the relay's 100 health. The generator requires a dry support corridor and clearance from existing threats. Where a candidate cannot fit, the seed keeps its previous field assignment.

## Simulation and replay

The fixed-tick tests verify one completion event on expiry, target loss when a lethal breach lands on that tick, and the wave and combat actor limits. The seed 41 Veteran run saves with the first wave moving. Original and restored sessions produce equal snapshots, events and destruction commits on every subsequent tick through extraction, and finish with equal voxel hashes. An unopposed Relaxed run records the relay loss and restores it as a terminal sortie.

The maximum authored workload is three waves of two raiders. The seed 41 runtime reaches 18 threat records after admitting all six raiders. The presentation test verifies that waiting actors stay disabled and that six raiders plus the relay use 28 meshes. Chromium checks the live health and countdown, an eight-tick catch-up after a one-second frame stall, reload during wave one, and the target-loss debrief.

## Desktop frame sample

Seed 41 on Relaxed, with ordinary keyboard movement into the hold and no weapon fire, reached target loss after the second wave. Firefox 162.0.2 on an Apple M5 Max MacBook Pro reported WebGL 2 via ANGLE Metal and a 1512×864 render buffer. The retained 600-frame window measured frame p95/p99 of **17/20 ms**, game/render CPU p95 of **7 ms**, and simulation p95 of **2 ms**. The frame p95 was 0.3 ms above the provisional 16.7 ms goal and p99 was within the 33.3 ms goal. The sample covers this workload and resolution. [Native telemetry](firefox-target-loss.json)

## Reference sorties

All 24 cases extracted. Seed 41 held all three waves at 100 health on Relaxed, Standard, and Veteran. The sweep also covered retained field, structure, photo, and area observation assignments, including seed 1's fallback. The longest sortie took 4,443 ticks. [Reference results](reference-sorties.json)

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.72.0 --rules 1.33.0 --seeds 0,1,16,25,32,41,97,4294967295 --output /workspace/artifacts/vs045-defense-reference.json
```
