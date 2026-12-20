import type { MissionDefinition, VoxelCoordinate } from '@voxel-strike/contracts';
import { StructureSupport } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { generatorSignature } from './generator-signature.test-helper.js';
import {
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

describe('military camp generator identities', () => {
  it.each([
    [CAMP_FINE_GENERATOR_VERSION, HOSTILE_FINE_GENERATOR_VERSION, 0.5, 'v118'],
    [CAMP_EXTRA_FINE_GENERATOR_VERSION, HOSTILE_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v119'],
  ] as const)(
    'rebuilds the complete hostile sortie under generator %s',
    (version, baseVersion, voxelSize, suffix) => {
      const base = generateSortie(67, baseVersion);
      const first = generateSortie(67, version);
      const second = generateSortie(67, version);

      expect(first.world.voxelSize).toBe(voxelSize);
      expect(first.mission.id).toBe(`desert-sortie-${suffix}-00000043`);
      expect(first.mission.source).toEqual({
        type: 'seeded',
        generatorId: 'desert-sortie-generator',
        generatorVersion: version,
      });
      expect(missionWithoutIdentity(first.mission)).toEqual(missionWithoutIdentity(base.mission));
      expect(first.combat).toEqual(base.combat);
      expect(first.landmarks).toEqual(base.landmarks);
      expect(first.equipment).toEqual(base.equipment);
      expect(first.materials).toEqual(base.materials);
      expect(first.structures).not.toEqual(base.structures);
      expect(first.structures).toHaveLength(base.structures.length + 3);
      expect(() => new StructureSupport(first.world, first.structures)).not.toThrow();
      const firstSignature = generatorSignature(first, 'crosswind');
      const secondSignature = generatorSignature(second, 'crosswind');
      const baseSignature = generatorSignature(base, 'crosswind');
      expect(firstSignature).toEqual(secondSignature);
      expect(firstSignature.worldHash).not.toBe(baseSignature.worldHash);
      expectProtectedClearances(first);
      expectOwnedSolidVoxels(first);
    },
    120_000,
  );
});

function missionWithoutIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission };
  delete result.id;
  delete result.source;
  return result;
}

function expectProtectedClearances(sortie: GeneratedSortie): void {
  const protectedLandmarks = sortie.landmarks.filter(({ kind }) => kind !== 'structure');
  for (const structure of sortie.structures) {
    for (const coordinate of structure.cells) {
      const center = worldCenter(coordinate, sortie.world.voxelSize);
      for (const landmark of protectedLandmarks) {
        expect(
          Math.hypot(center.x - landmark.position.x, center.z - landmark.position.z),
          `${structure.id} intrudes into protected landmark ${landmark.id}`,
        ).toBeGreaterThan(landmark.radius);
      }
    }
  }
  for (const threat of sortie.combat.threats ?? []) {
    if (threat.patrol === undefined) continue;
    const clearance = threat.groundFootprintRadius ?? threat.radius;
    for (const waypoint of threat.patrol.waypoints) {
      for (const structure of sortie.structures) {
        for (const coordinate of structure.cells) {
          const center = worldCenter(coordinate, sortie.world.voxelSize);
          expect(
            Math.hypot(center.x - waypoint.x, center.z - waypoint.z),
            `${structure.id} intrudes into patrol clearance`,
          ).toBeGreaterThan(clearance);
        }
      }
    }
  }
}

function expectOwnedSolidVoxels(sortie: GeneratedSortie): void {
  const owner = new Map<string, string>();
  for (const structure of sortie.structures) {
    for (const coordinate of structure.cells) {
      const coordinateKey = key(coordinate);
      expect(owner.get(coordinateKey), `overlap at ${coordinateKey}`).toBeUndefined();
      owner.set(coordinateKey, structure.id);
      expect(
        sortie.world.isSolidMaterial(sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z)),
        `${structure.id} owns an empty voxel at ${coordinateKey}`,
      ).toBe(true);
    }
  }
}

function worldCenter(coordinate: Readonly<VoxelCoordinate>, voxelSize: number): { x: number; z: number } {
  return { x: (coordinate.x + 0.5) * voxelSize, z: (coordinate.z + 0.5) * voxelSize };
}

function key({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}
