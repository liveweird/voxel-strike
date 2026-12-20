import type { MissionDefinition } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { generatorSignature } from './generator-signature.test-helper.js';
import {
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  DETAIL_QUARTER_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';

describe('aerial desert generation', () => {
  it.each([
    [AERIAL_FINE_GENERATOR_VERSION, DETAIL_HALF_GENERATOR_VERSION, 0.5, 'v18'],
    [AERIAL_EXTRA_FINE_GENERATOR_VERSION, DETAIL_QUARTER_GENERATOR_VERSION, 0.25, 'v19'],
  ] as const)(
    'adds one optional bounded helicopter to generator %s without changing its base world',
    (version, baseVersion, voxelSize, missionSuffix) => {
      const base = generateSortie(8, baseVersion);
      const sortie = generateSortie(8, version);
      const baseSignature = generatorSignature(base, 'crosswind');
      const signature = generatorSignature(sortie, 'crosswind');

      expect(sortie.world.voxelSize).toBe(voxelSize);
      expect(signature).toMatchObject({
        occupiedVoxels: baseSignature.occupiedVoxels,
        worldHash: baseSignature.worldHash,
        structuresHash: baseSignature.structuresHash,
        structureCount: baseSignature.structureCount,
        structureCellCount: baseSignature.structureCellCount,
      });
      expect(sortie.structures).toEqual(base.structures);
      expect(sortie.materials).toEqual(base.materials);
      expect(missionWithoutIdentity(sortie.mission)).toEqual(missionWithoutIdentity(base.mission));
      expect(sortie.mission.id).toBe(`desert-sortie-${missionSuffix}-00000008`);
      expect(sortie.mission.source).toEqual({
        type: 'seeded',
        generatorId: 'desert-sortie-generator',
        generatorVersion: version,
      });

      const helicopter = sortie.combat.threats?.find(({ aerial }) => aerial !== undefined);
      expect(helicopter).toMatchObject({
        id: 'helicopter-patrol',
        radius: 2.25,
        armor: 90,
        aerial: { kind: 'helicopter-patrol' },
      });
      if (helicopter?.aerial === undefined) throw new Error('Expected generated helicopter patrol.');
      expect(helicopter.position).toMatchObject(helicopter.aerial.waypoints[0]!);
      expect(helicopter.aerial.waypoints).toEqual([
        { x: 3, z: 3 },
        { x: 125, z: 3 },
        { x: 125, z: 125 },
        { x: 3, z: 125 },
      ]);
      for (const waypoint of helicopter.aerial.waypoints) {
        expect(waypoint.x).toBeGreaterThanOrEqual(3);
        expect(waypoint.x).toBeLessThanOrEqual(sortie.mission.worldSize.x - 3);
        expect(waypoint.z).toBeGreaterThanOrEqual(3);
        expect(waypoint.z).toBeLessThanOrEqual(sortie.mission.worldSize.z - 3);
      }
      for (const landmark of sortie.landmarks.filter(({ kind }) => kind === 'structure')) {
        const routeClearance = Math.min(
          landmark.position.x - 3,
          125 - landmark.position.x,
          landmark.position.z - 3,
          125 - landmark.position.z,
        );
        expect(routeClearance, landmark.id).toBeGreaterThan(landmark.radius + helicopter.radius);
      }

      expectGroundCombatUnchanged(sortie, base);
      expect(sortie.landmarks.filter(({ id }) => id !== helicopter.id)).toEqual(base.landmarks);
      expect(sortie.landmarks.find(({ id }) => id === helicopter.id)).toEqual({
        id: helicopter.id,
        kind: 'threat',
        position: helicopter.position,
        radius: helicopter.radius,
      });
      const destroy = sortie.mission.objectives.find(({ type }) => type === 'destroy');
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).not.toContain(helicopter.id);
    },
    120_000,
  );

  it('keeps aerial placement deterministic without sharing a published generator identity', () => {
    const first = generateSortie(0xffff_ffff, AERIAL_FINE_GENERATOR_VERSION);
    const second = generateSortie(0xffff_ffff, AERIAL_FINE_GENERATOR_VERSION);
    expect(first.mission).toEqual(second.mission);
    expect(first.combat).toEqual(second.combat);
    expect(first.landmarks).toEqual(second.landmarks);
    expect(first.mission.source).not.toEqual(
      generateSortie(0xffff_ffff, DETAIL_HALF_GENERATOR_VERSION).mission.source,
    );
  });
});

function missionWithoutIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission };
  delete result.id;
  delete result.source;
  return result;
}

function expectGroundCombatUnchanged(sortie: GeneratedSortie, base: GeneratedSortie): void {
  const { threats: sortieThreats, ...sortieCombat } = sortie.combat;
  const { threats: baseThreats, ...baseCombat } = base.combat;
  expect(sortieCombat).toEqual(baseCombat);
  expect(sortieThreats?.filter(({ aerial }) => aerial === undefined)).toEqual(baseThreats);
}
