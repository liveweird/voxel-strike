import { SUPPORTED_GENERATOR_VERSIONS } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import legacyRules from './fixtures/legacy-rules-v050.json';
import { helicopterHitBoxes } from './helicopter-hit-boxes.js';
import {
  CURRENT_SAVE_FORMAT_VERSION,
  AERIAL_SORTIE_RULES_VERSION,
  COLLISION_SORTIE_RULES_VERSION,
  GROUND_SORTIE_RULES_VERSION,
  STRATEGIC_SORTIE_RULES_VERSION,
  ARMOR_SORTIE_RULES_VERSION,
  HOSTILE_SORTIE_RULES_VERSION,
  STABILIZED_COLLISION_SORTIE_RULES_VERSION,
  CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
  EXPLOSIVE_SORTIE_RULES_VERSION,
  OPERATIONS_SORTIE_RULES_VERSION,
  CONVOY_SORTIE_RULES_VERSION,
  CARGO_SORTIE_RULES_VERSION,
  AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
  LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
  LARGE_OPERATIONS_SORTIE_RULES_VERSION,
  CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
  WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
  EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  AMMO_DROP_SORTIE_RULES_VERSION,
  SCENERY_FIRE_SORTIE_RULES_VERSION,
  COUNTERMEASURES_SORTIE_RULES_VERSION,
  FIELD_OBJECTIVES_SORTIE_RULES_VERSION,
  STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION,
  RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION,
  RECON_OBJECTIVES_SORTIE_RULES_VERSION,
  DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION,
  MISSILE_SORTIE_RULES_VERSION,
  INDEPENDENT_AMMO_SORTIE_RULES_VERSION,
  AIRCRAFT_HIT_SORTIE_RULES_VERSION,
  MODEL_HIT_SORTIE_RULES_VERSION,
  COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
  COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
  COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
  COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
  ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION,
  MUZZLE_SORTIE_RULES_VERSION,
  DIFFICULTIES,
  type LEGACY_SAVE_FORMAT_VERSION,
  LEGACY_SORTIE_RULES_VERSION,
  LATEST_SORTIE_RULES_VERSION,
  VARIED_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  latestSortieDescriptor,
  legacySortieDescriptor,
  resolveSortieRules,
  type SortieRuntimeDescriptor,
} from './sortie-rules.js';
import { APACHE_MUZZLES } from './weapon-muzzles.js';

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
      const standard = resolveSortieRules(latestSortieDescriptor(7, 'standard', '1.8.0')).combat;
      const rules = resolveSortieRules(latestSortieDescriptor(7, difficulty, '1.8.0'));
      expect(rules.combat).toEqual({
        ...standard,
        threat: { ...standard.threat, projectileDamage, windupTicks, cooldownTicks },
      });
      expect(rules.descriptor.difficulty).toBe(difficulty);
      expectRecursivelyFrozen(rules);
    },
  );

  it('keeps published generators on their rules family and defaults current biomes to rules 1.11', () => {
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
      generatorVersion: '1.20.0',
      rulesVersion: '1.11.0',
    });
    expect(latestSortieDescriptor(1, 'standard', '1.7.0').rulesVersion).toBe('1.4.0');
    expect(latestSortieDescriptor(1, 'standard', '1.9.0').rulesVersion).toBe('1.5.0');
    expect(latestSortieDescriptor(1, 'standard', '1.10.0').rulesVersion).toBe('1.6.0');
    expect(latestSortieDescriptor(1, 'standard', '1.11.0').rulesVersion).toBe('1.6.0');
    expect(latestSortieDescriptor(1, 'standard', '1.13.0').rulesVersion).toBe('1.7.0');
    expect(latestSortieDescriptor(1, 'standard', '1.15.0').rulesVersion).toBe('1.8.0');
    expect(latestSortieDescriptor(1, 'standard', '1.17.0').rulesVersion).toBe('1.9.0');
    expect(latestSortieDescriptor(1, 'standard', '1.18.0').rulesVersion).toBe('1.9.0');
    expect(latestSortieDescriptor(1, 'standard', '1.19.0').rulesVersion).toBe('1.9.0');
    expect(latestSortieDescriptor(1, 'standard', '1.20.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.21.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.22.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.23.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.73.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.74.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.24.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.25.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.26.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.27.0').rulesVersion).toBe('1.11.0');
    expect(latestSortieDescriptor(1, 'standard', '1.36.0').rulesVersion).toBe('1.12.0');
    expect(latestSortieDescriptor(1, 'standard', '1.37.0').rulesVersion).toBe('1.12.0');
    expect(latestSortieDescriptor(1, 'standard', '1.38.0').rulesVersion).toBe('1.12.0');
    expect(latestSortieDescriptor(1, 'standard', '1.39.0').rulesVersion).toBe('1.12.0');
    expect(latestSortieDescriptor(1, 'standard', '1.57.0').rulesVersion).toBe('1.18.0');
    expect(latestSortieDescriptor(1, 'standard', '1.58.0').rulesVersion).toBe('1.19.0');
    expect(latestSortieDescriptor(1, 'standard', '1.59.0').rulesVersion).toBe('1.20.0');
    expect(latestSortieDescriptor(1, 'standard', '1.60.0').rulesVersion).toBe('1.21.0');
    expect(latestSortieDescriptor(1, 'standard', '1.61.0').rulesVersion).toBe('1.22.0');
    expect(latestSortieDescriptor(1, 'standard', '1.62.0').rulesVersion).toBe('1.23.0');
    expect(latestSortieDescriptor(1, 'standard', '1.63.0').rulesVersion).toBe('1.24.0');
    expect(latestSortieDescriptor(1, 'standard', '1.64.0').rulesVersion).toBe('1.25.0');
    expect(latestSortieDescriptor(1, 'standard', '1.65.0').rulesVersion).toBe('1.26.0');
  });

  it.each([
    ['relaxed', 1_440, 4],
    ['standard', 1_800, 3],
    ['veteran', 2_400, 2],
  ] as const)('configures recurring ammunition delivery for %s', (difficulty, cooldownTicks, deliveries) => {
    const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.61.0'));
    const current = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.65.0'));
    const { ammoDrop, ...currentCombat } = current.combat;

    expect(current.descriptor.rulesVersion).toBe(AMMO_DROP_SORTIE_RULES_VERSION);
    expect(ammoDrop).toEqual({
      initialDelayTicks: 180,
      descentTicks: 240,
      cooldownTicks,
      retryTicks: 180,
      deliveries,
    });
    expect(currentCombat).toEqual(historical.combat);
    expect(current.resourceBudget).toEqual(historical.resourceBudget);
    expectRecursivelyFrozen(current);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)('adds bounded scenery fires for %s', (difficulty) => {
    const historical = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.62.0'));
    const current = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.66.0'));
    const { sceneryFire, ...establishedCombat } = current.combat;

    expect(current.descriptor.rulesVersion).toBe(SCENERY_FIRE_SORTIE_RULES_VERSION);
    expect(sceneryFire).toEqual({ durationTicks: 600, maximumActive: 12 });
    expect(establishedCombat).toEqual(historical.combat);
    expect(current.resourceBudget).toEqual(historical.resourceBudget);
    expectRecursivelyFrozen(current);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'adds countermeasures to the ammo-drop profile for %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.65.0'));
      const current = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.67.0'));
      const { countermeasures, ...establishedCombat } = current.combat;

      expect(current.descriptor.rulesVersion).toBe(COUNTERMEASURES_SORTIE_RULES_VERSION);
      expect(countermeasures).toEqual({
        initialCharges: 3,
        maxCharges: 3,
        cooldownTicks: 240,
        durationTicks: 144,
        attractionRadius: 42,
        warningRadius: 42,
        supplyCharges: { 'supply-forward': 1, 'supply-deep': 1 },
      });
      expect(establishedCombat).toEqual(historical.combat);
      expect(current.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(current);
    },
  );

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'keeps the existing combat and resource rules for recovery assignments on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.69.0'));
      const current = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.70.0'));

      expect(current.descriptor.rulesVersion).toBe(RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION);
      expect(current.combat).toEqual(historical.combat);
      expect(current.mission).toEqual(historical.mission);
      expect(current.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(current);
    },
  );

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'uses the established desert combat and supply rules for field assignments on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.67.0'));
      const current = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.68.0'));

      expect(current.descriptor.rulesVersion).toBe(FIELD_OBJECTIVES_SORTIE_RULES_VERSION);
      expect(current.combat).toEqual(historical.combat);
      expect(current.mission).toEqual(historical.mission);
      expect(current.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(current);
    },
  );

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'keeps the existing combat and resource rules for structure assignments on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.68.0'));
      const current = resolveSortieRules(latestSortieDescriptor(42, difficulty, '1.69.0'));

      expect(current.descriptor.rulesVersion).toBe(STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION);
      expect(current.combat).toEqual(historical.combat);
      expect(current.mission).toEqual(historical.mission);
      expect(current.resourceBudget).toEqual(historical.resourceBudget);
    },
  );

  it('pairs ammunition-drop rules exclusively with generator 1.65', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.65.0'),
        rulesVersion: EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.65\.0 and rules 1\.22\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.61.0'),
        rulesVersion: AMMO_DROP_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.61\.0 and rules 1\.26\.0/);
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

  it.each(['1.8.0', '1.9.0'] as const)(
    'enables immutable aerial tuning only for the aerial rules family on %s',
    (generatorVersion) => {
      const current = resolveSortieRules(latestSortieDescriptor(42, 'standard', generatorVersion));
      expect(current.descriptor.rulesVersion).toBe(AERIAL_SORTIE_RULES_VERSION);
      expect(current.combat.aerial).toMatchObject({
        standoffDistance: 18,
        leashDistance: 40,
        engagementTicks: 240,
        flight: { normalClearance: 7 },
      });
      expectRecursivelyFrozen(current);
    },
  );

  it.each(DIFFICULTIES)(
    'adds distinct frozen ground attack profiles within the previous %s damage budget',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.8.0'));
      const modern = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.10.0'));
      expect(modern.descriptor.rulesVersion).toBe(GROUND_SORTIE_RULES_VERSION);
      expect(historical.combat.threatProfiles).toBeUndefined();
      const profiles = modern.combat.threatProfiles!;
      expect(Object.keys(profiles).sort()).toEqual(['air-defense', 'armored', 'infantry']);
      expect(modern.combat).toEqual({ ...historical.combat, threatProfiles: profiles });
      expect(profiles.infantry!.detectionRange).toBeLessThan(profiles.armored!.detectionRange);
      expect(profiles.armored!.detectionRange).toBeLessThan(profiles['air-defense']!.detectionRange);
      expect(profiles.armored!.projectileDamage).toBeGreaterThan(profiles['air-defense']!.projectileDamage);
      for (const profile of Object.values(profiles)) {
        expect(profile.projectileDamage / profile.cooldownTicks).toBeLessThanOrEqual(
          historical.combat.threat.projectileDamage / historical.combat.threat.cooldownTicks,
        );
      }
      expectRecursivelyFrozen(modern);
    },
  );

  it.each(DIFFICULTIES)('adds only immutable explosive tuning on %s', (difficulty) => {
    const explosive = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.36.0'));
    const calibrated = resolveSortieRules({
      ...latestSortieDescriptor(43, difficulty, '1.32.0'),
      rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
    });

    expect(explosive.descriptor.rulesVersion).toBe(EXPLOSIVE_SORTIE_RULES_VERSION);
    expect(explosive.combat).toEqual({
      ...calibrated.combat,
      explosives: {
        minimumDetonationIntervalTicks: 8,
        profiles: {
          'fuel-tank': {
            ignitionLossPercent: 20,
            ignitionDelayTicks: 60,
            blastRadius: 6,
            blastStrength: 1,
            maximumDamage: 110,
          },
          'ammunition-store': {
            ignitionLossPercent: 25,
            ignitionDelayTicks: 30,
            blastRadius: 6.5,
            blastStrength: 1,
            maximumDamage: 150,
          },
        },
      },
    });
    expect(explosive.resourceBudget).toEqual(calibrated.resourceBudget);
    expectRecursivelyFrozen(explosive);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'preserves cargo combat and resource budgets for the airfield response on %s',
    (difficulty) => {
      const cargo = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.49.0'));
      const scramble = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.53.0'));
      expect(scramble.descriptor.rulesVersion).toBe(AIRFIELD_RESPONSE_SORTIE_RULES_VERSION);
      expect(scramble.combat).toEqual(cargo.combat);
      expect(scramble.resourceBudget).toEqual(cargo.resourceBudget);
      expectRecursivelyFrozen(scramble);
    },
  );

  it('pairs airfield response rules exclusively with their generators', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.53.0'),
        rulesVersion: CARGO_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.49.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.48.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator/);
  });

  it.each(DIFFICULTIES)(
    'preserves the historical Expanded airfield tuning and resources for wide hover pads on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.53.0'));
      const widePads = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.61.0'));
      expect(widePads.descriptor.rulesVersion).toBe(EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION);
      expect(widePads.combat).toEqual(historical.combat);
      expect(widePads.mission).toEqual(historical.mission);
      expect(widePads.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(widePads);
    },
  );

  it('pairs Expanded wide hover pad rules exclusively with generator 1.61', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.61.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.61\.0 and rules 1\.17\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.53.0'),
        rulesVersion: EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.53\.0 and rules 1\.22\.0/);
  });

  it.each(DIFFICULTIES)(
    'preserves historical Expanded forest airfield tuning and resources for wide hover pads on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.55.0'));
      const widePads = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.62.0'));
      expect(widePads.descriptor.rulesVersion).toBe(EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION);
      expect(widePads.combat).toEqual(historical.combat);
      expect(widePads.mission).toEqual(historical.mission);
      expect(widePads.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(widePads);
    },
  );

  it('pairs Expanded forest wide hover pad rules exclusively with generator 1.62', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.62.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.62\.0 and rules 1\.17\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.55.0'),
        rulesVersion: EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.55\.0 and rules 1\.23\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.61.0'),
        rulesVersion: EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.61\.0 and rules 1\.23\.0/);
  });

  it.each(DIFFICULTIES)(
    'preserves historical Expanded Desert Extra Fine tuning and resources for wide hover pads on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.54.0'));
      const widePads = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.63.0'));
      expect(widePads.descriptor.rulesVersion).toBe(
        EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      );
      expect(widePads.combat).toEqual(historical.combat);
      expect(widePads.mission).toEqual(historical.mission);
      expect(widePads.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(widePads);
    },
  );

  it('pairs Expanded Desert Extra Fine wide hover pad rules exclusively with generator 1.63', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.63.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.63\.0 and rules 1\.17\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.54.0'),
        rulesVersion: EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.54\.0 and rules 1\.24\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.62.0'),
        rulesVersion: EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.62\.0 and rules 1\.24\.0/);
  });

  it.each(DIFFICULTIES)(
    'preserves historical Expanded Forest Extra Fine tuning and resources for wide hover pads on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.56.0'));
      const widePads = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.64.0'));
      expect(widePads.descriptor.rulesVersion).toBe(
        EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      );
      expect(widePads.combat).toEqual(historical.combat);
      expect(widePads.mission).toEqual(historical.mission);
      expect(widePads.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(widePads);
    },
  );

  it('pairs Expanded Forest Extra Fine wide hover pad rules exclusively with generator 1.64', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.64.0'),
        rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.64\.0 and rules 1\.17\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.56.0'),
        rulesVersion: EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.56\.0 and rules 1\.25\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.63.0'),
        rulesVersion: EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.63\.0 and rules 1\.25\.0/);
  });

  it.each([
    ['relaxed', undefined],
    ['standard', { armor: 100, fuelTicks: 9_000, cannonAmmo: 90, rockets: 4 }],
    ['veteran', { armor: 100, fuelTicks: 7_800, cannonAmmo: 70, rockets: 3 }],
  ] as const)('pairs operations rules with the measured %s resource budget', (difficulty, initial) => {
    const operations = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.40.0'));
    const explosive = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.36.0'));

    expect(operations.descriptor.rulesVersion).toBe(OPERATIONS_SORTIE_RULES_VERSION);
    expect(operations.combat).toEqual(explosive.combat);
    if (initial === undefined) {
      expect(operations.resourceBudget).toBeUndefined();
    } else {
      expect(operations.resourceBudget).toEqual({
        ...explosive.resourceBudget,
        initial,
      });
    }
    expectRecursivelyFrozen(operations);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'preserves operation combat and resources for convoy %s',
    (difficulty) => {
      const operations = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.40.0'));
      const convoy = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.44.0'));
      expect(convoy.descriptor.rulesVersion).toBe(CONVOY_SORTIE_RULES_VERSION);
      expect(convoy.combat).toEqual(operations.combat);
      expect(convoy.resourceBudget).toEqual(operations.resourceBudget);
      expectRecursivelyFrozen(convoy);
    },
  );

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'preserves operation combat and resources for recoverable convoy cargo on %s',
    (difficulty) => {
      const operations = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.40.0'));
      const cargo = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.49.0'));
      expect(cargo.descriptor.rulesVersion).toBe(CARGO_SORTIE_RULES_VERSION);
      expect(cargo.combat).toEqual(operations.combat);
      expect(cargo.resourceBudget).toEqual(operations.resourceBudget);
      expectRecursivelyFrozen(cargo);
    },
  );

  it.each([
    ['relaxed', undefined],
    ['standard', { fuelTicks: 13_200, capacity: 18_000 }],
    ['veteran', { fuelTicks: 11_400, capacity: 15_000 }],
  ] as const)('pairs the experimental Large battlefield with %s resources', (difficulty, expected) => {
    const large = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.48.0'));
    const convoy = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.44.0'));
    expect(large.descriptor.rulesVersion).toBe(LARGE_BATTLEFIELD_SORTIE_RULES_VERSION);
    expect(large.combat).toEqual(convoy.combat);
    if (expected === undefined) {
      expect(large.resourceBudget).toBeUndefined();
    } else {
      expect(large.resourceBudget).toMatchObject({
        initial: { fuelTicks: expected.fuelTicks },
        capacities: { fuelTicks: expected.capacity },
      });
    }
    expectRecursivelyFrozen(large);
  });

  it.each(['relaxed', 'standard', 'veteran'] as const)(
    'preserves Large resources and current operation combat for checkpoint operations on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.48.0'));
      const operations = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.53.0'));
      const current = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.57.0'));
      const checkpoint = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.58.0'));
      const widePads = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.59.0'));
      const strategicBattery = resolveSortieRules(latestSortieDescriptor(43, difficulty, '1.60.0'));

      expect(current.descriptor.rulesVersion).toBe(LARGE_OPERATIONS_SORTIE_RULES_VERSION);
      expect(current.combat).toEqual(operations.combat);
      expect(current.resourceBudget).toEqual(historical.resourceBudget);
      expectRecursivelyFrozen(current);
      expect(checkpoint.descriptor.rulesVersion).toBe(CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION);
      expect(checkpoint.combat).toEqual(current.combat);
      expect(checkpoint.resourceBudget).toEqual(current.resourceBudget);
      expectRecursivelyFrozen(checkpoint);
      expect(widePads.descriptor.rulesVersion).toBe(WIDE_HOVER_PADS_SORTIE_RULES_VERSION);
      expect(widePads.combat).toEqual(checkpoint.combat);
      expect(widePads.mission).toEqual(checkpoint.mission);
      expect(widePads.resourceBudget).toEqual(checkpoint.resourceBudget);
      expectRecursivelyFrozen(widePads);
      expect(strategicBattery.descriptor.rulesVersion).toBe(STRATEGIC_BATTERY_SORTIE_RULES_VERSION);
      expect(strategicBattery.combat).toEqual(widePads.combat);
      expect(strategicBattery.mission).toEqual(widePads.mission);
      expect(strategicBattery.resourceBudget).toEqual(widePads.resourceBudget);
      expectRecursivelyFrozen(strategicBattery);
    },
  );

  it('keeps historical and checkpoint Large identities exclusive', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.57.0'),
        rulesVersion: LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.57\.0 and rules 1\.15\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.48.0'),
        rulesVersion: LARGE_OPERATIONS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.48\.0 and rules 1\.18\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.58.0'),
        rulesVersion: LARGE_OPERATIONS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.58\.0 and rules 1\.18\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.57.0'),
        rulesVersion: CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.57\.0 and rules 1\.19\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.59.0'),
        rulesVersion: CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.59\.0 and rules 1\.19\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.58.0'),
        rulesVersion: WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.58\.0 and rules 1\.20\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.60.0'),
        rulesVersion: WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.60\.0 and rules 1\.20\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.59.0'),
        rulesVersion: STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.59\.0 and rules 1\.21\.0/);
  });

  it('keeps Large generator and rules identities exclusive', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.48.0'),
        rulesVersion: CONVOY_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.48\.0 and rules 1\.14\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.44.0'),
        rulesVersion: LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.44\.0 and rules 1\.15\.0/);
  });

  it('keeps cargo generator and rules identities exclusive', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.49.0'),
        rulesVersion: CONVOY_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.49\.0 and rules 1\.14\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.44.0'),
        rulesVersion: CARGO_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.44\.0 and rules 1\.16\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.48.0'),
        rulesVersion: CARGO_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.48\.0 and rules 1\.16\.0/);
  });

  it('rejects operations rules on published explosive generators and explosive rules on operations generators', () => {
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.36.0'),
        rulesVersion: OPERATIONS_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.36\.0 and rules 1\.13\.0/);
    expect(() =>
      resolveSortieRules({
        ...latestSortieDescriptor(43, 'standard', '1.40.0'),
        rulesVersion: EXPLOSIVE_SORTIE_RULES_VERSION,
      }),
    ).toThrow(/Incompatible modern sortie generator 1\.40\.0 and rules 1\.12\.0/);
  });

  it.each(DIFFICULTIES)('adds only the strategic defense profile on %s', (difficulty) => {
    const historical = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.10.0'));
    const modern = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.12.0'));
    expect(modern.descriptor.rulesVersion).toBe(STRATEGIC_SORTIE_RULES_VERSION);
    const profile = modern.combat.threatProfiles!['strategic-defense']!;
    expect(modern.combat).toEqual({
      ...historical.combat,
      threatProfiles: { ...historical.combat.threatProfiles, 'strategic-defense': profile },
    });
    expect(profile.detectionRange).toBeGreaterThan(
      historical.combat.threatProfiles!['air-defense']!.detectionRange,
    );
    expect(profile.windupTicks).toBeGreaterThan(historical.combat.threat.windupTicks);
    expect(profile.projectileDamage / profile.cooldownTicks).toBeLessThanOrEqual(
      historical.combat.threat.projectileDamage / historical.combat.threat.cooldownTicks,
    );
    expectRecursivelyFrozen(modern);
  });

  it.each(DIFFICULTIES)('adds only immutable player weapon effectiveness on %s', (difficulty) => {
    const historical = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.12.0'));
    const modern = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.14.0'));
    const playerDamageByProtection = {
      unarmored: { cannon: 24, directRocket: 70 },
      light: { cannon: 12, directRocket: 70 },
      heavy: { cannon: 3, directRocket: 70 },
      aircraft: { cannon: 18, directRocket: 70 },
    };
    expect(modern.descriptor.rulesVersion).toBe(ARMOR_SORTIE_RULES_VERSION);
    expect(modern.combat).toEqual({ ...historical.combat, playerDamageByProtection });
    expectRecursivelyFrozen(modern);
  });

  it.each(DIFFICULTIES)(
    'adds frozen hostile weapon profiles without changing player damage on %s',
    (difficulty) => {
      const historical = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.14.0'));
      const modern = resolveSortieRules(latestSortieDescriptor(1, difficulty, '1.16.0'));
      const profiles = modern.combat.hostileWeapons!;
      expect(modern.descriptor.rulesVersion).toBe(HOSTILE_SORTIE_RULES_VERSION);
      expect(modern.combat).toEqual({ ...historical.combat, hostileWeapons: profiles });
      expect(profiles['machine-gun'].burstCount).toBe(3);
      expect(profiles.manpad.trajectory).toBe('guided');
      expect(profiles['air-to-air-missile'].trajectory).toBe('guided');
      expect(profiles.mortar.trajectory).toBe('ballistic');
      expect(profiles['tank-shell'].projectileDamage).toBeGreaterThan(
        profiles['machine-gun'].projectileDamage,
      );
      expect(profiles.sam.windupTicks).toBeGreaterThan(profiles.manpad.windupTicks);
      expectRecursivelyFrozen(modern);
    },
  );

  it.each(DIFFICULTIES)('selects stabilized flight without changing combat tuning on %s', (difficulty) => {
    const descriptor = latestSortieDescriptor(43, difficulty);
    const historical = resolveSortieRules({ ...descriptor, rulesVersion: HOSTILE_SORTIE_RULES_VERSION });
    const current = resolveSortieRules({
      ...descriptor,
      rulesVersion: STABILIZED_COLLISION_SORTIE_RULES_VERSION,
    });
    expect(current.descriptor.rulesVersion).toBe(STABILIZED_COLLISION_SORTIE_RULES_VERSION);
    expect(current.combat.flight).not.toEqual(historical.combat.flight);
    expect(current.combat).toEqual({ ...historical.combat, flight: current.combat.flight });
    expect(current.mission).toEqual(historical.mission);
    expectRecursivelyFrozen(current);
  });

  it.each(DIFFICULTIES)(
    'calibrates immutable %s resource and hostile pressure without rewriting 1.10',
    (difficulty) => {
      const descriptor = latestSortieDescriptor(43, difficulty);
      const historical = resolveSortieRules({
        ...descriptor,
        rulesVersion: STABILIZED_COLLISION_SORTIE_RULES_VERSION,
      });
      const current = resolveSortieRules({
        ...descriptor,
        rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
      });

      expect(historical.resourceBudget).toBeUndefined();
      if (difficulty === 'relaxed') {
        expect(current.combat).toEqual(historical.combat);
        expect(current.resourceBudget).toBeUndefined();
      } else {
        expect(current.resourceBudget).toEqual(
          difficulty === 'standard'
            ? {
                initial: { armor: 100, fuelTicks: 10_800, cannonAmmo: 120, rockets: 6 },
                capacities: { armor: 100, fuelTicks: 14_400, cannonAmmo: 180, rockets: 10 },
                supplies: {
                  'supply-forward': { armor: 20, fuelTicks: 1_800, cannonAmmo: 50, rockets: 2 },
                  'supply-deep': { armor: 30, fuelTicks: 2_700, cannonAmmo: 70, rockets: 3 },
                },
              }
            : {
                initial: { armor: 100, fuelTicks: 9_000, cannonAmmo: 90, rockets: 4 },
                capacities: { armor: 100, fuelTicks: 10_800, cannonAmmo: 140, rockets: 8 },
                supplies: {
                  'supply-forward': { armor: 15, fuelTicks: 1_200, cannonAmmo: 40, rockets: 1 },
                  'supply-deep': { armor: 25, fuelTicks: 1_800, cannonAmmo: 60, rockets: 2 },
                },
              },
        );
        for (const [kind, weapon] of Object.entries(current.combat.hostileWeapons!)) {
          const previous =
            historical.combat.hostileWeapons![
              kind as keyof NonNullable<typeof historical.combat.hostileWeapons>
            ]!;
          expect(weapon).toEqual({
            ...previous,
            windupTicks: Math.ceil(previous.windupTicks * 0.85),
            cooldownTicks: Math.ceil(previous.cooldownTicks * 0.8),
          });
        }
      }
      expectRecursivelyFrozen(current);
    },
  );

  it('accepts only the published modern generator and rules compatibility matrix', () => {
    const compatible = new Set([
      '1.0.0/1.1.0',
      '1.1.0/1.1.0',
      '1.2.0/1.2.0',
      '1.3.0/1.2.0',
      '1.4.0/1.2.0',
      '1.5.0/1.2.0',
      '1.6.0/1.2.0',
      '1.6.0/1.3.0',
      '1.6.0/1.4.0',
      '1.7.0/1.2.0',
      '1.7.0/1.3.0',
      '1.7.0/1.4.0',
      '1.8.0/1.5.0',
      '1.9.0/1.5.0',
      '1.10.0/1.6.0',
      '1.11.0/1.6.0',
      '1.12.0/1.7.0',
      '1.13.0/1.7.0',
      '1.14.0/1.8.0',
      '1.15.0/1.8.0',
      '1.16.0/1.9.0',
      '1.17.0/1.9.0',
      '1.18.0/1.9.0',
      '1.19.0/1.9.0',
      '1.20.0/1.9.0',
      '1.21.0/1.9.0',
      '1.20.0/1.10.0',
      '1.21.0/1.10.0',
      '1.20.0/1.11.0',
      '1.21.0/1.11.0',
      '1.22.0/1.11.0',
      '1.23.0/1.11.0',
      '1.24.0/1.11.0',
      '1.25.0/1.11.0',
      '1.26.0/1.11.0',
      '1.27.0/1.11.0',
      '1.73.0/1.11.0',
      '1.74.0/1.11.0',
      '1.28.0/1.11.0',
      '1.29.0/1.11.0',
      '1.30.0/1.11.0',
      '1.31.0/1.11.0',
      '1.32.0/1.11.0',
      '1.33.0/1.11.0',
      '1.34.0/1.11.0',
      '1.35.0/1.11.0',
      '1.36.0/1.12.0',
      '1.37.0/1.12.0',
      '1.38.0/1.12.0',
      '1.39.0/1.12.0',
      '1.40.0/1.13.0',
      '1.41.0/1.13.0',
      '1.42.0/1.13.0',
      '1.43.0/1.13.0',
      '1.44.0/1.14.0',
      '1.45.0/1.14.0',
      '1.46.0/1.14.0',
      '1.47.0/1.14.0',
      '1.48.0/1.15.0',
      '1.49.0/1.16.0',
      '1.50.0/1.16.0',
      '1.51.0/1.16.0',
      '1.52.0/1.16.0',
      '1.53.0/1.17.0',
      '1.54.0/1.17.0',
      '1.55.0/1.17.0',
      '1.56.0/1.17.0',
      '1.57.0/1.18.0',
      '1.58.0/1.19.0',
      '1.59.0/1.20.0',
      '1.60.0/1.21.0',
      '1.61.0/1.22.0',
      '1.62.0/1.23.0',
      '1.63.0/1.24.0',
      '1.64.0/1.25.0',
      '1.65.0/1.26.0',
      '1.66.0/1.27.0',
      '1.67.0/1.28.0',
      '1.68.0/1.29.0',
      '1.69.0/1.30.0',
      '1.70.0/1.31.0',
      '1.71.0/1.32.0',
      '1.72.0/1.33.0',
      '1.20.0/1.34.0',
      '1.21.0/1.34.0',
      '1.22.0/1.34.0',
      '1.23.0/1.34.0',
      '1.60.0/1.34.0',
      '1.63.0/1.34.0',
      '1.64.0/1.34.0',
      '1.66.0/1.34.0',
      '1.72.0/1.34.0',
      '1.73.0/1.34.0',
      '1.74.0/1.34.0',
      '1.20.0/1.35.0',
      '1.21.0/1.35.0',
      '1.22.0/1.35.0',
      '1.23.0/1.35.0',
      '1.60.0/1.35.0',
      '1.63.0/1.35.0',
      '1.64.0/1.35.0',
      '1.66.0/1.35.0',
      '1.72.0/1.35.0',
      '1.73.0/1.35.0',
      '1.74.0/1.35.0',
      '1.20.0/1.36.0',
      '1.21.0/1.36.0',
      '1.22.0/1.36.0',
      '1.23.0/1.36.0',
      '1.60.0/1.36.0',
      '1.63.0/1.36.0',
      '1.64.0/1.36.0',
      '1.66.0/1.36.0',
      '1.72.0/1.36.0',
      '1.73.0/1.36.0',
      '1.74.0/1.36.0',
      '1.20.0/1.37.0',
      '1.21.0/1.37.0',
      '1.22.0/1.37.0',
      '1.23.0/1.37.0',
      '1.60.0/1.37.0',
      '1.63.0/1.37.0',
      '1.64.0/1.37.0',
      '1.66.0/1.37.0',
      '1.72.0/1.37.0',
      '1.73.0/1.37.0',
      '1.74.0/1.37.0',
      '1.20.0/1.38.0',
      '1.21.0/1.38.0',
      '1.22.0/1.38.0',
      '1.23.0/1.38.0',
      '1.60.0/1.38.0',
      '1.63.0/1.38.0',
      '1.64.0/1.38.0',
      '1.66.0/1.38.0',
      '1.72.0/1.38.0',
      '1.73.0/1.38.0',
      '1.74.0/1.38.0',
      '1.20.0/1.39.0',
      '1.21.0/1.39.0',
      '1.22.0/1.39.0',
      '1.23.0/1.39.0',
      '1.60.0/1.39.0',
      '1.63.0/1.39.0',
      '1.64.0/1.39.0',
      '1.66.0/1.39.0',
      '1.72.0/1.39.0',
      '1.73.0/1.39.0',
      '1.74.0/1.39.0',
      '1.20.0/1.40.0',
      '1.21.0/1.40.0',
      '1.22.0/1.40.0',
      '1.23.0/1.40.0',
      '1.60.0/1.40.0',
      '1.63.0/1.40.0',
      '1.64.0/1.40.0',
      '1.66.0/1.40.0',
      '1.72.0/1.40.0',
      '1.73.0/1.40.0',
      '1.74.0/1.40.0',
      '1.20.0/1.41.0',
      '1.21.0/1.41.0',
      '1.22.0/1.41.0',
      '1.23.0/1.41.0',
      '1.60.0/1.41.0',
      '1.63.0/1.41.0',
      '1.64.0/1.41.0',
      '1.66.0/1.41.0',
      '1.72.0/1.41.0',
      '1.73.0/1.41.0',
      '1.74.0/1.41.0',
      '1.20.0/1.42.0',
      '1.21.0/1.42.0',
      '1.22.0/1.42.0',
      '1.23.0/1.42.0',
      '1.60.0/1.42.0',
      '1.63.0/1.42.0',
      '1.64.0/1.42.0',
      '1.66.0/1.42.0',
      '1.72.0/1.42.0',
      '1.73.0/1.42.0',
      '1.74.0/1.42.0',
      '1.20.0/1.43.0',
      '1.21.0/1.43.0',
      '1.22.0/1.43.0',
      '1.23.0/1.43.0',
      '1.60.0/1.43.0',
      '1.63.0/1.43.0',
      '1.64.0/1.43.0',
      '1.66.0/1.43.0',
      '1.72.0/1.43.0',
      '1.73.0/1.43.0',
      '1.74.0/1.43.0',
    ]);
    const modernRules = [
      VARIED_SORTIE_RULES_VERSION,
      '1.2.0',
      '1.3.0',
      COLLISION_SORTIE_RULES_VERSION,
      AERIAL_SORTIE_RULES_VERSION,
      GROUND_SORTIE_RULES_VERSION,
      STRATEGIC_SORTIE_RULES_VERSION,
      ARMOR_SORTIE_RULES_VERSION,
      HOSTILE_SORTIE_RULES_VERSION,
      STABILIZED_COLLISION_SORTIE_RULES_VERSION,
      CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
      EXPLOSIVE_SORTIE_RULES_VERSION,
      OPERATIONS_SORTIE_RULES_VERSION,
      CONVOY_SORTIE_RULES_VERSION,
      LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
      CARGO_SORTIE_RULES_VERSION,
      AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      LARGE_OPERATIONS_SORTIE_RULES_VERSION,
      CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
      WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
      EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      AMMO_DROP_SORTIE_RULES_VERSION,
      SCENERY_FIRE_SORTIE_RULES_VERSION,
      COUNTERMEASURES_SORTIE_RULES_VERSION,
      FIELD_OBJECTIVES_SORTIE_RULES_VERSION,
      STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION,
      RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION,
      RECON_OBJECTIVES_SORTIE_RULES_VERSION,
      DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION,
      MISSILE_SORTIE_RULES_VERSION,
      INDEPENDENT_AMMO_SORTIE_RULES_VERSION,
      AIRCRAFT_HIT_SORTIE_RULES_VERSION,
      MODEL_HIT_SORTIE_RULES_VERSION,
      COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
      COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
      COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
      COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
      ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION,
      MUZZLE_SORTIE_RULES_VERSION,
    ] as const;
    for (const generatorVersion of SUPPORTED_GENERATOR_VERSIONS) {
      for (const rulesVersion of modernRules) {
        const descriptor = {
          ...latestSortieDescriptor(1, 'standard', generatorVersion),
          rulesVersion,
        };
        const identity = `${generatorVersion}/${rulesVersion}`;
        if (compatible.has(identity)) expect(() => resolveSortieRules(descriptor)).not.toThrow();
        else expect(() => resolveSortieRules(descriptor), identity).toThrow();
      }
    }
  });

  it.each([
    '1.20.0',
    '1.21.0',
    '1.22.0',
    '1.23.0',
    '1.60.0',
    '1.63.0',
    '1.64.0',
    '1.66.0',
    '1.72.0',
    '1.73.0',
    '1.74.0',
  ] as const)('adds the current weapon loadout and muzzles to new deployments of %s', (generatorVersion) => {
    const historical = resolveSortieRules(latestSortieDescriptor(7, 'veteran', generatorVersion));
    const current = resolveSortieRules(currentSortieDescriptor(7, 'veteran', generatorVersion));
    expect(current.descriptor.rulesVersion).toBe(LATEST_SORTIE_RULES_VERSION);
    const sphereRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: MODEL_HIT_SORTIE_RULES_VERSION,
    });
    const groundRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
    });
    const aircraftRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
    });
    const infantryRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
    });
    const originalMortarRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
    });
    const alignedMortarRules = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION,
    });
    expect(sphereRules.compoundGroundHits).toBeUndefined();
    expect(groundRules).toEqual({
      ...sphereRules,
      descriptor: groundRules.descriptor,
      compoundGroundHits: true,
    });
    const { playerTail, ...groundThreat } = groundRules.combat.threat;
    expect(playerTail).toEqual({ behind: 2.6, height: 0.2, radius: 1.29 });
    expect(aircraftRules).toEqual({
      ...groundRules,
      descriptor: aircraftRules.descriptor,
      aircraftHitBoxes: helicopterHitBoxes('mi-28'),
      combat: {
        ...groundRules.combat,
        threat: { ...groundThreat, playerHitBoxes: helicopterHitBoxes('apache') },
      },
    });
    expect(infantryRules).toEqual({
      ...aircraftRules,
      descriptor: infantryRules.descriptor,
      compoundInfantryHits: true,
    });
    expect(originalMortarRules).toEqual({
      ...infantryRules,
      descriptor: originalMortarRules.descriptor,
      mortarHitProfile: 'original',
    });
    expect(alignedMortarRules).toEqual({
      ...originalMortarRules,
      descriptor: alignedMortarRules.descriptor,
      mortarHitProfile: 'aligned',
    });
    expect(current).toEqual({
      ...alignedMortarRules,
      descriptor: current.descriptor,
      combat: { ...alignedMortarRules.combat, playerMuzzles: APACHE_MUZZLES },
    });
    const shared = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: MISSILE_SORTIE_RULES_VERSION,
    });
    expect(shared.missileAmmunition).toBeUndefined();
    expect(current.missileAmmunition).toEqual({
      airToAirMissiles: 6,
      airToGroundMissiles: 8,
      rockets: 24,
      cannonAmmo: 360,
    });
    expect(historical.combat.missileTargeting).toBeUndefined();
    const previous = resolveSortieRules({
      ...current.descriptor,
      rulesVersion: AIRCRAFT_HIT_SORTIE_RULES_VERSION,
    });
    expect(previous.combat).toEqual(shared.combat);
    expect(previous.combat.threat.playerCollisionRadius).toBe(1.8);
    expect(previous.combat.threat.playerTail).toBeUndefined();
    expect(previous.groundHitVolumes).toBeUndefined();
    expect(current.groundHitVolumes).toBeDefined();
    expect(groundRules.combat).toEqual({
      ...historical.combat,
      threat: {
        ...historical.combat.threat,
        playerCollisionRadius: 1.89,
        playerTail: { behind: 2.6, height: 0.2, radius: 1.29 },
      },
      missileTargeting: true,
      countermeasures: historical.combat.countermeasures ?? expect.objectContaining({ initialCharges: 3 }),
    });
    expect(current.resourceBudget).toEqual(historical.resourceBudget);
    expect(current.missileAmmunition).toEqual(previous.missileAmmunition);
    expectRecursivelyFrozen(current);
  });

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
      {
        ...latestSortieDescriptor(1, 'standard', '1.6.0'),
        rulesVersion: AERIAL_SORTIE_RULES_VERSION,
      },
      {
        ...latestSortieDescriptor(1, 'standard', '1.8.0'),
        rulesVersion: COLLISION_SORTIE_RULES_VERSION,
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
