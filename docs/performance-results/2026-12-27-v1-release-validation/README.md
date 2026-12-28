# v1.0 release validation

Milestone 7.1 validation uses the published `v0.63.0` preview at `bf851fa0e14215da651b30b388d71170bce58a30` as its baseline. Human desktop calibration remains open at the first stable release.

## Production and compatibility

- A fresh pinned production image passed formatting, lint, contract generation, type checks, all 1,829 package and tooling tests, and the production build. Its NGINX smoke passed the three entry points, CSP, WASM MIME type, immutable asset caching, and missing-route checks. The build emitted Vite's bundle-size warning.
- All 15 focused Chromium scenarios passed against that NGINX build. They verified controller settings, sortie success and loss, replay import and recovery, reconnaissance continuation and a saved live defense wave. [Production browser test configuration](../../../playwright.config.ts)
- All six hosted Quality jobs passed. The two Chromium shards passed 54 and 51 scenarios. The other jobs passed Firefox production smoke, both generated traversal sizes, the static checks and the production dependency audit. [Quality run for `v0.63.0`](https://github.com/liveweird/voxel-strike/actions/runs/52146284320)
- The static archive passed its SHA-256 check. The archives and checksum files from two independent builders are byte-identical. `RELEASE.json` identifies the same commit as the annotated tag. A fresh extraction launched with the pinned standalone Compose runner and returned HTTP 200 with CSP on `/`, `/flight.html`, and `/benchmark.html`. [Published archive and checksum](https://github.com/liveweird/voxel-strike/releases/tag/v0.63.0)
- The independent review ran 29 release-tooling tests, 79 game settings and replay tests, and 22 save-contract tests. Existing production browser coverage exercises persisted deadzones, camera framing, render scale, audio settings, autosave, reload, portable import and stale-tab conflict recovery. Immutable replay fixtures cover legacy format 1.0 and published format 2.0 identities. [Quality coverage](../../quality.md) · [Replay fixtures](../../../apps/game/src/game/fixtures/README.md)
- The first local combined check timed out after 30 seconds in the defense generator's seed `2147483647` determinism case during concurrent container work. The case took 37.9 seconds in that run and 13.5 seconds in the separate production build. The seven twice-generated boundary cases now use the same per-case 120-second limit as the neighboring objective suites. All nine defense cases passed the focused rerun with the original assertions.
- The v0.63.0 archive includes the original-asset inventory and runtime notices for Babylon.js Core, Havok, Ajv, and `fast-deep-equal`. The original game code and assets are now licensed under MIT by Sebastian Gebski (No Kill Switch). The build copies the license into `dist/`, and the packager verifies that copy against the repository license. [MIT license](../../../LICENSE) · [Asset inventory](../../assets.md) · [Packaging script](../../../scripts/package-static-release.sh)

## Seed and objective checks

All 48 Expanded Desert Fine reference sorties extracted under generator 1.72.0 and rules 1.33.0. The sample ran 16 seeds on each of Relaxed, Standard, and Veteran, from seed 0 through the maximum uint32 seed. Each completed every assigned objective using ordinary fixed-tick commands. The longest Standard and Veteran cases finished in 4,688 and 5,061 ticks respectively. [Raw sweep results](expanded-desert-reference.json)

```sh
docker compose run --rm game pnpm --filter @voxel-strike/game sweep:sorties -- \
  --generator 1.72.0 --rules 1.33.0 \
  --seeds 0,1,4,5,8,11,16,17,18,19,25,32,41,42,97,4294967295 \
  --output /workspace/artifacts/v1.0-validation/expanded-desert-reference.json
```

The objective reports cover exact continuation from a partly intercepted convoy, damaged structure, incomplete evacuation, interrupted reconnaissance and live defense. The [objective catalog](../../gameplay/sortie-objectives.md) lists the published seeds for each assignment. Reference completion measures generated feasibility, with player pacing assessed in the desktop session.

## Desktop acceptance

The [target frame budgets](../../performance-prototype.md) are p95 ≤ 16.7 ms and p99 ≤ 33.3 ms at a 1920 × 1080 render buffer. The extracted archive ran in foreground Firefox 162 with WebGL 2 and ANGLE Metal on an Apple M5 Max with 128 GB RAM and macOS 27.3.1. The technical range used the 192² validation fixture with merged colliders. Each configuration ran once while local container checks were active and once after those checks finished, in reverse order. Every run reached its target body count and removed the same 218, 528, 240 and 442 voxels across the four blasts. The quiet runs all measured 9/10 ms frame p95/p99, with burst visibility samples at or below 18 ms. The runs under load measured 12–16 ms p95 and 15–23 ms p99, with burst visibility samples at or below 48 ms. [Quiet export](native-technical-range.json) · [Under-load export](native-technical-range-under-load.json)

The native generated routes used seed 8, the fixed 0.4-unit step and Debris regions collider mode at 1920 × 1080. Each route completed all eight phases and both blasts, reached 300 live debris bodies, and released all terrain buffers and active colliders on disposal. Both met the overall frame budgets. The woodland first and second blast windows reached 61 and 48 ms p99. The largest recorded intervals were 391 ms during woodland warm-up and 287 ms during the Large Desert diagonal. [Traversal measurements by phase](native-traversal-summary.json)

| Battlefield | Frames | Full-route p95 / p99 | Diagonal p95 / p99 |
| --- | ---: | ---: | ---: |
| Expanded Forest Extra fine, generator 1.64.0 | 1,318 | 13 / 17 ms | 10 / 14 ms |
| Experimental Large Desert Fine, generator 1.60.0 | 2,685 | 9 / 10 ms | 10 / 11 ms |

The archive also ran Compact Desert seed 67 on Standard in both voxel densities. The Firefox responsive viewport was 1920 × 1080 at 100% in-game render resolution with no throttling. Two ordinary pointer-fired rockets edited live terrain in each run, and both reached 300 moving debris bodies while the Chromium smoke ran in the background. The frame percentiles use the trailing 600 frames. The destruction timings cover each authoritative edit through render completion.

| Terrain | Frame p95 / p99 | Voxel removals per blast | Dirty chunks per blast | CPU to render completion |
| --- | ---: | ---: | ---: | ---: |
| [Fine, generator 1.20.0](native-fine-combat.json) | 9 / 10 ms | 738 / 598 | 4 / 1 | 36 / 16 ms |
| [Extra fine, generator 1.21.0](native-extra-fine-combat.json) | 9 / 11 ms | 5,929 / 4,675 | 4 / 3 | 54 / 41 ms |

The extracted archive also ran seed 41 on Standard in desktop Firefox at 1512 × 864. Ordinary keyboard movement activated the relay timer and its first wave. The 600-frame window exported at tick 1,742 measured frame p95/p99 of 9/10 ms and game/render CPU p95 of 5 ms. The sample covers an unopposed hold with no destruction, while container checks were active. The earlier Relaxed run measured 17/20 ms at the same resolution. [Standard relay telemetry](native-standard-relay.json) · [Relaxed relay telemetry](../2026-12-27-v063-defense/README.md)

The human desktop session still needs recorded results for physical controller and audible cues, together with player pacing and resource pressure after the latest difficulty and objective changes. Record the seed, preset, input device, debrief, remaining resources, visibility and audio observations using the [desktop calibration worksheet](../../gameplay/difficulty.md#desktop-calibration-session).

## Stable package

The stable download pairs the archive built from the `v1.0.0` tag with its SHA-256 checksum. The archive embeds the source revision and contains the MIT license, dependency notices, and a standalone Compose runner. The release checks verify the synchronized manifests and changelog, independent static builds and extracted runner. [Production release workflow](../../production-release.md) · [Stable download](https://github.com/liveweird/voxel-strike/releases/tag/v1.0.0)
