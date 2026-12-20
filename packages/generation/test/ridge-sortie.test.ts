import { validateContract } from '@voxel-strike/contracts';
import { DEFAULT_COMBAT_CONFIG } from '@voxel-strike/simulation';
import { StructureSupport, applyBlast, surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  RIDGE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

const BRANCH_SEEDS = [
  { seed: 8, layout: 'crosswind', targets: ['turret-north', 'turret-south'] },
  { seed: 0, layout: 'crosswind', targets: ['turret-north', 'turret-watch'] },
  { seed: 14, layout: 'crosswind', targets: ['turret-south', 'turret-watch'] },
  { seed: 11, layout: 'crescent', targets: ['turret-north', 'turret-south'] },
  { seed: 4, layout: 'crescent', targets: ['turret-north', 'turret-watch'] },
  { seed: 3, layout: 'crescent', targets: ['turret-south', 'turret-watch'] },
  { seed: 5, layout: 'diagonal', targets: ['turret-north', 'turret-south'] },
  { seed: 1, layout: 'diagonal', targets: ['turret-north', 'turret-watch'] },
  { seed: 13, layout: 'diagonal', targets: ['turret-south', 'turret-watch'] },
  { seed: 43, layout: 'ridge-outpost', targets: ['turret-north', 'turret-south'] },
  { seed: 20, layout: 'ridge-outpost', targets: ['turret-north', 'turret-watch'] },
  { seed: 2, layout: 'ridge-outpost', targets: ['turret-south', 'turret-watch'] },
] as const;

const ROADS = {
  crosswind: [
    { x: 54.5, z: 104.5 },
    { x: 68.5, z: 104.5 },
    { x: 68.5, z: 116.5 },
    { x: 54.5, z: 116.5 },
  ],
  crescent: [
    { x: 58.5, z: 16.5 },
    { x: 74.5, z: 16.5 },
    { x: 74.5, z: 26.5 },
    { x: 58.5, z: 26.5 },
  ],
  diagonal: [
    { x: 54.5, z: 85.5 },
    { x: 66.5, z: 85.5 },
    { x: 66.5, z: 95.5 },
    { x: 54.5, z: 95.5 },
  ],
  'ridge-outpost': [
    { x: 50.5, z: 106.5 },
    { x: 63.5, z: 106.5 },
    { x: 63.5, z: 117.5 },
    { x: 50.5, z: 117.5 },
  ],
} as const;

type Layout = keyof typeof ROADS;

describe('generator 1.3 ridge outpost', () => {
  it('pins the published ridge generator while newer deployments select finer voxels', () => {
    expect(PATROL_GENERATOR_VERSION).toBe('1.2.0');
    expect(RIDGE_GENERATOR_VERSION).toBe('1.3.0');
    expect(LATEST_GENERATOR_VERSION).toBe(DESERT_DETAIL_FINE_GENERATOR_VERSION);
  });

  it.each(BRANCH_SEEDS)(
    'selects $layout with the expected targets for seed $seed',
    ({ seed, layout, targets }) => {
      const first = generateSortie(seed, RIDGE_GENERATOR_VERSION);
      const second = generateSortie(seed, RIDGE_GENERATOR_VERSION);

      expect(layoutFromSpawn(first)).toBe(layout);
      expect(destroyTargets(first)).toEqual(targets);
      expect(first.mission.id).toBe(`desert-sortie-v13-${seed.toString(16).padStart(8, '0')}`);
      expect(first.mission.source).toMatchObject({ generatorVersion: '1.3.0' });
      expect(first.mission).toEqual(second.mission);
      expect(first.combat).toEqual(second.combat);
      expect(first.structures).toEqual(second.structures);
      expect(first.landmarks).toEqual(second.landmarks);
      expect(worldHash(first)).toBe(worldHash(second));

      assertPlayable(first, layout);
    },
  );

  it('builds a capped stepped rock ridge with a broad, unobstructed gap', () => {
    const sortie = generateSortie(43, RIDGE_GENERATOR_VERSION);
    const leftTops = Array.from({ length: 14 }, (_, offset) =>
      surfaceHeight(sortie.world, 46.5 + offset, 52.5),
    );
    const rightTops = Array.from({ length: 14 }, (_, offset) =>
      surfaceHeight(sortie.world, 72.5 + offset, 52.5),
    );

    expect(leftTops).toEqual([9, 9, 9, 9, 10, 10, 10, 10, 11, 11, 11, 11, 12, 12]);
    expect(rightTops).toEqual([...leftTops].reverse());
    for (const x of [...range(46, 59), ...range(72, 85)]) {
      const top = surfaceHeight(sortie.world, x + 0.5, 52.5)!;
      expect(sortie.world.getVoxel(x, top - 1, 52)).toBe(2);
      expect(top).toBeLessThanOrEqual(12);
    }
    for (const x of range(60, 71)) {
      expect(surfaceHeight(sortie.world, x + 0.5, 52.5)).toBeLessThanOrEqual(9);
      for (let y = 9; y < sortie.world.dimensions.y; y += 1) {
        expect(sortie.world.getVoxel(x, y, 52)).toBe(0);
      }
    }

    const placementEnvelopes = [
      { center: { x: 106, z: 106 }, reach: 9 },
      { center: { x: 86, z: 110 }, reach: 9 },
      { center: { x: 70, z: 91 }, reach: 9 },
      { center: { x: 31, z: 35 }, reach: 11 },
      { center: { x: 35, z: 91 }, reach: 12 },
      { center: { x: 90, z: 36 }, reach: 9 },
      { center: { x: 65, z: 65 }, reach: 9 },
      { center: { x: 94, z: 90 }, reach: 7 },
      { center: { x: 23, z: 67 }, reach: 7 },
      { center: { x: 115, z: 78 }, reach: 5 },
      { center: { x: 42, z: 38 }, reach: 5 },
      { center: { x: 23, z: 89 }, reach: 5 },
      { center: { x: 98, z: 28 }, reach: 5 },
    ] as const;
    for (const x of [...range(46, 59), ...range(72, 85)]) {
      for (const envelope of placementEnvelopes) {
        expect(Math.max(Math.abs(x - envelope.center.x), Math.abs(52 - envelope.center.z))).toBeGreaterThan(
          envelope.reach,
        );
      }
    }
  });

  it('lets an ordinary rocket blast edit the ridge authoritatively', () => {
    const sortie = generateSortie(43, RIDGE_GENERATOR_VERSION);
    expect(sortie.world.getVoxel(59, 11, 52)).toBe(2);

    const result = applyBlast(sortie.world, {
      center: { x: 59.5, y: 11.5, z: 52.5 },
      radius: DEFAULT_COMBAT_CONFIG.rocket.blastRadius,
      strength: DEFAULT_COMBAT_CONFIG.rocket.blastStrength,
    });

    expect(result.removedVoxels).toContainEqual({ coordinate: { x: 59, y: 11, z: 52 }, materialId: 2 });
    expect(sortie.world.getVoxel(59, 11, 52)).toBe(0);
  });
});

function assertPlayable(sortie: GeneratedSortie, layout: Layout): void {
  expect(validateContract('MissionDefinition', sortie.mission)).toBe(true);
  expect(() => new StructureSupport(sortie.world, sortie.structures)).not.toThrow();
  const patrol = sortie.combat.threats?.find(({ id }) => id === 'patrol-scout');
  expect(patrol?.patrol?.waypoints.map(({ x, z }) => `${x},${z}`).sort()).toEqual(
    ROADS[layout].map(({ x, z }) => `${x},${z}`).sort(),
  );

  const occupied = new Set<string>();
  for (const structure of sortie.structures) {
    for (const cell of structure.cells) {
      const key = `${cell.x},${cell.y},${cell.z}`;
      expect(occupied.has(key)).toBe(false);
      occupied.add(key);
      expect(sortie.world.getVoxel(cell.x, cell.y, cell.z)).toBeGreaterThan(0);
    }
  }

  for (const landmark of sortie.landmarks.filter(
    ({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective',
  )) {
    expectOpenPad(sortie, landmark.position, 4);
  }

  const road = ROADS[layout];
  const roadHeight = patrol!.position.y - patrol!.radius;
  const minimumX = Math.floor(Math.min(...road.map(({ x }) => x)) - 2.5);
  const maximumX = Math.floor(Math.max(...road.map(({ x }) => x)) + 2.5);
  const minimumZ = Math.floor(Math.min(...road.map(({ z }) => z)) - 2.5);
  const maximumZ = Math.floor(Math.max(...road.map(({ z }) => z)) + 2.5);
  for (let z = minimumZ; z <= maximumZ; z += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      if (distanceToLoop({ x: x + 0.5, z: z + 0.5 }, road) > 2.5) continue;
      expect(surfaceHeight(sortie.world, x + 0.5, z + 0.5)).toBe(roadHeight);
      expect(sortie.world.getVoxel(x, roadHeight - 1, z)).toBe(2);
      for (let y = roadHeight; y < sortie.world.dimensions.y; y += 1) {
        expect(sortie.world.getVoxel(x, y, z)).toBe(0);
      }
    }
  }
  for (const structure of sortie.structures) {
    for (const cell of structure.cells) {
      expect(distanceToLoop({ x: cell.x + 0.5, z: cell.z + 0.5 }, road)).toBeGreaterThan(2.5);
    }
  }
  for (const landmark of sortie.landmarks) {
    if (landmark.id === 'patrol-scout') continue;
    expect(distanceToLoop(landmark.position, road)).toBeGreaterThan(landmark.radius + 2.5);
  }

  if (layout === 'ridge-outpost') {
    for (const landmark of sortie.landmarks) {
      const distance = Math.min(
        ...[...range(46, 59), ...range(72, 85)].map((x) =>
          Math.hypot(landmark.position.x - (x + 0.5), landmark.position.z - 52.5),
        ),
      );
      expect(distance).toBeGreaterThan(landmark.radius);
    }
  }
}

function expectOpenPad(
  sortie: GeneratedSortie,
  position: Readonly<{ x: number; y: number; z: number }>,
  radius: number,
): void {
  for (let z = Math.floor(position.z) - radius; z <= Math.floor(position.z) + radius; z += 1) {
    for (let x = Math.floor(position.x) - radius; x <= Math.floor(position.x) + radius; x += 1) {
      expect(surfaceHeight(sortie.world, x + 0.5, z + 0.5)).toBe(position.y);
      for (let y = Math.ceil(position.y); y < sortie.world.dimensions.y; y += 1) {
        expect(sortie.world.getVoxel(x, y, z)).toBe(0);
      }
    }
  }
}

function layoutFromSpawn(sortie: GeneratedSortie): Layout {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90 && z > 80) return 'ridge-outpost';
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}

function destroyTargets(sortie: GeneratedSortie): readonly string[] {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (objective?.type !== 'destroy') throw new Error('Expected generated destroy objective.');
  return objective.targetIds;
}

function distanceToLoop(
  point: Readonly<{ x: number; z: number }>,
  waypoints: readonly Readonly<{ x: number; z: number }>[],
): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < waypoints.length; index += 1) {
    const start = waypoints[index]!;
    const end = waypoints[(index + 1) % waypoints.length]!;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const lengthSquared = dx * dx + dz * dz;
    const ratio = Math.max(
      0,
      Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
    );
    minimum = Math.min(
      minimum,
      Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio)),
    );
  }
  return minimum;
}

function worldHash(sortie: GeneratedSortie): number {
  let hash = 0x811c_9dc5;
  for (let z = 0; z < sortie.world.dimensions.z; z += 1) {
    for (let y = 0; y < sortie.world.dimensions.y; y += 1) {
      for (let x = 0; x < sortie.world.dimensions.x; x += 1) {
        hash = Math.imul(hash ^ sortie.world.getVoxel(x, y, z), 0x0100_0193);
      }
    }
  }
  return hash >>> 0;
}

function range(minimum: number, maximum: number): readonly number[] {
  return Array.from({ length: maximum - minimum + 1 }, (_, offset) => minimum + offset);
}
