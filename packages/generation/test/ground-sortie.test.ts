import type { MissionDefinition } from '@voxel-strike/contracts';
import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import golden from './fixtures/ground-generator-goldens.json';
import { canonicalHash, generatorSignature } from './generator-signature.test-helper.js';
import {
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
  type GroundEquipmentId,
} from '../src/index.js';

const GROUND_IDS = ['turret-north', 'turret-south', 'turret-watch', 'patrol-scout'] as const;
type GroundRosterEquipmentId = Exclude<
  GroundEquipmentId,
  '9k33-osa' | '9k37-buk' | 's-300ps' | 'scud-b' | 'bm-21-grad' | 'mortar-team'
>;
const EQUIPMENT_EXPECTATIONS = {
  igla: { role: 'infantry', armor: 36, radius: 0.55, footprint: 0.6, profile: 'infantry' },
  strela: { role: 'infantry', armor: 36, radius: 0.55, footprint: 0.6, profile: 'infantry' },
  'bmp-2': { role: 'armored', armor: 72, radius: 1.4, footprint: 1.6, profile: 'armored' },
  't-72': { role: 'armored', armor: 90, radius: 1.6, footprint: 1.75, profile: 'armored' },
  't-80': { role: 'armored', armor: 90, radius: 1.6, footprint: 1.75, profile: 'armored' },
  'zsu-23-4': {
    role: 'air-defense',
    armor: 60,
    radius: 1.45,
    footprint: 1.65,
    profile: 'air-defense',
  },
  '2k22-tunguska-m': {
    role: 'air-defense',
    armor: 60,
    radius: 1.45,
    footprint: 1.65,
    profile: 'air-defense',
  },
  'uaz-469': { role: 'recon', armor: 45, radius: 1, footprint: 1.25, profile: undefined },
  'btr-80': { role: 'recon', armor: 45, radius: 1.15, footprint: 1.25, profile: undefined },
} as const satisfies Readonly<
  Record<
    GroundRosterEquipmentId,
    {
      readonly role: GroundRole;
      readonly armor: number;
      readonly radius: number;
      readonly footprint: number;
      readonly profile: 'infantry' | 'armored' | 'air-defense' | undefined;
    }
  >
>;

type GroundRole = 'infantry' | 'armored' | 'air-defense' | 'recon';

const ROSTER_CORPUS = [
  {
    seed: 0,
    layout: 'crosswind',
    equipment: ['2k22-tunguska-m', 'igla', 'bmp-2', 'btr-80'],
    mobileRole: 'recon',
  },
  {
    seed: 1,
    layout: 'diagonal',
    equipment: ['zsu-23-4', 'strela', 't-80', 'btr-80'],
    mobileRole: 'recon',
  },
  {
    seed: 2,
    layout: 'ridge-outpost',
    equipment: ['btr-80', 'igla', '2k22-tunguska-m', 't-72'],
    mobileRole: 'armored',
  },
  {
    seed: 3,
    layout: 'crescent',
    equipment: ['igla', 'uaz-469', 't-72', '2k22-tunguska-m'],
    mobileRole: 'air-defense',
  },
] as const satisfies readonly {
  readonly seed: number;
  readonly layout: string;
  readonly equipment: readonly GroundEquipmentId[];
  readonly mobileRole: GroundRole;
}[];

describe('ground equipment desert generation', () => {
  it.each([
    [GROUND_FINE_GENERATOR_VERSION, AERIAL_FINE_GENERATOR_VERSION, 0.5, 'v110'],
    [GROUND_EXTRA_FINE_GENERATOR_VERSION, AERIAL_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v111'],
  ] as const)(
    're-rosters prepared slots in generator %s without changing its base world',
    (version, baseVersion, voxelSize, suffix) => {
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
      expect(base.equipment).toBeUndefined();
      expect(missionWithoutIdentity(sortie.mission)).toEqual(missionWithoutIdentity(base.mission));
      expect(sortie.mission.id).toBe(`desert-sortie-${suffix}-00000008`);
      expect(sortie.mission.source).toEqual({
        type: 'seeded',
        generatorId: 'desert-sortie-generator',
        generatorVersion: version,
      });
      expect(sortie.combat.supplies).toEqual(base.combat.supplies);
      expect(sortie.combat.threats?.find(({ aerial }) => aerial !== undefined)).toEqual(
        base.combat.threats?.find(({ aerial }) => aerial !== undefined),
      );
      expectGroundRoster(sortie);
      expect(Object.isFrozen(sortie.equipment)).toBe(true);
      expectPreparedSupport(sortie);

      const destroy = sortie.mission.objectives.find(({ type }) => type === 'destroy');
      const baseDestroy = base.mission.objectives.find(({ type }) => type === 'destroy');
      expect(destroy).toEqual(baseDestroy);
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).not.toContain('patrol-scout');
      expect(destroy?.type === 'destroy' ? destroy.targetIds : []).not.toContain('helicopter-patrol');
    },
    120_000,
  );

  it('uses only the isolated roster stream and remains deterministic at uint32 boundaries', () => {
    for (const seed of [0, 0xffff_ffff]) {
      const first = generateSortie(seed, GROUND_FINE_GENERATOR_VERSION);
      const second = generateSortie(seed, GROUND_FINE_GENERATOR_VERSION);
      expect(first.equipment).toEqual(second.equipment);
      expect(first.combat).toEqual(second.combat);
      expect(first.landmarks).toEqual(second.landmarks);
      expect(first.mission).toEqual(second.mission);
    }
  }, 20_000);
});

