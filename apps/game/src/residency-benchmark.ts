/// <reference types="node" />

import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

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
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  BASE_DESERT_FINE_GENERATOR_VERSION,
  BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  BASE_FOREST_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  WATER_DESERT_FINE_GENERATOR_VERSION,
  WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  WATER_FOREST_FINE_GENERATOR_VERSION,
  WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isCheckpointInfrastructureGenerator,
  isWideHoverPadsGenerator,
  isStrategicBatteryGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  type GeneratedSortie,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import type { ChunkMesh, GreedyChunkMeshPair, MergedSurfaceMesh } from '@voxel-strike/voxels';

import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type SortieInput,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { igniteNearestExplosive } from './game/explosive-chain-pilot.js';
import { createLatestSortieRuntime, type SortieRuntime } from './game/sortie-replay.js';
import { flyReferenceSortie } from './game/sortie-balance-pilot.js';
import { engageCargoCarrier, destroyCargoSupport } from './game/cargo-recovery-pilot.js';
import {
  approachCheckpointStructure,
  fireCheckpointRocket,
  stepCheckpoint,
} from './game/checkpoint-infrastructure-pilot.js';
import { ChunkRenderer, type ChunkRenderTiming } from './chunk-renderer.js';
import { SortieTerrain } from './game/sortie-terrain.js';
import { ChunkResidency, type HorizontalBounds, type ResidencySource } from './game/chunk-residency.js';
import { createFlightCamera, getTerrainCameraBounds } from './game/flight-view.js';

interface BenchmarkCase {
  readonly id: string;
  readonly version: SortieGeneratorVersion;
  readonly seed?: 8 | 42;
  readonly airfieldBaselineVersion?: SortieGeneratorVersion;
  readonly physicalSize: 128 | 256 | 512;
  readonly tilesPerAxis: 1 | 2 | 4;
}

interface MutableTiming {
  meshGenerationMs: number;
  collisionGeometryMs: number;
  meshUpdateMs: number;
  colliderRebuildMs: number;
}

type EagerGeometryMode = 'paired' | 'separate';

interface CliOptions {
  readonly output: string;
  readonly fixtureIds: ReadonlySet<string>;
  readonly eagerGeometryMode: EagerGeometryMode;
}

const IDLE_AIRFIELD_INPUT: SortieInput = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};

const CASES: readonly BenchmarkCase[] = [
  {
    id: 'desert-fine-128',
    version: DESERT_DETAIL_FINE_GENERATOR_VERSION,
    physicalSize: 128,
    tilesPerAxis: 1,
  },
  {
    id: 'desert-extra-fine-128',
    version: DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 128,
    tilesPerAxis: 1,
  },
  { id: 'fine-128', version: FOREST_FINE_GENERATOR_VERSION, physicalSize: 128, tilesPerAxis: 1 },
  { id: 'fine-256', version: FOREST_FINE_GENERATOR_VERSION, physicalSize: 256, tilesPerAxis: 2 },
  { id: 'fine-512', version: FOREST_FINE_GENERATOR_VERSION, physicalSize: 512, tilesPerAxis: 4 },
  {
    id: 'extra-fine-128',
    version: FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 128,
    tilesPerAxis: 1,
  },
  {
    id: 'extra-fine-256',
    version: FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 2,
  },
  {
    id: 'expanded-desert-fine-256',
    version: EXPANDED_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-desert-extra-fine-256',
    version: EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-forest-fine-256',
    version: EXPANDED_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-forest-extra-fine-256',
    version: EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'water-desert-fine-256',
    version: WATER_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'water-desert-extra-fine-256',
    version: WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'water-forest-fine-256',
    version: WATER_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'water-forest-extra-fine-256',
    version: WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'base-desert-fine-256',
    version: BASE_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'base-desert-extra-fine-256',
    version: BASE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'base-forest-fine-256',
    version: BASE_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'base-forest-extra-fine-256',
    version: BASE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'explosive-desert-fine-256',
    version: EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'explosive-desert-extra-fine-256',
    version: EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'explosive-forest-fine-256',
    version: EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'explosive-forest-extra-fine-256',
    version: EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'operations-desert-fine-256',
    version: OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'operations-desert-extra-fine-256',
    version: OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'operations-forest-fine-256',
    version: OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'operations-forest-extra-fine-256',
    version: OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'convoy-desert-fine-256',
    version: CONVOY_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'convoy-desert-extra-fine-256',
    version: CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'convoy-forest-fine-256',
    version: CONVOY_FOREST_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'convoy-forest-extra-fine-256',
    version: CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'large-desert-fine-512',
    version: LARGE_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 512,
    tilesPerAxis: 1,
  },
  {
    id: 'large-operations-desert-fine-512',
    version: LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 512,
    tilesPerAxis: 1,
  },
  {
    id: 'checkpoint-infrastructure-desert-fine-512',
    version: CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 512,
    tilesPerAxis: 1,
  },
  {
    id: 'wide-hover-pads-desert-fine-512',
    version: WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 512,
    tilesPerAxis: 1,
  },
  {
    id: 'strategic-battery-desert-fine-512',
    version: STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 512,
    tilesPerAxis: 1,
  },
  {
    id: 'cargo-desert-fine-256',
    version: CARGO_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'cargo-desert-extra-fine-256',
    version: CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'airfield-response-desert-fine-256',
    version: AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
    seed: 42,
    airfieldBaselineVersion: CARGO_DESERT_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-wide-hover-pads-desert-fine-256',
    version: EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'airfield-response-forest-fine-256',
    version: AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-wide-hover-pads-forest-fine-256',
    version: EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'airfield-response-desert-extra-fine-256',
    version: AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    seed: 42,
    airfieldBaselineVersion: CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-wide-hover-pads-desert-extra-fine-256',
    version: EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'airfield-response-forest-extra-fine-256',
    version: AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
  {
    id: 'expanded-wide-hover-pads-forest-extra-fine-256',
    version: EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
    seed: 42,
    physicalSize: 256,
    tilesPerAxis: 1,
  },
];

const require = createRequire(import.meta.url);
const wasmPath = require.resolve('@babylonjs/havok/lib/esm/HavokPhysics.wasm');
const wasmBinary = new Uint8Array(await readFile(wasmPath)).buffer;
const options = parseCli(process.argv.slice(2));
const selected = options.fixtureIds.size === 0 ? CASES : CASES.filter(({ id }) => options.fixtureIds.has(id));

const results = [];
for (const benchmarkCase of selected) {
  const seed = benchmarkCase.seed ?? 8;
  const generatedAt = performance.now();
  const generated = generateSortie(seed, benchmarkCase.version);
  const terrain = new SortieTerrain(
    generated.world,
    generated.structures,
    generated.waterBodies,
    generated.combat.explosives?.map(({ id }) => id),
  );
  const generationMs = performance.now() - generatedAt;
  const airfieldResponse = benchmarkCase.airfieldBaselineVersion
    ? benchmarkAirfieldResponse(benchmarkCase.version, benchmarkCase.airfieldBaselineVersion, generated)
    : undefined;
  const worldStats = generated.world.getStats();
  const checkpointStructures = generated.structures.filter(({ id }) => id.startsWith('large-checkpoint-'));
  const basePhysicalSize = generated.mission.worldSize.x;
  if (basePhysicalSize * benchmarkCase.tilesPerAxis !== benchmarkCase.physicalSize) {
    throw new Error(`Fixture ${benchmarkCase.id} does not match the generated dimensions.`);
  }
  const source = tileSource(terrain, benchmarkCase.tilesPerAxis, options.eagerGeometryMode === 'paired');

  const engine = createBenchmarkEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: 'merged',
    shadeVoxelColors: true,
  });

  const startupTiming = emptyTiming();
  const startupAt = performance.now();
  for (const key of source.getChunks()) addTiming(startupTiming, renderer.rebuildChunk(source, key));
  const startupWallMs = performance.now() - startupAt;
  const startupStats = renderer.getGeometryStats();
  const startupTrackedRenderGeometryBytes = renderer.trackedGeometryBytes;
  const startupTrackedCollisionGeometryBytes = renderer.trackedCollisionGeometryBytes;
  const startupSceneMeshes = scene.meshes.length;

  const blastY = terrain.surfaceHeight(64, 64) ?? 0;
  const editAt = performance.now();
  const destruction = terrain.destroyTerrain({
    center: { x: 64, y: blastY, z: 64 },
    radius: 5,
    strength: 0.9,
  });
  const authoritativeEditMs = performance.now() - editAt;
  const rebuildTiming = emptyTiming();
  const rebuildAt = performance.now();
  for (const key of destruction.dirtyChunks) {
    addTiming(rebuildTiming, renderer.rebuildChunk(source, key));
  }
  const rebuildWallMs = performance.now() - rebuildAt;
  const installationBlast = benchmarkInstallationBlast(generated, terrain, source, renderer);

  const result = {
    id: benchmarkCase.id,
    seed,
    generatorVersion: benchmarkCase.version,
    voxelSize: generated.world.voxelSize,
    physicalSize: benchmarkCase.physicalSize,
    fixture: {
      kind:
        benchmarkCase.tilesPerAxis === 1
          ? 'authoritative-generated-terrain'
          : 'exact-seed-8-terrain-tiled-for-presentation',
      tilesPerAxis: benchmarkCase.tilesPerAxis,
      basePhysicalSize,
      allocatedVoxelBytes: worldStats.allocatedVoxelBytes,
      surfaceCacheBytes: generated.world.getSurfaceCacheBytes(),
      waterSpanCount: generated.waterBodies?.reduce((count, body) => count + body.spans.length, 0) ?? 0,
      occupiedVoxels: worldStats.occupiedVoxels,
      allocatedChunks: worldStats.chunkCount,
      structures: generated.structures.length,
      baseOccupiedChunks: terrain.getChunks().length,
      residentChunks: renderer.residentMeshCount,
    },
    ...(benchmarkCase.id === 'large-operations-desert-fine-512' ||
    benchmarkCase.id === 'checkpoint-infrastructure-desert-fine-512'
      ? {
          checkpointInfrastructure: {
            structures: checkpointStructures.length,
            authoredCells: checkpointStructures.reduce((sum, { cells }) => sum + cells.length, 0),
          },
        }
      : {}),
    generationMs,
    startup: {
      wallMs: startupWallMs,
      phases: startupTiming,
      trackedRenderGeometryBytes: startupTrackedRenderGeometryBytes,
      trackedCollisionGeometryBytes: startupTrackedCollisionGeometryBytes,
      renderVertices: startupStats.renderVertices,
      renderTriangles: startupStats.renderTriangles,
      colliderVertices: startupStats.colliderVertices,
      colliderTriangles: startupStats.colliderTriangles,
      sceneMeshes: startupSceneMeshes,
    },
    blast: {
      radius: 5,
      strength: 0.9,
      removedVoxels: destruction.removedVoxels.length,
      dirtyChunks: destruction.dirtyChunks.length,
      fragments: destruction.fragments.length,
      pendingStructures: destruction.pendingStructureIds.length,
      authoritativeEditMs,
      rebuildWallMs,
      phases: rebuildTiming,
    },
    installationBlast,
    residency: await benchmarkResidency(benchmarkCase),
  };

  renderer.dispose();
  scene.dispose();
  engine.dispose();
  const explosiveChain = generated.combat.explosives
    ? await benchmarkExplosiveChain(benchmarkCase.version)
    : undefined;
  const referenceFlight = generated.combat.explosives
    ? benchmarkReferenceFlight(benchmarkCase.version)
    : undefined;
  const cargoRecovery = generated.combat.cargoDrops?.length
    ? benchmarkCargoRecovery(benchmarkCase.version)
    : undefined;
  const checkpointDamage = isCheckpointInfrastructureGenerator(benchmarkCase.version)
    ? await benchmarkOwnedStructureDamage(benchmarkCase.version)
    : undefined;
  const strategicRadarDamage = isStrategicBatteryGenerator(benchmarkCase.version)
    ? await benchmarkOwnedStructureDamage(benchmarkCase.version, 'large-missile-site-radar')
    : undefined;
  results.push({
    ...result,
    ...(cargoRecovery === undefined ? {} : { cargoRecovery }),
    ...(explosiveChain === undefined ? {} : { explosiveChain }),
    ...(referenceFlight === undefined ? {} : { referenceFlight }),
    ...(airfieldResponse === undefined ? {} : { airfieldResponse }),
    ...(checkpointDamage === undefined ? {} : { checkpointDamage }),
    ...(strategicRadarDamage === undefined ? {} : { strategicRadarDamage }),
  });
  console.log(JSON.stringify(results.at(-1)));
}

