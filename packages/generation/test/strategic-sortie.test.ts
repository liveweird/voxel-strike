import type { MissionDefinition } from '@voxel-strike/contracts';
import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/strategic-generator-goldens.json';
import { canonicalHash, generatorSignature } from './generator-signature.test-helper.js';
import {
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
  type GroundEquipmentId,
} from '../src/index.js';

const GROUND_IDS = ['turret-north', 'turret-south', 'turret-watch', 'patrol-scout'] as const;
const STRATEGIC_DEFENSE = new Set<GroundEquipmentId>(['9k33-osa', '9k37-buk', 's-300ps']);
const STRATEGIC_LAUNCHERS = new Set<GroundEquipmentId>(['scud-b', 'bm-21-grad']);
const INFANTRY = new Set<GroundEquipmentId>(['igla', 'strela']);
const ROAD = new Set<GroundEquipmentId>(['uaz-469', 'btr-80', 'bmp-2', 't-72', 't-80']);

const FAMILY_CORPUS = [
  { seed: 8, layout: 'crosswind', family: 'ground' },
  { seed: 4, layout: 'crescent', family: 'ground' },
  { seed: 5, layout: 'diagonal', family: 'ground' },
  { seed: 2, layout: 'ridge-outpost', family: 'ground' },
  { seed: 67, layout: 'crosswind', family: 'strategic' },
  { seed: 10, layout: 'crescent', family: 'strategic' },
  { seed: 16, layout: 'diagonal', family: 'strategic' },
  { seed: 23, layout: 'ridge-outpost', family: 'strategic' },
] as const;

