import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type MissionDefinition,
  type SortieCommand,
} from '@voxel-strike/contracts';
import { SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION, generateSortie } from '@voxel-strike/generation';
import { createCombatSession, createSortieSession } from '@voxel-strike/simulation';
import { VoxelWorld, type StructureDefinition } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot';
import { createSortieRuntime } from './sortie-replay';
import { SortieTerrain } from './sortie-terrain';

describe('authoritative sortie integration', () => {
  it('completes from a real cascade commit without counting an adjacent registered owner', () => {
    const world = new VoxelWorld({
      dimensions: { x: 32, y: 16, z: 32 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-cascade-owner',
          solid: true,
          blastResistance: 0,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    const ground = Array.from({ length: 32 * 32 }, (_, index) => ({
      coordinate: { x: index % 32, y: 0, z: Math.floor(index / 32) },
      materialId: 1,
    }));
    const target = { x: 5, y: 1, z: 5 };
    const adjacent = { x: 8, y: 1, z: 5 };
    world.applyEdits([
      ...ground,
      { coordinate: target, materialId: 1 },
      { coordinate: adjacent, materialId: 1 },
    ]);
    const terrain = new SortieTerrain(
      world,
      [
        { id: 'target-tower', cells: [target] },
        { id: 'adjacent-tower', cells: [adjacent] },
      ],
      [],
      ['target-tower', 'adjacent-tower'],
    );
    const mission: MissionDefinition = {
      formatVersion: CONTRACT_FORMAT_VERSION,
      id: 'cascade-sortie',
      source: { type: 'authored', contentId: 'cascade-sortie', contentVersion: '1.0.0' },
      seed: 1,
      biome: 'desert',
      worldSize: { x: 32, y: 16, z: 32 },
      spawnPosition: { x: 10, y: 4, z: 10 },
      extractionPosition: { x: 10, y: 1, z: 10 },
      objectives: [
        {
          id: 'demolish-target',
          type: 'destroy-structure',
          label: 'Demolish the target tower',
          structureId: 'target-tower',
          targetKind: 'communications-post',
          targetPosition: { x: 5.5, y: 1.5, z: 5.5 },
          initialVoxelCount: 1,
          requiredRemovedVoxels: 1,
        },
      ],
    };
    const combat = createCombatSession(
      {
        playerId: 'player-one',
        flightSpawn: { playerId: 'player-one', position: mission.spawnPosition },
        resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 0, rockets: 0 },
        resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 0, rockets: 0 },
      },
      terrain,
    );
    const session = createSortieSession(mission, combat, terrain);

    const commit = terrain.destroyTerrain({
      center: { x: 5.5, y: 0.5, z: 5.5 },
      radius: 0.6,
      strength: 1,
    });
    expect(commit.removedVoxels.map(({ coordinate }) => coordinate)).toEqual(
      expect.arrayContaining([target]),
    );
    expect(terrain.structureVoxelCount('target-tower')).toBe(0);
    expect(terrain.structureVoxelCount('adjacent-tower')).toBe(1);

    const command: SortieCommand = {
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: 1,
      playerId: 'player-one',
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
    };
    const frame = session.step(command);
    expect(frame.snapshot.objectives[0]).toMatchObject({ status: 'complete', completedCount: 1 });
    expect(frame.events.map(({ type }) => type)).toEqual(['objective-completed']);
  });

  it('reports selective scenery damage at the nearest surviving combustible cell', () => {
    const world = new VoxelWorld({
      dimensions: { x: 16, y: 8, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-timber',
          solid: true,
          blastResistance: 0,
          color: { r: 0.4, g: 0.25, b: 0.1, a: 1 },
        },
      ],
    });
    const first = { x: 5, y: 0, z: 5 };
    const second = { x: 6, y: 0, z: 5 };
    const nonCombustible = { x: 10, y: 0, z: 5 };
    world.applyEdits([first, second, nonCombustible].map((coordinate) => ({ coordinate, materialId: 1 })));
    const terrain = new SortieTerrain(world, [
      {
        id: 'timber-wall',
        cells: [first, second, nonCombustible],
        sceneryFire: { kind: 'timber', cells: [first, second] },
      },
    ]);

    const nonCombustibleHit = terrain.destroyTerrain({
      center: { x: 10.5, y: 0.5, z: 5.5 },
      radius: 0.6,
      strength: 1,
    });
    expect(nonCombustibleHit.sceneryFireDamage).toBeUndefined();

    const partialHit = terrain.destroyTerrain({
      center: { x: 5.5, y: 0.5, z: 5.5 },
      radius: 0.6,
      strength: 1,
    });
    expect(partialHit.sceneryFireDamage).toEqual([
      { id: 'timber-wall', kind: 'timber', position: { x: 6.5, y: 1, z: 5.5 } },
    ]);

    const completeHit = terrain.destroyTerrain({
      center: { x: 6.5, y: 0.5, z: 5.5 },
      radius: 0.6,
      strength: 1,
    });
    expect(completeHit.sceneryFireDamage).toEqual([{ id: 'timber-wall', kind: 'timber', position: null }]);
  });

  it('rejects combustible cells outside their authoritative structure owner', () => {
    const world = new VoxelWorld({
      dimensions: { x: 8, y: 4, z: 8 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-wood',
          solid: true,
          blastResistance: 0,
          color: { r: 0.4, g: 0.25, b: 0.1, a: 1 },
        },
      ],
    });
    world.applyEdits([
      { coordinate: { x: 1, y: 0, z: 1 }, materialId: 1 },
      { coordinate: { x: 2, y: 0, z: 1 }, materialId: 1 },
    ]);

    expect(
      () =>
        new SortieTerrain(world, [
          {
            id: 'bad-timber',
            cells: [{ x: 1, y: 0, z: 1 }],
            sceneryFire: { kind: 'timber', cells: [{ x: 2, y: 0, z: 1 }] },
          },
        ]),
    ).toThrow(/not owned/);
  });

  it('keeps a generated timber-wall fire anchor exposed beneath the roof', () => {
    const generated = generateSortie(42, SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION);
    const barracks = generated.structures.find(({ sceneryFire }) => sceneryFire?.kind === 'timber');
    expect(barracks).toBeDefined();
    const wallCell = barracks?.sceneryFire?.cells.find(
      ({ x, y, z }) =>
        generated.world.isSolidMaterial(generated.world.getVoxel(x, y + 1, z)) &&
        [
          { x: x - 1, y, z },
          { x: x + 1, y, z },
          { x, y, z: z - 1 },
          { x, y, z: z + 1 },
        ].some(
          (neighbor) =>
            !generated.world.isSolidMaterial(generated.world.getVoxel(neighbor.x, neighbor.y, neighbor.z)),
        ),
    );
    expect(wallCell).toBeDefined();
    const terrain = new SortieTerrain(generated.world, generated.structures);
    const voxelSize = generated.world.voxelSize;
    const commit = terrain.destroyTerrain({
      center: {
        x: (wallCell!.x + 0.5) * voxelSize,
        y: (wallCell!.y + 0.5) * voxelSize,
        z: (wallCell!.z + 0.5) * voxelSize,
      },
      radius: voxelSize * 0.6,
      strength: 1,
    });
    const damage = commit.sceneryFireDamage?.find(({ id }) => id === barracks?.id);

    expect(damage?.position).not.toBeNull();
    expect(damage?.position).toBeDefined();
    expect((damage!.position!.y / voxelSize) % 1).toBe(0.5);
  });

  it('reveals fixed-level water when a destructible crossing disappears', () => {
    const world = new VoxelWorld({
      dimensions: { x: 16, y: 8, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-earth',
          solid: true,
          blastResistance: 0,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    world.applyEdits([0, 1, 2, 3].map((y) => ({ coordinate: { x: 5, y, z: 5 }, materialId: 1 })));
    const terrain = new SortieTerrain(
      world,
      [],
      [{ id: 'river', kind: 'river', level: 2.5, spans: [{ z: 5, minX: 4, maxX: 8 }] }],
    );
    expect(terrain.waterSurfaceHeight(4.5, 5.5)).toBe(2.5);
    expect(terrain.waterSurfaceHeight(5.5, 5.5)).toBeUndefined();
    expect(terrain.waterSurfaceHeight(8, 5.5)).toBeUndefined();
    expect(terrain.traceTerrain({ x: 4.5, y: 4, z: 5.5 }, { x: 4.5, y: 0, z: 5.5 })).toBeUndefined();
    terrain.destroyTerrain({ center: { x: 5.5, y: 3.5, z: 5.5 }, radius: 1.6, strength: 1 });
    expect(terrain.surfaceHeight(5.5, 5.5)).toBeLessThan(2.5);
    expect(terrain.waterSurfaceHeight(5.5, 5.5)).toBe(2.5);
  });
  it('updates committed blast and collapse occupancy before rendering and sightlines', () => {
    const world = new VoxelWorld({
      dimensions: { x: 32, y: 16, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-sand',
          solid: true,
          blastResistance: 0,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    const foundation = { x: 15, y: 0, z: 5 };
    const structures: StructureDefinition[] = [
      {
        id: 'bridge',
        cells: [
          { x: 15, y: 1, z: 5 },
          { x: 15, y: 2, z: 5 },
          { x: 16, y: 2, z: 5 },
        ],
      },
    ];
    world.applyEdits(
      [foundation, ...structures[0]!.cells].map((coordinate) => ({ coordinate, materialId: 1 })),
    );
    const terrain = new SortieTerrain(world, structures);
    const before = terrain.meshChunk('1,0,0');
    const collisionBefore = terrain.meshCollisionChunk('1,0,0');
    expect(terrain.traceTerrain({ x: 16.5, y: 4, z: 5.5 }, { x: 16.5, y: 0, z: 5.5 })).toBeDefined();
    const commit = terrain.destroyTerrain({ center: { x: 15.5, y: 0.5, z: 5.5 }, radius: 0.6, strength: 1 });
    expect(commit.removedVoxels).toHaveLength(4);
    expect(commit.fragments).toHaveLength(1);
    expect(commit.dirtyChunks).toEqual(['0,0,0', '1,0,0']);
    expect(before.indices.length).toBeGreaterThan(0);
    expect(collisionBefore.positions.length).toBeGreaterThan(0);
    expect(collisionBefore.indices.length).toBeGreaterThan(0);
    expect(terrain.meshChunk('1,0,0').indices).toHaveLength(0);
    expect(terrain.meshCollisionChunk('1,0,0').indices).toHaveLength(0);
    expect(terrain.traceTerrain({ x: 16.5, y: 4, z: 5.5 }, { x: 16.5, y: 0, z: 5.5 })).toBeUndefined();
    expect(terrain.continueDestruction()).toBeUndefined();
  });

  it('removes a registered source exactly once and preserves collapse commit details', () => {
    const world = new VoxelWorld({
      dimensions: { x: 16, y: 8, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-structure',
          solid: true,
          blastResistance: 0.5,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    const source = { x: 5, y: 0, z: 5 };
    const unsupported = { x: 5, y: 1, z: 5 };
    world.applyEdits([source, unsupported].map((coordinate) => ({ coordinate, materialId: 1 })));
    const terrain = new SortieTerrain(
      world,
      [
        { id: 'fuel-source', cells: [source] },
        { id: 'unsupported-stack', cells: [unsupported] },
      ],
      [],
      ['fuel-source', 'unsupported-stack'],
    );

    expect(terrain.structureVoxelCount('fuel-source')).toBe(1);
    expect(terrain.structureVoxelCount('unsupported-stack')).toBe(1);
    expect(terrain.structureVoxelCount('unknown-source')).toBeUndefined();

    const commit = terrain.destroyStructure('fuel-source');
    expect(commit).toMatchObject({
      center: { x: 5.5, y: 0.5, z: 5.5 },
      dirtyChunks: ['0,0,0'],
      removedVoxels: [
        { coordinate: source, materialId: 1 },
        { coordinate: unsupported, materialId: 1 },
      ],
      pendingStructureIds: [],
    });
    expect(commit.fragments).toMatchObject([
      { sourceStructureId: 'unsupported-stack', voxels: [{ coordinate: unsupported, materialId: 1 }] },
    ]);
    expect(terrain.structureVoxelCount('fuel-source')).toBe(0);
    expect(terrain.structureVoxelCount('unsupported-stack')).toBe(0);

    expect(terrain.destroyStructure('fuel-source')).toEqual({
      center: { x: 5.5, y: 0.5, z: 5.5 },
      revision: commit.revision,
      dirtyChunks: [],
      removedVoxels: [],
      fragments: [],
      pendingStructureIds: [],
    });
    expect(() => terrain.destroyStructure('unknown-source')).toThrow(/Unknown structure/);
  });

  it('keeps constant-time registered counts exact across blast and source removal', () => {
    const world = new VoxelWorld({
      dimensions: { x: 16, y: 8, z: 16 },
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-counted-structure',
          solid: true,
          blastResistance: 0,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    const cells = [
      { x: 5, y: 0, z: 5 },
      { x: 6, y: 0, z: 5 },
    ];
    world.applyEdits(cells.map((coordinate) => ({ coordinate, materialId: 1 })));
    const terrain = new SortieTerrain(world, [{ id: 'counted-source', cells }], [], ['counted-source']);

    expect(terrain.structureVoxelCount('counted-source')).toBe(2);
    terrain.destroyTerrain({ center: { x: 5.5, y: 0.5, z: 5.5 }, radius: 0.6, strength: 1 });
    expect(terrain.structureVoxelCount('counted-source')).toBe(1);
    expect(terrain.destroyStructure('counted-source').removedVoxels).toEqual([
      { coordinate: cells[1], materialId: 1 },
    ]);
    expect(terrain.structureVoxelCount('counted-source')).toBe(0);
  });

  it('forwards stable contact policy to authoritative voxel occupancy', () => {
    const world = new VoxelWorld({
      dimensions: { x: 32, y: 16, z: 16 },
      voxelSize: 0.5,
      materials: [
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          id: 1,
          key: 'test-wall',
          solid: true,
          blastResistance: 0.8,
          color: { r: 0.6, g: 0.5, b: 0.3, a: 1 },
        },
      ],
    });
    world.applyEdits([{ coordinate: { x: 16, y: 8, z: 8 }, materialId: 1 }]);
    const terrain = new SortieTerrain(world, []);
    const start = { x: 5.400000000000001, y: 4.25, z: 4.25 };
    const end = { x: 5.5, y: 4.25, z: 4.25 };
    const halfExtents = { x: 2.6, y: 0.4, z: 0.4 };
    expect(terrain.sweepTerrain(start, end, halfExtents)).toBeUndefined();
    expect(terrain.sweepTerrain(start, end, halfExtents, 'stable')).toMatchObject({
      fraction: 0,
      normal: { x: -1, y: 0, z: 0 },
      startsInside: false,
    });
  });

  it('derives a smaller positive collider surface from ordinary generated terrain', () => {
    const terrain = createSortieRuntime(42).terrain;
    const visible = terrain.meshChunk('0,0,0');
    const collision = terrain.meshCollisionChunk('0,0,0');

    expect(collision.positions.length).toBeGreaterThan(0);
    expect(collision.indices.length).toBeGreaterThan(0);
    expect(collision.indices.length).toBeLessThan(visible.indices.length);
  });

  it.each([0, 42, 0xffff_ffff])(
    'completes seed %i using only fixed-tick flight, weapon and interaction commands',
    (seed) => {
      const { runtime } = flyReferenceSortie(createSortieRuntime(seed));
      const snapshot = runtime.snapshot;
      expect(
        snapshot.status,
        JSON.stringify({
          tick: snapshot.combat.tick,
          position: snapshot.combat.flight.position,
          resources: snapshot.combat.resources,
          objectives: snapshot.objectives,
          threats: snapshot.combat.threats,
        }),
      ).toBe('succeeded');
      expect(validateContract('SortieSnapshot', snapshot)).toBe(true);
    },
    30_000,
  );
});
