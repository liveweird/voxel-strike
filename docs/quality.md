# Engineering quality and verification

All development tooling runs through the pinned Docker images. The project keeps the Node version, pnpm version and dependency lockfile under version control. The development entrypoint installs frozen workspace dependencies in isolated volumes before executing any normal command, including checks from a fresh checkout. Explicit `pnpm install` updates the lockfile when maintainers change package manifests.

## Local checks

From the repository root:

```bash
docker compose run --rm game pnpm check
docker compose run --rm game pnpm format
docker compose run --rm game pnpm lint
docker compose run --rm game pnpm contracts:check
docker compose run --rm game pnpm typecheck
docker compose run --rm game pnpm test
docker compose run --rm game pnpm run security:audit
docker compose run --build --rm e2e
```

The combined check validates formatting, ESLint, generated schema types and standalone validators, strict TypeScript (including tooling), unit tests and the production build. Production dependency audits fail on high-severity findings. The browser-test service uses a pinned Playwright image with Chromium and the same Node/pnpm versions as the development container. Local runs exercise the production build through Vite's preview server by default. Hosted checks serve the checked build through the actual unprivileged NGINX container and verify its CSP, cache and WASM headers alongside flight, combat, replay and benchmark flows. Screenshots, traces and videos are retained on test failure; CI uploads those artifacts per browser shard. Default outputs use a per-container hostname subdirectory under `test-results`, preventing one local container run from clearing another run’s browser evidence. When overriding `--output`, use an isolated directory. Two independent GitHub runners each execute one Playwright shard with a single worker, so the complete suite runs without software-renderer contention within a runner.

### Sortie version bump preflight

Search the generator, game and browser tests for references to the outgoing versions. Substitute the current generator and rules versions in this example.

```bash
rg -n -F -e '1.70.0' -e '1.31.0' \
  packages/generation/src packages/generation/test apps/game/src tests/browser
```

Review the supported generator and rules lists, deployment defaults, URL resolution, seed-sweep options and their tests. Add the new version and preserve published pairings and replay fixtures. Then run the focused check before `pnpm check`.

```bash
docker compose run --rm game pnpm test:sortie-versions
```

## Test pyramid

| Layer | Current coverage |
| --- | --- |
| Unit | Voxel geometry, blast edits, bounded inputs, workload scheduling, fixed-tick flight, replay recording and release-version guard |
| Contract | Schema examples, error cases, semantic mission and canonical replay validation, and schema-generated type drift |
| Integration | Real benchmark workload, exported timing and memory data, Babylon chunk face orientation and mesh replacement, actual Havok WASM raycasts and seam/removed-terrain fragment contacts, flight clearance consistency, full generated sorties over live voxel terrain for boundary and reference seeds, and authoritative snapshot/voxel reconstruction from replay |
| End-to-end | Chromium production-build tests covering both benchmark profiles, training flight and pickup, standard gamepad API mocks for pause and safety, persisted render-scale and high-DPI pointer aim, weapon input and live terrain damage, seed deployment/restart, successful extraction and enemy-fire failure debriefs through ordinary game controls, local save/reload, invalid imports, malformed and undefined local records, conflicting tabs, versioned difficulty links, legacy imports, moving scout targeting and wreck restoration, low-hover single-use resupply and restored consumption, detailed terminal report and restoration, optional gameplay telemetry export/reset, player damage feedback and terminal reset, actual WebGL/WASM startup failure and reload recovery with stored terrain, resources and saved tick preserved, desktop HUD/pause containment and keyboard focus at representative viewport boundaries |
| Performance | Repeatable reference and representative profiles, native CPU kernels, a reproducible broad seed/reference-pilot sweep, opt-in live sortie timings and scripted container browser profiling runners for paired collider topology and long replay imports; host GPU measurements and container smoke tests have distinct purposes |

Engine-independent simulation unit/property tests exercise flight invariants and deterministic command streams. Voxel-core tests cover canonical chunk coordinates, atomic edits and revisions, immutable halo snapshots, exposed-face winding, 16³ and 32³ chunks, and bounded segment queries on live occupancy. As combat and missions are implemented, extend those tests with targeted integration scenarios for state changes and mission outcomes. Keep browser coverage focused on the critical user entry points. Compare real-GPU performance using documented hardware and repeatable workloads.

The longer mission browser tests use the pinned Playwright Clock API to advance browser time while issuing normal keyboard and pointer events. This exercises the application's fixed-tick catch-up and rendering path while avoiding frame-rate-dependent control durations. The benchmark and shorter flight/weapon tests still use real elapsed time. See [Playwright clock control](https://playwright.dev/docs/clock).

### Firefox production smoke

