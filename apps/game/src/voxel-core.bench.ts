import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type SortieSave,
} from '@voxel-strike/contracts';
import {
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  generateSortie,
} from '@voxel-strike/generation';
import type { DestructionCommit, Explosion } from '@voxel-strike/simulation';
import {
  StructureSupport,
  applyBlast,
  meshChunk,
  meshGreedyChunkPair,
  meshMergedSurface,
  type BlastResult,
  type ChunkMeshSnapshot,
  type ChunkSize,
  type VoxelWorld as AuthoritativeVoxelWorld,
} from '@voxel-strike/voxels';
import { test } from 'vitest';

import { createSortieRuntime, type SortieRuntime } from './game/sortie-replay.js';
import { VoxelWorld } from './voxel-world.js';
import legacyTerminalFixture from './game/fixtures/v050-terminal.json';
import { SortieTerrain } from './game/sortie-terrain.js';

const COLUMN_QUERIES_PER_BATCH = 4_096;
const SNAPSHOTS_PER_BATCH = 24;
const MESHES_PER_BATCH = 8;
const FIXED_TICKS_PER_BATCH = 300;
const RUNTIME_SEED = 42;
const COMBAT_SAVE = legacyTerminalFixture.save as SortieSave;

const CHUNK_SIZES = [16, 32] as const satisfies readonly ChunkSize[];
const DESTRUCTION_GENERATORS = [
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
] as const;
const MESH_SAMPLE_POINTS = [
  [48, 48],
  [96, 96],
  [144, 48],
  [48, 144],
  [144, 144],
  [80, 80],
  [16, 16],
  [176, 176],
] as const;
const IDLE_FLIGHT: FlightInput = Object.freeze({
  move: Object.freeze({ x: 0, z: 0 }),
  aim: Object.freeze({ x: 0, z: 0 }),
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
});

// Store imported functions locally so Vitest's Node export getters are not part of the measurement.
const buildChunkMesh = meshChunk;

interface WorldFixture {
  readonly world: VoxelWorld;
  readonly columnQueries: readonly (readonly [number, number])[];
  readonly snapshotKeys: readonly string[];
  readonly meshSnapshots: readonly ChunkMeshSnapshot[];
}

const fixtures = new Map(CHUNK_SIZES.map((chunkSize) => [chunkSize, createFixture(chunkSize)]));
const destructionGeometryFixtures = DESTRUCTION_GENERATORS.map(createDestructionGeometryFixture);
const destructionCpuFixture = createDestructionCpuFixture();

// Observable writes prevent a future optimizer from proving that benchmark results are unused.
let blackhole = 0;

for (const chunkSize of CHUNK_SIZES) {
  const fixture = requireFixture(chunkSize);

  test(`surface lookup throughput (${chunkSize} cubed chunks)`, async ({ bench }) => {
    await bench(
      `surfaceHeight ${COLUMN_QUERIES_PER_BATCH} columns/batch; columns/ms = ops/sec * 4.096`,
      () => {
        let checksum = 0;
        for (const [x, z] of fixture.columnQueries) checksum += fixture.world.surfaceHeight(x, z) ?? -1;
        blackhole ^= checksum;
      },
    ).run();
  });

  test(`chunk snapshot throughput (${chunkSize} cubed chunks)`, async ({ bench }) => {
    await bench(
      `captureMeshSnapshot ${SNAPSHOTS_PER_BATCH} snapshots/batch; snapshots/ms = ops/sec * 0.024`,
      () => {
        let checksum = 0;
        for (const key of fixture.snapshotKeys) {
          const snapshot = fixture.world.store.captureMeshSnapshot(key);
          if (snapshot === undefined) throw new Error(`Fixture chunk ${key} disappeared.`);
          checksum += snapshot.revision + snapshot.paddedMaterials[snapshot.paddedMaterials.length >> 1]!;
        }
        blackhole ^= checksum;
      },
    ).run();
  });

  test(`chunk meshing throughput (${chunkSize} cubed chunks)`, async ({ bench }) => {
    await bench(
      `meshChunk ${MESHES_PER_BATCH} pre-captured meshes/batch; meshes/ms = ops/sec * 0.008`,
      () => {
        let checksum = 0;
        for (const snapshot of fixture.meshSnapshots) {
          const mesh = buildChunkMesh(snapshot);
          checksum += mesh.positions.length + mesh.indices.length + mesh.colors.length;
        }
        blackhole ^= checksum;
      },
    ).run();
  });
}

