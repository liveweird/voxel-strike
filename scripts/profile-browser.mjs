import { chromium } from '@playwright/test';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const PROFILES = new Set(['prototype', 'representative']);
const BODY_TARGETS = new Set([100, 300, 500, 1000]);
const CHUNK_EDGES = new Set([16, 32]);
const COLLIDER_TOPOLOGIES = new Set(['full', 'merged']);
const DEFAULT_TIMEOUT_MS = 60_000;
const FIXTURE_VERSION = 1;
const WORKLOAD_REVISION = 2;
const FRAGMENT_EDGE_VOXELS = 0.72;
const BLAST_RADIUS = 4.25;
const BENCHMARK_RESOLUTION = { width: 1_920, height: 1_080 };
const TIMING_SUM_TOLERANCE_MS = 0.001;
const PROFILE_STAGES = {
  prototype: [
    { atMs: 250, centers: [{ x: 44, y: 9, z: 44 }] },
    { atMs: 1_350, centers: [{ x: 50, y: 12, z: 45 }] },
    { atMs: 2_450, centers: [{ x: 48, y: 10, z: 54 }] },
  ],
  representative: [
    { atMs: 250, centers: [{ x: 48, y: 10, z: 48 }] },
    {
      atMs: 1_350,
      centers: [
        { x: 91, y: 12, z: 91 },
        { x: 102, y: 12, z: 101 },
      ],
    },
    { atMs: 2_450, centers: [{ x: 148, y: 12, z: 40 }] },
    {
      atMs: 3_550,
      centers: [
        { x: 44, y: 11, z: 149 },
        { x: 148, y: 11, z: 147 },
      ],
    },
  ],
};

export function parseProfileOptions(arguments_, environment = process.env) {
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
    '--profile',
    '--bodies',
    '--chunks',
    '--colliders',
    '--repetitions',
    '--output',
    '--timeout-ms',
    '--url',
  ]);
  for (const option of values.keys()) {
    if (!known.has(option)) throw new Error(`Unknown option ${option}.`);
  }

  const profile = values.get('--profile') ?? 'representative';
  if (!PROFILES.has(profile)) throw new Error('--profile must be prototype or representative.');
  const bodies = parseIntegerList(values.get('--bodies') ?? '100,300,500,1000', BODY_TARGETS, '--bodies');
  const chunks = parseIntegerList(values.get('--chunks') ?? '16,32', CHUNK_EDGES, '--chunks');
  const colliders = parseStringList(values.get('--colliders') ?? 'full', COLLIDER_TOPOLOGIES, '--colliders');
  const repetitions = parseBoundedInteger(values.get('--repetitions') ?? '1', 1, 5, '--repetitions');
  const timeoutMs = parseBoundedInteger(
    values.get('--timeout-ms') ?? String(DEFAULT_TIMEOUT_MS),
    15_000,
    180_000,
    '--timeout-ms',
  );
  const output = values.get('--output') ?? '/output/voxel-strike-browser-profile.json';
  if (!isAbsolute(output))
    throw new Error('--output must be an absolute path inside a mounted container directory.');
  const baseUrl = values.get('--url') ?? environment.VOXEL_STRIKE_TEST_URL ?? 'http://production:8080';
  const parsedUrl = new URL(baseUrl);
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('--url must use HTTP or HTTPS.');
  }

  return {
    help: false,
    profile,
    bodies,
    chunks,
    colliders,
    repetitions,
    output,
    timeoutMs,
    baseUrl: parsedUrl.toString().replace(/\/$/, ''),
  };
}

export function planProfileRuns(options) {
  return options.bodies.flatMap((bodyTarget) =>
    options.chunks.flatMap((chunkEdgeVoxels) =>
      Array.from({ length: options.repetitions }, (_, repetition) => {
        const colliderOrder = repetition % 2 === 0 ? options.colliders : [...options.colliders].reverse();
        return colliderOrder.map((colliderTopology) => ({
          profile: options.profile,
          bodyTarget,
          chunkEdgeVoxels,
          colliderTopology,
          repetition: repetition + 1,
        }));
      }).flat(),
    ),
  );
}

