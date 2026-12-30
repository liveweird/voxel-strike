/// <reference types="node" />

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';

import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { HavokPlugin } from '@babylonjs/core/Physics/v2/Plugins/havokPlugin.js';
import '@babylonjs/core/Physics/joinedPhysicsEngineComponent.js';
import '@babylonjs/core/Physics/v2/physicsEngineComponent.js';
import { Scene } from '@babylonjs/core/scene.js';
import HavokPhysics from '@babylonjs/havok';
import {
  generateScaledLargeDesertFixture,
  generateSortie,
  isSortieGeneratorVersion,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';

import { summarizeTimings } from './benchmark.js';
import { ChunkRenderer } from './chunk-renderer.js';
import {
  ChunkResidency,
  type HorizontalBounds,
  type ResidencyConstructionTiming,
  type ResidencyDiagnostics,
} from './game/chunk-residency.js';
import { createFlightCamera, getTerrainCameraBounds } from './game/flight-view.js';
import { SortieTerrain } from './game/sortie-terrain.js';
import { TERRAIN_TEXTURE_WORLD_SCALE } from './game/terrain-material.js';
import {
  createGeneratedTraversalPhases,
  GENERATED_TRAVERSAL_BLAST_RADIUS,
  GENERATED_TRAVERSAL_BLAST_STRENGTH,
  GENERATED_TRAVERSAL_MINIMUM_STEP,
  GENERATED_TRAVERSAL_SEED,
  GENERATED_TRAVERSAL_STEP,
  GENERATED_TRAVERSAL_VIEW_HEIGHT,
  summarizeGeneratedTraversalPath,
  traversalWorkloadId,
} from './generated-traversal-workload.js';

const options = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    output: { type: 'string' },
    generators: { type: 'string' },
    'large-size': { type: 'string' },
    runs: { type: 'string', default: '3' },
    mode: { type: 'string', default: 'both' },
    step: { type: 'string', default: String(GENERATED_TRAVERSAL_STEP) },
  },
}).values;
const output = options.output ?? '/output/collider-residency.json';
const largeSize = parseLargeSize(options['large-size']);
if (largeSize !== undefined && options.generators !== undefined) {
  throw new RangeError('Choose either --large-size or --generators.');
}
const generators = options.generators ?? '1.36.0,1.37.0,1.38.0,1.39.0';
const versions: readonly SortieGeneratorVersion[] =
  largeSize === undefined
    ? generators.split(',').map((value) => {
        if (!isSortieGeneratorVersion(value)) throw new Error(`Unknown generator ${value}`);
        return value;
      })
    : [LARGE_DESERT_FINE_GENERATOR_VERSION];