it('pins complete signatures for both ground-roster densities', () => {
  expect(golden.provenance).toEqual({
    baselineRelease: 'v0.22.0',
    generatorId: 'desert-sortie-generator',
    generatorVersions: ['1.10.0', '1.11.0'],
    wrappedGeneratorVersions: ['1.8.0', '1.9.0'],
    traversal: 'voxel-material-z-y-x',
    numericNormalizationDigits: 9,
    hash: 'fnv1a-uint32',
  });
  for (const [version, expectedSignatures] of [
    [GROUND_FINE_GENERATOR_VERSION, golden.signatures.half],
    [GROUND_EXTRA_FINE_GENERATOR_VERSION, golden.signatures.quarter],
  ] as const) {
    for (const [index, expected] of ROSTER_CORPUS.entries()) {
      const sortie = generateSortie(expected.seed, version);
      expect(groundSignature(sortie, expected.layout)).toEqual(expectedSignatures[index]);
      expect({
        seed: expected.seed,
        equipment: sortie.equipment,
        groundLandmarks: groundLandmarks(sortie),
      }).toEqual(golden.identities[index]);
      expect(GROUND_IDS.map((id) => sortie.equipment?.[id])).toEqual(expected.equipment);
      expect(roleFor(sortie.equipment?.['patrol-scout'])).toBe(expected.mobileRole);
      expect(layoutFromSpawn(sortie.mission.spawnPosition)).toBe(expected.layout);
      expectPreparedSupport(sortie);
    }
  }
  const observedModels = new Set(golden.identities.flatMap(({ equipment }) => Object.values(equipment)));
  expect(observedModels).toEqual(new Set(Object.keys(EQUIPMENT_EXPECTATIONS)));
  expect(new Set(ROSTER_CORPUS.map(({ mobileRole }) => mobileRole))).toEqual(
    new Set<GroundRole>(['armored', 'air-defense', 'recon']),
  );
  expect(new Set(ROSTER_CORPUS.map(({ layout }) => layout))).toEqual(
    new Set(['crosswind', 'crescent', 'diagonal', 'ridge-outpost']),
  );
}, 120_000);

function groundSignature(sortie: GeneratedSortie, layout: string): unknown {
  return {
    ...generatorSignature(sortie, layout),
    equipmentHash: canonicalHash(sortie.equipment),
    groundLandmarksHash: canonicalHash(groundLandmarks(sortie)),
  };
}

function groundLandmarks(sortie: GeneratedSortie): unknown {
  return GROUND_IDS.map((id) => sortie.landmarks.find((landmark) => landmark.id === id));
}

function expectGroundRoster(sortie: GeneratedSortie): void {
  expect(sortie.equipment).toBeDefined();
  const groundThreats = GROUND_IDS.map((id) => sortie.combat.threats?.find((threat) => threat.id === id));
  expect(groundThreats.every((threat) => threat !== undefined)).toBe(true);
  const roles = new Set<GroundRole>();
  for (const [index, id] of GROUND_IDS.entries()) {
    const equipment = sortie.equipment?.[id];
    const threat = groundThreats[index];
    if (equipment === undefined || threat === undefined)
      throw new Error(`Missing generated ground slot ${id}.`);
    if (!(equipment in EQUIPMENT_EXPECTATIONS)) throw new Error(`Unexpected ground equipment ${equipment}.`);
    const expected = EQUIPMENT_EXPECTATIONS[equipment as GroundRosterEquipmentId];
    roles.add(expected.role);
    expect(threat).toMatchObject({
      armor: expected.armor,
      radius: expected.radius,
      groundFootprintRadius: expected.footprint,
    });
    expect(threat.attackProfile).toBe(expected.profile);
    const footprint = Math.max(threat.radius, threat.groundFootprintRadius ?? 0);
    expect(threat.position.x - footprint).toBeGreaterThanOrEqual(0);
    expect(threat.position.x + footprint).toBeLessThanOrEqual(sortie.mission.worldSize.x);
    expect(threat.position.z - footprint).toBeGreaterThanOrEqual(0);
    expect(threat.position.z + footprint).toBeLessThanOrEqual(sortie.mission.worldSize.z);
    expect(sortie.landmarks.find((landmark) => landmark.id === id)).toMatchObject({
      position: threat.position,
      radius: threat.radius,
    });
    if (id === 'patrol-scout') {
      expect(expected.role).not.toBe('infantry');
      expect(threat.patrol?.speedPerTick).toBeGreaterThan(0);
      expect(threat.patrol?.speedPerTick).toBeLessThanOrEqual(0.075);
      expect(threat.position).toMatchObject(threat.patrol?.waypoints[0] ?? {});
    } else {
      expect(threat.patrol).toBeUndefined();
    }
  }
  expect(roles).toEqual(new Set<GroundRole>(['infantry', 'armored', 'air-defense', 'recon']));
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

function roleFor(equipment: GroundEquipmentId | undefined): GroundRole | undefined {
  if (equipment === undefined || !(equipment in EQUIPMENT_EXPECTATIONS)) return undefined;
  return EQUIPMENT_EXPECTATIONS[equipment as GroundRosterEquipmentId].role;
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
