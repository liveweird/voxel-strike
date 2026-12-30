/// <reference types="node" />

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isCheckpointInfrastructureGenerator,
  isExpandedGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
} from '../src/index.js';

// Captured before extracting the Large road-network builder in v0.47 and the
// completed checkpoint and hover-pad builders in v0.49 and v0.50. The digests cover every occupied voxel
// coordinate/material and the complete generated metadata.
const BASE_VOXEL_SHA256 = '3f93fd2c5116b9d44487dc4d7f6c3f746b08bdded8a1a19948d12f13797a9d0b';
const HISTORICAL = [
  {
    version: LARGE_DESERT_FINE_GENERATOR_VERSION,
    metadataSha256: 'd3005c2d547f8a27200e8a9273bd18c28a863d46c5ddf019527b369441cf904f',
    voxelSha256: BASE_VOXEL_SHA256,
    occupiedVoxels: 11_452_412,
  },
  {
    version: LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
    metadataSha256: 'abc715137e9606ffb21bba8146c5ee6ac0f9f15cfae16dc82e0feabc7aa8564c',
    voxelSha256: BASE_VOXEL_SHA256,
    occupiedVoxels: 11_452_412,
  },
  {
    version: CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
    metadataSha256: '29c05be6fd4be3abb2f58c669a16a9a820cc278f75e8466073e5c233c732a4b5',
    voxelSha256: 'fdd2c9e85d049c13b2b5b33fd7ea623a1eefa7586497d4accb94128af1edc189',
    occupiedVoxels: 11_452_715,
  },
  {
    version: WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
    metadataSha256: 'aeb0bee871f6bd274d0746811379ba684fd07dd9022fbe3db8e291838e99ea5e',
    voxelSha256: '8a978196a0b7cde0790048156dc6ddd93ba4179324c30fc9aa92e77623cf3e46',
    occupiedVoxels: 11_453_705,
  },
] as const;