const runs = Number(options.runs);
if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new RangeError('Runs must be between 1 and 5.');
const traversalStep = Number(options.step);
if (!Number.isFinite(traversalStep) || traversalStep < GENERATED_TRAVERSAL_MINIMUM_STEP) {
  throw new RangeError(`Traversal step must be at least ${GENERATED_TRAVERSAL_MINIMUM_STEP}.`);
}
type Mode = 'eager' | 'manual';
if (!['both', 'eager', 'manual'].includes(options.mode)) {
  throw new RangeError('Mode must be both, eager or manual.');
}
const selectedMode = options.mode as Mode | 'both';
const require = createRequire(import.meta.url);
const wasmBinary = new Uint8Array(
  await readFile(require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')),
).buffer;

function parseLargeSize(value: string | undefined): 512 | 1024 | undefined {
  if (value === undefined) return undefined;
  if (value === '512') return 512;
  if (value === '1024') return 1024;
  throw new RangeError('Large size must be 512 or 1024.');
}

interface FrameProfile {
  readonly frame: number;
  readonly position: Readonly<{ x: number; y: number; z: number }>;
  readonly syncMs: number;
  readonly requiredChunks: number;
  readonly preloadChunks: number;
  readonly requiredMeshGenerationMs: number;
  readonly requiredMeshUpdateMs: number;
  readonly requiredConstructionMs: number;
  readonly preloadMeshGenerationMs: number;
  readonly preloadMeshUpdateMs: number;
  readonly preloadConstructionMs: number;
  readonly colliderActivationMs: number;
  readonly colliderDeactivationMs: number;
  readonly otherSyncMs: number;
}

const constructionMs = (timing: Readonly<ResidencyConstructionTiming>) =>
  timing.meshGenerationMs + timing.collisionGeometryMs + timing.meshUpdateMs + timing.colliderRebuildMs;

function frameProfile(
  frame: number,
  position: FrameProfile['position'],
  syncMs: number,
  diagnostics: Readonly<ResidencyDiagnostics>,
): FrameProfile {
  const requiredConstructionMs = constructionMs(diagnostics.lastRequiredAdmission);
  const preloadConstructionMs = constructionMs(diagnostics.lastPreloadAdmission);
  const measuredWorkMs =
    requiredConstructionMs +
    preloadConstructionMs +
    diagnostics.lastColliderActivationMs +
    diagnostics.lastColliderDeactivationMs;
  return {
    frame,
    position,
    syncMs,
    requiredChunks: diagnostics.lastRequiredAdmission.chunks,
    preloadChunks: diagnostics.lastPreloadAdmission.chunks,
    requiredMeshGenerationMs: diagnostics.lastRequiredAdmission.meshGenerationMs,
    requiredMeshUpdateMs: diagnostics.lastRequiredAdmission.meshUpdateMs,
    requiredConstructionMs,
    preloadMeshGenerationMs: diagnostics.lastPreloadAdmission.meshGenerationMs,
    preloadMeshUpdateMs: diagnostics.lastPreloadAdmission.meshUpdateMs,
    preloadConstructionMs,
    colliderActivationMs: diagnostics.lastColliderActivationMs,
    colliderDeactivationMs: diagnostics.lastColliderDeactivationMs,
    otherSyncMs: Math.max(0, syncMs - measuredWorkMs),
  };
}

function profileSummary(samples: readonly FrameProfile[]) {
  const timing = (select: (sample: FrameProfile) => number) => {
    const values = samples.map(select);
    const summary = summarizeTimings(values);
    return { p95: summary.p95, p99: summary.p99, max: Math.max(...values) };
  };
  const admissions = (select: (sample: FrameProfile) => number) => {
    const values = samples.map(select);
    return {
      total: values.reduce((total, value) => total + value, 0),
      peak: Math.max(...values),
      activeFrames: values.filter((value) => value > 0).length,
    };
  };
  const peakSyncFrame = samples.reduce((peak, sample) => (sample.syncMs > peak.syncMs ? sample : peak));
  return {
    timings: {
      syncMs: timing(({ syncMs }) => syncMs),
      requiredMeshGenerationMs: timing(({ requiredMeshGenerationMs }) => requiredMeshGenerationMs),
      requiredMeshUpdateMs: timing(({ requiredMeshUpdateMs }) => requiredMeshUpdateMs),
      requiredConstructionMs: timing(({ requiredConstructionMs }) => requiredConstructionMs),
      preloadMeshGenerationMs: timing(({ preloadMeshGenerationMs }) => preloadMeshGenerationMs),
      preloadMeshUpdateMs: timing(({ preloadMeshUpdateMs }) => preloadMeshUpdateMs),
      preloadConstructionMs: timing(({ preloadConstructionMs }) => preloadConstructionMs),
      colliderActivationMs: timing(({ colliderActivationMs }) => colliderActivationMs),
      colliderDeactivationMs: timing(({ colliderDeactivationMs }) => colliderDeactivationMs),
      otherSyncMs: timing(({ otherSyncMs }) => otherSyncMs),
    },
    admissions: {
      required: admissions(({ requiredChunks }) => requiredChunks),
      preload: admissions(({ preloadChunks }) => preloadChunks),
    },
    thresholdFrames: {
      over16_7ms: samples.filter(({ syncMs }) => syncMs > 16.7).length,
      over33_3ms: samples.filter(({ syncMs }) => syncMs > 33.3).length,
      over100ms: samples.filter(({ syncMs }) => syncMs > 100).length,
    },
    peakSyncFrame,
  };
}

async function run(version: SortieGeneratorVersion, mode: Mode) {
  const generationStarted = performance.now();
  const generated =
    largeSize === undefined
      ? generateSortie(GENERATED_TRAVERSAL_SEED, version)
      : generateScaledLargeDesertFixture(GENERATED_TRAVERSAL_SEED, largeSize);
  const generationFinished = performance.now();
  const generationProcessMaxRssKiB = process.resourceUsage().maxRSS;
  const terrain = new SortieTerrain(
    generated.world,
    generated.structures,
    generated.waterBodies,
    generated.combat.explosives?.map(({ id }) => id),
  );
  const generationMs = performance.now() - generationStarted;
  const initialVoxelBytes = generated.world.getStats().allocatedVoxelBytes;
  const props = generated.combat.explosives ?? [];
  const fuel = props.find(({ kind }) => kind === 'fuel-tank');
  const ammunition = props.find(({ kind }) => kind === 'ammunition-store');
  if (!fuel || !ammunition)
    throw new Error('Collider comparison requires explosive installation generators.');
  const phases = createGeneratedTraversalPhases(
    fuel.position,
    ammunition.position,
    generated.mission.worldSize.x,
    traversalStep,
  );
  const path = summarizeGeneratedTraversalPath(phases);
  const engine = new NullEngine({
    renderWidth: 1920,
    renderHeight: 1080,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 4,
  });
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('collider-benchmark-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('collider-benchmark-terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: 'merged',
    colliderActivation: mode,
    shadeVoxelColors: true,
    terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
  });
  const world = generated.mission.worldSize;
  const residency = new ChunkResidency(
    terrain,
    renderer,
    {
      width: world.x,
      height: world.y,
      depth: world.z,
      chunkWidth: generated.world.chunkSize * generated.world.voxelSize,
    },
    undefined,
    { colliderActivation: mode },
  );
  const camera = createFlightCamera(scene, phases[0]!.positions[0]!);
  scene.activeCamera = camera;
  camera.orthoTop = GENERATED_TRAVERSAL_VIEW_HEIGHT / 2;
  camera.orthoBottom = -camera.orthoTop;
  camera.orthoRight = (camera.orthoTop * 1920) / 1080;
  camera.orthoLeft = -camera.orthoRight;
  const debrisRegions: HorizontalBounds[] = [];
  const snapshot = () => ({
    ...renderer.getGeometryStats(),
    activeColliders: renderer.activeColliderCount,
    residentMeshes: renderer.residentMeshCount,
    renderBytes: renderer.trackedGeometryBytes,
    preparedBytes: renderer.trackedCollisionGeometryBytes,
    activeBytes: renderer.trackedActiveCollisionGeometryBytes,
  });
  const bounds = () =>
    getTerrainCameraBounds(camera, generated.world.occupiedHeightUpperBound, light.direction);
  const sync = (initial = false) => residency.sync(bounds(), debrisRegions, initial);
  try {
    const initialAt = performance.now();
    sync(true);
    const deploymentFinished = performance.now();
    const initialMs = deploymentFinished - initialAt;
    const initial = snapshot();
    const results = [];
    for (const phase of phases) {
      const times: number[] = [];
      const frameProfiles: FrameProfile[] = [];
      let peakActive = renderer.activeColliderCount;
      let blast:
        | {
            editMs: number;
            rebuildMs: number;
            firstSyncMs: number;
            removedVoxels: number;
            dirtyChunks: number;
          }
        | undefined;
      for (let frame = 0; frame < phase.positions.length; frame += 1) {
        const position = phase.positions[frame]!;
        camera.setTarget(new Vector3(position.x, position.y, position.z), false, true, true);
        if (phase.blast && frame === 0) {
          const editAt = performance.now();
          const commit = terrain.destroyTerrain({
            center: phase.blast,
            radius: GENERATED_TRAVERSAL_BLAST_RADIUS,
            strength: GENERATED_TRAVERSAL_BLAST_STRENGTH,
          });
          const editMs = performance.now() - editAt;
          const rebuildAt = performance.now();
          residency.rebuildDirty(new Set(commit.dirtyChunks));
          const rebuildMs = performance.now() - rebuildAt;
          // Both sites keep the same explicit conservative CPU fixture regions.
          // Native traversal instead uses individual live Havok debris bounds.
          const margin = 12;
          debrisRegions.push({
            minX: phase.blast.x - margin,
            maxX: phase.blast.x + margin,
            minZ: phase.blast.z - margin,
            maxZ: phase.blast.z + margin,
          });
          blast = {
            editMs,
            rebuildMs,
            firstSyncMs: 0,
            removedVoxels: commit.removedVoxels.length,
            dirtyChunks: commit.dirtyChunks.length,
          };
        }
        const startedAt = performance.now();
        sync();
        const elapsed = performance.now() - startedAt;
        times.push(elapsed);
        // Diagnostics are read after the measured sync so report allocation is
        // excluded from the per-frame duration.
        frameProfiles.push(frameProfile(frame, position, elapsed, residency.getDiagnostics()));
        if (blast && frame === 0) blast.firstSyncMs = elapsed;
        peakActive = Math.max(peakActive, renderer.activeColliderCount);
      }
      results.push({
        id: phase.id,
        syncMs: summarizeTimings(times),
        maxSyncMs: Math.max(...times),
        profile: profileSummary(frameProfiles),
        peakActive,
        blast,
        end: snapshot(),
        diagnostics: residency.getDiagnostics(),
      });
    }
    const final = snapshot();
    debrisRegions.length = 0;
    sync();
    const afterDebrisReset = snapshot();
    renderer.dispose();
    return {
      version,
      workload: traversalWorkloadId(generated.mission.worldSize.x),
      worldSize: generated.mission.worldSize,
      initialVoxelBytes,
      allocatedVoxelBytes: generated.world.getStats().allocatedVoxelBytes,
      streaming: generated.world.getStreamingStats(),
      mode,
      traversalStep,
      terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
      generationMs,
      sortieGenerationMs: generationFinished - generationStarted,
      generationProcessMaxRssKiB,
      deploymentMs: deploymentFinished - generationStarted,
      initialMs,
      initial,
      path,
      totalTravelDistance: path.reduce((total, { distance }) => total + distance, 0),
      phases: results,
      final,
      afterDebrisReset,
      disposed: snapshot(),
    };
  } finally {
    renderer.dispose();
    scene.dispose();
    engine.dispose();
  }
}