const output = {
  recordedAt: new Date().toISOString(),
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  benchmark: {
    ...(selected.every(({ seed }) => (seed ?? 8) === 8) ? { seed: 8 } : {}),
    fixtureSeeds: Object.fromEntries(selected.map(({ id, seed }) => [id, seed ?? 8])),
    eagerGeometryMode: options.eagerGeometryMode,
    fixtureIds: selected.map(({ id }) => id),
  },
  caveats: [
    'NullEngine measures CPU geometry, Babylon buffer bookkeeping and real Havok-WASM collider construction; it does not measure native GPU rasterization or VRAM residency.',
    'Tiled fixtures replicate seed-8 geometry for reproducible presentation/collider comparisons; expanded and large fixtures generate actual 256- and 512-unit authoritative worlds.',
    'The localized blast edits only the authoritative base tile and rebuilds its dirty chunks, matching a localized edit rather than multiplying the same edit across tiles.',
    'Residency always uses the production paired render/collision path; eagerGeometryMode controls only the eager comparison.',
    'Explosive chain fixture uses seed 42 for 256-unit maps and seed 0 for Large, normal deterministic combat commands and a warmed camera footprint centered on the selected installation. Post-ignition ticks are processed in eight-tick batches before synchronous dirty rebuild.',
    'Reference flight measures seed 42 Standard authoritative step wall time excluding the pilot policy and Babylon rendering. Historical and operations pilots follow their respective mission objectives.',
    'Airfield response fixtures use seed 42 Relaxed and ordinary flight/cannon commands. Their geometry fingerprint visits occupied voxels only and is compared with the immediately preceding cargo generator family; matching FNV-1a digests and world statistics are evidence, not a cryptographic proof.',
  ],
  results,
};
await writeFile(options.output, `${JSON.stringify(output, null, 2)}\n`);

