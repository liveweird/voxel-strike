/// <reference types="node" />

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedGenerator,
  isExpandedWideHoverPadsGenerator,
  isWideHoverPadsGenerator,
} from '../src/index.js';

const REFERENCE_CASES = [
  [0, [226.5, 5, 212.5], [86.5, 7, 204.5]],
  [5, [218.5, 6, 194.5], [248.5, 6, 16.5]],
  [8, [236.5, 4, 200.5], [216.5, 8, 106.5]],
  [11, [70.5, 4.5, 66.5], [194.5, 6, 40.5]],
  [42, [40.5, 6, 88.5], [232.5, 5.5, 114.5]],
  [43, [212.5, 7, 112.5], [64.5, 5, 200.5]],
  [67, [228.5, 4.5, 212.5], [18.5, 6.5, 134.5]],
  [0xffff_ffff, [106.5, 4.5, 214.5], [240.5, 5, 8.5]],
] as const;
const HISTORICAL_153 = {
  metadataSha256: '813ff39040d27a10e981332e466e01f6b389de416f6a2c2a522131b222582a08',
  voxelSha256: '09ccb125904cdcacf31b48042f058abbdf90aa91f9ba8fc19c0611ec33436da2',
  occupiedVoxels: 2_817_334,
} as const;

describe('expanded Desert/Fine wide hover pads', () => {
  it('preserves the exact published 1.53 seed 42 baseline after road-builder extraction', () => {
    const { world, ...metadata } = generateSortie(42, AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION);
    expect(voxelHash(world)).toBe(HISTORICAL_153.voxelSha256);
    expect(createHash('sha256').update(JSON.stringify(metadata)).digest('hex')).toBe(
      HISTORICAL_153.metadataSha256,
    );
    expect(world.getStats().occupiedVoxels).toBe(HISTORICAL_153.occupiedVoxels);
  }, 120_000);

  it.each(REFERENCE_CASES)(
    'pins both actual expanded pads for seed %i',
    (seed, rescue, retrieve) => {
      const sortie = generateSortie(seed, EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION);
      const pickups = sortie.mission.objectives.filter((objective) => objective.type !== 'destroy');
      const accepted = pickups.filter(
        (objective) =>
          sortie.landmarks.find(({ objectiveId }) => objectiveId === objective.id)?.radius === 9.25,
      );
      expect(accepted).toHaveLength(2);
      expect(pickup(sortie, 'rescue-airfield-crew')).toEqual(vector(rescue));
      expect(pickup(sortie, 'retrieve-base-intelligence')).toEqual(vector(retrieve));
      const expectedExclusions = sortie.landmarks
        .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
        .map(({ position, radius }) => ({ position, radius }));
      for (const cargo of sortie.combat.cargoDrops ?? []) {
        expect(cargo.excludedAreas).toEqual(expectedExclusions);
      }
    },
    120_000,
  );

  it('registers an exact expanded identity without widening the Large predicate', () => {
    expect(isExpandedWideHoverPadsGenerator(EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION)).toBe(
      true,
    );
    expect(isExpandedGenerator(EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isWideHoverPadsGenerator(EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isExpandedWideHoverPadsGenerator(AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
  });

  it('changes only bounded pad terrain, pickups and derived cargo exclusions above exact 1.53', () => {
    const base = generateSortie(42, AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION);
    const current = generateSortie(42, EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION);
    expect(current.mission.id).toBe('desert-sortie-v161-0000002a');
    expect(current.mission.source).toMatchObject({ generatorVersion: '1.61.0' });
    expect(current.structures).toEqual(base.structures);
    expect(current.installations).toEqual(base.installations);
    expect(current.equipment).toEqual(base.equipment);
    expect(current.waterBodies).toEqual(base.waterBodies);
    expect(current.materials).toEqual(base.materials);
    expect(current.combat.threats).toEqual(base.combat.threats);
    expect(current.combat.supplies).toEqual(base.combat.supplies);
    expect(current.combat.explosives).toEqual(base.combat.explosives);
    expect(current.combat.roadRoutes).toEqual(base.combat.roadRoutes);
    expect(current.combat.airfieldResponse).toEqual(base.combat.airfieldResponse);
    expect(current.combat.resources).toEqual(base.combat.resources);
    expect(current.combat.resourceCapacities).toEqual(base.combat.resourceCapacities);

    for (const [index, objective] of current.mission.objectives.entries()) {
      const historical = base.mission.objectives[index]!;
      if (objective.type === 'destroy') {
        expect(objective).toEqual(historical);
      } else if (objective.type === 'rescue' || objective.type === 'retrieve') {
        if (historical.type !== objective.type) throw new Error(`Objective ${objective.id} changed type.`);
        expect({ ...objective, pickupPosition: historical.pickupPosition }).toEqual(historical);
      } else throw new Error(`Unexpected structure objective ${objective.id}.`);
    }
    for (const [index, landmark] of current.landmarks.entries()) {
      const historical = base.landmarks[index]!;
      expect(
        landmark.kind === 'objective'
          ? { ...landmark, position: historical.position, radius: historical.radius }
          : landmark,
      ).toEqual(historical);
    }
    const expectedExclusions = current.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
      .map(({ position, radius }) => ({ position, radius }));
    expect(current.combat.cargoDrops).toHaveLength(base.combat.cargoDrops?.length ?? 0);
    for (const [index, cargo] of (current.combat.cargoDrops ?? []).entries()) {
      const historical = base.combat.cargoDrops?.[index];
      expect({ ...cargo, excludedAreas: historical?.excludedAreas }).toEqual(historical);
      expect(cargo.excludedAreas).toEqual(expectedExclusions);
    }

    let changed = 0;
    for (const key of current.world.getChunks()) {
      current.world.visitOccupiedVoxelsInChunk(
        key,
        { x: 0, y: 0, z: 0 },
        current.world.dimensions,
        (x, y, z, material) => {
          if (base.world.getVoxel(x, y, z) !== material) changed += 1;
        },
      );
    }
    let removed = 0;
    for (const key of base.world.getChunks()) {
      base.world.visitOccupiedVoxelsInChunk(key, { x: 0, y: 0, z: 0 }, base.world.dimensions, (x, y, z) => {
        if (current.world.getVoxel(x, y, z) === 0) removed += 1;
      });
    }
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThanOrEqual(4_096);
    expect(removed).toBe(0);
    expect(
      current.world.getStats().occupiedVoxels - base.world.getStats().occupiedVoxels,
    ).toBeLessThanOrEqual(changed);
  }, 120_000);
});

function voxelHash(world: ReturnType<typeof generateSortie>['world']): string {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(world.chunkSize ** 3 * 16);
  for (const key of world.getChunks()) {
    let offset = 0;
    world.visitOccupiedVoxelsInChunk(key, { x: 0, y: 0, z: 0 }, world.dimensions, (x, y, z, material) => {
      buffer.writeUInt32LE(x, offset);
      buffer.writeUInt32LE(y, offset + 4);
      buffer.writeUInt32LE(z, offset + 8);
      buffer.writeUInt32LE(material, offset + 12);
      offset += 16;
    });
    hash.update(buffer.subarray(0, offset));
  }
  return hash.digest('hex');
}

function pickup(sortie: ReturnType<typeof generateSortie>, id: string) {
  const objective = sortie.mission.objectives.find((candidate) => candidate.id === id);
  if (!objective || (objective.type !== 'rescue' && objective.type !== 'retrieve'))
    throw new Error(`Missing pickup ${id}.`);
  return objective.pickupPosition;
}

function vector([x, y, z]: readonly [number, number, number]) {
  return { x, y, z };
}
