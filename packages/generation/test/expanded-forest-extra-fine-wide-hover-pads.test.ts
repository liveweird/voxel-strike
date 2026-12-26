/// <reference types="node" />

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  generateSortie,
  isExpandedForestExtraFineWideHoverPadsGenerator,
  isExpandedGenerator,
  isForestGenerator,
} from '../src/index.js';

const HISTORICAL_156 = {
  metadataSha256: '91a308fd160c042f63f43a91f520e003f730699b931707c0ed354de5c57b82ed',
  voxelSha256: '84b0da0ec7127d6e3609fe8cb349e35d605f746f24de3e8d1d14999dea123788',
  occupiedVoxels: 22_622_319,
} as const;

describe('expanded Forest/Extra Fine wide hover pads', () => {
  it('adds two bounded pads while preserving exact 1.56 authored content', () => {
    const base = generateSortie(42, AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION);
    const current = generateSortie(42, EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION);

    const { world: baseWorld, ...baseMetadata } = base;
    expect(voxelHash(baseWorld)).toBe(HISTORICAL_156.voxelSha256);
    expect(createHash('sha256').update(JSON.stringify(baseMetadata)).digest('hex')).toBe(
      HISTORICAL_156.metadataSha256,
    );
    expect(baseWorld.getStats().occupiedVoxels).toBe(HISTORICAL_156.occupiedVoxels);

    expect(current.mission.id).toBe('forest-sortie-v164-0000002a');
    expect(current.mission.source).toMatchObject({ generatorVersion: '1.64.0' });
    expect(pickup(current, 'rescue-airfield-crew')).toEqual({ x: 40.5, y: 6, z: 88.5 });
    expect(pickup(current, 'retrieve-base-intelligence')).toEqual({ x: 220.5, y: 6.25, z: 114.5 });
    expect(
      current.mission.objectives.filter(
        (objective) =>
          objective.type !== 'destroy' &&
          current.landmarks.find(({ objectiveId }) => objectiveId === objective.id)?.radius === 9.25,
      ),
    ).toHaveLength(2);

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
    for (const structure of base.structures)
      for (const cell of structure.cells)
        expect(current.world.getVoxel(cell.x, cell.y, cell.z)).toBe(
          base.world.getVoxel(cell.x, cell.y, cell.z),
        );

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
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThanOrEqual(32_768);
    expect(removed).toBe(0);
  }, 180_000);

  it('registers an exact forest extra-fine identity', () => {
    expect(
      isExpandedForestExtraFineWideHoverPadsGenerator(
        EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
      ),
    ).toBe(true);
    expect(isExpandedGenerator(EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(
      isExpandedForestExtraFineWideHoverPadsGenerator(AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION),
    ).toBe(false);
  });
});

function pickup(sortie: ReturnType<typeof generateSortie>, id: string) {
  const objective = sortie.mission.objectives.find((candidate) => candidate.id === id);
  if (!objective || (objective.type !== 'rescue' && objective.type !== 'retrieve'))
    throw new Error(`Missing pickup ${id}.`);
  return objective.pickupPosition;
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