/** Measures one real owned-structure rocket impact through ordinary flight and weapon commands. */
async function benchmarkOwnedStructureDamage(version: SortieGeneratorVersion, structureId?: string) {
  const runtime = createLatestSortieRuntime(42, 'relaxed', version);
  const structure = runtime.generated.structures.find(({ id }) =>
    structureId === undefined
      ? id.startsWith('large-checkpoint-') && id.endsWith('-guard-hut')
      : id === structureId,
  );
  if (!structure) throw new Error(`Owned structure CPU fixture ${version} has no requested structure.`);
  const owned = new Set(structure.cells.map(({ x, y, z }) => `${x},${y},${z}`));
  const initialOwnedCells = structure.cells.filter(
    ({ x, y, z }) => runtime.generated.world.getVoxel(x, y, z) !== 0,
  ).length;
  const approachSamples: number[] = [];
  const damageSamples: number[] = [];
  const dirtyChunks = new Set<string>();
  const removedOwnedCells = new Set<string>();
  const rebuildTiming = emptyTiming();
  let rebuildWallMs = 0;
  let rebuildDirty: ((dirty: ReadonlySet<string>) => void) | undefined;
  let damageFragments = 0;
  let totalRemovedVoxels = 0;
  let damageStep:
    | {
        readonly tick: number;
        readonly stepMs: number;
        readonly ownedCellsRemoved: number;
        readonly removedVoxels: number;
        readonly dirtyChunks: number;
        readonly fragments: number;
      }
    | undefined;
  let phase: 'approach' | 'damage' = 'approach';
  let lastStepMs = 0;
  const measured: SortieRuntime = {
    descriptor: runtime.descriptor,
    generated: runtime.generated,
    terrain: runtime.terrain,
    get snapshot() {
      return runtime.snapshot;
    },
    get removedVoxels() {
      return runtime.removedVoxels;
    },
    getClearance: () => runtime.getClearance(),
    getAirfieldResponse: () => runtime.getAirfieldResponse(),
    getSave: (savedAt) => runtime.getSave(savedAt),
    step(command) {
      const started = performance.now();
      const frame = runtime.step(command);
      lastStepMs = performance.now() - started;
      if (phase === 'approach') {
        approachSamples.push(lastStepMs);
        return frame;
      }
      damageSamples.push(lastStepMs);
      for (const key of frame.dirtyChunks) dirtyChunks.add(key);
      const removed = frame.destructionCommits.flatMap(({ removedVoxels }) => removedVoxels);
      const ownedRemoved = removed.filter(({ coordinate: { x, y, z } }) => owned.has(`${x},${y},${z}`));
      for (const {
        coordinate: { x, y, z },
      } of ownedRemoved)
        removedOwnedCells.add(`${x},${y},${z}`);
      const fragments = frame.destructionCommits.reduce((sum, commit) => sum + commit.fragments.length, 0);
      damageFragments += fragments;
      totalRemovedVoxels += removed.length;
      if (!damageStep && ownedRemoved.length > 0) {
        damageStep = {
          tick: frame.snapshot.combat.tick,
          stepMs: lastStepMs,
          ownedCellsRemoved: ownedRemoved.length,
          removedVoxels: removed.length,
          dirtyChunks: frame.dirtyChunks.length,
          fragments,
        };
      }
      if (frame.dirtyChunks.length > 0) rebuildDirty?.(new Set(frame.dirtyChunks));
      return frame;
    },
  };

  const shot = approachCheckpointStructure(measured, structure.id);
  const center = structure.cells.reduce(
    (sum, { x, y, z }) => ({
      x: sum.x + ((x + 0.5) * runtime.generated.world.voxelSize) / structure.cells.length,
      y: sum.y + ((y + 0.5) * runtime.generated.world.voxelSize) / structure.cells.length,
      z: sum.z + ((z + 0.5) * runtime.generated.world.voxelSize) / structure.cells.length,
    }),
    { x: 0, y: 0, z: 0 },
  );
  const engine = createBenchmarkEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('checkpoint-benchmark-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('checkpoint-benchmark-terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: 'merged',
    shadeVoxelColors: true,
  });
  const world = runtime.generated.world;
  const residency = new ChunkResidency(runtime.terrain, renderer, {
    width: runtime.generated.mission.worldSize.x,
    height: runtime.generated.mission.worldSize.y,
    depth: runtime.generated.mission.worldSize.z,
    chunkWidth: world.chunkSize * world.voxelSize,
  });
  const camera = createFlightCamera(scene, { x: center.x, y: center.y + 9, z: center.z });
  scene.activeCamera = camera;
  camera.orthoTop = 22;
  camera.orthoBottom = -22;
  camera.orthoLeft = (-44 * 1600) / 900 / 2;
  camera.orthoRight = (44 * 1600) / 900 / 2;
  const bounds = getTerrainCameraBounds(camera, world.occupiedHeightUpperBound, light.direction);
  try {
    residency.sync(bounds, [], true);
    for (let frame = 0; frame < 16; frame += 1) residency.sync(bounds, []);
    const before = resourceSnapshot(renderer, scene);
    rebuildDirty = (dirty) => {
      const started = performance.now();
      addTiming(rebuildTiming, residency.rebuildDirty(dirty));
      rebuildWallMs += performance.now() - started;
    };
    phase = 'damage';
    fireCheckpointRocket(measured, shot);
    const rocketStepMs = lastStepMs;
    for (
      let tick = 0;
      tick < 120 &&
      runtime.snapshot.status === 'active' &&
      runtime.generated.world.getVoxel(shot.voxel.x, shot.voxel.y, shot.voxel.z) !== 0;
      tick += 1
    ) {
      stepCheckpoint(measured);
    }
    if (!damageStep)
      throw new Error(`Owned structure CPU fixture ${version} did not damage ${structure.id}.`);
    const finalOwnedCells = structure.cells.filter(
      ({ x, y, z }) => runtime.generated.world.getVoxel(x, y, z) !== 0,
    ).length;
    return {
      seed: 42,
      structureId: structure.id,
      authoredCells: structure.cells.length,
      initialOwnedCells,
      finalOwnedCells,
      outcome: finalOwnedCells === 0 ? 'demolished' : 'damaged',
      approach: { steps: approachSamples.length, timings: summarizeFixedSteps(approachSamples) },
      rocketStepMs,
      damage: {
        steps: damageSamples.length,
        timings: summarizeFixedSteps(damageSamples),
        transition: damageStep,
        ownedCellsRemoved: removedOwnedCells.size,
        totalRemovedVoxels,
        dirtyChunks: dirtyChunks.size,
        fragments: damageFragments,
      },
      rebuild: { wallMs: rebuildWallMs, phases: rebuildTiming },
      before,
      after: resourceSnapshot(renderer, scene),
    };
  } finally {
    renderer.dispose();
    scene.dispose();
    engine.dispose();
  }
}

/** Measures ordinary-command one-shot cargo resolution separately from subsequent idle ticks. */
function benchmarkCargoRecovery(version: SortieGeneratorVersion) {
  const runtime = createLatestSortieRuntime(0, 'relaxed', version);
  const definition = runtime.generated.combat.cargoDrops?.[0];
  if (!definition) return { seed: 0, outcome: 'no-carrier' };
  const samples: number[] = [];
  const idle: number[] = [];
  let dropStepMs: number | undefined;
  let lossStepMs: number | undefined;
  let idlePhase = false;
  const measured: SortieRuntime = {
    descriptor: runtime.descriptor,
    generated: runtime.generated,
    terrain: runtime.terrain,
    get snapshot() {
      return runtime.snapshot;
    },
    get removedVoxels() {
      return runtime.removedVoxels;
    },
    getClearance: () => runtime.getClearance(),
    getAirfieldResponse: () => runtime.getAirfieldResponse(),
    getSave: (savedAt) => runtime.getSave(savedAt),
    step(command) {
      const carrierBefore = runtime.snapshot.combat.threats.find(({ id }) => id === definition.carrierId);
      const cargoBefore = runtime.snapshot.combat.supplies.some(({ id }) => id === definition.supplyId);
      const start = performance.now();
      const frame = runtime.step(command);
      const elapsed = performance.now() - start;
      if (idlePhase) idle.push(elapsed);
      else samples.push(elapsed);
      const carrierAfter = frame.snapshot.combat.threats.find(({ id }) => id === definition.carrierId);
      const cargoAfter = frame.snapshot.combat.supplies.some(({ id }) => id === definition.supplyId);
      if ((carrierBefore?.armor ?? 0) > 0 && carrierAfter?.armor === 0) dropStepMs = elapsed;
      if (cargoBefore && !cargoAfter) lossStepMs = elapsed;
      return frame;
    },
  };
  engageCargoCarrier(measured, 600);
  const available = runtime.snapshot.combat.supplies.some(({ id }) => id === definition.supplyId);
  let outcome = available ? 'available' : dropStepMs === undefined ? 'carrier-active' : 'lost-on-drop';
  if (available) {
    try {
      destroyCargoSupport(measured);
      if (!runtime.snapshot.combat.supplies.some(({ id }) => id === definition.supplyId))
        outcome = 'lost-after-edit';
    } catch (error) {
      if (
        !(error instanceof Error) ||
        error.message !== 'No visible cargo support reached with ordinary flight.'
      )
        throw error;
      outcome = 'available: target unreachable';
    }
  }
  idlePhase = true;
  for (let tick = 0; tick < 60 && runtime.snapshot.status === 'active'; tick += 1) {
    measured.step({
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: runtime.snapshot.combat.tick + 1,
      playerId: runtime.snapshot.combat.flight.playerId,
      input: {
        flight: {
          move: { x: 0, z: 0 },
          aim: { x: 0, z: 0 },
          hover: false,
          firePrimary: false,
          fireSecondary: false,
          interact: false,
        },
        aimPoint: null,
      },
    });
  }
  const summarize = (values: readonly number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      samples: values.length,
      p50Ms: sorted[Math.floor(sorted.length * 0.5)] ?? 0,
      p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0,
      maxMs: sorted.at(-1) ?? 0,
    };
  };
  return {
    seed: 0,
    outcome,
    dropStepMs,
    lossStepMs,
    ordinarySteps: summarize(samples),
    idleSteps: summarize(idle),
    removedVoxels: runtime.removedVoxels,
  };
}

