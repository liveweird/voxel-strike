import { validateContract, type VoxelCoordinate } from '@voxel-strike/contracts';
import { DEFAULT_COMBAT_CONFIG } from '@voxel-strike/simulation';
import {
  StructureSupport,
  applyBlast,
  surfaceHeight,
  traceSegment,
  type VoxelWorld,
} from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { GENERATOR_ID, GENERATOR_VERSION, SeededRandom, generateSortie } from '../src/index.js';

describe('generateSortie', () => {
  it('creates a contract-valid mixed desert mission with matching combat targets', () => {
    const sortie = generateSortie(0x1234_5678);

    expect(validateContract('MissionDefinition', sortie.mission)).toBe(true);
    expect(sortie.mission.source).toEqual({
      type: 'seeded',
      generatorId: GENERATOR_ID,
      generatorVersion: GENERATOR_VERSION,
    });
    expect(sortie.mission.objectives).toHaveLength(2);
    expect(sortie.mission.objectives[0]).toMatchObject({
      type: 'destroy',
      targetIds: ['turret-north', 'turret-south'],
      requiredCount: 2,
    });
    expect(['rescue', 'retrieve']).toContain(sortie.mission.objectives[1]?.type);
    const secondary = sortie.mission.objectives[1];
    if (secondary?.type === 'rescue' || secondary?.type === 'retrieve') {
      expect(sortie.landmarks).toContainEqual(
        expect.objectContaining({
          kind: 'objective',
          objectiveId: secondary.id,
          id: secondary.type === 'rescue' ? secondary.personId : secondary.itemId,
        }),
      );
    }

    const threatIds = new Set(sortie.combat.threats?.map(({ id }) => id));
    const destroy = sortie.mission.objectives.find((objective) => objective.type === 'destroy');
    expect(destroy?.targetIds.every((id) => threatIds.has(id))).toBe(true);
    expect(sortie.combat.resources.fuelTicks).toBeGreaterThanOrEqual(60 * 60 * 5);
    expect(sortie.combat.resources.cannonAmmo).toBeGreaterThan(0);
    expect(sortie.combat.resources.rockets).toBeGreaterThan(0);
  });

  it('reconstructs equivalent authoritative state and content from one seed', () => {
    const first = generateSortie(42);
    const second = generateSortie(42);

    expect(first.mission).toEqual(second.mission);
    expect(first.combat).toEqual(second.combat);
    expect(first.structures).toEqual(second.structures);
    expect(first.landmarks).toEqual(second.landmarks);
    expect(worldHash(first.world)).toBe(worldHash(second.world));
    expect(first.world.getStats()).toEqual(second.world.getStats());
  });

  it('varies constrained placements and secondary objectives across seeds', () => {
    const signatures = [0, 1, 2, 0xffff_ffff].map((seed) => {
      const sortie = generateSortie(seed);
      expect(validateContract('MissionDefinition', sortie.mission)).toBe(true);
      expect(
        horizontalDistance(sortie.mission.spawnPosition, sortie.mission.extractionPosition),
      ).toBeLessThan(80);
      for (const objective of sortie.mission.objectives) {
        if (objective.type === 'rescue' || objective.type === 'retrieve') {
          expect(horizontalDistance(sortie.mission.spawnPosition, objective.pickupPosition)).toBeLessThan(
            120,
          );
          expect(
            horizontalDistance(objective.pickupPosition, sortie.mission.extractionPosition),
          ).toBeLessThan(120);
        }
      }
      return JSON.stringify({
        objective: sortie.mission.objectives[1],
        structures: sortie.landmarks.filter(({ kind }) => kind === 'structure'),
      });
    });

    expect(new Set(signatures).size).toBeGreaterThanOrEqual(3);
  });

  it('keeps content in bounds, structure ownership disjoint, and operational pads open', () => {
    const sortie = generateSortie(919_191);
    const { dimensions } = sortie.world;
    const owned = new Set<string>();
    for (const structure of sortie.structures) {
      expect(structure.cells.length).toBeGreaterThan(0);
      for (const coordinate of structure.cells) {
        expect(inBounds(coordinate, dimensions)).toBe(true);
        const key = coordinateKey(coordinate);
        expect(owned.has(key), `overlapping structure cell ${key}`).toBe(false);
        owned.add(key);
        expect(sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)).toBeGreaterThan(0);
      }
    }
    expect(() => new StructureSupport(sortie.world, sortie.structures)).not.toThrow();
    expect(sortie.structures.some(({ id }) => id === 'service-shelter')).toBe(true);
    const spawn = sortie.mission.spawnPosition;
    const top = surfaceHeight(sortie.world, spawn.x, spawn.z)!;
    const padMaterial = sortie.world.getMaterial(
      sortie.world.getVoxel(Math.floor(spawn.x), top - 1, Math.floor(spawn.z)),
    );
    expect(padMaterial?.key).toBe('painted-metal');

    for (const landmark of sortie.landmarks) {
      expect(landmark.position.x).toBeGreaterThanOrEqual(0);
      expect(landmark.position.x).toBeLessThan(dimensions.x);
      expect(landmark.position.y).toBeGreaterThanOrEqual(0);
      expect(landmark.position.y).toBeLessThan(dimensions.y);
      expect(landmark.position.z).toBeGreaterThanOrEqual(0);
      expect(landmark.position.z).toBeLessThan(dimensions.z);
    }

    for (const landmark of sortie.landmarks.filter(
      ({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective',
    )) {
      expectFlatOpenPad(sortie.world, landmark.position, 4);
    }
  });

  it('uses four tactically distinct materials with bounded resistance', () => {
    const { materials } = generateSortie(7);
    expect(materials.map(({ key }) => key)).toEqual([
      'dune-sand',
      'desert-rock',
      'weathered-concrete',
      'painted-metal',
    ]);
    expect(materials.every(({ blastResistance }) => blastResistance >= 0 && blastResistance <= 1)).toBe(true);
    expect(materials.find(({ key }) => key === 'dune-sand')?.blastResistance).toBeLessThan(
      materials.find(({ key }) => key === 'weathered-concrete')?.blastResistance ?? 0,
    );
    expect(materials.find(({ key }) => key === 'weathered-concrete')?.blastResistance).toBeLessThan(
      materials.find(({ key }) => key === 'desert-rock')?.blastResistance ?? 0,
    );
  });

  it('allows repeated direct rocket impacts to crater generated rock below sand', () => {
    const { world, mission, materials } = generateSortie(7);
    const { x, z } = mission.spawnPosition;
    const rockId = materials.find(({ key }) => key === 'desert-rock')!.id;
    const destroyedMaterials: number[] = [];
    for (let shot = 0; shot < 4; shot += 1) {
      const hit = traceSegment(world, { x, y: 31, z }, { x, y: 0, z });
      if (!hit) break;
      const result = applyBlast(world, {
        center: hit.point,
        radius: DEFAULT_COMBAT_CONFIG.rocket.blastRadius,
        strength: DEFAULT_COMBAT_CONFIG.rocket.blastStrength,
      });
      destroyedMaterials.push(...result.removedVoxels.map(({ materialId }) => materialId));
    }
    expect(destroyedMaterials).toContain(rockId);
  });

  it('rejects seeds outside the unsigned 32-bit contract', () => {
    for (const seed of [-1, 1.5, 0x1_0000_0000, Number.NaN]) {
      expect(() => generateSortie(seed)).toThrow(/unsigned 32-bit/);
    }
  });
});

describe('SeededRandom', () => {
  it('produces the same unsigned stream and bounded integers for the same seed', () => {
    const first = new SeededRandom(0);
    const second = new SeededRandom(0);
    const firstValues = Array.from({ length: 16 }, () => first.nextUint32());
    const secondValues = Array.from({ length: 16 }, () => second.nextUint32());
    expect(firstValues).toEqual(secondValues);
    expect(new Set(firstValues).size).toBeGreaterThan(1);
    expect(firstValues.every((value) => Number.isInteger(value) && value >= 0 && value <= 0xffff_ffff)).toBe(
      true,
    );

    const bounded = new SeededRandom(22);
    expect(
      Array.from({ length: 100 }, () => bounded.integer(-3, 5)).every((value) => value >= -3 && value <= 5),
    ).toBe(true);
  });
});

function expectFlatOpenPad(
  world: VoxelWorld,
  position: Readonly<{ x: number; y: number; z: number }>,
  radius: number,
): void {
  for (let z = Math.floor(position.z) - radius; z <= Math.floor(position.z) + radius; z += 1) {
    for (let x = Math.floor(position.x) - radius; x <= Math.floor(position.x) + radius; x += 1) {
      expect(surfaceHeight(world, x + 0.5, z + 0.5)).toBe(position.y);
      for (let y = Math.ceil(position.y); y < world.dimensions.y; y += 1) {
        expect(world.getVoxel(x, y, z)).toBe(0);
      }
    }
  }
}

function worldHash(world: VoxelWorld): number {
  let hash = 0x811c_9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash ^= world.getVoxel(x, y, z);
        hash = Math.imul(hash, 0x0100_0193);
      }
    }
  }
  return hash >>> 0;
}

function inBounds(coordinate: Readonly<VoxelCoordinate>, dimensions: Readonly<VoxelCoordinate>): boolean {
  return (
    coordinate.x >= 0 &&
    coordinate.x < dimensions.x &&
    coordinate.y >= 0 &&
    coordinate.y < dimensions.y &&
    coordinate.z >= 0 &&
    coordinate.z < dimensions.z
  );
}

function coordinateKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function horizontalDistance(
  first: Readonly<{ x: number; z: number }>,
  second: Readonly<{ x: number; z: number }>,
): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}