export function validateProfileExport(payload, plan) {
  if (!isRecord(payload) || payload.benchmark !== 'voxel-strike-stack-validation') {
    throw new Error('Downloaded file is not a Voxel Strike stack-validation export.');
  }
  if (!Array.isArray(payload.results) || payload.results.length !== plan.length) {
    throw new Error(`Expected ${plan.length} exported runs, received ${String(payload.results?.length)}.`);
  }
  let runtimeIdentity;
  const removalCountsByProfile = new Map();
  const pairedRuns = new Map();
  const sweepRequiresColliderEvidence = plan.some((run) => run.colliderTopology === 'merged');
  for (const [index, expected] of plan.entries()) {
    const run = payload.results[index];
    if (!isRecord(run) || run.profile !== expected.profile || run.bodyTarget !== expected.bodyTarget) {
      throw new Error(`Exported run ${index + 1} does not match the requested profile and body target.`);
    }
    const workload = run.workload;
    if (!isRecord(workload) || workload.chunkEdgeVoxels !== expected.chunkEdgeVoxels) {
      throw new Error(`Exported run ${index + 1} does not match chunk edge ${expected.chunkEdgeVoxels}.`);
    }
    const colliderTopology = workload.colliderTopology ?? 'full';
    if (colliderTopology !== expected.colliderTopology) {
      throw new Error(
        `Exported run ${index + 1} does not match ${expected.colliderTopology} collider topology.`,
      );
    }
    const expectedId =
      `fixture-v${FIXTURE_VERSION}-workload-r${WORKLOAD_REVISION}-${expected.profile}` +
      `-bodies-${expected.bodyTarget}-chunk-${expected.chunkEdgeVoxels}` +
      (expected.colliderTopology === 'merged' ? '-collider-merged' : '');
    if (workload.id !== expectedId) {
      throw new Error(`Exported run ${index + 1} has an unexpected workload identity.`);
    }
    validateWorkload(workload, run, expected, index);
    const requiresColliderEvidence =
      sweepRequiresColliderEvidence || workload.colliderTopology !== undefined || run.geometry !== undefined;
    const removals = validateBursts(run.bursts, expected.profile, index, requiresColliderEvidence);
    const previousRemovals = removalCountsByProfile.get(expected.profile);
    if (previousRemovals && !sameJson(previousRemovals, removals)) {
      throw new Error(`Exported run ${index + 1} has inconsistent per-stage voxel removals.`);
    }
    removalCountsByProfile.set(expected.profile, removals);
    if (requiresColliderEvidence) {
      validateGeometry(run, expected.colliderTopology, index);
      validateCollisionMemory(run, expected.colliderTopology, index);
    }
    const runtime = run.runtime;
    const webGL = isRecord(runtime) ? runtime.webGL : undefined;
    if (
      !isRecord(runtime) ||
      typeof runtime.gameVersion !== 'string' ||
      !/^\d+\.\d+\.\d+$/.test(runtime.gameVersion) ||
      typeof runtime.userAgent !== 'string' ||
      !isRecord(webGL) ||
      webGL.majorVersion !== 2 ||
      typeof webGL.renderer !== 'string'
    ) {
      throw new Error(`Exported run ${index + 1} is missing valid browser runtime metadata.`);
    }
    const currentRuntimeIdentity = JSON.stringify(runtime);
    if (runtimeIdentity !== undefined && runtimeIdentity !== currentRuntimeIdentity) {
      throw new Error(`Exported run ${index + 1} has inconsistent runtime identity.`);
    }
    runtimeIdentity = currentRuntimeIdentity;
    if (!isRecord(run.frameMs) || !isPositiveInteger(run.frameMs.samples)) {
      throw new Error(`Exported run ${index + 1} contains no frame samples.`);
    }
    if (!isRecord(run.physicsMs) || !isPositiveInteger(run.physicsMs.samples)) {
      throw new Error(`Exported run ${index + 1} contains no physics samples.`);
    }
    const pairKey = [
      expected.profile,
      expected.bodyTarget,
      expected.chunkEdgeVoxels,
      expected.repetition,
    ].join(':');
    const pair = pairedRuns.get(pairKey) ?? {};
    pair[expected.colliderTopology] = { run, index };
    pairedRuns.set(pairKey, pair);
  }
  for (const pair of pairedRuns.values()) validatePairedGeometry(pair);
  return payload;
}