/** Measures the authored scramble through the same ordinary movement, aim and cannon boundary as gameplay. */
function benchmarkAirfieldResponse(
  version: SortieGeneratorVersion,
  baselineVersion: SortieGeneratorVersion,
  responseGenerated: GeneratedSortie,
) {
  const runtimeStarted = performance.now();
  const runtime = createLatestSortieRuntime(42, 'relaxed', version);
  const runtimeGenerationMs = performance.now() - runtimeStarted;
  const definition = runtime.generated.combat.airfieldResponse;
  const initialResponse = runtime.getAirfieldResponse();
  if (!definition || initialResponse?.phase !== 'ready') {
    throw new Error(`Airfield CPU fixture ${version} has no ready response.`);
  }
  const baselineStarted = performance.now();
  const baseline = generateSortie(42, baselineVersion);
  const baselineGenerationMs = performance.now() - baselineStarted;
  const responseGeometry = occupiedWorldFingerprint(responseGenerated.world);
  const baselineGeometry = occupiedWorldFingerprint(baseline.world);
  const responseActors = (responseGenerated.combat.threats ?? []).map(({ id }) => id).sort();
  const baselineActors = (baseline.combat.threats ?? []).map(({ id }) => id).sort();
  const responseWorldStats = responseGenerated.world.getStats();
  const baselineWorldStats = baseline.world.getStats();
  const responseStructureCells = responseGenerated.structures.reduce(
    (total, structure) => total + structure.cells.length,
    0,
  );
  const baselineStructureCells = baseline.structures.reduce(
    (total, structure) => total + structure.cells.length,
    0,
  );

  const triggerSamples: number[] = [];
  let triggerStep:
    | {
        readonly tick: number;
        readonly stepMs: number;
        readonly damageEvents: number;
        readonly cannonEvents: number;
      }
    | undefined;
  for (let step = 0; step < 1_600 && runtime.getAirfieldResponse()?.phase === 'ready'; step += 1) {
    const before = runtime.getAirfieldResponse();
    const measured = stepAirfield(runtime, airfieldEngagementInput(runtime, definition.aircraftId));
    triggerSamples.push(measured.elapsedMs);
    const after = runtime.getAirfieldResponse();
    if (before?.phase === 'ready' && after?.phase === 'warning') {
      triggerStep = {
        tick: runtime.snapshot.combat.tick,
        stepMs: measured.elapsedMs,
        damageEvents: measured.frame.events.filter(({ type }) => type === 'damage-applied').length,
        cannonEvents: measured.frame.events.filter(
          (event) => event.type === 'weapon-fired' && event.weapon === 'cannon',
        ).length,
      };
    }
  }
  const warningStart = runtime.getAirfieldResponse();
  if (!triggerStep || warningStart?.phase !== 'warning') {
    throw new Error(`Airfield CPU fixture ${version} did not trigger through ordinary commands.`);
  }

  const warningSamples: number[] = [];
  let takeoffTransition: { readonly tick: number; readonly stepMs: number } | undefined;
  while (runtime.getAirfieldResponse()?.phase === 'warning' && runtime.snapshot.status === 'active') {
    const measured = stepAirfield(runtime, IDLE_AIRFIELD_INPUT);
    const after = runtime.getAirfieldResponse();
    if (after?.phase === 'warning') warningSamples.push(measured.elapsedMs);
    else if (after?.phase === 'takeoff') {
      takeoffTransition = { tick: runtime.snapshot.combat.tick, stepMs: measured.elapsedMs };
    }
  }
  if (!takeoffTransition || runtime.getAirfieldResponse()?.phase !== 'takeoff') {
    throw new Error(`Airfield CPU fixture ${version} did not reach takeoff.`);
  }

  const takeoffSamples: number[] = [];
  let firstLift:
    { readonly tick: number; readonly stepMs: number; readonly altitudeDelta: number } | undefined;
  let activeTransition:
    { readonly tick: number; readonly stepMs: number; readonly altitudeDelta: number } | undefined;
  const parkedY = responseAircraft(runtime, definition.aircraftId).position.y;
  for (let step = 0; step < 300 && runtime.getAirfieldResponse()?.phase === 'takeoff'; step += 1) {
    const before = runtime.getAirfieldResponse();
    const measured = stepAirfield(runtime, IDLE_AIRFIELD_INPUT);
    const after = runtime.getAirfieldResponse();
    const altitudeDelta = responseAircraft(runtime, definition.aircraftId).position.y - parkedY;
    takeoffSamples.push(measured.elapsedMs);
    if (!before?.lifted && after?.lifted && !firstLift) {
      firstLift = { tick: runtime.snapshot.combat.tick, stepMs: measured.elapsedMs, altitudeDelta };
    }
    if (after?.phase === 'active') {
      activeTransition = { tick: runtime.snapshot.combat.tick, stepMs: measured.elapsedMs, altitudeDelta };
    }
  }
  if (!firstLift || !activeTransition || runtime.getAirfieldResponse()?.phase !== 'active') {
    throw new Error(`Airfield CPU fixture ${version} did not complete authoritative liftoff.`);
  }

  const activeSamples: number[] = [];
  for (let step = 0; step < 120 && runtime.snapshot.status === 'active'; step += 1) {
    activeSamples.push(stepAirfield(runtime, IDLE_AIRFIELD_INPUT).elapsedMs);
  }
  if (activeSamples.length !== 120) {
    throw new Error(`Airfield CPU fixture ${version} ended during active idle sampling.`);
  }

  return {
    seed: 42,
    baselineGeneratorVersion: baselineVersion,
    runtimeGenerationMs,
    baselineGenerationMs,
    geometryComparison: {
      response: {
        fingerprint: responseGeometry,
        worldStats: responseWorldStats,
        structures: responseGenerated.structures.length,
        structureCells: responseStructureCells,
      },
      baseline: {
        fingerprint: baselineGeometry,
        worldStats: baselineWorldStats,
        structures: baseline.structures.length,
        structureCells: baselineStructureCells,
      },
      sameOccupiedGeometry:
        responseGeometry.hash === baselineGeometry.hash &&
        responseGeometry.occupiedVoxels === baselineGeometry.occupiedVoxels &&
        JSON.stringify(responseWorldStats) === JSON.stringify(baselineWorldStats) &&
        responseStructureCells === baselineStructureCells,
    },
    actorComparison: {
      responseIds: responseActors,
      baselineIds: baselineActors,
      actorCountDelta: responseActors.length - baselineActors.length,
      sameActorIds: JSON.stringify(responseActors) === JSON.stringify(baselineActors),
    },
    trigger: {
      ordinaryCommandSteps: triggerSamples.length,
      timings: summarizeFixedSteps(triggerSamples),
      transition: triggerStep,
    },
    warning: {
      launchTicks: definition.launchDelayTicks,
      idleTimings: summarizeFixedSteps(warningSamples),
      takeoffTransition,
    },
    takeoff: {
      timings: summarizeFixedSteps(takeoffSamples),
      firstLift,
      activeTransition,
    },
    active: {
      idleTimings: summarizeFixedSteps(activeSamples),
      finalPhase: runtime.getAirfieldResponse()?.phase,
      finalStatus: runtime.snapshot.status,
    },
  };
}

