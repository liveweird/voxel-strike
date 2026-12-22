import { surfaceHeight } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  addLargeBattlefieldEncounters,
  generateSortie,
  isExpandedGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  isSortieGeneratorVersion,
} from '../src/index.js';

const CHECKPOINT_PREFIX = 'large-checkpoint-';

describe('Large operations generator', () => {
  it('registers an exact opt-in identity without widening the 1.48 predicate', () => {
    expect(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION).toBe('1.57.0');
    expect(isSortieGeneratorVersion(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isExpandedGenerator(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isLargeOperationsGenerator(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isLargeOperationsGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isLargeBattlefieldGenerator(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isLargeBattlefieldGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(true);
  });

  it('wraps the exact Large world with a safe atomic garrison, cargo and airfield response', () => {
    const seed = 4;
    const base = generateSortie(seed, LARGE_DESERT_FINE_GENERATOR_VERSION);
    const sortie = generateSortie(seed, LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION);

    expect(sortie.mission.id).toBe('desert-sortie-v157-00000004');
    expect(sortie.mission.source).toMatchObject({ generatorVersion: '1.57.0' });
    expect(sortie.mission.worldSize).toEqual(base.mission.worldSize);
    expect(sortie.mission.objectives).toEqual(base.mission.objectives);
    expect(sortie.combat.resources).toEqual(base.combat.resources);
    expect(sortie.combat.resourceCapacities).toEqual(base.combat.resourceCapacities);
    expect(sortie.structures).toEqual(base.structures);
    expect(sortie.installations).toEqual(base.installations);
    expect(sortie.waterBodies).toEqual(base.waterBodies);
    expect(sortie.world.getStats()).toEqual(base.world.getStats());
    expect(sortie.combat.cargoDrops).toHaveLength(1);
    expect(sortie.combat.airfieldResponse).toBeDefined();

    const checkpoints = (sortie.combat.threats ?? []).filter(({ id }) => id.startsWith(CHECKPOINT_PREFIX));
    expect(checkpoints.map(({ id }) => id)).toEqual([
      'large-checkpoint-south-truck',
      'large-checkpoint-south-manpad',
    ]);
    expect(sortie.equipment).toMatchObject({
      'large-checkpoint-south-truck': 'uaz-469',
    });
    expect(
      checkpoints.every(({ position, groundFootprintRadius, radius }) => {
        const footprint = groundFootprintRadius ?? radius;
        return position.z - footprint >= 256;
      }),
    ).toBe(true);
    for (const threat of checkpoints) {
      expect(surfaceHeight(sortie.world, threat.position.x, threat.position.z)).toBe(
        threat.position.y - threat.radius,
      );
      expect(
        sortie.landmarks.some(
          ({ id, kind, position }) => id === threat.id && kind === 'threat' && position === threat.position,
        ),
      ).toBe(true);
    }
    expect(checkpoints.filter(({ id }) => id.endsWith('-truck'))).toMatchObject([truckExpectation()]);
    expect(checkpoints.filter(({ id }) => id.endsWith('-manpad'))).toMatchObject([manpadExpectation()]);

    const ordinaryBase = (base.combat.threats ?? []).filter(({ id }) => id !== 'helicopter-patrol');
    const ordinaryWrapped = (sortie.combat.threats ?? []).filter(
      ({ id }) => id !== 'helicopter-patrol' && !id.startsWith(CHECKPOINT_PREFIX),
    );
    expect(ordinaryWrapped).toEqual(ordinaryBase);
  }, 180_000);

  it('rejects square-corner support that the former circular authoring scan skipped', () => {
    const base = generateSortie(4, LARGE_DESERT_FINE_GENERATOR_VERSION);
    const planned = addLargeBattlefieldEncounters(base);
    const truck = planned.combat.threats?.find(
      ({ id }) => id.startsWith(CHECKPOINT_PREFIX) && id.endsWith('-truck'),
    );
    const sector = truck?.id.includes('-north-') ? 'north' : 'south';
    const manpad = planned.combat.threats?.find(({ id }) => id === `large-checkpoint-${sector}-manpad`);
    expect(truck).toBeDefined();
    expect(manpad).toBeDefined();
    const accessRoad = Array.from({ length: 5 }, (_, index) => {
      const ratio = index / 4;
      return {
        x: truck!.position.x + (manpad!.position.x - truck!.position.x) * ratio,
        z: truck!.position.z + (manpad!.position.z - truck!.position.z) * ratio,
      };
    });
    for (const point of accessRoad) removeSquareCornerSupport(base, point, 1.25);
    const blocked = {
      ...base,
      installations: base.installations?.map((installation) => ({
        ...installation,
        accessRoad: (sector === 'north' ? installation.position.z < 256 : installation.position.z >= 256)
          ? accessRoad
          : [],
      })),
    };
    const result = addLargeBattlefieldEncounters(blocked);
    expect(result).toBe(blocked);
    expect(result.world).toBe(base.world);
    expect(result.combat.threats?.some(({ id }) => id.startsWith(CHECKPOINT_PREFIX))).toBe(false);
  }, 120_000);

  it('reserves the convoy square corners at a diagonal boundary', () => {
    const base = generateSortie(4, LARGE_DESERT_FINE_GENERATOR_VERSION);
    const planned = addLargeBattlefieldEncounters(base);
    const truck = planned.combat.threats?.find(
      ({ id }) => id.startsWith(CHECKPOINT_PREFIX) && id.endsWith('-truck'),
    );
    const manpad = planned.combat.threats?.find(
      ({ id }) => id === `large-checkpoint-${truck?.id.includes('-north-') ? 'north' : 'south'}-manpad`,
    );
    expect(truck).toBeDefined();
    expect(manpad).toBeDefined();
    const accessRoad = unitSamples(truck!.position, manpad!.position);
    const length = Math.hypot(manpad!.position.x - truck!.position.x, manpad!.position.z - truck!.position.z);
    const tangent = {
      x: (manpad!.position.x - truck!.position.x) / length,
      z: (manpad!.position.z - truck!.position.z) / length,
    };
    const normal = { x: -tangent.z, z: tangent.x };
    const diagonalBoundary = 4.7;
    const route = {
      id: 'diagonal-boundary-route',
      waypoints: [
        {
          x: truck!.position.x + normal.x * diagonalBoundary - tangent.x * 10,
          z: truck!.position.z + normal.z * diagonalBoundary - tangent.z * 10,
        },
        {
          x: manpad!.position.x + normal.x * diagonalBoundary + tangent.x * 10,
          z: manpad!.position.z + normal.z * diagonalBoundary + tangent.z * 10,
        },
      ],
      speedPerTick: 0.05,
      footprintRadius: 1.6,
      spacing: 7,
    };
    const sector = truck!.id.includes('-north-') ? 'north' : 'south';
    const constrained = {
      ...base,
      installations: base.installations?.map((installation) => ({
        ...installation,
        accessRoad: (sector === 'north' ? installation.position.z < 256 : installation.position.z >= 256)
          ? accessRoad
          : [],
      })),
      combat: { ...base.combat, roadRoutes: [route] },
    };
    const result = addLargeBattlefieldEncounters(constrained);
    expect(result).toBe(constrained);
    expect(result.combat.threats?.some(({ id }) => id.startsWith(CHECKPOINT_PREFIX))).toBe(false);
  }, 120_000);
});

function truckExpectation(): object {
  return {
    armor: 45,
    radius: 1,
    groundFootprintRadius: 1.25,
    protectionClass: 'unarmored',
    hostileWeapon: 'machine-gun',
  };
}

function manpadExpectation(): object {
  return {
    armor: 36,
    radius: 0.55,
    groundFootprintRadius: 0.6,
    protectionClass: 'unarmored',
    attackProfile: 'infantry',
    hostileWeapon: 'manpad',
  };
}

function removeSquareCornerSupport(
  sortie: ReturnType<typeof generateSortie>,
  position: Readonly<{ x: number; z: number }>,
  footprintRadius: number,
): void {
  const scale = 1 / sortie.world.voxelSize;
  const x = Math.floor((position.x - footprintRadius) * scale);
  const z = Math.floor((position.z - footprintRadius) * scale);
  const surface = sortie.world.getColumnSurfaceHeight(x, z);
  expect(surface).toBeDefined();
  sortie.world.applyEdits([{ coordinate: { x, y: surface! - 1, z }, materialId: 0 }]);
}

function unitSamples(
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
): readonly Readonly<{ x: number; z: number }>[] {
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  const steps = Math.round(length);
  return Array.from({ length: steps + 1 }, (_, index) => ({
    x: start.x + ((end.x - start.x) * index) / steps,
    z: start.z + ((end.z - start.z) * index) / steps,
  }));
}
