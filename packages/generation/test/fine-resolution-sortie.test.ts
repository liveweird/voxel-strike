import { DEFAULT_COMBAT_CONFIG } from '@voxel-strike/simulation';
import { StructureSupport, applyBlast, surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/fine-resolution-generator-goldens.json';
import { generatorSignature } from './generator-signature.test-helper.js';
import {
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  HALF_RESOLUTION_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  QUARTER_RESOLUTION_GENERATOR_VERSION,
  RIDGE_GENERATOR_VERSION,
  generateSortie,
} from '../src/index.js';

describe('fine-resolution desert generation', () => {
  it('uses half-unit voxels by default for new deployments while keeping the 1.3 physical layout', () => {
    const coarse = generateSortie(43, RIDGE_GENERATOR_VERSION);
    const fine = generateSortie(43, HALF_RESOLUTION_GENERATOR_VERSION);

    expect(LATEST_GENERATOR_VERSION).toBe(DESERT_DETAIL_FINE_GENERATOR_VERSION);
    expect(golden.provenance).toEqual({
      sourceCommit: 'b21f48006458fb83e28f0d9307459911fc45c91e',
      generatorId: 'desert-sortie-generator',
      generatorVersions: ['1.4.0', '1.5.0'],
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(fine.world.voxelSize).toBe(0.5);
    expect(physicalDimensions(fine)).toEqual(fine.mission.worldSize);
    expect(fine.mission.id).toBe('desert-sortie-v14-0000002b');
    expect(fine.mission.source).toMatchObject({ generatorVersion: '1.4.0' });
    expect(fine.mission.spawnPosition).toEqual(coarse.mission.spawnPosition);
    expect(fine.mission.extractionPosition).toEqual(coarse.mission.extractionPosition);
    expect(fine.mission.objectives).toEqual(coarse.mission.objectives);
    expect(fine.combat).toEqual(coarse.combat);
    expect(fine.landmarks).toEqual(coarse.landmarks);
    expect(() => new StructureSupport(fine.world, fine.structures)).not.toThrow();
    assertStructureOccupancy(fine);

    const naturalHeights = sampleNaturalHeights(fine);
    expect(naturalHeights.some((height) => !Number.isInteger(height))).toBe(true);
    expect(new Set(naturalHeights).size).toBeGreaterThan(2);
    expect(generatorSignature(fine, 'ridge-outpost')).toEqual(golden.signatures.half);
  });

  it('offers deterministic quarter-unit voxels as an explicit higher-density comparison', () => {
    const first = generateSortie(8, QUARTER_RESOLUTION_GENERATOR_VERSION);
    const second = generateSortie(8, QUARTER_RESOLUTION_GENERATOR_VERSION);

    expect(first.world.voxelSize).toBe(0.25);
    expect(physicalDimensions(first)).toEqual(first.mission.worldSize);
    expect(first.mission.id).toBe('desert-sortie-v15-00000008');
    expect(second.mission).toEqual(first.mission);
    expect(second.combat).toEqual(first.combat);
    expect(second.landmarks).toEqual(first.landmarks);
    expect(second.structures).toEqual(first.structures);
    expect(second.world.getStats()).toEqual(first.world.getStats());
    expect(sampleNaturalHeights(second)).toEqual(sampleNaturalHeights(first));
    expect(() => new StructureSupport(first.world, first.structures)).not.toThrow();
    assertStructureOccupancy(first);
    expect(generatorSignature(first, 'crosswind')).toEqual(golden.signatures.quarter);
  }, 60_000);

  it('keeps dense ridge terrain authoritatively destructible in physical world units', () => {
    const sortie = generateSortie(43, HALF_RESOLUTION_GENERATOR_VERSION);
    const before = sortie.world.getStats().occupiedVoxels;
    const result = applyBlast(sortie.world, {
      center: { x: 59.5, y: 11.5, z: 52.5 },
      radius: DEFAULT_COMBAT_CONFIG.rocket.blastRadius,
      strength: DEFAULT_COMBAT_CONFIG.rocket.blastStrength,
    });

    expect(result.removedCount).toBeGreaterThan(1);
    expect(sortie.world.getStats().occupiedVoxels).toBe(before - result.removedCount);
    expect(result.removedVoxels.some(({ materialId }) => materialId === 2)).toBe(true);
  });
});

type FineSortie = ReturnType<typeof generateSortie>;

function physicalDimensions(sortie: FineSortie): Readonly<{ x: number; y: number; z: number }> {
  const { dimensions, voxelSize } = sortie.world;
  return {
    x: dimensions.x * voxelSize,
    y: dimensions.y * voxelSize,
    z: dimensions.z * voxelSize,
  };
}

function sampleNaturalHeights(sortie: FineSortie): number[] {
  const samples: number[] = [];
  for (let z = 32.125; z < 44; z += 1.25) {
    for (let x = 70.125; x < 82; x += 1.25) {
      const height = surfaceHeight(sortie.world, x, z);
      if (height !== undefined) samples.push(height);
    }
  }
  return samples;
}

function assertStructureOccupancy(sortie: FineSortie): void {
  const owned = new Set<string>();
  for (const structure of sortie.structures) {
    for (const cell of structure.cells) {
      const key = `${cell.x},${cell.y},${cell.z}`;
      expect(owned.has(key), `overlapping fine structure cell ${key}`).toBe(false);
      owned.add(key);
      expect(sortie.world.getVoxel(cell.x, cell.y, cell.z)).toBeGreaterThan(0);
    }
  }
}
