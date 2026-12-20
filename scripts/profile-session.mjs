import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const DEFAULT_CYCLES = 16;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_SEED = 42;
const INITIAL_RESOURCES = Object.freeze({ armor: 100, cannon: 500, rockets: 16 });
const ROCKET_POINT = Object.freeze({ x: 605, y: 500 });
const EFFECT_COUNTERS = [
  'activeExplosions',
  'activeImpacts',
  'activeTracers',
  'activeRocketTrails',
  'activeWrecks',
  'particleSystems',
  'activeParticles',
  'explosionParticles',
];

export function parseSessionOptions(arguments_, environment = process.env) {
  const values = new Map();
  for (let index = 0; index < arguments_.length; index += 1) {
    const option = arguments_[index];
    if (option === '--help') return { help: true };
    if (!option?.startsWith('--')) throw new Error(`Unexpected argument ${String(option)}.`);
    if (values.has(option)) throw new Error(`Option ${option} may only be specified once.`);
    const value = arguments_[index + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Option ${option} requires a value.`);
    values.set(option, value);
    index += 1;
  }

  const known = new Set([
    '--cycles',
    '--mode',
    '--output',
    '--timeout-ms',
    '--url',
    '--generator',
    '--rules',
    '--seed',
  ]);
  for (const option of values.keys()) {
    if (!known.has(option)) throw new Error(`Unknown option ${option}.`);
  }
  const cycles = parseBoundedInteger(values.get('--cycles') ?? String(DEFAULT_CYCLES), 1, 40, '--cycles');
  const seed = parseBoundedInteger(values.get('--seed') ?? String(DEFAULT_SEED), 0, 0xffff_ffff, '--seed');
  const mode = values.get('--mode') ?? 'destruction';
  if (mode !== 'destruction' && mode !== 'idle') {
    throw new Error('--mode must be destruction or idle.');
  }
  const timeoutMs = parseBoundedInteger(
    values.get('--timeout-ms') ?? String(DEFAULT_TIMEOUT_MS),
    15_000,
    180_000,
    '--timeout-ms',
  );
  const output = values.get('--output') ?? '/output/voxel-strike-session-profile.json';
  if (!isAbsolute(output)) {
    throw new Error('--output must be an absolute path inside a mounted container directory.');
  }
  const baseUrl = values.get('--url') ?? environment.VOXEL_STRIKE_TEST_URL ?? 'http://production:8080';
  const parsedUrl = new URL(baseUrl);
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('--url must use HTTP or HTTPS.');
  }
  const generatorVersion = values.get('--generator');
  const rulesVersion = values.get('--rules');
  const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if (
    (generatorVersion !== undefined || rulesVersion !== undefined) &&
    (!generatorVersion ||
      !rulesVersion ||
      !versionPattern.test(generatorVersion) ||
      !versionPattern.test(rulesVersion))
  ) {
    throw new Error('--generator and --rules must be supplied together as exact semantic versions.');
  }
  return {
    help: false,
    cycles,
    seed,
    mode,
    output,
    timeoutMs,
    baseUrl:
      parsedUrl.search || parsedUrl.hash ? parsedUrl.toString() : parsedUrl.toString().replace(/\/$/, ''),
    ...(generatorVersion && rulesVersion ? { generatorVersion, rulesVersion } : {}),
  };
}

export function buildSessionUrl(options) {
  const url = new URL(options.baseUrl);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  url.searchParams.set('seed', String(options.seed));
  url.searchParams.set('perf', '1');
  if (options.generatorVersion && options.rulesVersion) {
    url.searchParams.set('generator', options.generatorVersion);
    url.searchParams.set('rules', options.rulesVersion);
  }
  return url.toString();
}

/** v0.20 introduced the complete presentation export. Older runtimes can omit it. */
export function validatePresentationCounters(telemetry) {
  const version = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(telemetry.runtime?.gameVersion ?? '');
  if (!version) throw new Error('Missing or invalid game version in lifecycle telemetry.');
  const expectedPresentation = Number(version[1]) > 0 || Number(version[2]) >= 20;
  const presentation = telemetry.presentation;
  if (!presentation && !expectedPresentation) return undefined;
  if (!presentation || typeof presentation !== 'object') {
    throw new Error('Missing scene presentation resources in lifecycle telemetry.');
  }
  const counts = [presentation.meshes, presentation.textures, presentation.particleSystems];
  const shadowSize = presentation.shadowMapSize;
  const effects = presentation.combatEffects;
  if (
    !counts.every(isNonNegativeInteger) ||
    !shadowSize ||
    ![shadowSize.width, shadowSize.height].every((value) => isNonNegativeInteger(value) && value > 0) ||
    typeof effects?.supported !== 'boolean' ||
    !EFFECT_COUNTERS.every((key) => isNonNegativeInteger(effects[key]))
  ) {
    throw new Error('Incomplete scene presentation resources in lifecycle telemetry.');
  }
  return presentation;
}

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function assertResetState(baseline, reset, cycle) {
  if (reset.ui.status !== 'paused' || reset.ui.tick !== 0 || reset.telemetry.endTick !== 0) {
    throw new Error(`Cycle ${cycle} reset is not paused at the exact initial tick.`);
  }
  if (reset.ui.savedTick !== reset.ui.tick) {
    throw new Error(`Cycle ${cycle} reset save acknowledgement does not match the paused tick.`);
  }
  for (const name of ['armor', 'cannon', 'rockets']) {
    if (reset.ui[name] !== baseline.ui[name]) {
      throw new Error(`Cycle ${cycle} reset ${name} to ${reset.ui[name]}, expected ${baseline.ui[name]}.`);
    }
  }
  if (reset.ui.fuelTicks !== baseline.ui.fuelTicks) {
    throw new Error(`Cycle ${cycle} reset fuel differs from the exact initial baseline.`);
  }
  if (reset.ui.removedVoxels !== 0) throw new Error(`Cycle ${cycle} retained terrain edits after restart.`);
  const resources = reset.telemetry.measurements.resources;
  if (resources.currentAllocatedBodies !== 0 || resources.currentMovingBodies !== 0) {
    throw new Error(`Cycle ${cycle} retained debris bodies after restart.`);
  }
  if (resources.peakAllocatedBodies !== 0 || resources.peakMovingBodies !== 0) {
    throw new Error(`Cycle ${cycle} telemetry retained a debris peak after restart.`);
  }
  const baselineResources = baseline.telemetry.measurements.resources;
  if (
    resources.observations <= 0 ||
    resources.currentTrackedBytes !== baselineResources.currentTrackedBytes ||
    resources.peakTrackedBytes !== resources.currentTrackedBytes ||
    resources.currentCollisionGeometryBytes !== baselineResources.currentCollisionGeometryBytes ||
    resources.peakCollisionGeometryBytes !== resources.currentCollisionGeometryBytes
  ) {
    throw new Error(`Cycle ${cycle} reset tracked terrain or collision geometry differs from baseline.`);
  }
  const presentation = validatePresentationCounters(baseline.telemetry);
  const resetPresentation = validatePresentationCounters(reset.telemetry);
  if (!isDeepStrictEqual(resetPresentation, presentation)) {
    throw new Error(
      `Cycle ${cycle} restart retained or changed scene presentation resources. Expected ${JSON.stringify(presentation)}, received ${JSON.stringify(resetPresentation)}.`,
    );
  }
  const work = reset.telemetry.measurements.work;
  if (
    reset.telemetry.startTick !== 0 ||
    work.totalDirtyChunks !== 0 ||
    work.peakCollisionGeometryMs !== 0 ||
    work.peakRebuildMs !== 0 ||
    work.peakDestructionFrameMs !== 0
  ) {
    throw new Error(`Cycle ${cycle} restart did not reset gameplay diagnostics.`);
  }
}

export function validateMemorySample(memory) {
  for (const name of ['usedSize', 'totalSize', 'embedderHeapUsedSize']) {
    assertNonNegativeFinite(memory.heap[name], `heap.${name}`);
  }
  if (memory.heap.backingStorageSize !== undefined) {
    assertNonNegativeFinite(memory.heap.backingStorageSize, 'heap.backingStorageSize');
  }
  for (const name of ['documents', 'nodes', 'jsEventListeners']) {
    const value = memory.dom[name];
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`dom.${name} must be a non-negative integer.`);
    }
  }
  for (const [name, value] of Object.entries(memory.performance)) {
    assertNonNegativeFinite(value, `performance.${name}`);
  }
  return memory;
}

export async function runSessionProfile(options) {
  const browserErrors = [];
  const cycles = [];
  let baseline;
  let pendingCycle;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
    page.on('console', (message) => {
      if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => browserErrors.push(`page: ${error.message}`));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');

    await page.goto(buildSessionUrl(options), {
      waitUntil: 'domcontentloaded',
      timeout: options.timeoutMs,
    });
    await expect(page.locator('#loading')).toBeHidden({ timeout: options.timeoutMs });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    await restartAndPauseAtSpawn(page);
    baseline = await capturePausedState(page, cdp);
    assertInitialBaseline(baseline, options);
    await writeSessionResult(
      options.output,
      sessionResult(options, baseline, cycles, browserErrors, false, null),
    );

    for (let cycle = 1; cycle <= options.cycles; cycle += 1) {
      pendingCycle = { cycle, live: null, reset: null };
      throwBrowserErrors(browserErrors);
      await page.getByRole('button', { name: 'Resume flight' }).click();
      if (options.mode === 'destruction') await fireTerrainRocket(page, options.timeoutMs);
      else await advanceIdleCycle(page, options.timeoutMs);
      await pause(page);
      const live = await capturePausedState(page, cdp);
      pendingCycle.live = live;
      assertLiveState(live, cycle, options.mode);
      assertTelemetryIdentity(baseline, live, cycle, 'live');

      await restartAndPauseAtSpawn(page);
      const reset = await capturePausedState(page, cdp);
      pendingCycle.reset = reset;
      assertResetState(baseline, reset, cycle);
      assertTelemetryIdentity(baseline, reset, cycle, 'reset');
      cycles.push({ cycle, live, reset });
      pendingCycle = undefined;
      await writeSessionResult(
        options.output,
        sessionResult(options, baseline, cycles, browserErrors, false, null),
      );
      process.stderr.write(
        `cycle ${cycle}/${options.cycles}: ${live.ui.removedVoxels} voxels, ` +
          `${live.telemetry.measurements.resources.peakAllocatedBodies} peak bodies, ` +
          `${reset.memory.heap.usedSize} post-GC heap bytes after reset\n`,
      );
    }

    throwBrowserErrors(browserErrors);
    const result = sessionResult(options, baseline, cycles, browserErrors, true, null);
    await writeSessionResult(options.output, result);
    return result;
  } catch (error) {
    if (baseline) {
      await writeSessionResult(
        options.output,
        sessionResult(
          options,
          baseline,
          cycles,
          browserErrors,
          false,
          error instanceof Error ? error.message : String(error),
          pendingCycle,
        ),
      ).catch(() => undefined);
    }
    throw error;
  } finally {
    await browser.close();
  }
}

async function capturePausedState(page, cdp) {
  const telemetry = await exportPausedPerformance(page);
  await cdp.send('HeapProfiler.collectGarbage');
  const [heap, dom, performance] = await Promise.all([
    cdp.send('Runtime.getHeapUsage'),
    cdp.send('Memory.getDOMCounters'),
    cdp.send('Performance.getMetrics'),
  ]);
  return {
    ui: await readUiState(page),
    telemetry,
    memory: validateMemorySample({
      heap,
      dom,
      performance: Object.fromEntries(
        performance.metrics
          .filter(({ name }) =>
            [
              'Documents',
              'Frames',
              'JSEventListeners',
              'JSHeapTotalSize',
              'JSHeapUsedSize',
              'LayoutCount',
              'Nodes',
              'RecalcStyleCount',
            ].includes(name),
          )
          .map(({ name, value }) => [name, value]),
      ),
    }),
  };
}

async function readUiState(page) {
  const numberAttribute = async (selector, attribute) =>
    Number(await page.locator(selector).getAttribute(attribute));
  return {
    status: await page.locator('#sortie-status').getAttribute('data-sortie-status'),
    tick: Number(await page.locator('#sortie-status').getAttribute('data-tick')),
    savedTick: Number(await page.locator('#save-state').getAttribute('data-saved-tick')),
    armor: await numberAttribute('#armor', 'data-resource-armor'),
    fuelTicks: await numberAttribute('#fuel', 'data-resource-fuel'),
    cannon: await numberAttribute('#cannon-ammo', 'data-resource-cannon'),
    rockets: await numberAttribute('#rockets', 'data-resource-rockets'),
    removedVoxels: await numberAttribute('#terrain-edits', 'data-removed-voxels'),
  };
}

async function exportPausedPerformance(page) {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const download = await pending;
  const path = await download.path();
  if (!path) throw new Error('Performance export did not create a readable download.');
  return JSON.parse(await readFile(path, 'utf8'));
}

async function pause(page) {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'paused');
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
}

async function advanceIdleCycle(page, timeoutMs) {
  const initialTick = Number(await page.locator('#sortie-status').getAttribute('data-tick'));
  await expect
    .poll(async () => Number(await page.locator('#sortie-status').getAttribute('data-tick')), {
      timeout: timeoutMs,
      intervals: [50],
    })
    .toBeGreaterThanOrEqual(initialTick + 60);
}

async function fireTerrainRocket(page, timeoutMs) {
  const rockets = Number(await page.locator('#rockets').getAttribute('data-resource-rockets'));
  const removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  await page.mouse.move(ROCKET_POINT.x, ROCKET_POINT.y);
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(() => page.locator('#rockets').getAttribute('data-resource-rockets'), { timeout: timeoutMs })
    .not.toBe(String(rockets));
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(() => page.locator('#terrain-edits').getAttribute('data-removed-voxels'), { timeout: timeoutMs })
    .not.toBe(String(removed));
}

/** Click the ordinary controls in one browser task so no simulation frame can advance after restart. */
async function restartAndPauseAtSpawn(page) {
  await page.evaluate(() => {
    if (globalThis.document.getElementById('pause-dialog').open)
      globalThis.document.getElementById('resume-button').click();
    globalThis.document.getElementById('restart-button').click();
    globalThis.document.getElementById('pause-button').click();
  });
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'paused');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-tick', '0');
  await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', '0');
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
}

function assertInitialBaseline(baseline, options) {
  if (
    baseline.ui.status !== 'paused' ||
    baseline.ui.tick !== 0 ||
    baseline.telemetry.endTick !== 0 ||
    baseline.ui.fuelTicks <= 0 ||
    baseline.ui.removedVoxels !== 0 ||
    baseline.telemetry.schemaVersion !== 1 ||
    baseline.telemetry.descriptor.seed !== options.seed
  ) {
    throw new Error(`Initial paused seed-${options.seed} baseline is inconsistent.`);
  }
  if (
    options.generatorVersion &&
    (baseline.telemetry.descriptor.generatorVersion !== options.generatorVersion ||
      baseline.telemetry.descriptor.rulesVersion !== options.rulesVersion)
  ) {
    throw new Error('Initial sortie does not match the explicitly requested generator and rules.');
  }
  const effects = validatePresentationCounters(baseline.telemetry)?.combatEffects;
  if (effects && EFFECT_COUNTERS.some((key) => effects[key] !== 0)) {
    throw new Error('Initial sortie already has active combat effects.');
  }
  for (const [name, expected] of Object.entries(INITIAL_RESOURCES)) {
    if (baseline.ui[name] !== expected) {
      throw new Error(`Initial ${name} is ${baseline.ui[name]}, expected ${expected}.`);
    }
  }
  const resources = baseline.telemetry.measurements.resources;
  if (
    baseline.ui.savedTick !== baseline.ui.tick ||
    resources.observations <= 0 ||
    resources.currentAllocatedBodies !== 0 ||
    resources.currentMovingBodies !== 0 ||
    resources.peakAllocatedBodies !== 0 ||
    resources.peakMovingBodies !== 0 ||
    resources.currentTrackedBytes <= 0 ||
    resources.peakTrackedBytes !== resources.currentTrackedBytes ||
    resources.currentCollisionGeometryBytes <= 0 ||
    resources.peakCollisionGeometryBytes !== resources.currentCollisionGeometryBytes
  ) {
    throw new Error('Initial tracked presentation resources are inconsistent.');
  }
}

function assertTelemetryIdentity(baseline, sample, cycle, phase) {
  if (
    JSON.stringify(sample.telemetry.runtime) !== JSON.stringify(baseline.telemetry.runtime) ||
    JSON.stringify(sample.telemetry.descriptor) !== JSON.stringify(baseline.telemetry.descriptor)
  ) {
    throw new Error(`Cycle ${cycle} ${phase} runtime identity differs from baseline.`);
  }
}

export function assertLiveState(live, cycle, mode = 'destruction') {
  const resources = live.telemetry.measurements.resources;
  const validCommon =
    live.ui.status === 'paused' &&
    live.ui.savedTick === live.ui.tick &&
    resources.observations > 0 &&
    resources.peakAllocatedBodies >= resources.currentAllocatedBodies &&
    resources.peakMovingBodies <= resources.peakAllocatedBodies;
  const validWorkload =
    mode === 'idle'
      ? live.ui.removedVoxels === 0 &&
        live.ui.rockets === INITIAL_RESOURCES.rockets &&
        resources.currentAllocatedBodies === 0 &&
        resources.peakAllocatedBodies === 0
      : live.ui.removedVoxels > 0 &&
        live.ui.rockets < INITIAL_RESOURCES.rockets &&
        resources.currentAllocatedBodies > 0 &&
        resources.peakAllocatedBodies >= resources.currentAllocatedBodies;
  if (!validCommon || !validWorkload) {
    throw new Error(`Cycle ${cycle} did not record the expected live destruction state.`);
  }
}

export function sessionResult(options, baseline, cycles, browserErrors, complete, failure, failureSample) {
  return {
    schemaVersion: 1,
    complete,
    failure,
    ...(failureSample ? { failureSample } : {}),
    workload: {
      id: `seed-${options.seed}-${options.mode}-restart-r5-exact-spawn`,
      mode: options.mode,
      seed: options.seed,
      generatorVersion: baseline.telemetry.descriptor.generatorVersion,
      rulesVersion: baseline.telemetry.descriptor.rulesVersion,
      requestedCycles: options.cycles,
      completedCycles: cycles.length,
      pointer: options.mode === 'destruction' ? ROCKET_POINT : null,
      browserCollection: 'post-gc-save-settled-tick-zero-reset-points',
    },
    runtime: baseline.telemetry.runtime,
    baseline,
    cycles,
    browserErrors: [...browserErrors],
    limitations: [
      'Chromium Runtime heap and DOM counters do not include total driver, GPU, Havok WASM, or process memory.',
      'This diagnostic records raw observations and deterministic lifecycle checks without a timing or leak threshold.',
    ],
  };
}

export async function writeSessionResult(output, result) {
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp`;
  await writeFile(temporary, `${JSON.stringify(result, null, 2)}\n`);
  await rename(temporary, output);
}

function throwBrowserErrors(errors) {
  if (errors.length > 0) throw new Error(errors.join('\n'));
}

function parseBoundedInteger(value, minimum, maximum, option) {
  if (!/^\d+$/.test(value)) throw new Error(`${option} must be a whole number.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${option} must be from ${minimum} through ${maximum}.`);
  }
  return parsed;
}

function assertNonNegativeFinite(value, name) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a finite, non-negative number.`);
  }
}

function usage() {
  return `Usage: node scripts/profile-session.mjs [options]

Options:
  --cycles 1..40                         Restart cycles (default: 16)
  --seed 0..4294967295                   Sortie seed (default: 42)
  --mode destruction|idle                Rocket workload or idle control (default: destruction)
  --output /output/session-profile.json  Absolute path in a mounted output directory
  --timeout-ms 15000..180000              Per-navigation and UI timeout
  --url http://production:8080            Running production server
  --generator 1.12.0 --rules 1.7.0        Pin the exact sortie identity (both required)
  --help                                  Show this help

The diagnostic repeatedly fires a terrain rocket at a fixed initial screen point in
the selected seed, captures paused live telemetry, restarts through the ordinary UI,
and captures a comparable post-GC reset point. It records renderer-tracked resources, Chromium heap/DOM counters and selected
Performance metrics. These counters exclude total process, driver, GPU and Havok WASM
memory, so the raw observations are not a strict leak or timing threshold.
`;
}

const executedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : undefined;
if (executedPath === import.meta.url) {
  try {
    const options = parseSessionOptions(process.argv.slice(2));
    if (options.help) process.stdout.write(usage());
    else await runSessionProfile(options);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