function airfieldEngagementInput(runtime: SortieRuntime, aircraftId: string): SortieInput {
  const player = runtime.snapshot.combat.flight.position;
  const target = responseAircraft(runtime, aircraftId).position;
  const distance = Math.hypot(target.x - player.x, target.z - player.z);
  return {
    flight: {
      ...IDLE_AIRFIELD_INPUT.flight,
      move:
        distance > 24
          ? horizontalDirection(player, target)
          : distance < 12
            ? horizontalDirection(target, player)
            : { x: 0, z: 0 },
      aim: horizontalDirection(player, target),
      firePrimary: distance < 42,
    },
    aimPoint: target,
  };
}

function horizontalDirection(from: Readonly<WorldVector3>, to: Readonly<WorldVector3>) {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const distance = Math.hypot(x, z);
  return distance > 0 ? { x: x / distance, z: z / distance } : { x: 0, z: 0 };
}

function responseAircraft(runtime: SortieRuntime, aircraftId: string) {
  const aircraft = runtime.snapshot.combat.threats.find(({ id }) => id === aircraftId);
  if (!aircraft) throw new Error(`Airfield response aircraft ${aircraftId} is absent.`);
  return aircraft;
}

function stepAirfield(runtime: SortieRuntime, input: SortieInput) {
  const started = performance.now();
  const frame = runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
  return { frame, elapsedMs: performance.now() - started };
}

function occupiedWorldFingerprint(world: GeneratedSortie['world']) {
  let hash = 0x811c_9dc5;
  let occupiedVoxels = 0;
  const minimum = { x: 0, y: 0, z: 0 };
  const maximum = world.dimensions;
  const mix = (value: number) => {
    hash = Math.imul(hash ^ value, 0x0100_0193);
  };
  mix(world.dimensions.x);
  mix(world.dimensions.y);
  mix(world.dimensions.z);
  for (const key of world.getChunks()) {
    world.visitOccupiedVoxelsInChunk(key, minimum, maximum, (x, y, z, materialId) => {
      mix(x);
      mix(y);
      mix(z);
      mix(materialId);
      occupiedVoxels += 1;
    });
  }
  return { algorithm: 'fnv1a-occupied-voxel-tuples', hash: (hash >>> 0).toString(16), occupiedVoxels };
}

function summarizeFixedSteps(samples: readonly number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
  return {
    samples: samples.length,
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maxMs: sorted.at(-1) ?? 0,
  };
}

function benchmarkReferenceFlight(version: SortieGeneratorVersion) {
  const runtime = createLatestSortieRuntime(42, 'standard', version);
  const samples: number[] = [];
  const destructionSamples: number[] = [];
  let peakProjectiles = 0;
  let peakDirtyChunks = 0;
  let secondaryDetonations = 0;
  const initialThreatCount = runtime.snapshot.combat.threats.length;
  const convoyIds = new Set(
    (runtime.generated.combat.threats ?? [])
      .filter(({ roadTravel }) => roadTravel !== undefined)
      .map(({ id }) => id),
  );
  const traveled = new Map([...convoyIds].map((id) => [id, 0]));
  const previousPositions = new Map(
    runtime.snapshot.combat.threats
      .filter(({ id }) => convoyIds.has(id))
      .map(({ id, position }) => [id, position]),
  );
  // Observe the existing command boundary without changing the pilot or authoritative state.
  const measured: SortieRuntime = {
    descriptor: runtime.descriptor,
    generated: runtime.generated,
    terrain: runtime.terrain,
    get snapshot() {
      return runtime.snapshot;
    },
    get removedVoxels() {
      return runtime.removedVoxels;
    },
    step(command) {
      const started = performance.now();
      const frame = runtime.step(command);
      const duration = performance.now() - started;
      samples.push(duration);
      if (frame.dirtyChunks.length > 0) destructionSamples.push(duration);
      peakDirtyChunks = Math.max(peakDirtyChunks, frame.dirtyChunks.length);
      peakProjectiles = Math.max(peakProjectiles, frame.snapshot.combat.projectiles.length);
      secondaryDetonations += frame.events.filter(({ type }) => type === 'infrastructure-detonated').length;
      for (const threat of frame.snapshot.combat.threats) {
        const previous = previousPositions.get(threat.id);
        if (!previous) continue;
        traveled.set(
          threat.id,
          (traveled.get(threat.id) ?? 0) +
            Math.hypot(threat.position.x - previous.x, threat.position.z - previous.z),
        );
        previousPositions.set(threat.id, threat.position);
      }
      return frame;
    },
    getClearance: () => runtime.getClearance(),
    getAirfieldResponse: () => runtime.getAirfieldResponse(),
    getSave: (savedAt) => runtime.getSave(savedAt),
  };
  const { metrics } = flyReferenceSortie(measured);
  if (runtime.snapshot.status !== 'succeeded')
    throw new Error(`Reference flight ${version} failed: ${runtime.snapshot.status}`);
  const summarize = (durations: readonly number[]) => {
    const sorted = [...durations].sort((a, b) => a - b);
    const percentile = (fraction: number) =>
      sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
    return {
      samples: sorted.length,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
      p99Ms: percentile(0.99),
      maxMs: sorted.at(-1) ?? 0,
    };
  };
  return {
    ...metrics,
    initialThreatCount,
    objectiveCount: runtime.snapshot.objectives.length,
    stepTimings: summarize(samples),
    destructionStepTimings: summarize(destructionSamples),
    peakProjectiles,
    peakDirtyChunks,
    secondaryDetonations,
    removedVoxels: runtime.removedVoxels,
    ...(convoyIds.size === 0
      ? {}
      : {
          convoy: {
            vehicles: convoyIds.size,
            routes: runtime.generated.combat.roadRoutes?.map(({ id, waypoints, speedPerTick }) => ({
              id,
              speedPerTick,
              length: waypoints
                .slice(1)
                .reduce(
                  (sum, point, index) =>
                    sum + Math.hypot(point.x - waypoints[index]!.x, point.z - waypoints[index]!.z),
                  0,
                ),
            })),
            traveled: Object.fromEntries(traveled),
          },
        }),
  };
}