export async function runBrowserProfile(options) {
  const plan = planProfileRuns(options);
  const browserErrors = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, acceptDownloads: true });
    page.on('console', (message) => {
      if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`);
    });
    page.on('pageerror', (error) => browserErrors.push(`page: ${error.message}`));

    await page.goto(`${options.baseUrl}/benchmark.html`, {
      waitUntil: 'domcontentloaded',
      timeout: options.timeoutMs,
    });
    await waitForText(page, '#status', 'Ready', options.timeoutMs);
    await page.locator('#runtime').filter({ hasText: 'WebGL' }).waitFor({ timeout: options.timeoutMs });

    for (const [index, run] of plan.entries()) {
      throwBrowserErrors(browserErrors);
      await page.locator(`[data-world-profile="${run.profile}"]`).click();
      await page.locator(`[data-chunk-edge="${run.chunkEdgeVoxels}"]`).click();
      const colliderButton = page.locator(`[data-collider-topology="${run.colliderTopology}"]`);
      if ((await colliderButton.count()) === 0) {
        if (run.colliderTopology !== 'full') {
          throw new Error('The benchmark server does not expose the requested merged collider mode.');
        }
      } else {
        await colliderButton.click();
      }
      await waitForText(page, '#status', 'Ready', options.timeoutMs);
      await page.locator(`[data-body-count="${run.bodyTarget}"]`).click();
      await waitForText(page, '#status', `Running ${run.bodyTarget}`, options.timeoutMs);
      await waitForText(page, '#status', 'Complete', options.timeoutMs);
      await waitForText(
        page,
        '#run-count',
        `${index + 1} completed ${index === 0 ? 'run' : 'runs'}`,
        options.timeoutMs,
      );
      throwBrowserErrors(browserErrors);
      process.stderr.write(
        `Completed ${index + 1}/${plan.length}: ${run.profile}, ${run.bodyTarget} bodies, ${run.chunkEdgeVoxels}³ chunks, ${run.colliderTopology} collider, repetition ${run.repetition}.\n`,
      );
    }

    const pendingDownload = page.waitForEvent('download', { timeout: options.timeoutMs });
    await page.locator('#export-results').click();
    const download = await pendingDownload;
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error('Browser benchmark export was not written.');
    const payload = validateProfileExport(JSON.parse(await readFile(downloadPath, 'utf8')), plan);
    throwBrowserErrors(browserErrors);
    await writeAtomicJson(options.output, payload);
    process.stderr.write(
      `Wrote ${plan.length} validated runs to ${options.output}. Container rendering is a functional and CPU-side comparison, not target-GPU evidence.\n`,
    );
  } finally {
    await browser.close();
  }
}

async function waitForText(page, selector, text, timeout) {
  await page.locator(selector).filter({ hasText: text }).waitFor({ timeout });
}

async function writeAtomicJson(output, payload) {
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(payload, null, 2)}\n`, { flag: 'wx' });
  await rename(temporary, output);
}

function parseIntegerList(value, allowed, option) {
  const fields = value.split(',');
  if (fields.length === 0 || fields.some((field) => !/^\d+$/.test(field))) {
    throw new Error(`${option} must be a comma-separated integer list.`);
  }
  const parsed = fields.map(Number);
  if (new Set(parsed).size !== parsed.length) throw new Error(`${option} cannot contain duplicates.`);
  if (parsed.some((item) => !allowed.has(item))) {
    throw new Error(`${option} contains an unsupported value.`);
  }
  return parsed;
}

function parseStringList(value, allowed, option) {
  const fields = value.split(',');
  if (fields.length === 0 || fields.some((field) => field.length === 0)) {
    throw new Error(`${option} must be a comma-separated list.`);
  }
  if (new Set(fields).size !== fields.length) throw new Error(`${option} cannot contain duplicates.`);
  if (fields.some((item) => !allowed.has(item))) {
    throw new Error(`${option} contains an unsupported value.`);
  }
  return fields;
}

function parseBoundedInteger(value, minimum, maximum, option) {
  if (!/^\d+$/.test(value)) throw new Error(`${option} must be an integer.`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw new Error(`${option} must be between ${minimum} and ${maximum}.`);
  }
  return parsed;
}

function throwBrowserErrors(errors) {
  if (errors.length > 0) throw new Error(`Browser errors:\n${errors.join('\n')}`);
}