The pinned Playwright image includes Firefox 162.0 (Playwright revision 1586, build `20261208141808`). A focused Firefox production smoke covers CSP/WASM initialization, training flight, sortie weapons and terrain damage, and local save/reload/import. Firefox uses the container's existing virtual display and default graphics preferences. The exact v0.15.0 server (`1c75787a15d0ddae6b60c64228f2460f9809287b`) passed all four cases with that configuration, in separate one- and three-case runs. A default headless attempt reached the graceful startup-failure dialog with `FEATURE_FAILURE_WEBGL_EXHAUSTED_DRIVERS` before loading Havok WASM; the production CSP header was valid. The exact v0.16.0 release (`40833ba0109416ba966b4999a35e3816e5e46132`) passed all four cases locally and in the permanent [hosted Quality job](https://github.com/liveweird/voxel-strike/actions/runs/50455174113). These are container compatibility measurements. Desktop GPU validation requires the actual target browser and graphics hardware.

To reproduce the successful Firefox smoke with the checked production service running:

```bash
docker compose run --build --rm \
  -e VOXEL_STRIKE_TEST_URL=http://production:8080 \
  -e VOXEL_STRIKE_FIREFOX_HEADED=1 \
  e2e xvfb-run -a pnpm exec playwright test --config=playwright.firefox.config.ts
```

Published v0.5 replay fixtures retain their original command streams and expected authoritative outcomes, including voxel occupancy, resource accounting, partial objectives, supply collection, successful extraction, failure and continuation. Run them before changing the generator or simulation rules. [Fixture provenance and invariants](../apps/game/src/game/fixtures/README.md). Generator 1.1 and format 2 fixtures similarly preserve the nine layout/target-pair branches and all three difficulty presets, including edited-world replay continuation. [Modern fixture provenance](../apps/game/src/game/fixtures/README-v110.md). The reference pilot also exercises every layout/preset combination and verifies that deliberate hostile exposure becomes less survivable as difficulty increases. Generator 1.2 and rules 1.2 fixtures pin all nine route/layout branches and moving or destroyed scout replay states through continuation. [Patrol fixture provenance](../apps/game/src/game/fixtures/README-v120.md).

Generator 1.3 fixtures pin all twelve layout/required-target combinations, independently captured reference-pilot records, and a ridge-outpost replay with ordinary rocket damage and exact continuation. [Ridge fixture provenance](../apps/game/src/game/fixtures/README-v130.md). The additional broad seed sweeps and the historical-digest repeat are documented with raw evidence in [difficulty and balance](gameplay/difficulty.md#generator-13-ridge-outpost).

Presentation checks cover current cannon line-of-fire classification, shared waypoint selection and camera framing preferences. Production browser tests verify a live moving-target cannon cue, stale cue clearing, actual orthographic extents, cross-entry preference persistence, high-DPI pointer combat at Close/Wide and scaled render resolutions, the tactical map legend, and both sortie and training desktop pause layouts.

Current resource guidance has deterministic selection tests and ordinary-control low-armor, terminal clearing and saved debrief browser coverage. Both pause dialogs have a keyboard-operated Controls disclosure with focus restoration tests at 760×600. An optional [repeated-session diagnostic](performance-prototype.md#repeated-destruction-and-restart-lifecycle) verifies authoritative resource and tracked presentation reset invariants over multiple restarts and records comparable post-GC page counters.

## CI and release

Keep the browser tests in ES module scope via [their package manifest](../tests/browser/package.json). The warehouse collision scenario imports the game replay code, including terrain workers that use `import.meta.url`. Loading those modules as CommonJS stops Playwright before it can list either Chromium shard. To check discovery without launching the browsers, run `docker compose run --rm game pnpm exec playwright test --grep-invert @generated-traversal --list`.

The [Quality workflow](../.github/workflows/quality.yml) runs clean container checks, production dependency audit, two Chromium production shards and the focused Firefox production smoke on pull requests and pushes to `master`. All jobs must succeed. Browser artifacts use separate names, and a failure in one Chromium shard does not cancel the other. The first sharded hosted run had 11 cases per shard and all three jobs passed. Browser jobs completed in 7m27s and 6m01s, compared with the earlier single-browser job of 15m18s. These are observed hosted job durations, subject to runner variability. [Sharded run](https://github.com/liveweird/voxel-strike/actions/runs/50445300936), [earlier run](https://github.com/liveweird/voxel-strike/actions/runs/50443640394). Follow the [repository instructions](../AGENTS.md) for verified, incremental commits and versioned releases. The `release:check` command verifies all workspace package versions and the curated changelog release heading before a tag is published.

The current compiler is pinned to TypeScript 6.0.3 to stay inside the supported peer range of typescript-eslint 8.76.0. Review compiler and lint-tool compatibility together when upgrading.

## Foundation verification

The initial expanded foundation passed the full check in newly created Compose dependency volumes, the independent multi-stage quality build, and the production dependency audit. Chromium passed the production-build end-to-end test for the representative and reference benchmark profiles, including all scripted burst results, reset, local JSON download and browser error capture. Both jobs passed in the [first hosted Quality workflow](https://github.com/liveweird/voxel-strike/actions/runs/50420451888).
