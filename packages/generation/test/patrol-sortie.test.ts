import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  SUPPORTED_GENERATOR_VERSIONS,
  VARIED_GENERATOR_VERSION,
  generateSortie,
  isSortieGeneratorVersion,
  type GeneratedSortie,
} from '../src/index.js';

const PATROL_RADIUS = 1.25;
const SWEPT_RADIUS = 2.5;

const BRANCH_SEEDS = [
  { seed: 8, layout: 'crosswind', targets: ['turret-north', 'turret-south'] },
  { seed: 0, layout: 'crosswind', targets: ['turret-north', 'turret-watch'] },
  { seed: 7, layout: 'crosswind', targets: ['turret-south', 'turret-watch'] },
  { seed: 12, layout: 'crescent', targets: ['turret-north', 'turret-south'] },
  { seed: 4, layout: 'crescent', targets: ['turret-north', 'turret-watch'] },
  { seed: 3, layout: 'crescent', targets: ['turret-south', 'turret-watch'] },
  { seed: 5, layout: 'diagonal', targets: ['turret-north', 'turret-south'] },
  { seed: 1, layout: 'diagonal', targets: ['turret-north', 'turret-watch'] },
  { seed: 2, layout: 'diagonal', targets: ['turret-south', 'turret-watch'] },
] as const;

const ROADS = {
  crosswind: {
    waypoints: [
      { x: 54.5, z: 104.5 },
      { x: 68.5, z: 104.5 },
      { x: 68.5, z: 116.5 },
      { x: 54.5, z: 116.5 },
    ],
    envelope: { minX: 52, maxX: 70, minZ: 102, maxZ: 118 },
  },
  crescent: {
    waypoints: [
      { x: 58.5, z: 16.5 },
      { x: 74.5, z: 16.5 },
      { x: 74.5, z: 26.5 },
      { x: 58.5, z: 26.5 },
    ],
    envelope: { minX: 56, maxX: 76, minZ: 14, maxZ: 28 },
  },
  diagonal: {
    waypoints: [
      { x: 54.5, z: 85.5 },
      { x: 66.5, z: 85.5 },
      { x: 66.5, z: 95.5 },
      { x: 54.5, z: 95.5 },
    ],
    envelope: { minX: 52, maxX: 68, minZ: 83, maxZ: 97 },
  },
} as const;

type Layout = keyof typeof ROADS;
type PatrolThreat = NonNullable<GeneratedSortie['combat']['threats']>[number] & {
  readonly patrol: {
    readonly kind: 'scout-loop';
    readonly waypoints: readonly Readonly<{ x: number; z: number }>[];
    readonly speedPerTick: number;
  };
};

