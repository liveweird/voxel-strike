import { DESERT_DETAIL_FINE_GENERATOR_VERSION, generateSortie } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { applyMissileAmmunition, applySortieResourceBudget } from './sortie-resource-budget.js';
import {
  CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  latestSortieDescriptor,
  resolveSortieRules,
} from './sortie-rules.js';

describe('versioned sortie resource budget', () => {
  it('replaces values while preserving generated supply identity and placement', () => {
    const generated = generateSortie(2, DESERT_DETAIL_FINE_GENERATOR_VERSION).combat;
    const rules = resolveSortieRules({
      ...latestSortieDescriptor(2, 'standard', DESERT_DETAIL_FINE_GENERATOR_VERSION),
      rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
    });
    const effective = applySortieResourceBudget(generated, rules.resourceBudget);

    expect(effective.resources).toEqual({ armor: 100, fuelTicks: 10_800, cannonAmmo: 120, rockets: 6 });
    expect(effective.resourceCapacities).toEqual({
      armor: 100,
      fuelTicks: 14_400,
      cannonAmmo: 180,
      rockets: 10,
    });
    expect(generated.resources).toEqual({ armor: 100, fuelTicks: 21_600, cannonAmmo: 500, rockets: 16 });
    expect(effective.supplies).toEqual(
      generated.supplies!.map((supply) => ({
        ...supply,
        resources:
          supply.id === 'supply-forward'
            ? { armor: 20, fuelTicks: 1_800, cannonAmmo: 50, rockets: 2 }
            : { armor: 30, fuelTicks: 2_700, cannonAmmo: 70, rockets: 3 },
      })),
    );
    for (const supply of effective.supplies!) {
      const source = generated.supplies!.find(({ id }) => id === supply.id)!;
      expect(supply.position).toEqual(source.position);
      expect(supply.radius).toBe(source.radius);
      expect(supply.interactionTicks).toBe(source.interactionTicks);
    }
  });

  it('keeps unversioned definitions by identity and rejects incomplete generated content', () => {
    const generated = generateSortie(2, DESERT_DETAIL_FINE_GENERATOR_VERSION).combat;
    const budget = resolveSortieRules(latestSortieDescriptor(2)).resourceBudget!;
    expect(applySortieResourceBudget(generated, undefined)).toBe(generated);
    expect(() => applySortieResourceBudget({ ...generated, supplies: [] }, budget)).toThrow(
      'Resource budget references missing generated supply supply-forward.',
    );
  });

  it('outfits the launch aircraft and authored ammunition caches with independent stocks', () => {
    const generated = generateSortie(2, DESERT_DETAIL_FINE_GENERATOR_VERSION).combat;
    const rules = resolveSortieRules(currentSortieDescriptor(2));
    const effective = applyMissileAmmunition(
      applySortieResourceBudget(generated, rules.resourceBudget),
      rules.missileAmmunition!,
    );
    const loadout = { cannonAmmo: 480, rockets: 28, airToAirMissiles: 7, airToGroundMissiles: 10 };
    expect(effective.resources).toEqual({ armor: 100, fuelTicks: 10_800, ...loadout });
    expect(effective.resourceCapacities).toEqual({ armor: 100, fuelTicks: 14_400, ...loadout });
    expect(effective.supplies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'supply-forward',
          resources: {
            armor: 20,
            fuelTicks: 1_800,
            cannonAmmo: 50,
            rockets: 6,
            airToAirMissiles: 1,
            airToGroundMissiles: 2,
          },
        }),
      ]),
    );
    expect(generated.resources.airToGroundMissiles).toBeUndefined();
  });
});