for (const fixture of destructionGeometryFixtures) {
  test(`seed 42 generator ${fixture.version} dirty geometry throughput`, async ({ bench }) => {
    await bench(
      `${fixture.snapshots.length} render+collider pairs/batch after ${fixture.removedVoxels} removed voxels in ${fixture.keys.join(' ')}`,
      () => {
        let checksum = 0;
        for (const snapshot of fixture.snapshots) {
          const render = meshChunk(snapshot);
          const collision = meshMergedSurface(snapshot);
          checksum +=
            render.positions.length +
            render.indices.length +
            render.colors.length +
            collision.positions.length +
            collision.indices.length;
        }
        blackhole ^= checksum;
      },
    ).run();
    await bench(
      `${fixture.snapshots.length} paired greedy meshes/batch after ${fixture.removedVoxels} removed voxels in ${fixture.keys.join(' ')}`,
      () => {
        let checksum = 0;
        for (const snapshot of fixture.snapshots) {
          const { render, collision } = meshGreedyChunkPair(snapshot);
          checksum +=
            render.positions.length +
            render.indices.length +
            render.colors.length +
            collision.positions.length +
            collision.indices.length;
        }
        blackhole ^= checksum;
      },
    ).run();
  });
}

test('seed 42 extra-fine authoritative blast roundtrip throughput', async ({ bench }) => {
  await bench(
    `${destructionCpuFixture.removedVoxels} removals plus authoritative restore at the four-chunk boundary`,
    () => {
      const result = applyBlast(destructionCpuFixture.world, {
        center: { x: 64, y: destructionCpuFixture.centerY, z: 64 },
        radius: 5,
        strength: 0.9,
      });
      if (result.removedCount !== destructionCpuFixture.removedVoxels) {
        throw new Error(
          `Blast removed ${result.removedCount} voxels; expected ${destructionCpuFixture.removedVoxels}.`,
        );
      }
      restoreRemovedVoxels(destructionCpuFixture.world, result);
      blackhole ^= result.revision + result.removedCount;
    },
  ).run();
});

test('seed 42 extra-fine authoritative edit roundtrip throughput', async ({ bench }) => {
  await bench(
    `applyEdits remove+restore for ${destructionCpuFixture.removedVoxels} sorted unique voxels`,
    () => {
      const result = destructionCpuFixture.world.applyEdits(
        destructionCpuFixture.blast.removedVoxels.map(({ coordinate }) => ({ coordinate, materialId: 0 })),
      );
      if (result.changedVoxelCount !== destructionCpuFixture.removedVoxels) {
        throw new Error(
          `Edit changed ${result.changedVoxelCount} voxels; expected ${destructionCpuFixture.removedVoxels}.`,
        );
      }
      restoreRemovedVoxels(destructionCpuFixture.world, destructionCpuFixture.blast);
      blackhole ^= result.revision + result.changedVoxelCount;
    },
  ).run();
});

test('seed 42 extra-fine blast plus support evaluation roundtrip throughput', async ({ bench }) => {
  await bench(
    `${destructionCpuFixture.removedVoxels} blast removals evaluate support, collapse ${destructionCpuFixture.supportRemovedVoxels} voxels, leave ${destructionCpuFixture.supportPendingStructures} pending, then restore`,
    () => {
      const blast = applyBlast(destructionCpuFixture.world, {
        center: { x: 64, y: destructionCpuFixture.centerY, z: 64 },
        radius: 5,
        strength: 0.9,
      });
      const result = destructionCpuFixture.support.collapseAffected(blast.removedVoxels);
      if (
        result.removedVoxels.length !== destructionCpuFixture.supportRemovedVoxels ||
        result.fragments.length !== destructionCpuFixture.supportFragments ||
        result.pendingStructureIds.length !== destructionCpuFixture.supportPendingStructures
      ) {
        throw new Error(
          `Support evaluation collapsed ${result.removedVoxels.length} voxels in ${result.fragments.length} fragments with ${result.pendingStructureIds.length} pending structures.`,
        );
      }
      destructionCpuFixture.world.applyEdits(
        [...blast.removedVoxels, ...result.removedVoxels].map(({ coordinate, materialId }) => ({
          coordinate,
          materialId,
        })),
      );
      blackhole ^= result.revision + result.removedVoxels.length + result.pendingStructureIds.length;
    },
  ).run();
});