describe('generator 1.2 patrol roads', () => {
  it('exposes explicit legacy, varied and latest generator versions without changing the default', () => {
    expect(GENERATOR_VERSION).toBe('1.0.0');
    expect(VARIED_GENERATOR_VERSION).toBe('1.1.0');
    expect(PATROL_GENERATOR_VERSION).toBe('1.2.0');
    expect(LATEST_GENERATOR_VERSION).toBe(DESERT_DETAIL_FINE_GENERATOR_VERSION);
    expect(SUPPORTED_GENERATOR_VERSIONS).toEqual([
      '1.0.0',
      '1.1.0',
      '1.2.0',
      '1.3.0',
      '1.4.0',
      '1.5.0',
      '1.6.0',
      '1.7.0',
      '1.8.0',
      '1.9.0',
      '1.10.0',
      '1.11.0',
      '1.12.0',
      '1.13.0',
      '1.14.0',
      '1.15.0',
      '1.16.0',
      '1.17.0',
      '1.18.0',
      '1.19.0',
      '1.20.0',
      '1.21.0',
      '1.22.0',
      '1.23.0',
      '1.24.0',
      '1.25.0',
      '1.26.0',
      '1.27.0',
      '1.28.0',
      '1.29.0',
      '1.30.0',
      '1.31.0',
      '1.32.0',
      '1.33.0',
      '1.34.0',
      '1.35.0',
      '1.36.0',
      '1.37.0',
      '1.38.0',
      '1.39.0',
      '1.40.0',
      '1.41.0',
      '1.42.0',
      '1.43.0',
      '1.44.0',
      '1.45.0',
      '1.46.0',
      '1.47.0',
      '1.48.0',
      '1.49.0',
      '1.50.0',
      '1.51.0',
      '1.52.0',
      '1.53.0',
      '1.54.0',
      '1.55.0',
      '1.56.0',
      '1.57.0',
      '1.58.0',
      '1.59.0',
      '1.60.0',
      '1.61.0',
      '1.62.0',
      '1.63.0',
      '1.64.0',
      '1.65.0',
      '1.66.0',
      '1.67.0',
      '1.68.0',
      '1.69.0',
      '1.70.0',
    ]);
    expect(isSortieGeneratorVersion('1.0.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.1.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.2.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.3.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.4.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.5.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.6.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.7.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.8.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.9.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.10.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.11.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.12.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.13.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.14.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.15.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.16.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.17.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.18.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.19.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.20.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.21.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.22.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.23.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.24.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.25.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.26.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.27.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.28.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.29.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.30.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.31.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.32.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.33.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.34.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.35.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.64.0')).toBe(true);
    expect(isSortieGeneratorVersion('1.65.0')).toBe(true);
    expect(generateSortie(8).mission.source).toEqual(generateSortie(8, '1.0.0').mission.source);
    expect(findPatrol(generateSortie(8, '1.0.0'))).toBeUndefined();
    expect(findPatrol(generateSortie(8, '1.1.0'))).toBeUndefined();
  });

  it.each(BRANCH_SEEDS)(
    'adds the bounded $layout scout loop without changing targets for seed $seed',
    ({ seed, layout, targets }) => {
      const first = generateSortie(seed, '1.2.0');
      const second = generateSortie(seed, '1.2.0');
      expect(destroyTargets(first)).toEqual(targets);
      expect(layoutFromSpawn(first)).toBe(layout);
      expect(first.mission.id).toBe(`desert-sortie-v12-${seed.toString(16).padStart(8, '0')}`);
      expect(first.mission.source).toMatchObject({ generatorVersion: '1.2.0' });
      expect(first.mission).toEqual(second.mission);
      expect(first.combat).toEqual(second.combat);
      expect(first.structures).toEqual(second.structures);
      expect(first.landmarks).toEqual(second.landmarks);
      expect(worldHash(first)).toBe(worldHash(second));

      assertPatrolRoad(first, layout);
    },
  );

  it.each([0, 0xffff_ffff])('keeps uint32 boundary seed %i deterministic and in bounds', (seed) => {
    const sortie = generateSortie(seed, '1.2.0');
    const layout = layoutFromSpawn(sortie);
    assertPatrolRoad(sortie, layout);
    expect(generateSortie(seed, '1.2.0').combat).toEqual(sortie.combat);
  });

  it('uses an independent seeded stream for initial loop corner and direction', () => {
    const paths = BRANCH_SEEDS.map(({ seed }) =>
      findPatrol(generateSortie(seed, '1.2.0'))!
        .patrol.waypoints.map(({ x, z }) => `${x},${z}`)
        .join('|'),
    );
    expect(new Set(paths).size).toBeGreaterThan(3);
  });
});

