# Troubleshooting

All project tooling runs in containers. A desktop browser is the only host application required for interactive use and real-GPU measurements.

## Start and stop

Start the development server from the repository root:

```sh
docker compose up --build -d
docker compose ps
docker compose logs -f game
```

Open these local entry points:

- Sortie at `http://localhost:5173/`
- Flight range at `http://localhost:5173/flight.html`
- Technical range at `http://localhost:5173/benchmark.html`

Stop the stack with:

```sh
docker compose down
```

The development server binds only to `127.0.0.1:5173` and Vite uses strict port selection. If startup reports that the port is occupied, inspect `docker compose ps`, stop the older Voxel Strike stack, or find the other process using the port. Do not install Node, pnpm or project packages on the host.

For the production image:

```sh
docker compose --profile production up --build --wait production
sh scripts/smoke-production.sh
```

Open `http://localhost:4173/`. Development and production use different browser origins, so their IndexedDB saves and local preferences are separate.

## Blank page, WebGL or Havok startup failure

If **Unable to start Voxel Strike** appears, use **Reload** after checking the local game server and browser graphics acceleration. The recovery action preserves the exact URL and local save. The browser console includes the detailed initialization error. If the bootstrap asset itself fails to load, use the browser reload control and inspect the console/network request.

1. Open the technical range and confirm its runtime line reports WebGL.
2. Check the browser developer console and `docker compose logs game` for the first error.
3. Enable browser graphics acceleration and restart the browser. The target environment and recorded performance evidence use WebGL 2. Browser privacy settings may hide renderer details without preventing play.
4. Confirm the production build and Havok WASM under the checked security policy:

   ```sh
   docker compose --profile production up --build --wait production
   sh scripts/smoke-production.sh
   docker compose run --build --rm -e VOXEL_STRIKE_TEST_URL=http://production:8080 e2e pnpm exec playwright test
   ```

The container Chromium run verifies function and software-rendered output. Target GPU performance is measured in a hardware-accelerated desktop browser. The expanded representative desktop-GPU comparison is still pending.

## Save does not restore

The browser keeps one local sortie per origin. Autosave can pause when a seed link selects a different sortie, a record is malformed or incompatible, storage is unavailable, or another tab owns a newer revision.

- Use **Export existing local record** before replacing a record that could not be loaded or belongs to another seed.
- Use **Save** or **Deploy** only when you intend to replace the local slot with the current sortie.
- If another tab changed the save, export the current tab if needed, close or reload it, then open the base game URL to restore the newest record.
- Use **Export** for a portable JSON backup and **Import** to move a sortie between the development and production origins or browser profiles.
- An invalid import leaves the running sortie intact. Keep the error text because it includes the failed contract path or unsupported version.

The import limit is 32 MiB. Compatible restores regenerate the world and replay commands, so long records can show progress before play resumes.

## Controls do not respond

Keyboard controls apply only while the game canvas has focus. Click the flight view, then use WASD, Space, E, P or Escape, and R. Switching tabs, changing window focus or focusing another element clears held inputs. Hiding the tab pauses an active sortie.

The game uses the first connected standard-layout browser gamepad. Move a stick or press a mapped action after the page loads. Current mappings are left stick movement, right stick aim, right trigger cannon, left trigger selected missile, left bumper hover and west face button interaction. D-pad Up cycles missile modes on new sorties. Check the operating system or browser gamepad inspector if no connected pad appears. Start pauses or resumes once per press. Restart uses the keyboard or on-screen control. Held weapon and interaction buttons require release across pause/resume and connection transitions. An active controller loss pauses flight and announces the disconnect in both training and sorties. Reconnect and explicitly resume, or use keyboard and pointer. The menu, restart and deployment controls use keyboard or pointer.

Open **Controls** while paused to inspect the connected controller and adjust movement and aim deadzones separately. Both start at 18%. Watch the live stick magnitude with the sticks at rest, raise the affected deadzone just above unintended resting motion, then check deliberate small movements and full travel. Adjustments from 5% to 40% are shared with the flight range and stored independently of saved sorties. If one stick gives spurious aim input, calibrate just its aim deadzone.

Pointer aiming requires the pointer to be over the canvas. Click the canvas to focus it. The browser context menu is suppressed only over the game view.

## No sound

Browser autoplay policy requires a trusted input. Select **Start sound**, click the flight canvas or press a flight key to unlock audio. For controller-first play, select **Start sound** once using a pointer or keyboard to activate audio. Check the pause-menu game volume, browser tab mute and system output. If activation is rejected or remains suspended, the control changes to **Retry sound**; select it or use another flight input after focusing the canvas.