async function benchmarkExplosiveChain(version: SortieGeneratorVersion) {
  const seed =
    isLargeBattlefieldGenerator(version) ||
    isLargeOperationsGenerator(version) ||
    isCheckpointInfrastructureGenerator(version) ||
    isWideHoverPadsGenerator(version) ||
    isStrategicBatteryGenerator(version)
      ? 0
      : 42;
  const runtime = createLatestSortieRuntime(seed, 'relaxed', version);
  const initialCombat = runtime.snapshot.combat;
  if (initialCombat.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION)
    throw new Error('Explosive workload requires format-3 combat.');
  const spawn = initialCombat.flight.position;
  const target = [...initialCombat.explosives].sort(
    (a, b) =>
      Math.hypot(a.position.x - spawn.x, a.position.z - spawn.z) -
      Math.hypot(b.position.x - spawn.x, b.position.z - spawn.z),
  )[0]!;
  const site = runtime.generated.installations?.find(({ structureIds }) => structureIds.includes(target.id));
  if (!site) throw new Error('Explosive fixture lacks a site.');
  const engine = createBenchmarkEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('explosive-benchmark-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('explosive-benchmark-terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: 'merged',
    shadeVoxelColors: true,
  });
  const terrain = runtime.terrain;
  const { world } = runtime.generated;
  const residency = new ChunkResidency(terrain, renderer, {
    width: runtime.generated.mission.worldSize.x,
    height: runtime.generated.mission.worldSize.y,
    depth: runtime.generated.mission.worldSize.z,
    chunkWidth: world.chunkSize * world.voxelSize,
  });
  const camera = createFlightCamera(scene, {
    x: site.position.x,
    y: site.position.y + 9,
    z: site.position.z,
  });
  scene.activeCamera = camera;
  camera.orthoTop = 22;
  camera.orthoBottom = -22;
  camera.orthoLeft = (-44 * 1600) / 900 / 2;
  camera.orthoRight = (44 * 1600) / 900 / 2;
  const bounds = getTerrainCameraBounds(camera, world.occupiedHeightUpperBound, light.direction);
  try {
    residency.sync(bounds, [], true);
    for (let frame = 0; frame < 16; frame += 1) residency.sync(bounds, []);
    const before = resourceSnapshot(renderer, scene);
    const ignitionStarted = performance.now();
    const ignition = igniteNearestExplosive(runtime, ({ frame }) => {
      if (frame.dirtyChunks.length > 0) residency.rebuildDirty(new Set(frame.dirtyChunks));
    });
    const ignitionWallMs = performance.now() - ignitionStarted;
    const idle: SortieInput = {
      flight: {
        move: { x: 0, z: 0 },
        aim: { x: 0, z: 0 },
        hover: false,
        firePrimary: false,
        fireSecondary: false,
        interact: false,
      },
      aimPoint: null,
    };
    const batches: Array<{
      firstTick: number;
      lastTick: number;
      simulationMs: number;
      rebuildMs: number;
      dirtyChunks: number;
      removedVoxels: number;
      fragments: number;
      detonations: readonly string[];
      ignitions: readonly string[];
    }> = [];
    let completed = false;
    for (let batch = 0; batch < 24 && runtime.snapshot.status === 'active' && !completed; batch += 1) {
      const firstTick = runtime.snapshot.combat.tick + 1;
      const dirty = new Set<string>();
      let removedVoxels = 0,
        fragments = 0;
      const detonations: string[] = [],
        ignitions: string[] = [];
      const simulationStarted = performance.now();
      for (let tick = 0; tick < 8 && runtime.snapshot.status === 'active'; tick += 1) {
        const frame = runtime.step({
          formatVersion: CONTRACT_FORMAT_VERSION,
          type: 'sortie-input',
          tick: runtime.snapshot.combat.tick + 1,
          playerId: runtime.generated.combat.playerId,
          input: idle,
        });
        for (const key of frame.dirtyChunks) dirty.add(key);
        for (const commit of frame.destructionCommits) {
          removedVoxels += commit.removedVoxels.length;
          fragments += commit.fragments.length;
        }
        for (const event of frame.events) {
          if (event.type === 'infrastructure-detonated') detonations.push(event.structureId);
          if (event.type === 'infrastructure-ignited') ignitions.push(event.structureId);
        }
      }
      const simulationMs = performance.now() - simulationStarted;
      const rebuildStarted = performance.now();
      if (dirty.size > 0) residency.rebuildDirty(dirty);
      const rebuildMs = performance.now() - rebuildStarted;
      batches.push({
        firstTick,
        lastTick: runtime.snapshot.combat.tick,
        simulationMs,
        rebuildMs,
        dirtyChunks: dirty.size,
        removedVoxels,
        fragments,
        detonations,
        ignitions,
      });
      const combat = runtime.snapshot.combat;
      completed =
        combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION &&
        [ignition.ignitedId, ignition.partnerId].every(
          (id) => combat.explosives.find((prop) => prop.id === id)?.status === 'detonated',
        );
    }
    if (!completed) throw new Error(`Generated chain ${version} did not detonate both props.`);
    return {
      seed,
      siteId: site.id,
      ignition,
      ignitionWallMs,
      before,
      batches,
      maximumDetonationsPerBatch: Math.max(...batches.map(({ detonations }) => detonations.length)),
      after: resourceSnapshot(renderer, scene),
    };
  } finally {
    renderer.dispose();
    scene.dispose();
    engine.dispose();
  }
}

function tileSource(terrain: SortieTerrain, tilesPerAxis: number, pairedGeometry = true): ResidencySource {
  if (tilesPerAxis === 1 && pairedGeometry) return terrain;
  const baseKeys = terrain.getChunks();
  const chunksPerAxis = terrain.world.dimensions.x / terrain.world.chunkSize;
  const keys: string[] = [];
  for (let tileZ = 0; tileZ < tilesPerAxis; tileZ += 1) {
    for (let tileX = 0; tileX < tilesPerAxis; tileX += 1) {
      for (const baseKey of baseKeys) {
        const [x, y, z] = parseKey(baseKey);
        keys.push(`${x + tileX * chunksPerAxis},${y},${z + tileZ * chunksPerAxis}`);
      }
    }
  }
  const source: ResidencySource = {
    getChunks: () => keys,
    hasAllocatedChunk: (key) => {
      const translated = translateKey(key, chunksPerAxis, tilesPerAxis);
      return terrain.hasAllocatedChunk(translated.baseKey);
    },
    meshChunk: (key) => {
      const translated = translateKey(key, chunksPerAxis, tilesPerAxis);
      return translateChunk(terrain.meshChunk(translated.baseKey), translated.offsetX, translated.offsetZ);
    },
    meshCollisionChunk: (key) => {
      const translated = translateKey(key, chunksPerAxis, tilesPerAxis);
      return translateCollision(
        terrain.meshCollisionChunk(translated.baseKey),
        translated.offsetX,
        translated.offsetZ,
      );
    },
  };
  if (pairedGeometry) {
    source.meshChunkPair = (key) => {
      const translated = translateKey(key, chunksPerAxis, tilesPerAxis);
      const pair = terrain.meshChunkPair(translated.baseKey);
      return pair ? translatePair(pair, translated.offsetX, translated.offsetZ) : undefined;
    };
  }
  return source;
}