test('authoritative fixed-tick sortie throughput', async ({ bench }) => {
  let runtime: SortieRuntime;
  let playerId: string;

  await bench(
    `sortie step ${FIXED_TICKS_PER_BATCH} ticks/batch; ticks/ms = ops/sec * 0.300`,
    {
      // Generation and world construction happen outside the timed callback. A fresh runtime for every
      // sample prevents resource consumption, mission progress, or combat state from drifting between runs.
      beforeEach: () => {
        runtime = createSortieRuntime(RUNTIME_SEED);
        playerId = runtime.generated.combat.playerId;
      },
    },
    () => {
      for (let tick = 1; tick <= FIXED_TICKS_PER_BATCH; tick += 1) {
        const command: SortieCommand = {
          formatVersion: CONTRACT_FORMAT_VERSION,
          type: 'sortie-input',
          tick,
          playerId,
          input: { flight: IDLE_FLIGHT, aimPoint: null },
        };
        runtime.step(command);
      }
      const snapshot = runtime.snapshot;
      if (snapshot.status !== 'active') {
        throw new Error(`Fixed-tick fixture unexpectedly reached terminal state ${snapshot.status}.`);
      }
      blackhole ^= runtime.removedVoxels + snapshot.combat.tick;
    },
  ).run();
});

test('expanded forest scenery fire blast throughput', async ({ bench }) => {
  const { world, structures, waterBodies } = generateSortie(8, SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION);
  const baseline = structures.map(({ id, cells }) => ({ id, cells }));
  const targets = [
    ...structures.filter(({ sceneryFire }) => sceneryFire?.kind === 'vegetation').slice(0, 8),
    ...structures.filter(({ sceneryFire }) => sceneryFire?.kind === 'timber'),
  ];
  const blasts: Explosion[] = targets.map(({ sceneryFire }) => {
    const cells = sceneryFire!.cells;
    const top = cells.reduce((highest, cell) => (cell.y > highest.y ? cell : highest));
    return {
      center: {
        x: (top.x + 0.5) * world.voxelSize,
        y: (top.y + 0.5) * world.voxelSize,
        z: (top.z + 0.5) * world.voxelSize,
      },
      radius: 2.5,
      strength: 0.85,
    };
  });
  let commits: DestructionCommit[] = [];
  let terrain: SortieTerrain;
  const reset = (registered: typeof structures) => {
    world.applyEdits(commits.flatMap(({ removedVoxels }) => removedVoxels));
    commits = [];
    terrain = new SortieTerrain(world, registered, waterBodies);
  };
  const blastBatch = () => {
    const batch = blasts.map((blast) => terrain.destroyTerrain(blast));
    commits.push(...batch);
    return batch;
  };
  reset(structures);
  blastBatch();
  const removed = commits.reduce((total, commit) => total + commit.removedVoxels.length, 0);
  const surviving = commits.reduce(
    (total, commit) =>
      total + (commit.sceneryFireDamage?.filter(({ position }) => position !== null).length ?? 0),
    0,
  );
  if (surviving === 0) throw new Error('Forest blast fixture must leave partially damaged woody scenery.');
  const workload = `${blasts.length} blasts, ${removed} removals, ${surviving} surviving anchor reports`;
  for (const [label, registered] of [
    ['without combustible registration', baseline],
    ['with combustible registration', structures],
  ] as const) {
    await bench(`${label} (${workload})`, { beforeEach: () => reset(registered) }, () => {
      const batch = blastBatch();
      const actual = batch.reduce((total, commit) => total + commit.removedVoxels.length, 0);
      if (actual !== removed) throw new Error(`Forest blast removed ${actual} voxels; expected ${removed}.`);
      blackhole ^= actual;
    }).run();
  }
});

test('authoritative recorded combat throughput', async ({ bench }) => {
  let runtime: SortieRuntime;
  const commands: SortieCommand[] = [];
  for (const run of COMBAT_SAVE.commandRuns) {
    for (let count = 0; count < run.count && commands.length < FIXED_TICKS_PER_BATCH; count += 1) {
      commands.push({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick: commands.length + 1,
        playerId: COMBAT_SAVE.playerId,
        input: run.input,
      });
    }
    if (commands.length === FIXED_TICKS_PER_BATCH) break;
  }
  await bench(
    `recorded combat ${commands.length} ticks/batch; ticks/ms = ops/sec * ${commands.length / 1_000}`,
    {
      beforeEach: () => {
        runtime = createSortieRuntime(COMBAT_SAVE.seed);
      },
    },
    () => {
      for (const command of commands) runtime.step(command);
      blackhole ^= runtime.removedVoxels + runtime.snapshot.combat.resources.armor;
    },
  ).run();
  if (!Number.isFinite(blackhole)) throw new Error('Benchmark checksum is not finite.');
});

