# v0.57 damage-triggered scenery fire

Generator 1.66.0 pairs with rules 1.27.0 for new Expanded Forest Fine sorties. It derives from generator 1.62.0, identifies owned conifers as combustible and changes one barracks' concrete wall cells to timber. The barracks footprint, windows and roof remain the same. Previous saves retain their exact generator and rules identities, including the Expanded Desert Fine ammunition drop.

## Fire and replay

The terrain adapter reports registered owners only after actual voxel removal, including immediate and queued collapse. It chooses an exposed face on surviving combustible material. The simulation processes the last damage state for each owner in a tick before admitting new fires in stable ID order. A fire burns for up to 600 ticks, or ten seconds of flight time, with a cap of 12. Damage can move or extinguish it while the initial expiry remains in force. Flames and smoke are cosmetic.

The generated woodland regression fired the cannon at a visible tree with an ordinary sortie command, restored that save and compared every subsequent snapshot through expiry. A generated barracks test hit a timber wall under a roof and found a surviving exposed side face. Focused cases cover non-combustible cells, complete removal, same-tick destruction, cap enforcement and deterministic expiry.

Isolated Chromium used WebGL 2 with SwiftShader at 1280 × 720. With Wide camera framing in seed 8, a cannon shot at screen point (420, 522) hit and ignited the nearby conifer from the staging point. A separate run imported the single-command replay through the regular save control. It saved and reloaded the visible fire, retained the same anchor and deadline and released both scenery particle systems on expiry. Presentation also tests the 12-source cap and disposal through the Babylon NullEngine. Each active source allows up to 128 flame and 192 smoke particles, with emission rates of 32 and 22 per second respectively. Native GPU timing for a saturated woodland scene is pending.

## Matched destruction workload

The Linux arm64 tooling container ran Node 24 on the Apple M5 Max host. Both variants used the same generated seed-8 terrain and the same nine blasts, covering eight conifer targets and the timber barracks. Each batch removed 331 voxels. Registration yielded nine surviving anchor reports. Setup and terrain reset ran outside the measurement. Other active jobs can affect latency, and this workload measures terrain commits without rendering or Havok debris.

| Woody registrations | Samples | Mean batch, ms | p99 batch, ms |
| --- | ---: | ---: | ---: |
| Disabled | 140 | 7.20 | 10.68 |
| Enabled | 93 | 10.79 | 27.35 |

```sh
docker compose run --rm game pnpm perf:cpu -t 'expanded forest scenery fire blast throughput'
```

## Reference sorties

All 24 sorties completed across eight seeds and three difficulties. The longest run took 2,944 ticks. The lowest remaining armor was 59 and the lowest remaining fuel was 5,378 ticks. [Complete reference results](reference-sorties.json).

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- --generator 1.66.0 --rules 1.27.0 --seeds 0,5,8,11,42,43,67,4294967295 --output /workspace/artifacts/v0.57.0-reference-sorties.json
```