async function benchmarkResidency(benchmarkCase: BenchmarkCase) {
  const generated = generateSortie(benchmarkCase.seed ?? 8, benchmarkCase.version);
  const terrain = new SortieTerrain(
    generated.world,
    generated.structures,
    generated.waterBodies,
    generated.combat.explosives?.map(({ id }) => id),
  );
  const source = tileSource(terrain, benchmarkCase.tilesPerAxis, true);
  const engine = createBenchmarkEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  const havok = await HavokPhysics({ wasmBinary });
  scene.enablePhysics(new Vector3(0, -18, 0), new HavokPlugin(true, havok));
  const light = new DirectionalLight('residency-sun', new Vector3(-0.72, -1.2, 0.48), scene);
  const shadows = new ShadowGenerator(32, light);
  const material = new StandardMaterial('residency-terrain', scene);
  const renderer = new ChunkRenderer(scene, material, shadows, {
    physicsColliders: true,
    colliderTopology: 'merged',
    shadeVoxelColors: true,
  });
  const residency = new ChunkResidency(source, renderer, {
    width: benchmarkCase.physicalSize,
    height: generated.world.dimensions.y * generated.world.voxelSize,
    depth: benchmarkCase.physicalSize,
    chunkWidth: generated.world.chunkSize * generated.world.voxelSize,
  });

  const camera = createFlightCamera(scene, { x: 64, y: 12, z: 64 });
  scene.activeCamera = camera;
  camera.orthoTop = 22;
  camera.orthoBottom = -22;
  camera.orthoLeft = (-44 * 1600) / 900 / 2;
  camera.orthoRight = (44 * 1600) / 900 / 2;
  const terrainHeight = isExpandedGenerator(benchmarkCase.version)
    ? generated.world.occupiedHeightUpperBound
    : generated.mission.worldSize.y;
  const projectedStart = getTerrainCameraBounds(camera, terrainHeight, light.direction);
  const boundsAt = (x: number, z: number): HorizontalBounds => ({
    minX: projectedStart.minX + x - 64,
    maxX: projectedStart.maxX + x - 64,
    minZ: projectedStart.minZ + z - 64,
    maxZ: projectedStart.maxZ + z - 64,
  });
  const start = boundsAt(64, 64);
  const initialAt = performance.now();
  residency.sync(start, [], true);
  const initialWallMs = performance.now() - initialAt;
  const initial = resourceSnapshot(renderer, scene);

  const blastY = terrain.surfaceHeight(64, 64) ?? 0;
  const editAt = performance.now();
  const destruction = terrain.destroyTerrain({
    center: { x: 64, y: blastY, z: 64 },
    radius: 5,
    strength: 0.9,
  });
  const authoritativeEditMs = performance.now() - editAt;
  const dirtyAt = performance.now();
  const dirtyPhases = residency.rebuildDirty(new Set(destruction.dirtyChunks));
  const dirtyWallMs = performance.now() - dirtyAt;
  const stages = traversalCenters(benchmarkCase.physicalSize).map(([x, z]) => {
    const bounds = boundsAt(x, z);
    const requiredAt = performance.now();
    residency.sync(bounds, []);
    const requiredSyncMs = performance.now() - requiredAt;
    // Let the four-chunk-per-frame preloader reach a stable nearby ring.
    const warmupAt = performance.now();
    for (let frame = 0; frame < 16; frame += 1) residency.sync(bounds, []);
    const backgroundWarmupMs = performance.now() - warmupAt;
    return {
      center: { x, z },
      requiredSyncMs,
      backgroundWarmupMs,
      diagnostics: residency.getDiagnostics(),
    };
  });
  // Return to the original footprint and fully warm its preload ring.
  for (let frame = 0; frame < 32; frame += 1) residency.sync(start, []);
  const returned = resourceSnapshot(renderer, scene);
  const smoothTraversal = [0.4, 0.8, 2].map((step) =>
    measureSmoothTraversal(residency, benchmarkCase.physicalSize, step, boundsAt),
  );
  const smoothDiagonalTraversal = [0.4, 0.8, 2].map((step) =>
    measureSmoothTraversal(residency, benchmarkCase.physicalSize, step, boundsAt, true),
  );
  const diagnostics = residency.getDiagnostics();
  const installationTarget = installationBlastTarget(generated);
  const installationWorkload =
    installationTarget === undefined
      ? undefined
      : benchmarkInstallationResidency(
          generated,
          terrain,
          residency,
          renderer,
          scene,
          boundsAt,
          installationTarget,
        );

  renderer.dispose();
  scene.dispose();
  engine.dispose();
  return {
    viewFootprint: {
      width: projectedStart.maxX - projectedStart.minX,
      depth: projectedStart.maxZ - projectedStart.minZ,
      boundsAt64: projectedStart,
      terrainHeightBound: terrainHeight,
      basis:
        'getTerrainCameraBounds: 44-unit orthographic height at 1600x900 plus bounded terrain and production sun-caster reach',
    },
    initialWallMs,
    initial,
    dirty: {
      authoritativeEditMs,
      rebuildWallMs: dirtyWallMs,
      phases: dirtyPhases,
      dirtyChunks: destruction.dirtyChunks.length,
    },
    installationWorkload,
    traversal: { stages, measuredSyncs: stages.length * 17 + 1 },
    smoothTraversal,
    smoothDiagonalTraversal,
    returned,
    diagnostics,
  };
}

interface InstallationBlastTarget {
  readonly installationId: string;
  readonly structureId: string;
  readonly initialStructureVoxels: number;
  readonly center: Readonly<{ x: number; y: number; z: number }>;
}

function installationBlastTarget(generated: GeneratedSortie): InstallationBlastTarget | undefined {
  const airfield = generated.installations?.find(({ kind }) => kind === 'airfield');
  if (airfield === undefined) return undefined;
  const structure = airfield.structureIds
    .map((id) => generated.structures.find((candidate) => candidate.id === id))
    .find((candidate) => candidate?.id.includes('hangar'));
  if (structure === undefined) throw new Error(`Airfield ${airfield.id} has no hangar structure.`);
  const topY = Math.max(...structure.cells.map(({ y }) => y));
  const topCells = structure.cells.filter(({ y }) => y === topY);
  const centerX = (airfield.bounds.minX + airfield.bounds.maxX) / 2;
  const centerZ = (airfield.bounds.minZ + airfield.bounds.maxZ) / 2;
  const cell = topCells.reduce((closest, candidate) => {
    const distance = Math.hypot(
      (candidate.x + 0.5) * generated.world.voxelSize - centerX,
      (candidate.z + 0.5) * generated.world.voxelSize - centerZ,
    );
    const closestDistance = Math.hypot(
      (closest.x + 0.5) * generated.world.voxelSize - centerX,
      (closest.z + 0.5) * generated.world.voxelSize - centerZ,
    );
    return distance < closestDistance ? candidate : closest;
  });
  return {
    installationId: airfield.id,
    structureId: structure.id,
    initialStructureVoxels: structure.cells.length,
    center: {
      x: (cell.x + 0.5) * generated.world.voxelSize,
      y: (cell.y + 0.5) * generated.world.voxelSize,
      z: (cell.z + 0.5) * generated.world.voxelSize,
    },
  };
}

function benchmarkInstallationBlast(
  generated: GeneratedSortie,
  terrain: SortieTerrain,
  source: ResidencySource,
  renderer: ChunkRenderer,
) {
  const target = installationBlastTarget(generated);
  if (target === undefined) return undefined;
  const editAt = performance.now();
  const destruction = terrain.destroyTerrain({ center: target.center, radius: 3.5, strength: 0.9 });
  const authoritativeEditMs = performance.now() - editAt;
  const rebuildTiming = emptyTiming();
  const rebuildAt = performance.now();
  for (const key of destruction.dirtyChunks) addTiming(rebuildTiming, renderer.rebuildChunk(source, key));
  return {
    ...target,
    radius: 3.5,
    strength: 0.9,
    removedVoxels: destruction.removedVoxels.length,
    dirtyChunks: destruction.dirtyChunks.length,
    fragments: destruction.fragments.length,
    pendingStructures: destruction.pendingStructureIds.length,
    authoritativeEditMs,
    rebuildWallMs: performance.now() - rebuildAt,
    phases: rebuildTiming,
  };
}

