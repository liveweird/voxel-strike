import type { MaterialDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { StructureSupport } from '../src/structures.js';
import { surfaceHeight } from '../src/queries.js';
import { VoxelWorld } from '../src/world.js';

const stone: MaterialDefinition = {
  formatVersion: '1.0.0',
  id: 1,
  key: 'stone',
  solid: true,
  blastResistance: 0.5,
  color: { r: 0.4, g: 0.4, b: 0.4, a: 1 },
};

const createWorld = (dimensions = { x: 32, y: 16, z: 16 }) =>
  new VoxelWorld({ dimensions, chunkSize: 16, materials: [stone] });

const fill = (world: VoxelWorld, cells: readonly VoxelCoordinate[]) =>
  world.applyEdits(cells.map((coordinate) => ({ coordinate, materialId: 1 })));

describe('StructureSupport construction', () => {
  it('rejects duplicate identity, duplicate ownership, empty and non-solid cells', () => {
    const world = createWorld();
    fill(world, [
      { x: 1, y: 1, z: 1 },
      { x: 2, y: 1, z: 1 },
    ]);

    expect(
      () =>
        new StructureSupport(world, [
          { id: 'tower', cells: [{ x: 1, y: 1, z: 1 }] },
          { id: 'tower', cells: [{ x: 2, y: 1, z: 1 }] },
        ]),
    ).toThrow(/duplicate structure id/);
    expect(
      () =>
        new StructureSupport(world, [
          { id: 'tower-a', cells: [{ x: 1, y: 1, z: 1 }] },
          { id: 'tower-b', cells: [{ x: 1, y: 1, z: 1 }] },
        ]),
    ).toThrow(/owned/);
    expect(() => new StructureSupport(world, [{ id: 'empty', cells: [] }])).toThrow(/at least one/);
    expect(() => new StructureSupport(world, [{ id: '1-tower', cells: [{ x: 1, y: 1, z: 1 }] }])).toThrow(
      /stable/,
    );
    expect(
      () => new StructureSupport(world, [{ id: 'a'.repeat(65), cells: [{ x: 1, y: 1, z: 1 }] }]),
    ).toThrow(/stable/);
    expect(() => new StructureSupport(world, [{ id: 'air-cell', cells: [{ x: 3, y: 1, z: 1 }] }])).toThrow(
      /occupied solid/,
    );
  });

  it('enforces a configurable complete-structure cell cap', () => {
    const world = createWorld();
    const cells = [
      { x: 1, y: 1, z: 1 },
      { x: 1, y: 2, z: 1 },
      { x: 1, y: 3, z: 1 },
    ];
    fill(world, cells);
    expect(() => new StructureSupport(world, [{ id: 'tower', cells }], { maxCellsPerStructure: 2 })).toThrow(
      /cell limit/,
    );
  });
});

describe('StructureSupport collapse', () => {
  it('keeps a connected overhang anchored through a six-face path', () => {
    const world = createWorld();
    const cells = [
      { x: 1, y: 1, z: 1 },
      { x: 1, y: 2, z: 1 },
      { x: 2, y: 2, z: 1 },
      { x: 3, y: 2, z: 1 },
    ];
    fill(world, [{ x: 1, y: 0, z: 1 }, ...cells]);
    const support = new StructureSupport(world, [{ id: 'hangar', cells }]);

    const result = support.collapseAffected([{ coordinate: { x: 3, y: 1, z: 1 }, materialId: 1 }]);

    expect(result.fragments).toEqual([]);
    expect(result.changedVoxelCount).toBe(0);
    expect(support.getRemainingVoxelCount('hangar')).toBe(4);
  });

  it('detaches an unsupported component after severing a support across a chunk edge', () => {
    const world = createWorld();
    const cells = [
      { x: 15, y: 1, z: 1 },
      { x: 15, y: 2, z: 1 },
      { x: 16, y: 2, z: 1 },
      { x: 17, y: 2, z: 1 },
    ];
    fill(world, [{ x: 15, y: 0, z: 1 }, ...cells]);
    const support = new StructureSupport(world, [{ id: 'bridge', cells }]);
    world.applyEdits([{ coordinate: { x: 15, y: 1, z: 1 }, materialId: 0 }]);

    const result = support.collapseAffected([{ coordinate: { x: 15, y: 1, z: 1 }, materialId: 1 }]);

    expect(result.fragments).toHaveLength(1);
    expect(result.fragments[0]).toMatchObject({
      id: 'fragment-1',
      sourceStructureId: 'bridge',
      bounds: { min: { x: 15, y: 2, z: 1 }, max: { x: 17, y: 2, z: 1 } },
    });
    expect(result.fragments[0]?.voxels.map(({ coordinate }) => coordinate)).toEqual([
      { x: 15, y: 2, z: 1 },
      { x: 16, y: 2, z: 1 },
      { x: 17, y: 2, z: 1 },
    ]);
    expect(result.changedChunks).toEqual(['0,0,0', '1,0,0']);
    expect(support.getRemainingVoxelCount('bridge')).toBe(0);
  });

  it('detects terrain foundation damage beneath an otherwise intact structure', () => {
    const world = createWorld();
    const cells = [
      { x: 4, y: 2, z: 4 },
      { x: 4, y: 3, z: 4 },
    ];
    fill(world, [{ x: 4, y: 1, z: 4 }, ...cells]);
    const support = new StructureSupport(world, [{ id: 'radar', cells }]);
    world.applyEdits([{ coordinate: { x: 4, y: 1, z: 4 }, materialId: 0 }]);

    const result = support.collapseAffected([{ coordinate: { x: 4, y: 1, z: 4 }, materialId: 1 }]);

    expect(result.removedVoxels).toHaveLength(2);
    expect(result.fragments[0]?.sourceStructureId).toBe('radar');
    expect(world.getVoxel(4, 2, 4)).toBe(0);
  });

  it('does not count another structure as support and queues structures above detached cells', () => {
    const world = createWorld();
    const lower = [{ x: 4, y: 1, z: 4 }];
    const upper = [{ x: 4, y: 2, z: 4 }];
    fill(world, [...lower, ...upper]);
    const support = new StructureSupport(world, [
      { id: 'lower', cells: lower },
      { id: 'upper', cells: upper },
    ]);

    const lowerResult = support.collapseAffected([{ coordinate: { x: 4, y: 0, z: 4 }, materialId: 1 }]);
    expect(lowerResult.fragments.map(({ sourceStructureId }) => sourceStructureId)).toEqual(['lower']);
    expect(lowerResult.pendingStructureIds).toEqual(['upper']);

    const upperResult = support.collapseAffected([]);
    expect(upperResult.fragments.map(({ sourceStructureId }) => sourceStructureId)).toEqual(['upper']);
  });

  it('clears a selected upper structure re-queued by an earlier collapse', () => {
    const world = createWorld();
    const lower = [{ x: 4, y: 1, z: 4 }];
    const upper = [
      { x: 4, y: 2, z: 4 },
      { x: 5, y: 2, z: 4 },
    ];
    fill(world, [{ x: 4, y: 0, z: 4 }, ...lower, ...upper]);
    const support = new StructureSupport(world, [
      { id: 'lower', cells: lower },
      { id: 'upper', cells: upper },
    ]);
    world.applyEdits([
      { coordinate: { x: 4, y: 0, z: 4 }, materialId: 0 },
      { coordinate: { x: 5, y: 2, z: 4 }, materialId: 0 },
    ]);

    const result = support.collapseAffected([
      { coordinate: { x: 4, y: 0, z: 4 }, materialId: 1 },
      { coordinate: { x: 5, y: 2, z: 4 }, materialId: 1 },
    ]);

    expect(result.fragments.map(({ sourceStructureId }) => sourceStructureId)).toEqual(['lower', 'upper']);
    expect(result.pendingStructureIds).toEqual([]);
    expect(support.collapseAffected([]).fragments).toEqual([]);
  });

  it('is idempotent and reports unknown structure occupancy as undefined', () => {
    const world = createWorld();
    const cells = [{ x: 4, y: 2, z: 4 }];
    fill(world, cells);
    const support = new StructureSupport(world, [{ id: 'radar', cells }]);

    const first = support.collapseAffected([{ coordinate: { x: 4, y: 1, z: 4 }, materialId: 1 }]);
    const second = support.collapseAffected([{ coordinate: { x: 4, y: 1, z: 4 }, materialId: 1 }]);

    expect(first.fragments).toHaveLength(1);
    expect(second.fragments).toEqual([]);
    expect(second.changedVoxelCount).toBe(0);
    expect(support.getRemainingVoxelCount('radar')).toBe(0);
    expect(support.getRemainingVoxelCount('missing')).toBeUndefined();
  });

  it('processes deterministic whole structures within a work budget and carries the queue', () => {
    const world = createWorld();
    const alpha = [
      { x: 2, y: 2, z: 2 },
      { x: 2, y: 3, z: 2 },
    ];
    const beta = [
      { x: 6, y: 2, z: 2 },
      { x: 6, y: 3, z: 2 },
    ];
    fill(world, [...alpha, ...beta]);
    const support = new StructureSupport(
      world,
      [
        { id: 'beta', cells: beta },
        { id: 'alpha', cells: alpha },
      ],
      { maxCellsPerStructure: 2, maxCellsPerEvaluation: 2 },
    );

    const first = support.collapseAffected([
      { coordinate: { x: 2, y: 1, z: 2 }, materialId: 1 },
      { coordinate: { x: 6, y: 1, z: 2 }, materialId: 1 },
    ]);
    expect(first.fragments.map(({ sourceStructureId }) => sourceStructureId)).toEqual(['alpha']);
    expect(first.pendingStructureIds).toEqual(['beta']);

    const second = support.collapseAffected([]);
    expect(second.fragments.map(({ sourceStructureId }) => sourceStructureId)).toEqual(['beta']);
    expect(second.pendingStructureIds).toEqual([]);
  });

  it('invalidates cached surfaces when unsupported fragments collapse', () => {
    const world = createWorld({ x: 8, y: 8, z: 8 });
    const cells = [
      { x: 3, y: 2, z: 3 },
      { x: 3, y: 3, z: 3 },
    ];
    fill(world, cells);
    const support = new StructureSupport(world, [{ id: 'unsupported-tower', cells }]);
    expect(surfaceHeight(world, 3.5, 3.5)).toBe(4);

    support.collapseAffected([{ coordinate: { x: 3, y: 1, z: 3 }, materialId: 1 }]);

    expect(surfaceHeight(world, 3.5, 3.5)).toBeUndefined();
  });
});
