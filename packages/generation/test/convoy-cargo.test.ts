import { SIMULATION_TICKS_PER_SECOND } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
} from '../src/index.js';
import { addConvoyCargo } from '../src/convoy-cargo.js';

describe('optional convoy cargo generation', () => {
  it.each([
    [CONVOY_DESERT_FINE_GENERATOR_VERSION, 0],
    [CONVOY_FOREST_FINE_GENERATOR_VERSION, 42],
  ] as const)(
    'adds one deterministic finite cache definition to %s seed %i',
    (version, seed) => {
      const generated = generateSortie(seed, version);
      const withCargo = addConvoyCargo(generated);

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
      expect(addConvoyCargo(generated).combat.cargoDrops).toEqual(withCargo.combat.cargoDrops);
      expectUnchangedOutsideCargo(generated, withCargo);
    },
    120_000,
  );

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
  expect(withCargo.mission).toBe(original.mission);
  expect(withCargo.world).toBe(original.world);
  expect(withCargo.structures).toBe(original.structures);
  expect(withCargo.materials).toBe(original.materials);
  expect(withCargo.landmarks).toBe(original.landmarks);
  expect(withCargo.equipment).toBe(original.equipment);
  expect(withCargo.waterBodies).toBe(original.waterBodies);
  expect(withCargo.installations).toBe(original.installations);
  expect(withCargo.combat).toEqual({ ...original.combat, cargoDrops: withCargo.combat.cargoDrops });
  expect(original.combat.cargoDrops).toBeUndefined();
}
