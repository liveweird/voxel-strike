import { describe, expect, it } from 'vitest';

import legacyRules from './fixtures/legacy-rules-v050.json';
import {
  CURRENT_SAVE_FORMAT_VERSION,
  DIFFICULTIES,
  type LEGACY_SAVE_FORMAT_VERSION,
  LEGACY_SORTIE_RULES_VERSION,
  LATEST_SORTIE_RULES_VERSION,
  VARIED_SORTIE_RULES_VERSION,
  latestSortieDescriptor,
  legacySortieDescriptor,
  resolveSortieRules,
  type SortieRuntimeDescriptor,
} from './sortie-rules.js';

describe('versioned sortie rules', () => {
  it('pins the complete published v0.5 effective tuning without depending on mutable defaults', () => {
    const rules = resolveSortieRules(legacySortieDescriptor(42));
    expect(rules.descriptor).toEqual({
      saveFormatVersion: '1.0.0',
      seed: 42,
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.0.0',
      rulesVersion: '1.0.0',
      difficulty: 'standard',
    });
    expect(rules.combat).toEqual(legacyRules.combat);
    expect(rules.mission).toEqual(legacyRules.mission);
    expectRecursivelyFrozen(rules);
  });

  it.each([
    ['relaxed', 8, 75, 120],
    ['standard', 12, 45, 90],
    ['veteran', 16, 35, 75],
  ] as const)(
    'changes only the fixed threat pressure knobs for %s',
    (difficulty, projectileDamage, windupTicks, cooldownTicks) => {
      const standard = resolveSortieRules(latestSortieDescriptor(7, 'standard')).combat;
      const rules = resolveSortieRules(latestSortieDescriptor(7, difficulty));
      expect(rules.combat).toEqual({
        ...standard,
        threat: { ...standard.threat, projectileDamage, windupTicks, cooldownTicks },
      });
      expect(rules.descriptor.difficulty).toBe(difficulty);
      expectRecursivelyFrozen(rules);
    },
  );

  it('keeps published generators on their rules family and defaults new fine deployments to 1.6/1.4', () => {
    for (const generatorVersion of ['1.0.0', '1.1.0'] as const) {
      expect(
        resolveSortieRules(latestSortieDescriptor(1, 'standard', generatorVersion)).descriptor,
      ).toMatchObject({
        saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
        generatorVersion,
        rulesVersion: VARIED_SORTIE_RULES_VERSION,
      });
    }
    for (const generatorVersion of ['1.2.0', '1.3.0', '1.4.0', '1.5.0'] as const) {
      expect(
        resolveSortieRules(latestSortieDescriptor(1, 'standard', generatorVersion)).descriptor,
      ).toMatchObject({
        saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
        generatorVersion,
        rulesVersion: '1.2.0',
      });
    }
    expect(latestSortieDescriptor(1)).toMatchObject({
      generatorVersion: '1.6.0',
      rulesVersion: '1.4.0',
    });
    expect(latestSortieDescriptor(1, 'standard', '1.7.0').rulesVersion).toBe('1.4.0');
  });

  it.each(['1.6.0', '1.7.0'] as const)(
    'pins the previous rules and selects the inertial tuning for %s',
    (generatorVersion) => {
      const descriptor = latestSortieDescriptor(42, 'standard', generatorVersion);
      const previous = resolveSortieRules({ ...descriptor, rulesVersion: '1.2.0' });
      const current = resolveSortieRules({ ...descriptor, rulesVersion: '1.3.0' });
      expect(previous.combat).toEqual(legacyRules.combat);
      expect(previous.mission).toEqual(current.mission);
      expect(current.combat.flight.horizontalBraking).toBeLessThan(previous.combat.flight.horizontalBraking);
      expect(current.combat.flight.horizontalAcceleration).toBeLessThan(
        previous.combat.flight.horizontalAcceleration,
      );
      expect(current.combat.flight.normalClearance).toBe(previous.combat.flight.normalClearance);
      expect(current.combat.flight.footprintRadius).toBe(previous.combat.flight.footprintRadius);
      expect(current.combat).toEqual({ ...previous.combat, flight: current.combat.flight });
      expectRecursivelyFrozen(current);
    },
  );

  it.each(['1.6.0', '1.7.0'] as const)(
    'adds collision response only to new rules for %s',
    (generatorVersion) => {
      const descriptor = latestSortieDescriptor(42, 'standard', generatorVersion);
      const previous = resolveSortieRules({ ...descriptor, rulesVersion: '1.3.0' });
      const current = resolveSortieRules(descriptor);
      expect(current.descriptor.rulesVersion).toBe('1.4.0');
      expect(current.combat.flight).toMatchObject(previous.combat.flight);
      expect(previous.combat.flight.collision).toBeUndefined();
      expect(previous.combat.collisionDamage).toBeUndefined();
      expect(current.combat.flight.collision).toBeDefined();
      expect(current.combat.collisionDamage).toEqual({
        minimumSpeed: 4,
        damagePerSpeed: 2,
        maxDamage: 40,
        graceTicks: 30,
      });
      expect(current.combat).toEqual({
        ...previous.combat,
        flight: current.combat.flight,
        collisionDamage: current.combat.collisionDamage,
      });
      expect(current.mission).toEqual(previous.mission);
      expectRecursivelyFrozen(current);
    },
  );

  it('rejects every cross-generation rules identity before runtime construction', () => {
    const legacy = legacySortieDescriptor(1);
    const modern = latestSortieDescriptor(1);
    const invalid: SortieRuntimeDescriptor[] = [
      { ...legacy, generatorVersion: '1.1.0' },
      { ...legacy, rulesVersion: LATEST_SORTIE_RULES_VERSION },
      { ...legacy, difficulty: 'relaxed' },
      { ...modern, rulesVersion: LEGACY_SORTIE_RULES_VERSION },
      { ...modern, rulesVersion: VARIED_SORTIE_RULES_VERSION },
      { ...modern, generatorVersion: '1.1.0' },
      {
        ...latestSortieDescriptor(1, 'standard', '1.1.0'),
        rulesVersion: LATEST_SORTIE_RULES_VERSION,
      },
      {
        ...latestSortieDescriptor(1, 'standard', '1.2.0'),
        rulesVersion: VARIED_SORTIE_RULES_VERSION,
      },
      { ...modern, saveFormatVersion: '9.0.0' as typeof LEGACY_SAVE_FORMAT_VERSION },
      { ...modern, generatorId: 'other-generator' as typeof modern.generatorId },
      { ...modern, generatorVersion: '9.0.0' as typeof modern.generatorVersion },
      { ...modern, difficulty: 'unknown' as typeof modern.difficulty },
      { ...modern, seed: -1 },
    ];
    for (const descriptor of invalid) expect(() => resolveSortieRules(descriptor)).toThrow();
    expect(DIFFICULTIES).toEqual(['relaxed', 'standard', 'veteran']);
  });
});

function expectRecursivelyFrozen(value: unknown): void {
  if (value === null || typeof value !== 'object') return;
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value)) expectRecursivelyFrozen(nested);
}