describe('published Large generator compatibility', () => {
  it.each(HISTORICAL)(
    'preserves all authoritative data for $version seed 42',
    ({ version, metadataSha256, voxelSha256, occupiedVoxels }) => {
      const { world, ...metadata } = generateSortie(42, version);
      const keys = world.getChunks();
      expect(keys.some((key) => world.getChunkPage(key)?.encoding === 'heightfield')).toBe(true);
      const hash = createHash('sha256');
      const buffer = Buffer.allocUnsafe(world.chunkSize ** 3 * 16);
      for (const key of keys) {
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
      expect(hash.digest('hex')).toBe(voxelSha256);
      expect(createHash('sha256').update(JSON.stringify(metadata)).digest('hex')).toBe(metadataSha256);
      expect(world.getStats().occupiedVoxels).toBe(occupiedVoxels);
    },
    120_000,
  );
});

describe('versioned checkpoint infrastructure generation', () => {
  it('adds only independently owned checkpoint cells above the exact Large operations world', () => {
    const base = generateSortie(42, LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION);
    const current = generateSortie(42, CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION);
    expect(isCheckpointInfrastructureGenerator(CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION)).toBe(
      true,
    );
    expect(isExpandedGenerator(CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isLargeOperationsGenerator(CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isLargeBattlefieldGenerator(CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(current.mission.source).toMatchObject({ generatorVersion: '1.58.0' });
    expect(current.mission.id).toBe('desert-sortie-v158-0000002a');
    expect(current.mission.objectives).toEqual(base.mission.objectives);
    expect(current.combat).toEqual(base.combat);
    expect(current.equipment).toEqual(base.equipment);
    expect(current.landmarks).toEqual(base.landmarks);
    expect(current.waterBodies).toEqual(base.waterBodies);
    expect(current.installations).toEqual(base.installations);
    expect(current.structures.slice(0, base.structures.length)).toEqual(base.structures);
    const additions = current.structures.slice(base.structures.length);
    expect(additions.map(({ id }) => id).sort()).toEqual([
      'large-checkpoint-north-barrier-1',
      'large-checkpoint-north-barrier-2',
      'large-checkpoint-north-guard-hut',
    ]);
    const cells = additions.flatMap(({ cells: owned }) => owned);
    expect(cells.length).toBeLessThanOrEqual(2048);
    expect(new Set(cells.map(({ x, y, z }) => `${x},${y},${z}`)).size).toBe(cells.length);
    for (const { x, y, z } of cells) {
      expect(base.world.getVoxel(x, y, z)).toBe(0);
      expect(current.world.getVoxel(x, y, z)).not.toBe(0);
    }
    let changed = 0;
    for (const key of base.world.getChunks()) {
      base.world.visitOccupiedVoxelsInChunk(
        key,
        { x: 0, y: 0, z: 0 },
        base.world.dimensions,
        (x, y, z, material) => {
          if (current.world.getVoxel(x, y, z) !== material) changed += 1;
        },
      );
    }
    expect(changed).toBe(0);
    expect(current.world.getStats().occupiedVoxels - base.world.getStats().occupiedVoxels).toBe(cells.length);
  }, 180_000);
});

describe('versioned strategic battery generation', () => {
  it('adds only independently owned battery cells and metadata above the exact hover-pad world', () => {
    const base = generateSortie(42, WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION);
    const current = generateSortie(42, STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION);

    expect(current.mission.source).toMatchObject({ generatorVersion: '1.60.0' });
    expect(current.mission.id).toBe('desert-sortie-v160-0000002a');
    expect(current.mission).toMatchObject({
      formatVersion: base.mission.formatVersion,
      seed: base.mission.seed,
      biome: base.mission.biome,
      worldSize: base.mission.worldSize,
      spawnPosition: base.mission.spawnPosition,
      extractionPosition: base.mission.extractionPosition,
    });
    expect(current.mission.objectives.slice(0, base.mission.objectives.length)).toEqual(
      base.mission.objectives,
    );
    expect(current.mission.objectives.slice(base.mission.objectives.length)).toEqual([
      {
        id: 'neutralize-missile-site',
        type: 'destroy',
        label: 'Neutralize missile site',
        targetIds: ['large-missile-site-sam', 'large-missile-site-launcher'],
        requiredCount: 2,
      },
    ]);

    const baseThreats = base.combat.threats ?? [];
    const currentThreats = current.combat.threats ?? [];
    expect(currentThreats.slice(0, baseThreats.length)).toEqual(baseThreats);
    expect(currentThreats.slice(baseThreats.length).map(({ id }) => id)).toEqual([
      'large-missile-site-sam',
      'large-missile-site-launcher',
    ]);
    expect(current.combat.flightSpawn).toEqual(base.combat.flightSpawn);
    expect(current.combat.resources).toEqual(base.combat.resources);
    expect(current.combat.resourceCapacities).toEqual(base.combat.resourceCapacities);
    expect(current.combat.roadRoutes).toEqual(base.combat.roadRoutes);
    expect(current.combat.supplies).toEqual(base.combat.supplies);
    expect(current.combat.explosives).toEqual(base.combat.explosives);
    expect(current.combat.airfieldResponse).toEqual(base.combat.airfieldResponse);
    expect(current.combat.cargoDrops).toEqual(base.combat.cargoDrops);

    for (const [id, equipment] of Object.entries(base.equipment ?? {})) {
      expect(current.equipment?.[id]).toBe(equipment);
    }
    expect(current.equipment).toMatchObject({
      'large-missile-site-sam': 's-300ps',
      'large-missile-site-launcher': 'scud-b',
    });
    expect(Object.keys(current.equipment ?? {}).sort()).toEqual(
      [...Object.keys(base.equipment ?? {}), 'large-missile-site-sam', 'large-missile-site-launcher'].sort(),
    );
    expect(current.structures.slice(0, base.structures.length)).toEqual(base.structures);
    expect(current.installations?.slice(0, base.installations?.length ?? 0)).toEqual(base.installations);
    expect(current.landmarks.slice(0, base.landmarks.length)).toEqual(base.landmarks);
    expect(current.waterBodies).toEqual(base.waterBodies);
    expect(current.materials).toEqual(base.materials);

    const additions = current.structures.slice(base.structures.length);
    expect(additions.map(({ id }) => id).sort()).toEqual([
      'large-missile-site-barrier-1',
      'large-missile-site-barrier-2',
      'large-missile-site-radar',
    ]);
    expect(current.installations?.slice(base.installations?.length ?? 0)).toEqual([
      expect.objectContaining({
        id: 'large-missile-site',
        kind: 'base',
        label: 'MISSILE SITE',
        targetId: 'large-missile-site-radar',
      }),
    ]);
    expect(current.landmarks.slice(base.landmarks.length).map(({ id }) => id)).toEqual([
      'large-missile-site-radar',
      'large-missile-site-sam',
      'large-missile-site-launcher',
    ]);

    const cells = additions.flatMap(({ cells: owned }) => owned);
    expect(cells).toHaveLength(318);
    expect(new Set(cells.map(({ x, y, z }) => `${x},${y},${z}`)).size).toBe(cells.length);
    for (const { x, y, z } of cells) {
      expect(base.world.getVoxel(x, y, z)).toBe(0);
      expect(current.world.getVoxel(x, y, z)).not.toBe(0);
    }
    let changed = 0;
    for (const key of base.world.getChunks()) {
      base.world.visitOccupiedVoxelsInChunk(
        key,
        { x: 0, y: 0, z: 0 },
        base.world.dimensions,
        (x, y, z, material) => {
          if (current.world.getVoxel(x, y, z) !== material) changed += 1;
        },
      );
    }
    expect(changed).toBe(0);
    expect(current.world.getStats().occupiedVoxels - base.world.getStats().occupiedVoxels).toBe(cells.length);
  }, 180_000);
});