function createFixture(chunkSize: ChunkSize): WorldFixture {
  const world = new VoxelWorld('representative', chunkSize);
  const occupiedKeys = world.getChunks();
  const snapshotKeys = Array.from(
    { length: SNAPSHOTS_PER_BATCH },
    (_, index) => occupiedKeys[Math.floor((index * occupiedKeys.length) / SNAPSHOTS_PER_BATCH)]!,
  );
  const meshSnapshots = MESH_SAMPLE_POINTS.map(([x, z]) => {
    const key = `${Math.floor(x / chunkSize)},0,${Math.floor(z / chunkSize)}`;
    const snapshot = world.store.captureMeshSnapshot(key);
    if (snapshot === undefined) throw new Error(`Representative fixture is missing chunk ${key}.`);
    return snapshot;
  });

  return {
    world,
    columnQueries: createColumnQueries(world.size),
    snapshotKeys,
    meshSnapshots,
  };
}

function createDestructionGeometryFixture(version: (typeof DESTRUCTION_GENERATORS)[number]) {
  const generated = generateSortie(RUNTIME_SEED, version);
  const terrain = new SortieTerrain(generated.world, generated.structures);
  const x = 64;
  const z = 64;
  const y = terrain.surfaceHeight(x, z);
  if (y === undefined) throw new Error(`Seed ${RUNTIME_SEED} has no terrain at the benchmark impact point.`);
  const destruction = terrain.destroyTerrain({ center: { x, y, z }, radius: 5, strength: 0.9 });
  const snapshots = destruction.dirtyChunks.map((key) => {
    const snapshot = generated.world.captureMeshSnapshot(key);
    if (!snapshot) throw new Error(`Destroyed benchmark chunk ${key} disappeared.`);
    return snapshot;
  });
  return {
    version,
    removedVoxels: destruction.removedVoxels.length,
    keys: destruction.dirtyChunks,
    snapshots,
  };
}

function createDestructionWorld() {
  const generated = generateSortie(RUNTIME_SEED, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION);
  const terrain = new SortieTerrain(generated.world, generated.structures);
  const centerY = terrain.surfaceHeight(64, 64);
  if (centerY === undefined)
    throw new Error(`Seed ${RUNTIME_SEED} has no terrain at the benchmark impact point.`);
  return { world: generated.world, structures: generated.structures, centerY };
}

function createDestructionCpuFixture() {
  const fixture = createDestructionWorld();
  const support = new StructureSupport(fixture.world, fixture.structures);
  const blast = applyBlast(fixture.world, {
    center: { x: 64, y: fixture.centerY, z: 64 },
    radius: 5,
    strength: 0.9,
  });
  const supportResult = support.collapseAffected(blast.removedVoxels);
  fixture.world.applyEdits(
    [...blast.removedVoxels, ...supportResult.removedVoxels].map(({ coordinate, materialId }) => ({
      coordinate,
      materialId,
    })),
  );
  return {
    ...fixture,
    support,
    blast,
    removedVoxels: blast.removedCount,
    supportRemovedVoxels: supportResult.removedVoxels.length,
    supportFragments: supportResult.fragments.length,
    supportPendingStructures: supportResult.pendingStructureIds.length,
  };
}

function restoreRemovedVoxels(world: AuthoritativeVoxelWorld, blast: BlastResult): void {
  world.applyEdits(blast.removedVoxels.map(({ coordinate, materialId }) => ({ coordinate, materialId })));
}

function createColumnQueries(worldSize: number): readonly (readonly [number, number])[] {
  let state = 0x6d2b79f5;
  return Array.from({ length: COLUMN_QUERIES_PER_BATCH }, () => {
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    const x = (state ^ (state >>> 14)) >>> 0;
    state = Math.imul(state ^ (state >>> 15), 1 | state);
    state ^= state + Math.imul(state ^ (state >>> 7), 61 | state);
    const z = (state ^ (state >>> 14)) >>> 0;
    return [x % worldSize, z % worldSize] as const;
  });
}

function requireFixture(chunkSize: ChunkSize): WorldFixture {
  const fixture = fixtures.get(chunkSize);
  if (fixture === undefined) throw new Error(`Missing ${chunkSize}-voxel benchmark fixture.`);
  return fixture;
}