const results: Array<Awaited<ReturnType<typeof run>> & { readonly repeat: number }> = [];
for (const version of versions) {
  for (let index = 0; index < runs; index += 1) {
    // Alternate ordering across repetitions to limit systematic cache bias.
    const modes: readonly Mode[] =
      selectedMode === 'both'
        ? index % 2 === 0
          ? ['eager', 'manual']
          : ['manual', 'eager']
        : [selectedMode];
    for (const mode of modes) {
      const result = await run(version, mode);
      results.push({ repeat: index + 1, ...result });
      console.log(
        `${version} ${result.worldSize.x} ${mode} run ${index + 1}/${runs}: ${result.deploymentMs.toFixed(1)} ms deployment, ${result.initialMs.toFixed(1)} ms first admission, ${result.initial.activeColliders} initial colliders`,
      );
    }
  }
}
await mkdir(dirname(output), { recursive: true });
const report = {
  recordedAt: new Date().toISOString(),
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  workload: results.every((result) => result.workload === results[0]?.workload)
    ? results[0]?.workload
    : 'generated-terrain-traversal-comparison-v1',
  seed: GENERATED_TRAVERSAL_SEED,
  largeSize,
  runs,
  mode: selectedMode,
  traversalStep,
  terrainTextureWorldScale: TERRAIN_TEXTURE_WORLD_SCALE,
  processMaxRssKiB: process.resourceUsage().maxRSS,
  caveat:
    'NullEngine measures production-equivalent CPU terrain construction and real Havok shape installation, including world-space UV projection. ' +
    'Two fixed 24-unit debris regions exercise residency without simulating dynamic bodies. ' +
    'RSS is the high-water mark for the whole Node process, including any previous runs in that process.',
  results,
};
await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
