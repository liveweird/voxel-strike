import { SIMULATION_TICKS_PER_SECOND } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  isCargoGenerator,
  isExpandedGenerator,
  isForestGenerator,
  type GeneratedSortie,
} from '../src/index.js';
import { addConvoyCargo } from '../src/convoy-cargo.js';

const VERSION_PAIRS = [
  [CARGO_DESERT_FINE_GENERATOR_VERSION, CONVOY_DESERT_FINE_GENERATOR_VERSION, 0],
  [CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION, CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION, 8],
  [CARGO_FOREST_FINE_GENERATOR_VERSION, CONVOY_FOREST_FINE_GENERATOR_VERSION, 42],
  [CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION, CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION, 8],
] as const;

describe('optional convoy cargo generation', () => {
  it('registers four exact expanded cargo identities without changing biome classification', () => {
    expect(VERSION_PAIRS.map(([version]) => version)).toEqual(['1.49.0', '1.50.0', '1.51.0', '1.52.0']);
    for (const [version] of VERSION_PAIRS) {
      expect(isCargoGenerator(version)).toBe(true);
      expect(isExpandedGenerator(version)).toBe(true);
    }
    expect(isForestGenerator(CARGO_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isForestGenerator(CARGO_FOREST_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isForestGenerator(CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION)).toBe(true);
    expect(isCargoGenerator(CONVOY_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
    expect(isCargoGenerator(LARGE_DESERT_FINE_GENERATOR_VERSION)).toBe(false);
  });

  it.each(VERSION_PAIRS)(
    'adds one finite cache in %s while preserving the complete %s payload',
    (version, convoyVersion, seed) => {
      const generated = generateSortie(seed, convoyVersion);
      const withCargo = generateSortie(seed, version);

      expect(withCargo.combat.cargoDrops).toEqual([
        {
          carrierId: 'road-convoy-leader',
          supplyId: 'supply-convoy-cargo',
          radius: 5,
          interactionTicks: SIMULATION_TICKS_PER_SECOND,
          resources: {
            fuelTicks: SIMULATION_TICKS_PER_SECOND * 30,
            cannonAmmo: 30,
            rockets: 1,
          },
          excludedAreas: generated.landmarks
            .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
            .map(({ position, radius }) => ({ position, radius })),
        },
      ]);
      expect(withCargo.combat.cargoDrops?.[0]?.resources).not.toHaveProperty('armor');
      expect(withCargo.mission.source).toMatchObject({ generatorVersion: version });
      expect(withCargo.mission.id).toContain(`-v1${version.split('.')[1]}-`);
      expectUnchangedOutsideCargo(generated, withCargo);
    },
    180_000,
  );

  it('repeats cargo metadata and the complete generated payload at the uint32 boundary', () => {
    const first = generateSortie(0xffff_ffff, CARGO_DESERT_FINE_GENERATOR_VERSION);
    const second = generateSortie(0xffff_ffff, CARGO_DESERT_FINE_GENERATOR_VERSION);
    expect(second.mission).toEqual(first.mission);
    expect(second.combat).toEqual(first.combat);
    expect(second.landmarks).toEqual(first.landmarks);
    expect(second.structures).toEqual(first.structures);
    expect(second.world.getStats()).toEqual(first.world.getStats());
  }, 120_000);

  it('leaves a playable operation unchanged when no safe convoy exists', () => {
    const operation = generateSortie(42, OPERATIONS_DESERT_FINE_GENERATOR_VERSION);
    expect(operation.combat.threats?.some(({ roadTravel }) => roadTravel !== undefined)).toBe(false);
    expect(addConvoyCargo(operation)).toBe(operation);
    expect(operation.combat.cargoDrops).toBeUndefined();
  }, 120_000);

  it('does not silently replace an existing cargo contract', () => {
    const generated = generateSortie(0, CONVOY_DESERT_FINE_GENERATOR_VERSION);
    const withCargo = addConvoyCargo(generated);
    expect(() => addConvoyCargo(withCargo)).toThrow('Generated sortie already contains convoy cargo.');
  }, 120_000);
});

function expectUnchangedOutsideCargo(original: GeneratedSortie, withCargo: GeneratedSortie): void {
  expect(withCargo.mission.objectives).toEqual(original.mission.objectives);
  expect(withCargo.mission.worldSize).toEqual(original.mission.worldSize);
  expect(withCargo.world.getStats()).toEqual(original.world.getStats());
  expect(withCargo.structures).toEqual(original.structures);
  expect(withCargo.materials).toEqual(original.materials);
  expect(withCargo.landmarks).toEqual(original.landmarks);
  expect(withCargo.equipment).toEqual(original.equipment);
  expect(withCargo.waterBodies).toEqual(original.waterBodies);
  expect(withCargo.installations).toEqual(original.installations);
  expect(withCargo.combat).toEqual({ ...original.combat, cargoDrops: withCargo.combat.cargoDrops });
  expect(original.combat.cargoDrops).toBeUndefined();
}