function isRecord(value) {
  return typeof value === 'object' && value !== null;
}

function isPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isNonNegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validateWorkload(workload, run, expected, index) {
  const expectedStages = PROFILE_STAGES[expected.profile];
  if (
    workload.fixtureVersion !== FIXTURE_VERSION ||
    workload.workloadRevision !== WORKLOAD_REVISION ||
    workload.fragmentEdgeVoxels !== FRAGMENT_EDGE_VOXELS ||
    workload.blastRadius !== BLAST_RADIUS ||
    workload.allocatedBodies !== expected.bodyTarget ||
    workload.voxelsPerChunk !== expected.chunkEdgeVoxels ** 3 ||
    !sameJson(workload.stages, expectedStages)
  ) {
    throw new Error(`Exported run ${index + 1} does not match the established revision-2 workload.`);
  }
  if (!sameJson(run.resolution, BENCHMARK_RESOLUTION)) {
    throw new Error(`Exported run ${index + 1} does not use the 1920x1080 benchmark resolution.`);
  }
}

function validateBursts(bursts, profile, index, requiresColliderEvidence) {
  const stages = PROFILE_STAGES[profile];
  if (!Array.isArray(bursts) || bursts.length !== stages.length) {
    throw new Error(`Exported run ${index + 1} does not contain every workload stage.`);
  }
  return bursts.map((burst, stageIndex) => {
    const stage = stages[stageIndex];
    if (
      !isRecord(burst) ||
      burst.stageIndex !== stageIndex ||
      burst.scheduledAtMs !== stage.atMs ||
      !isNonNegativeFinite(burst.executedAtMs) ||
      burst.executedAtMs < burst.scheduledAtMs ||
      !isPositiveInteger(burst.removedVoxels) ||
      !isPositiveInteger(burst.dirtyChunks)
    ) {
      throw new Error(`Exported run ${index + 1} has invalid stage ${stageIndex} evidence.`);
    }
    for (const timing of [
      'voxelEditMs',
      'meshGenerationMs',
      'meshUpdateMs',
      'colliderRebuildMs',
      'totalMs',
      'visibleLatencyMs',
    ]) {
      if (!isNonNegativeFinite(burst[timing])) {
        throw new Error(`Exported run ${index + 1} has invalid ${timing} for stage ${stageIndex}.`);
      }
    }
    if (
      (requiresColliderEvidence && !isNonNegativeFinite(burst.collisionGeometryMs)) ||
      (burst.collisionGeometryMs !== undefined && !isNonNegativeFinite(burst.collisionGeometryMs))
    ) {
      throw new Error(`Exported run ${index + 1} has invalid collisionGeometryMs for stage ${stageIndex}.`);
    }
    const hasRigidDebrisSetup = burst.rigidDebrisSetupMs !== undefined;
    const hasDustSetup = burst.dustSetupMs !== undefined;
    if (
      hasRigidDebrisSetup !== hasDustSetup ||
      (hasRigidDebrisSetup &&
        (!isNonNegativeFinite(burst.rigidDebrisSetupMs) || !isNonNegativeFinite(burst.dustSetupMs)))
    ) {
      throw new Error(
        `Exported run ${index + 1} has invalid debris setup phase pair for stage ${stageIndex}.`,
      );
    }
    if (
      hasRigidDebrisSetup &&
      burst.rigidDebrisSetupMs + burst.dustSetupMs > burst.totalMs + TIMING_SUM_TOLERANCE_MS
    ) {
      throw new Error(
        `Exported run ${index + 1} debris setup phases exceed totalMs for stage ${stageIndex}.`,
      );
    }
    return burst.removedVoxels;
  });
}