**Starting sound** is a bounded pending state. If the browser does not settle it, the control becomes **Retry sound** so a later trusted gesture is available. To stay silent before the first flight input, click the on-screen **Pause** button and select **Mute sound**. Clearing it is also an explicit activation attempt. **Sound off** is the stored mute preference, and activation failures preserve that preference. Open **Audio mix** in the pause menu to independently adjust the rotor, combat effects (shots and explosions), and alerts and mission cues. Each level defaults to 100%; the master sound volume and mute still control all three. These preferences are stored locally, separately from the sortie save. A hidden tab pauses game audio. If the browser suspends its audio context, the Sound control shows the activation state; clicking **Resume flight** with the pointer or activating it by keyboard attempts to restore audio. A controller-only resume may still require an explicit browser gesture. Web Audio cues are synthesized at runtime, so there are no external sound files to fetch.

## Diagnose frame time or destruction stalls

Open the pause menu and select 75% or 50% render resolution if the desktop renderer needs more headroom. The default 100% setting renders one pixel per CSS pixel. HUD text remains at browser resolution. Training and sorties share the local preference; the fixed-resolution benchmark retains its own controlled render buffer.

Append `?perf=1` to an ordinary sortie URL, for example `http://localhost:5173/?perf=1`. The opt-in panel keeps a 600-frame timing window and displays frame interval, game/render CPU, tick and physics costs, peak rebuild and debris time, dropped time, tracked buffers and body counts. The JSON reports separate visible mesh generation, merged collision geometry generation, mesh update, collider reconstruction and debris setup timings. Rare collision-generation work has a cumulative peak, and tracked bytes include the extra position/index buffers. The Blast CPU row reports the p95 and p99 for the latest 128 rendered destruction batches, with the retained count. It measures the time from the first authoritative step producing a nonempty edit through synchronous render completion; the export includes each batch’s ticks, voxel and chunk counts, and phase timings. Display presentation and GPU execution timing require separate instrumentation. Use **Export performance JSON** during flight, from pause or at debrief.

Restarting or deploying clears the counters. Paused, hidden and restoring frames do not enter the timing window. Total browser and GPU memory, GPU execution and display scan-out are outside these counters.

Physics timing in the current v0.8 diagnostics is enabled only after `scene.enablePhysics`, fixing earlier exports that could report zero physics time. Use v0.8 or later exports for physics comparisons.

For repeatable container evidence:

```sh
docker compose run --rm game pnpm perf:cpu
docker compose --profile production up --build --wait production
mkdir -p artifacts/performance
docker compose run --build --rm \
  -v "$PWD/artifacts/performance:/output" \
  e2e node scripts/profile-browser.mjs \
  --profile representative --bodies 300 --chunks 16,32 --repetitions 2 \
  --output /output/representative-300.json
```

Container frame times are software-rendering observations. Use them for functional and controlled CPU-side comparisons, then repeat the same workload identities on the target desktop GPU. See [Performance prototype](performance-prototype.md) for field definitions and measurement conditions.

## Checks fail

Run the full gate first:

```sh
docker compose run --rm game pnpm check
```

Useful focused commands are:

```sh
docker compose run --rm game pnpm format
docker compose run --rm game pnpm lint
docker compose run --rm game pnpm contracts:check
docker compose run --rm game pnpm typecheck
docker compose run --rm game pnpm test
docker compose run --rm game pnpm build
docker compose run --build --rm e2e
```

If dependencies intentionally changed, update the committed lockfile inside the project container:

```sh
docker compose run --rm game pnpm install
```

Do not delete or replace unrelated work to repair a check. Read the first failure, run its focused package test through the same `game` service, and review the diff before committing.

## Run a published static release

Download both the `voxel-strike-X.Y.Z-static.tar.gz` archive and its `.sha256` file from the same GitHub Release. From their directory, replace `X.Y.Z` in this command with the release version:

```sh
docker run --rm \
  -v "$PWD:/release" \
  -w /release \
  node:24-bookworm-slim@sha256:115c0283a4266dd3efe6c0cd3841738842d8fd66fb8b4fd2eebbaee2ff7d27b8 \
  sh -ec 'sha256sum -c voxel-strike-X.Y.Z-static.tar.gz.sha256 && tar -xzf voxel-strike-X.Y.Z-static.tar.gz'
cd voxel-strike-X.Y.Z
docker compose up --wait
```

Open `http://localhost:4173/`. Set `VOXEL_STRIKE_PORT` for another local port if 4173 is occupied. Stop the extracted release from that directory with `docker compose down`. The archive's `RUN.md` is the authoritative short run guide. See [Production packaging](production-release.md) for build and publication verification.

If an archive through v0.16.0 reports a healthy container but this URL refuses connections, the runtime may suppress host port publishing on its internal-only network. Add a `compose.override.yaml` in the extracted directory:

```yaml
networks:
  local:
    internal: false
```

Run `docker compose down` followed by `docker compose up --wait` to recreate the network. The browser's local saves are preserved, and the server continues to bind only to loopback. Later packages use a local bridge by default.