describe('strategic encounter generation', () => {
  it.each([
    [STRATEGIC_FINE_GENERATOR_VERSION, GROUND_FINE_GENERATOR_VERSION, 0.5, 'v112'],
    [STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, GROUND_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v113'],
  ] as const)(
    'wraps generator %s without changing its authoritative world or actor budget',
    (version, baseVersion, voxelSize, suffix) => {
      const base = generateSortie(67, baseVersion);
      const sortie = generateSortie(67, version);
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
      expect(sortie.combat.supplies).toEqual(base.combat.supplies);
      expect(sortie.combat.flightSpawn).toEqual(base.combat.flightSpawn);
      expect(sortie.combat.threats).toHaveLength(5);
      expect(sortie.mission.id).toBe(`desert-sortie-${suffix}-00000043`);
      expect(sortie.mission.source).toEqual({
        type: 'seeded',
        generatorId: 'desert-sortie-generator',
        generatorVersion: version,
      });
      expectStrategicFamily(sortie);
      expectPreparedSupport(sortie);
    },
    120_000,
  );

  it.each([
    [STRATEGIC_FINE_GENERATOR_VERSION, GROUND_FINE_GENERATOR_VERSION],
    [STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, GROUND_EXTRA_FINE_GENERATOR_VERSION],
  ] as const)(
    'preserves the complete ground family under generator %s',
    (version, baseVersion) => {
      const base = generateSortie(8, baseVersion);
      const sortie = generateSortie(8, version);
      expect(missionWithoutIdentity(sortie.mission)).toEqual(missionWithoutIdentity(base.mission));
      expect(sortie.combat).toEqual(base.combat);
      expect(sortie.landmarks).toEqual(base.landmarks);
      expect(sortie.equipment).toEqual(base.equipment);
      const baseSignature = generatorSignature(base, layoutFromSpawn(base.mission.spawnPosition));
      expect(generatorSignature(sortie, layoutFromSpawn(sortie.mission.spawnPosition))).toMatchObject({
        occupiedVoxels: baseSignature.occupiedVoxels,
        worldHash: baseSignature.worldHash,
        structuresHash: baseSignature.structuresHash,
      });
    },
    120_000,
  );
});

it('pins both families across every layout and density', () => {
  expect(golden.provenance).toEqual({
    baselineRelease: 'v0.23.0',
    generatorId: 'desert-sortie-generator',
    generatorVersions: ['1.12.0', '1.13.0'],
    wrappedGeneratorVersions: ['1.10.0', '1.11.0'],
    traversal: 'voxel-material-z-y-x',
    numericNormalizationDigits: 9,
    hash: 'fnv1a-uint32',
  });
  const strategicIdentities: unknown[] = [];
  for (const [version, expectedSignatures] of [
    [STRATEGIC_FINE_GENERATOR_VERSION, golden.signatures.half],
    [STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, golden.signatures.quarter],
  ] as const) {
    for (const [index, { seed, layout, family }] of FAMILY_CORPUS.entries()) {
      const sortie = generateSortie(seed, version);
      const groundLandmarks = GROUND_IDS.map((id) => sortie.landmarks.find((landmark) => landmark.id === id));
      expect({
        ...generatorSignature(sortie, layout),
        family,
        equipmentHash: canonicalHash(sortie.equipment),
        groundLandmarksHash: canonicalHash(groundLandmarks),
      }).toEqual(expectedSignatures[index]);
      expect(hasStrategicEquipment(sortie) ? 'strategic' : 'ground').toBe(family);
      expectPreparedSupport(sortie);
      if (version === STRATEGIC_FINE_GENERATOR_VERSION && family === 'strategic') {
        strategicIdentities.push({ seed, equipment: sortie.equipment, groundLandmarks });
      }
    }
  }
  expect(strategicIdentities).toEqual(golden.strategicIdentities);
  expect(new Set(FAMILY_CORPUS.map(({ family }) => family))).toEqual(new Set(['ground', 'strategic']));
  expect(new Set(FAMILY_CORPUS.map(({ layout }) => layout))).toEqual(
    new Set(['crosswind', 'crescent', 'diagonal', 'ridge-outpost']),
  );
  expect(
    new Set(
      golden.strategicIdentities.flatMap(({ equipment }) =>
        Object.values(equipment).filter(
          (item) =>
            STRATEGIC_DEFENSE.has(item as GroundEquipmentId) ||
            STRATEGIC_LAUNCHERS.has(item as GroundEquipmentId),
        ),
      ),
    ),
  ).toEqual(new Set(['9k33-osa', '9k37-buk', 's-300ps', 'scud-b', 'bm-21-grad']));
}, 180_000);

function expectStrategicFamily(sortie: GeneratedSortie): void {
  const fixedEquipment = GROUND_IDS.slice(0, 3).map((id) => sortie.equipment?.[id]);
  expect(
    fixedEquipment.filter((equipment) => equipment !== undefined && INFANTRY.has(equipment)),
  ).toHaveLength(1);
  expect(
    fixedEquipment.filter((equipment) => equipment !== undefined && STRATEGIC_DEFENSE.has(equipment)),
  ).toHaveLength(1);
  expect(
    fixedEquipment.filter((equipment) => equipment !== undefined && STRATEGIC_LAUNCHERS.has(equipment)),
  ).toHaveLength(1);
  expect(ROAD.has(sortie.equipment?.['patrol-scout'] as GroundEquipmentId)).toBe(true);

  const required = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (required?.type !== 'destroy') throw new Error('Expected generated destroy objective.');
  const defenseId = GROUND_IDS.find((id) =>
    STRATEGIC_DEFENSE.has(sortie.equipment?.[id] as GroundEquipmentId),
  );
  const launcherId = GROUND_IDS.find((id) =>
    STRATEGIC_LAUNCHERS.has(sortie.equipment?.[id] as GroundEquipmentId),
  );
  expect(new Set(required.targetIds)).toEqual(new Set([defenseId, launcherId]));
  expect(required.requiredCount).toBe(2);

  for (const id of GROUND_IDS) {
    const equipment = sortie.equipment?.[id];
    const threat = sortie.combat.threats?.find((candidate) => candidate.id === id);
    if (equipment === undefined || threat === undefined) throw new Error(`Missing strategic actor ${id}.`);
    if (STRATEGIC_DEFENSE.has(equipment)) expect(threat.attackProfile).toBe('strategic-defense');
    if (STRATEGIC_LAUNCHERS.has(equipment)) expect(threat.attackProfile).toBe('passive');
    if (INFANTRY.has(equipment)) expect(threat.attackProfile).toBe('infantry');
    if (id === 'patrol-scout') {
      expect(threat.attackProfile).not.toBe('air-defense');
      expect(threat.patrol).toBeDefined();
    } else {
      expect(threat.patrol).toBeUndefined();
    }
    expect(sortie.landmarks.find((landmark) => landmark.id === id)).toMatchObject({
      position: threat.position,
      radius: threat.radius,
    });
  }
}

function expectPreparedSupport(sortie: GeneratedSortie): void {
  for (const id of GROUND_IDS) {
    const threat = sortie.combat.threats?.find((candidate) => candidate.id === id);
    if (threat?.groundFootprintRadius === undefined) throw new Error(`Missing ground footprint for ${id}.`);
    const supportHeight = threat.position.y - threat.radius;
    expectFootprintSupport(sortie, threat.position, threat.groundFootprintRadius, supportHeight);
    if (threat.patrol) {
      for (let index = 0; index < threat.patrol.waypoints.length; index += 1) {
        const start = threat.patrol.waypoints[index]!;
        const end = threat.patrol.waypoints[(index + 1) % threat.patrol.waypoints.length]!;
        const distance = Math.hypot(end.x - start.x, end.z - start.z);
        const steps = Math.ceil(distance / sortie.world.voxelSize);
        for (let step = 0; step <= steps; step += 1) {
          const ratio = step / steps;
          expectFootprintSupport(
            sortie,
            { x: start.x + (end.x - start.x) * ratio, z: start.z + (end.z - start.z) * ratio },
            threat.groundFootprintRadius,
            supportHeight,
          );
        }
      }
    }
  }
}

function expectFootprintSupport(
  sortie: GeneratedSortie,
  point: Readonly<{ x: number; z: number }>,
  radius: number,
  expectedHeight: number,
): void {
  const cellSize = sortie.world.voxelSize;
  for (let z = Math.floor((point.z - radius) / cellSize); z < Math.ceil((point.z + radius) / cellSize); z++) {
    for (
      let x = Math.floor((point.x - radius) / cellSize);
      x < Math.ceil((point.x + radius) / cellSize);
      x++
    ) {
      const actualHeight = surfaceHeight(sortie.world, (x + 0.5) * cellSize, (z + 0.5) * cellSize);
      if (actualHeight === undefined || Math.abs(actualHeight - expectedHeight) > 1e-9) {
        throw new Error(
          `Ground support mismatch at ${point.x},${point.z} radius ${radius}: cell ${x},${z} ` +
            `has height ${String(actualHeight)}, expected ${expectedHeight}.`,
        );
      }
    }
  }
}

function hasStrategicEquipment(sortie: GeneratedSortie): boolean {
  return Object.values(sortie.equipment ?? {}).some(
    (equipment) => STRATEGIC_DEFENSE.has(equipment) || STRATEGIC_LAUNCHERS.has(equipment),
  );
}

function missionWithoutIdentity(mission: MissionDefinition): unknown {
  const result: Partial<MissionDefinition> = { ...mission };
  delete result.id;
  delete result.source;
  return result;
}

function layoutFromSpawn(position: Readonly<{ x: number; z: number }>) {
  if (position.x > 90 && position.z > 80) return 'ridge-outpost';
  if (position.x > 90) return 'diagonal';
  return position.z > 80 ? 'crescent' : 'crosswind';
}
