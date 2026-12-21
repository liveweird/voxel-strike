import { applyBlast, StructureSupport } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';
import { expandedRoadSegments } from '../src/battlefield-infrastructure.js';

import {
  WATER_DESERT_FINE_GENERATOR_VERSION,
  WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isForestGenerator,
  type GeneratedSortie,
} from '../src/index.js';

describe('expanded water sortie generation', () => {
  it('publishes deterministic river, lake and destructible crossings', () => {
    const first = generateSortie(8, WATER_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(8, WATER_DESERT_FINE_GENERATOR_VERSION);

    expect(first.waterBodies).toEqual(second.waterBodies);
    expect(first.waterBodies?.map(({ kind }) => kind)).toEqual(['river', 'lake']);
    expect(first.world.getStats()).toEqual(second.world.getStats());
    expect(isExpandedGenerator(WATER_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    assertWaterGeometry(first);
    assertDryLandmarks(first);
    assertWaterBodiesDisjoint(first);
    assertCrossingsCovered(first);
    assertGradedBanks(first);

    const bridges = first.structures.filter(({ id }) => id.startsWith('water-bridge-'));
    expect(bridges.length).toBeGreaterThan(0);
    expect(() => new StructureSupport(first.world, first.structures)).not.toThrow();
    const target = bridges[0]!.cells[Math.floor(bridges[0]!.cells.length / 2)]!;
    const blast = applyBlast(
      first.world,
      {
        center: {
          x: (target.x + 0.5) * first.world.voxelSize,
          y: (target.y + 0.5) * first.world.voxelSize,
          z: (target.z + 0.5) * first.world.voxelSize,
        },
        radius: 2,
        strength: 1,
      },
      0,
    );
    expect(
      blast.removedVoxels.some(({ coordinate }) => bridges[0]!.cells.some((cell) => same(cell, coordinate))),
    ).toBe(true);
  }, 90_000);

  it('keeps Extra fine forest vegetation out of water', () => {
    const sortie = generateSortie(5, WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION);
    expect(isExpandedGenerator(WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(WATER_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    assertWaterGeometry(sortie);
    const waterStructures = sortie.structures.filter(
      ({ id }) => id.startsWith('forest-tree-') || id.startsWith('forest-shrub-'),
    );
    for (const structure of waterStructures) {
      for (const cell of structure.cells) {
        const x = (cell.x + 0.5) * sortie.world.voxelSize;
        const z = (cell.z + 0.5) * sortie.world.voxelSize;
        expect(insideWater(sortie, x, z)).toBe(false);
      }
    }
  }, 120_000);

  it('keeps the physical water plan identical across Fine and Extra fine density', () => {
    const fine = generateSortie(8, WATER_DESERT_FINE_GENERATOR_VERSION);
    const extraFine = generateSortie(8, WATER_DESERT_EXTRA_FINE_GENERATOR_VERSION);
    expect(extraFine.waterBodies).toEqual(fine.waterBodies);
    assertCrossingsCovered(extraFine);
    expect(() => new StructureSupport(extraFine.world, extraFine.structures)).not.toThrow();
  }, 120_000);

  it.each([0, 1, 2, 3, 4, 5, 8, 11, 23, 42, 43, 67, 99, 0xffff_ffff])(
    'routes seed %i through every row while preserving dry operational footprints',
    (seed) => {
      const sortie = generateSortie(seed, WATER_DESERT_FINE_GENERATOR_VERSION);
      const river = sortie.waterBodies?.find(({ kind }) => kind === 'river');
      expect(river?.spans).toHaveLength(256);
      expect(river?.spans[0]?.z).toBe(0);
      expect(river?.spans.at(-1)?.z).toBe(255);
      assertDryLandmarks(sortie);
      assertWaterBodiesDisjoint(sortie);
      assertCrossingsCovered(sortie);
      expect(sortie.structures.some(({ id }) => id.startsWith('water-bridge-'))).toBe(true);
      expect(() => new StructureSupport(sortie.world, sortie.structures)).not.toThrow();
    },
    120_000,
  );
});

function assertWaterGeometry(sortie: GeneratedSortie): void {
  expect(sortie.waterBodies).toHaveLength(2);
  for (const body of sortie.waterBodies ?? []) {
    expect(body.level).toBe(2.5);
    expect(body.spans.length).toBeGreaterThan(20);
    for (let index = 1; index < body.spans.length; index += 1) {
      const previous = body.spans[index - 1]!;
      const current = body.spans[index]!;
      expect(current.z).toBe(previous.z + 1);
      expect(Math.min(previous.maxX, current.maxX)).toBeGreaterThan(Math.max(previous.minX, current.minX));
    }
    for (const span of body.spans.filter((_, index) => index % 17 === 0)) {
      const scale = 1 / sortie.world.voxelSize;
      const x = Math.floor(((span.minX + span.maxX) / 2) * scale);
      const z = Math.floor((span.z + 0.5) * scale);
      const top = sortie.world.getColumnSurfaceHeight(x, z);
      const bridgeColumn = sortie.structures
        .filter(({ id }) => id.startsWith('water-bridge-'))
        .some(({ cells }) => cells.some((cell) => cell.x === x && cell.z === z));
      expect(top === undefined || top * sortie.world.voxelSize <= body.level - 1 || bridgeColumn).toBe(true);
    }
  }
}

function assertDryLandmarks(sortie: GeneratedSortie): void {
  for (const landmark of sortie.landmarks) {
    for (let z = -Math.ceil(landmark.radius); z <= Math.ceil(landmark.radius); z += 1) {
      for (let x = -Math.ceil(landmark.radius); x <= Math.ceil(landmark.radius); x += 1) {
        if (Math.hypot(x, z) > landmark.radius) continue;
        const worldX = landmark.position.x + x;
        const worldZ = landmark.position.z + z;
        expect(insideWater(sortie, worldX, worldZ)).toBe(false);
        const top = sortie.world.getColumnSurfaceHeight(
          Math.floor(worldX / sortie.world.voxelSize),
          Math.floor(worldZ / sortie.world.voxelSize),
        );
        expect(top).toBeDefined();
      }
    }
  }
  for (const structure of sortie.structures.filter(
    ({ id }) => !id.startsWith('forest-') && !id.startsWith('desert-'),
  )) {
    for (const cell of structure.cells) {
      expect(sortie.world.getVoxel(cell.x, cell.y, cell.z)).not.toBe(0);
    }
  }
}

function assertWaterBodiesDisjoint(sortie: GeneratedSortie): void {
  const [river, lake] = sortie.waterBodies ?? [];
  if (!river || !lake) throw new Error('Water disjointness test requires a river and lake.');
  for (const lakeSpan of lake.spans) {
    for (const riverSpan of river.spans.filter(({ z }) => Math.abs(z - lakeSpan.z) <= 3)) {
      expect(lakeSpan.maxX + 3 <= riverSpan.minX || lakeSpan.minX - 3 >= riverSpan.maxX).toBe(true);
    }
  }
}

function assertCrossingsCovered(sortie: GeneratedSortie): void {
  const bridgeColumns = new Set(
    sortie.structures
      .filter(({ id }) => id.startsWith('water-bridge-'))
      .flatMap(({ cells }) => cells.map(({ x, z }) => `${x},${z}`)),
  );
  const scale = 1 / sortie.world.voxelSize;
  for (const [start, end] of travelSegments(sortie)) {
    const minimumX = Math.floor((Math.min(start.x, end.x) - 4) * scale);
    const maximumX = Math.ceil((Math.max(start.x, end.x) + 4) * scale);
    const minimumZ = Math.floor((Math.min(start.z, end.z) - 4) * scale);
    const maximumZ = Math.ceil((Math.max(start.z, end.z) + 4) * scale);
    for (let z = minimumZ; z <= maximumZ; z += 1) {
      for (let x = minimumX; x <= maximumX; x += 1) {
        const point = { x: (x + 0.5) / scale, z: (z + 0.5) / scale };
        if (distanceToSegment(point, start, end) > 4 || !insideWater(sortie, point.x, point.z)) continue;
        expect(bridgeColumns.has(`${x},${z}`)).toBe(true);
        const top = sortie.world.getColumnSurfaceHeight(x, z);
        expect(top).toBeDefined();
        expect(top! * sortie.world.voxelSize).toBeGreaterThan(2.5);
      }
    }
  }
}

function assertGradedBanks(sortie: GeneratedSortie): void {
  const river = sortie.waterBodies?.find(({ kind }) => kind === 'river');
  const lake = sortie.waterBodies?.find(({ kind }) => kind === 'lake');
  if (!river || !lake) throw new Error('Bank test requires a river and lake.');
  const sample = (x: number, z: number) => {
    const top = sortie.world.getColumnSurfaceHeight(
      Math.floor(x / sortie.world.voxelSize),
      Math.floor(z / sortie.world.voxelSize),
    );
    return top === undefined ? 0 : top * sortie.world.voxelSize;
  };
  const riverSpan = river.spans.find((span) => span.z === 32)!;
  expect(
    sample(riverSpan.minX - 0.5, riverSpan.z + 0.5) - sample(riverSpan.minX + 0.5, riverSpan.z + 0.5),
  ).toBeLessThanOrEqual(2);
  const firstLake = lake.spans[0]!;
  expect(
    sample(firstLake.minX + 0.5, firstLake.z - 0.5) - sample(firstLake.minX + 0.5, firstLake.z + 0.5),
  ).toBeLessThanOrEqual(2);
}

function travelSegments(sortie: GeneratedSortie) {
  const find = (id: string) => sortie.landmarks.find(({ id: candidate }) => candidate === id)?.position;
  const supplies = sortie.landmarks.filter(({ kind }) => kind === 'supply').map(({ position }) => position);
  const patrol = sortie.combat.threats?.find(
    ({ patrol: candidate }) => candidate?.kind === 'scout-loop',
  )?.patrol;
  const roads = expandedRoadSegments({
    spawn: find('pilot-spawn'),
    service: find('service-shelter'),
    forwardSupply: supplies[0],
    wall: find('checkpoint-wall'),
    bunker: find('bunker-redoubt'),
    deepSupply: supplies[1],
    warehouse: find('warehouse-hammer'),
    objective: sortie.landmarks.find(({ kind }) => kind === 'objective')?.position,
    tower: find('watchtower-kite'),
    extraction: find('sortie-extraction'),
    patrolAccess: patrol?.waypoints[0],
  });
  return [
    ...roads,
    ...(patrol?.waypoints.map(
      (start, index, waypoints) => [start, waypoints[(index + 1) % waypoints.length]!] as const,
    ) ?? []),
  ];
}

function distanceToSegment(
  point: { x: number; z: number },
  start: { x: number; z: number },
  end: { x: number; z: number },
) {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(point.x - start.x, point.z - start.z);
  const ratio = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
  );
  return Math.hypot(point.x - start.x - dx * ratio, point.z - start.z - dz * ratio);
}

function insideWater(sortie: GeneratedSortie, x: number, z: number): boolean {
  return (
    sortie.waterBodies?.some(({ spans }) =>
      spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
    ) ?? false
  );
}

function same(left: { x: number; y: number; z: number }, right: { x: number; y: number; z: number }) {
  return left.x === right.x && left.y === right.y && left.z === right.z;
}
