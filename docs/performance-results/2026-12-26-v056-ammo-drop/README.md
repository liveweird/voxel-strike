# v0.56 parachute ammunition evidence

Expanded Desert Fine generator 1.65.0 and rules 1.26.0 add one recurring ammunition drop to the published 1.61.0 battlefield. The primary landing point is the reserved launch pad. The extraction pad is the backup. The drop adds a crate, canopy and cords to presentation while the renderer continues deriving terrain and collision from the same authoritative voxel world. Authored structures, routes, objectives and ground cache resources match the earlier profile.

## Fixed-tick delivery

A crate becomes collectible on touchdown. Collection starts a difficulty-tuned waiting period and advances the reserve counter once. Spending and replenishment obey the existing ammunition capacities. The ready crate is withdrawn if an intersecting terrain edit invalidates its support. The same delivery retries at the backup or waits for a safe landing, with no change to the reserve. Support checks run before descent, at touchdown and after relevant terrain edits. A steady approach uses the same Space and E interaction as a ground cache.

The Standard seed-42 runtime test restored the same state during descent and after the first collection. It spent every cannon round and rocket, received exactly 100 rounds and three rockets in the second crate, and completed every mission objective and extraction through recorded ordinary commands. Focused simulation tests additionally cover water and support blockage, retry, an empty reserve, a full inventory and stable collection under held interaction. Historical replay fixtures use their original generator and rules identities.

## Reference sorties

All 24 cases completed successfully across seeds 0, 5, 8, 11, 42, 43, 67, and 4294967295 and the three difficulty presets. The longest run took 2,967 ticks, the lowest remaining armor was 49, and the lowest remaining fuel was 5,375 ticks. These reference pilots completed with the existing ground supply network. The deliberate run-to-empty test exercises the replacement behavior separately. Generation tests also verify two dry supported positions and preserved prior world and content. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.65.0 --rules 1.26.0 --seeds 0,5,8,11,42,43,67,4294967295 --output /workspace/artifacts/1.65.0-reference-sorties.json
```

## Browser verification

Isolated Chromium deployed Standard seed 42, observed the parachute descent, collected with Space and E, fired the cannon, saved during the replacement wait and reloaded. The cockpit recovered the same collection count and ammunition. The second parachute descended and delivered a fresh crate with the remaining reserve shown. The unchanged historical ground-cache route and deployment selector are covered independently.