function assertPatrolRoad(sortie: GeneratedSortie, layout: Layout): void {
  const patrol = findPatrol(sortie);
  expect(patrol).toBeDefined();
  if (patrol === undefined) throw new Error('Expected patrol scout.');
  const road = ROADS[layout];
  expect(patrol).toMatchObject({ id: 'patrol-scout', radius: PATROL_RADIUS, armor: 45 });
  expect(patrol.patrol.kind).toBe('scout-loop');
  expect(patrol.patrol.speedPerTick).toBe(0.06);
  expect(patrol.patrol.waypoints).toHaveLength(4);
  expect(normalizedPoints(patrol.patrol.waypoints)).toEqual(normalizedPoints(road.waypoints));
  expect({ x: patrol.position.x, z: patrol.position.z }).toEqual(patrol.patrol.waypoints[0]);

  const roadHeight = patrol.position.y - PATROL_RADIUS;
  const corridorCells = new Set<string>();
  for (let z = road.envelope.minZ; z <= road.envelope.maxZ; z += 1) {
    for (let x = road.envelope.minX; x <= road.envelope.maxX; x += 1) {
      const center = { x: x + 0.5, z: z + 0.5 };
      if (distanceToLoop(center, road.waypoints) > SWEPT_RADIUS) continue;
      corridorCells.add(`${x},${z}`);
      expect(surfaceHeight(sortie.world, center.x, center.z)).toBe(roadHeight);
      expect(sortie.world.getVoxel(x, roadHeight - 1, z)).toBe(2);
      for (let y = roadHeight; y < sortie.world.dimensions.y; y += 1) {
        expect(sortie.world.getVoxel(x, y, z)).toBe(0);
      }
    }
  }
  expect(corridorCells.size).toBeGreaterThan(100);

  for (const waypoint of patrol.patrol.waypoints) {
    expect(waypoint.x).toBeGreaterThanOrEqual(road.envelope.minX + 0.5);
    expect(waypoint.x).toBeLessThanOrEqual(road.envelope.maxX + 0.5);
    expect(waypoint.z).toBeGreaterThanOrEqual(road.envelope.minZ + 0.5);
    expect(waypoint.z).toBeLessThanOrEqual(road.envelope.maxZ + 0.5);
    expect(surfaceHeight(sortie.world, waypoint.x, waypoint.z)).toBe(roadHeight);
  }
  for (let index = 0; index < patrol.patrol.waypoints.length; index += 1) {
    const start = patrol.patrol.waypoints[index]!;
    const end = patrol.patrol.waypoints[(index + 1) % patrol.patrol.waypoints.length]!;
    expect(start.x === end.x || start.z === end.z).toBe(true);
  }

  for (const structure of sortie.structures) {
    for (const cell of structure.cells) expect(corridorCells.has(`${cell.x},${cell.z}`)).toBe(false);
  }
  for (const landmark of sortie.landmarks) {
    if (landmark.id === 'patrol-scout') {
      expect(landmark).toMatchObject({ kind: 'threat', position: patrol.position, radius: PATROL_RADIUS });
      continue;
    }
    expect(distanceToLoop(landmark.position, road.waypoints)).toBeGreaterThan(landmark.radius + SWEPT_RADIUS);
  }
  expect(destroyTargets(sortie)).not.toContain('patrol-scout');
}

function findPatrol(sortie: GeneratedSortie): PatrolThreat | undefined {
  return sortie.combat.threats?.find(({ id }) => id === 'patrol-scout') as PatrolThreat | undefined;
}

function destroyTargets(sortie: GeneratedSortie): readonly string[] {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (objective?.type !== 'destroy') throw new Error('Expected destroy objective.');
  return objective.targetIds;
}

function layoutFromSpawn(sortie: GeneratedSortie): Layout {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}

function normalizedPoints(points: readonly Readonly<{ x: number; z: number }>[]): readonly string[] {
  return points.map(({ x, z }) => `${x},${z}`).sort();
}

function distanceToLoop(
  point: Readonly<{ x: number; z: number }>,
  waypoints: readonly Readonly<{ x: number; z: number }>[],
): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let index = 0; index < waypoints.length; index += 1) {
    minimum = Math.min(minimum, distanceToSegment(point, waypoints[index]!, waypoints[(index + 1) % 4]!));
  }
  return minimum;
}

function distanceToSegment(
  point: Readonly<{ x: number; z: number }>,
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const lengthSquared = dx * dx + dz * dz;
  const ratio = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared),
  );
  return Math.hypot(point.x - (start.x + dx * ratio), point.z - (start.z + dz * ratio));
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