function validateCollisionMemory(run, colliderTopology, index) {
  const memory = run.memory;
  const final = isRecord(memory) ? memory.final : undefined;
  if (!isRecord(memory) || !isRecord(final)) {
    throw new Error(`Exported run ${index + 1} is missing collision memory evidence.`);
  }
  const components = [
    final.allocatedVoxelBytes,
    final.surfaceCacheBytes,
    final.meshTypedBufferBytes,
    final.collisionGeometryBytes,
    final.fragmentMatrixBytes,
  ];
  if (
    components.some((bytes) => !isNonNegativeInteger(bytes)) ||
    !isNonNegativeInteger(final.totalTrackedBytes) ||
    final.totalTrackedBytes !== components.reduce((total, bytes) => total + bytes, 0) ||
    !isNonNegativeInteger(memory.peakTotalTrackedBytes) ||
    memory.peakTotalTrackedBytes < final.totalTrackedBytes ||
    (colliderTopology === 'merged' && final.collisionGeometryBytes === 0)
  ) {
    throw new Error(`Exported run ${index + 1} has invalid collision memory evidence.`);
  }
  const finalGeometry = isRecord(run.geometry) ? run.geometry.final : undefined;
  if (isRecord(finalGeometry) && finalGeometry.collisionGeometryBytes !== final.collisionGeometryBytes) {
    throw new Error(`Exported run ${index + 1} has inconsistent collision memory evidence.`);
  }
}

function validateGeometry(run, topology, index) {
  if (!isRecord(run.geometry) || !isNonNegativeFinite(run.geometry.initialBuildMs)) {
    throw new Error(`Exported run ${index + 1} is missing valid initial geometry build evidence.`);
  }
  for (const phase of ['initial', 'final']) {
    const geometry = run.geometry[phase];
    if (
      !isRecord(geometry) ||
      !isPositiveInteger(geometry.renderVertices) ||
      !isPositiveInteger(geometry.renderTriangles) ||
      !isPositiveInteger(geometry.colliderVertices) ||
      !isPositiveInteger(geometry.colliderTriangles) ||
      !isNonNegativeInteger(geometry.collisionGeometryBytes)
    ) {
      throw new Error(`Exported run ${index + 1} has invalid ${phase} geometry statistics.`);
    }
    if (topology === 'full') {
      if (
        geometry.colliderVertices !== geometry.renderVertices ||
        geometry.colliderTriangles !== geometry.renderTriangles ||
        geometry.collisionGeometryBytes !== 0
      ) {
        throw new Error(`Exported full run ${index + 1} has inconsistent ${phase} collider geometry.`);
      }
    } else if (
      geometry.colliderTriangles >= geometry.renderTriangles ||
      geometry.collisionGeometryBytes === 0
    ) {
      throw new Error(`Exported merged run ${index + 1} has inconsistent ${phase} collider geometry.`);
    }
  }
}

function validatePairedGeometry(pair) {
  if (!pair.full || !pair.merged) return;
  const fullGeometry = pair.full.run.geometry;
  const mergedGeometry = pair.merged.run.geometry;
  if (fullGeometry === undefined && mergedGeometry === undefined) return;
  if (!isRecord(fullGeometry) || !isRecord(mergedGeometry)) {
    throw new Error('Paired full and merged runs must both record geometry statistics.');
  }
  for (const phase of ['initial', 'final']) {
    const full = fullGeometry[phase];
    const merged = mergedGeometry[phase];
    if (
      !isRecord(full) ||
      !isRecord(merged) ||
      full.renderVertices !== merged.renderVertices ||
      full.renderTriangles !== merged.renderTriangles
    ) {
      throw new Error(`Paired full and merged runs have inconsistent ${phase} render geometry.`);
    }
  }
}

function usage() {
  return `Usage: node scripts/profile-browser.mjs [options]

Options:
  --profile prototype|representative   World fixture (default: representative)
  --bodies 100,300,500,1000           Body targets in run order
  --chunks 16,32                       Chunk edges in run order
  --colliders full,merged              Collider modes interleaved per repetition
  --repetitions 1..5                   Repetitions per body/chunk pair (default: 1)
  --output /output/results.json        Absolute path in a mounted output directory
  --timeout-ms 15000..180000           Per-navigation and per-run timeout
  --url http://production:8080         Running benchmark server
  --help                               Show this help

Run order is bodies, chunk edges, repetitions, then collider modes. Use
--colliders full,merged for paired A/B samples. The output is the validated browser
export. Container rendering supports functional and CPU-side comparisons; record
target-GPU measurements separately in a hardware-accelerated desktop browser.
`;
}

const executedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : undefined;
if (executedPath === import.meta.url) {
  try {
    const options = parseProfileOptions(process.argv.slice(2));
    if (options.help) process.stdout.write(usage());
    else await runBrowserProfile(options);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
