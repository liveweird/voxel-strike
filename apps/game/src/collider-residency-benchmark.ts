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
  generateSortie,
  isSortieGeneratorVersion,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';

import { summarizeTimings } from './benchmark.js';
import { ChunkRenderer } from './chunk-renderer.js';
import { ChunkResidency, type HorizontalBounds } from './game/chunk-residency.js';
import { createFlightCamera, getTerrainCameraBounds } from './game/flight-view.js';
import { SortieTerrain } from './game/sortie-terrain.js';
import {
  createGeneratedTraversalPhases,
  GENERATED_TRAVERSAL_BLAST_RADIUS,
  GENERATED_TRAVERSAL_BLAST_STRENGTH,
  GENERATED_TRAVERSAL_SEED,
  GENERATED_TRAVERSAL_VIEW_HEIGHT,
  traversalWorkloadId,
} from './generated-traversal-workload.js';

const options = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    output: { type: 'string' },
    generators: { type: 'string', default: '1.36.0,1.37.0,1.38.0,1.39.0' },
    runs: { type: 'string', default: '3' },
  },
}).values;
const output = options.output ?? '/output/collider-residency.json';
const versions = options.generators.split(',').map((value) => {
  if (!isSortieGeneratorVersion(value)) throw new Error(`Unknown generator ${value}`);
  return value;
});
const runs = Number(options.runs);
if (!Number.isInteger(runs) || runs < 1 || runs > 5) throw new RangeError('Runs must be between 1 and 5.');
const require = createRequire(import.meta.url);
const wasmBinary = new Uint8Array(
  await readFile(require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm')),
).buffer;

type Mode = 'eager' | 'manual';

async function run(version: SortieGeneratorVersion, mode: Mode) {
  const generationStarted = performance.now();
  const generated = generateSortie(GENERATED_TRAVERSAL_SEED, version);
  const terrain = new SortieTerrain(
    generated.world,
    generated.structures,
    generated.waterBodies,
    generated.combat.explosives?.map(({ id }) => id),
  );
  const generationMs = performance.now() - generationStarted;
  const props = generated.combat.explosives ?? [];
  const fuel = props.find(({ kind }) => kind === 'fuel-tank');
  const ammunition = props.find(({ kind }) => kind === 'ammunition-store');
  if (!fuel || !ammunition)
    throw new Error('Collider comparison requires explosive installation generators.');
  const phases = createGeneratedTraversalPhases(
    fuel.position,
    ammunition.position,
    generated.mission.worldSize.x,
  );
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
    const initialMs = performance.now() - initialAt;
    const initial = snapshot();
    const results = [];
    for (const phase of phases) {
      const times: number[] = [];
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
        if (blast && frame === 0) blast.firstSyncMs = elapsed;
        peakActive = Math.max(peakActive, renderer.activeColliderCount);
      }
      results.push({
        id: phase.id,
        syncMs: summarizeTimings(times),
        maxSyncMs: Math.max(...times),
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
      allocatedVoxelBytes: generated.world.getStats().allocatedVoxelBytes,
      mode,
      generationMs,
      initialMs,
      initial,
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
    const modes: readonly Mode[] = index % 2 === 0 ? ['eager', 'manual'] : ['manual', 'eager'];
    for (const mode of modes) {
      const result = await run(version, mode);
      results.push({ repeat: index + 1, ...result });
      console.log(
        `${version} ${mode} run ${index + 1}/${runs}: ${result.initialMs.toFixed(1)} ms initial, ${result.initial.activeColliders} initial colliders`,
      );
    }
  }
}
await mkdir(dirname(output), { recursive: true });
await writeFile(
  output,
  `${JSON.stringify({ recordedAt: new Date().toISOString(), node: process.version, platform: process.platform, arch: process.arch, workload: results.every((result) => result.workload === results[0]?.workload) ? results[0]?.workload : 'generated-terrain-traversal-comparison-v1', seed: GENERATED_TRAVERSAL_SEED, runs, caveat: 'NullEngine measures CPU construction and real Havok shape installation. Two fixed 24-unit debris regions exercise residency without simulating dynamic bodies; native traversal measures individual live debris.', results }, null, 2)}\n`,
);
