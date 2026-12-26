/// <reference types="node" />

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedDesertExtraFineWideHoverPadsGenerator,
  isExpandedGenerator,
  isExpandedWideHoverPadsGenerator,
} from '../src/index.js';

const REFERENCE_CASES = [
  [0, [226.5, 4.25, 212.5], [86.5, 7.25, 204.5]],
  [5, [210.5, 6.75, 198.5], [244.5, 5.75, 12.5]],
  [8, [236.5, 4, 200.5], [192.5, 8, 86.5]],
  [11, [70.5, 4.75, 66.5], [194.5, 6.25, 40.5]],
  [42, [40.5, 6, 88.5], [232.5, 5.75, 114.5]],
  [43, [212.5, 7, 112.5], [64.5, 5, 200.5]],
  [67, [228.5, 4.5, 212.5], [18.5, 6.5, 134.5]],
  [0xffff_ffff, [106.5, 4.25, 214.5], [248.5, 5, 20.5]],
] as const;
const HISTORICAL_154 = {
  metadataSha256: '7455ffd27d049b83d280accc893af3564abedf84558a5e2b390299f80d93e5b2',
  voxelSha256: '8d5236c4f2e84417d045066630bf302c3491adfc07f09285d2f2aebe1e115b6f',
  occupiedVoxels: 22_521_148,
} as const;

describe('expanded Desert/Extra Fine wide hover pads', () => {
  it('preserves the exact published 1.54 seed 42 baseline', () => {
    const { world, ...metadata } = generateSortie(42, AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION);
    expect(voxelHash(world)).toBe(HISTORICAL_154.voxelSha256);
    expect(createHash('sha256').update(JSON.stringify(metadata)).digest('hex')).toBe(
      HISTORICAL_154.metadataSha256,
    );
    expect(world.getStats().occupiedVoxels).toBe(HISTORICAL_154.occupiedVoxels);
  }, 120_000);

  it.each(REFERENCE_CASES)(
    'pins both actual extra-fine pads for seed %i',
    (seed, rescue, retrieve) => {
      const sortie = generateSortie(seed, EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION);
      const accepted = sortie.mission.objectives.filter(
        (objective) =>
          objective.type !== 'destroy' &&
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

  it('registers an exact extra-fine identity without widening the Fine predicate', () => {
    expect(
      isExpandedDesertExtraFineWideHoverPadsGenerator(
        EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
      ),
    ).toBe(true);
    expect(isExpandedGenerator(EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(
      isExpandedWideHoverPadsGenerator(EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION),
    ).toBe(false);
    expect(
      isExpandedDesertExtraFineWideHoverPadsGenerator(AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION),
    ).toBe(false);
  });

  it('changes only the scaled bounded pad terrain, pickups and derived cargo exclusions', () => {
    const base = generateSortie(42, AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION);
    const current = generateSortie(42, EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION);
    expect(current.mission.id).toBe('desert-sortie-v163-0000002a');
    expect(current.mission.source).toMatchObject({ generatorVersion: '1.63.0' });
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
      if (objective.type === 'destroy') expect(objective).toEqual(historical);
      else if (objective.type === 'rescue' || objective.type === 'retrieve') {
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
    expect(changed).toBe(3_410);
    expect(changed).toBeLessThanOrEqual(32_768);
    expect(removed).toBe(0);
    expect(current.world.getStats().occupiedVoxels - base.world.getStats().occupiedVoxels).toBe(2_922);
  }, 120_000);
});

function pickup(sortie: ReturnType<typeof generateSortie>, id: string) {
  const objective = sortie.mission.objectives.find((candidate) => candidate.id === id);
  if (!objective || (objective.type !== 'rescue' && objective.type !== 'retrieve'))
    throw new Error(`Missing pickup ${id}.`);
  return objective.pickupPosition;
}

function vector(values: readonly [number, number, number]) {
  return { x: values[0], y: values[1], z: values[2] };
}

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