function benchmarkInstallationResidency(
  generated: GeneratedSortie,
  terrain: SortieTerrain,
  residency: ChunkResidency,
  renderer: ChunkRenderer,
  scene: Scene,
  boundsAt: (x: number, z: number) => HorizontalBounds,
  target: InstallationBlastTarget,
) {
  const airfield = generated.installations!.find(({ id }) => id === target.installationId)!;
  const approach = airfield.accessRoad[0] ?? airfield.position;
  const approachAt = performance.now();
  residency.sync(boundsAt(approach.x, approach.z), []);
  const approachRequiredSyncMs = performance.now() - approachAt;
  const siteAt = performance.now();
  residency.sync(boundsAt(target.center.x, target.center.z), []);
  const siteRequiredSyncMs = performance.now() - siteAt;
  const warmupAt = performance.now();
  for (let frame = 0; frame < 16; frame += 1) {
    residency.sync(boundsAt(target.center.x, target.center.z), []);
  }
  const backgroundWarmupMs = performance.now() - warmupAt;
  const beforeBlast = resourceSnapshot(renderer, scene);
  const editAt = performance.now();
  const destruction = terrain.destroyTerrain({ center: target.center, radius: 3.5, strength: 0.9 });
  const authoritativeEditMs = performance.now() - editAt;
  const rebuildAt = performance.now();
  const phases = residency.rebuildDirty(new Set(destruction.dirtyChunks));
  return {
    ...target,
    approach,
    approachRequiredSyncMs,
    siteRequiredSyncMs,
    backgroundWarmupMs,
    beforeBlast,
    blast: {
      radius: 3.5,
      strength: 0.9,
      removedVoxels: destruction.removedVoxels.length,
      dirtyChunks: destruction.dirtyChunks.length,
      fragments: destruction.fragments.length,
      pendingStructures: destruction.pendingStructureIds.length,
      authoritativeEditMs,
      rebuildWallMs: performance.now() - rebuildAt,
      phases,
    },
    afterBlast: resourceSnapshot(renderer, scene),
  };
}

function measureSmoothTraversal(
  residency: ChunkResidency,
  size: 128 | 256 | 512,
  step: number,
  boundsAt: (x: number, z: number) => HorizontalBounds,
  diagonal = false,
) {
  const samples: number[] = [];
  const far = size - 64;
  const positions: number[] = [];
  for (let x = 64; x < far; x += step) positions.push(x);
  positions.push(far);
  for (let index = positions.length - 2; index >= 0; index -= 1) positions.push(positions[index]);
  for (const x of positions) {
    const syncAt = performance.now();
    residency.sync(boundsAt(x, diagonal ? x : 64), []);
    samples.push(performance.now() - syncAt);
  }
  return summarizeSamples(samples, step);
}

function summarizeSamples(samples: readonly number[], step: number) {
  const sorted = [...samples].sort((a, b) => a - b);
  const percentile = (fraction: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] ?? 0;
  return {
    stepPhysicalUnits: step,
    samples: samples.length,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    maxMs: sorted.at(-1) ?? 0,
    over16_7Ms: samples.filter((value) => value > 16.7).length,
    over33_3Ms: samples.filter((value) => value > 33.3).length,
  };
}

function resourceSnapshot(renderer: ChunkRenderer, scene: Scene) {
  return {
    residentMeshes: renderer.residentMeshCount,
    sceneMeshes: scene.meshes.length,
    trackedRenderGeometryBytes: renderer.trackedGeometryBytes,
    trackedCollisionGeometryBytes: renderer.trackedCollisionGeometryBytes,
    geometry: renderer.getGeometryStats(),
  };
}

function traversalCenters(size: 128 | 256 | 512): readonly (readonly [number, number])[] {
  const inset = 64;
  const far = size - inset;
  if (size === 128)
    return [
      [64, 64],
      [96, 64],
      [96, 96],
      [64, 96],
      [64, 64],
    ];
  const middle = size / 2;
  return [
    [inset, inset],
    [middle, inset],
    [far, inset],
    [far, middle],
    [far, far],
    [middle, far],
    [inset, far],
    [inset, middle],
    [inset, inset],
  ];
}

function translateKey(key: string, chunksPerAxis: number, tilesPerAxis: number) {
  const [x, y, z] = parseKey(key);
  const tileX = Math.floor(x / chunksPerAxis);
  const tileZ = Math.floor(z / chunksPerAxis);
  if (tileX >= tilesPerAxis || tileZ >= tilesPerAxis) throw new Error(`Out-of-range tiled key ${key}.`);
  return {
    baseKey: `${x % chunksPerAxis},${y},${z % chunksPerAxis}`,
    offsetX: tileX * 128,
    offsetZ: tileZ * 128,
  };
}

function parseKey(key: string): readonly [number, number, number] {
  const values = key.split(',').map(Number);
  if (values.length !== 3 || values.some((value) => !Number.isInteger(value))) {
    throw new Error(`Invalid chunk key ${key}.`);
  }
  return values as unknown as readonly [number, number, number];
}

function translateChunk(mesh: ChunkMesh, offsetX: number, offsetZ: number): ChunkMesh {
  return { ...mesh, positions: translatePositions(mesh.positions, offsetX, offsetZ) };
}

function translateCollision(mesh: MergedSurfaceMesh, offsetX: number, offsetZ: number): MergedSurfaceMesh {
  return { ...mesh, positions: translatePositions(mesh.positions, offsetX, offsetZ) };
}

function translatePair(pair: GreedyChunkMeshPair, offsetX: number, offsetZ: number): GreedyChunkMeshPair {
  return {
    render: translateChunk(pair.render, offsetX, offsetZ),
    collision: translateCollision(pair.collision, offsetX, offsetZ),
  };
}

function translatePositions(positions: Float32Array, offsetX: number, offsetZ: number): Float32Array {
  if (offsetX === 0 && offsetZ === 0) return positions;
  const translated = positions.slice();
  for (let index = 0; index < translated.length; index += 3) {
    translated[index] += offsetX;
    translated[index + 2] += offsetZ;
  }
  return translated;
}

function emptyTiming(): MutableTiming {
  return { meshGenerationMs: 0, collisionGeometryMs: 0, meshUpdateMs: 0, colliderRebuildMs: 0 };
}

function addTiming(total: MutableTiming, next: ChunkRenderTiming): void {
  total.meshGenerationMs += next.meshGenerationMs;
  total.collisionGeometryMs += next.collisionGeometryMs;
  total.meshUpdateMs += next.meshUpdateMs;
  total.colliderRebuildMs += next.colliderRebuildMs;
}

function createBenchmarkEngine(): NullEngine {
  return new NullEngine({
    renderWidth: 1600,
    renderHeight: 900,
    textureSize: 512,
    deterministicLockstep: false,
    lockstepMaxSteps: 4,
  });
}

function parseCli(arguments_: readonly string[]): CliOptions {
  let output = '/output/residency-benchmark.json';
  let eagerGeometryMode: EagerGeometryMode = 'paired';
  let fixtureIds: ReadonlySet<string> = new Set();
  for (let index = 0; index < arguments_.length; index += 1) {
    const option = arguments_[index];
    const value = arguments_[index + 1];
    if (option === '--' && index === 0) {
      continue;
    } else if (option === '--output') {
      if (!value || value.startsWith('--')) throw new Error('--output requires a path.');
      output = value;
      index += 1;
    } else if (option === '--fixtures') {
      if (!value || value.startsWith('--')) throw new Error('--fixtures requires comma-separated IDs.');
      const requested = value.split(',');
      if (requested.some((id) => id.length === 0)) throw new Error('--fixtures contains an empty ID.');
      const known = new Set(CASES.map(({ id }) => id));
      const unknown = requested.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        throw new Error(`Unknown fixture IDs: ${unknown.join(', ')}. Known IDs: ${[...known].join(', ')}.`);
      }
      fixtureIds = new Set(requested);
      index += 1;
    } else if (option === '--eager-mode') {
      if (value !== 'paired' && value !== 'separate') {
        throw new Error('--eager-mode must be paired or separate.');
      }
      eagerGeometryMode = value;
      index += 1;
    } else {
      throw new Error(`Unknown option ${String(option)}.`);
    }
  }
  return { output, fixtureIds, eagerGeometryMode };
}
