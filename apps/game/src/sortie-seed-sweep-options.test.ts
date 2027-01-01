import {
  AERIAL_FINE_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  ARMOR_EXTRA_FINE_GENERATOR_VERSION,
  CAMP_FINE_GENERATOR_VERSION,
  CAMP_EXTRA_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
  EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_FINE_GENERATOR_VERSION,
  CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  CARGO_FOREST_FINE_GENERATOR_VERSION,
  CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import {
  AERIAL_SORTIE_RULES_VERSION,
  COLLISION_SORTIE_RULES_VERSION,
  GROUND_SORTIE_RULES_VERSION,
  INERTIAL_SORTIE_RULES_VERSION,
  PATROL_SORTIE_RULES_VERSION,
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
  LATEST_SORTIE_RULES_VERSION,
} from './game/sortie-rules.js';
import { resolveSweepVersions } from './sortie-seed-sweep-options.js';

describe('sortie seed-sweep version options', () => {
  it('uses the current authoritative generator and rules defaults', () => {
    expect(resolveSweepVersions(undefined, undefined)).toEqual({
      generatorVersion: LATEST_GENERATOR_VERSION,
      rulesVersion: LATEST_SORTIE_RULES_VERSION,
    });
  });

  it.each([STRATEGIC_FINE_GENERATOR_VERSION, STRATEGIC_EXTRA_FINE_GENERATOR_VERSION])(
    'accepts strategic generator %s with its explicit or default rules',
    (generatorVersion) => {
      expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
        generatorVersion,
        rulesVersion: STRATEGIC_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, STRATEGIC_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: STRATEGIC_SORTIE_RULES_VERSION,
      });
    },
  );

  it.each([ARMOR_FINE_GENERATOR_VERSION, ARMOR_EXTRA_FINE_GENERATOR_VERSION])(
    'accepts armor generator %s with its explicit or default rules',
    (generatorVersion) => {
      expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
        generatorVersion,
        rulesVersion: ARMOR_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, ARMOR_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: ARMOR_SORTIE_RULES_VERSION,
      });
    },
  );

  it.each([HOSTILE_FINE_GENERATOR_VERSION, HOSTILE_EXTRA_FINE_GENERATOR_VERSION])(
    'accepts hostile generator %s with its explicit or default rules',
    (generatorVersion) => {
      expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
        generatorVersion,
        rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, HOSTILE_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
      });
    },
  );

  it.each([CAMP_FINE_GENERATOR_VERSION, CAMP_EXTRA_FINE_GENERATOR_VERSION])(
    'accepts camp generator %s with its explicit or default rules',
    (generatorVersion) => {
      expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
        generatorVersion,
        rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, HOSTILE_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
      });
    },
  );

  it.each([DESERT_DETAIL_FINE_GENERATOR_VERSION, DESERT_DETAIL_EXTRA_FINE_GENERATOR_VERSION])(
    'accepts desert detail generator %s with its explicit or default rules',
    (generatorVersion) => {
      expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
        generatorVersion,
        rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, STABILIZED_COLLISION_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: STABILIZED_COLLISION_SORTIE_RULES_VERSION,
      });
      expect(resolveSweepVersions(generatorVersion, HOSTILE_SORTIE_RULES_VERSION)).toEqual({
        generatorVersion,
        rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
      });
    },
  );

  it('keeps rules-only resolution on the latest generator', () => {
    expect(resolveSweepVersions(undefined, HOSTILE_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion: LATEST_GENERATOR_VERSION,
      rulesVersion: HOSTILE_SORTIE_RULES_VERSION,
    });
  });

  it.each([
    FOREST_FINE_GENERATOR_VERSION,
    FOREST_EXTRA_FINE_GENERATOR_VERSION,
    EXPANDED_DESERT_FINE_GENERATOR_VERSION,
    EXPANDED_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    EXPANDED_FOREST_FINE_GENERATOR_VERSION,
    EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts generator %s only with the calibrated rules family', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
    });
    expect(() => resolveSweepVersions(generatorVersion, HOSTILE_SORTIE_RULES_VERSION)).toThrow();
    expect(() => resolveSweepVersions(generatorVersion, STABILIZED_COLLISION_SORTIE_RULES_VERSION)).toThrow();
  });

  it.each([
    OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
    OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
    OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts operations generator %s only with rules 1.13', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: OPERATIONS_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, OPERATIONS_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: OPERATIONS_SORTIE_RULES_VERSION,
    });
    expect(() => resolveSweepVersions(generatorVersion, EXPLOSIVE_SORTIE_RULES_VERSION)).toThrow();
  });

  it.each([
    CONVOY_DESERT_FINE_GENERATOR_VERSION,
    CONVOY_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    CONVOY_FOREST_FINE_GENERATOR_VERSION,
    CONVOY_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts convoy generator %s only with rules 1.14', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: CONVOY_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, CONVOY_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: CONVOY_SORTIE_RULES_VERSION,
    });
    expect(() => resolveSweepVersions(generatorVersion, EXPLOSIVE_SORTIE_RULES_VERSION)).toThrow();
  });

  it('accepts the experimental Large generator only with rules 1.15', () => {
    expect(resolveSweepVersions(LARGE_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: LARGE_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(LARGE_DESERT_FINE_GENERATOR_VERSION, LARGE_BATTLEFIELD_SORTIE_RULES_VERSION),
    ).toEqual({
      generatorVersion: LARGE_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(LARGE_DESERT_FINE_GENERATOR_VERSION, CONVOY_SORTIE_RULES_VERSION),
    ).toThrow();
  });

  it('accepts checkpoint Large operations only with rules 1.18', () => {
    expect(resolveSweepVersions(LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: LARGE_OPERATIONS_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
        LARGE_OPERATIONS_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: LARGE_OPERATIONS_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
        LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts checkpoint infrastructure only with rules 1.19', () => {
    expect(resolveSweepVersions(CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
        CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
        LARGE_OPERATIONS_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts wide hover pads only with rules 1.20', () => {
    expect(resolveSweepVersions(WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
        WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
        CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts the strategic battery only with rules 1.21', () => {
    expect(resolveSweepVersions(STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
        STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
        WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts Expanded wide hover pads only with rules 1.22', () => {
    expect(resolveSweepVersions(EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
        EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
        AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts Expanded forest wide hover pads only with rules 1.23', () => {
    expect(resolveSweepVersions(EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION, undefined)).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
        EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
        AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it('accepts Expanded Forest Extra fine wide hover pads only with rules 1.25', () => {
    const generator = EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION;
    const rules = EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION;
    const expected = { generatorVersion: generator, rulesVersion: rules };
    expect(resolveSweepVersions(generator, undefined)).toEqual(expected);
    expect(resolveSweepVersions(generator, rules)).toEqual(expected);
    expect(() =>
      resolveSweepVersions(generator, EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION),
    ).toThrow();
  });

  it('accepts Expanded Desert Extra Fine wide hover pads only with rules 1.24', () => {
    expect(
      resolveSweepVersions(EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION, undefined),
    ).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
        EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
      ),
    ).toEqual({
      generatorVersion: EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
      rulesVersion: EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(
        EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
        AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
      ),
    ).toThrow();
  });

  it.each([
    CARGO_DESERT_FINE_GENERATOR_VERSION,
    CARGO_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    CARGO_FOREST_FINE_GENERATOR_VERSION,
    CARGO_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts cargo generator %s only with rules 1.16', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: CARGO_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, CARGO_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: CARGO_SORTIE_RULES_VERSION,
    });
    expect(() => resolveSweepVersions(generatorVersion, CONVOY_SORTIE_RULES_VERSION)).toThrow();
    expect(() => resolveSweepVersions(generatorVersion, LARGE_BATTLEFIELD_SORTIE_RULES_VERSION)).toThrow();
  });

  it.each([
    AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
    AIRFIELD_RESPONSE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    AIRFIELD_RESPONSE_FOREST_FINE_GENERATOR_VERSION,
    AIRFIELD_RESPONSE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts airfield response generator %s only with rules 1.17', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, AIRFIELD_RESPONSE_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
    });
    expect(() => resolveSweepVersions(generatorVersion, CARGO_SORTIE_RULES_VERSION)).toThrow();
  });

  it.each([
    EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
    EXPLOSIVE_DESERT_EXTRA_FINE_GENERATOR_VERSION,
    EXPLOSIVE_FOREST_FINE_GENERATOR_VERSION,
    EXPLOSIVE_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  ])('accepts explosive generator %s only with rules 1.12', (generatorVersion) => {
    expect(resolveSweepVersions(generatorVersion, undefined)).toEqual({
      generatorVersion,
      rulesVersion: EXPLOSIVE_SORTIE_RULES_VERSION,
    });
    expect(resolveSweepVersions(generatorVersion, EXPLOSIVE_SORTIE_RULES_VERSION)).toEqual({
      generatorVersion,
      rulesVersion: EXPLOSIVE_SORTIE_RULES_VERSION,
    });
    expect(() =>
      resolveSweepVersions(generatorVersion, CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION),
    ).toThrow();
  });

  it.each([
    ['1.65.0', '1.26.0'],
    ['1.66.0', '1.27.0'],
    ['1.67.0', '1.28.0'],
    ['1.68.0', '1.29.0'],
    ['1.69.0', '1.30.0'],
    ['1.70.0', '1.31.0'],
    ['1.71.0', '1.32.0'],
    ['1.72.0', '1.33.0'],
    ['1.73.0', '1.11.0'],
    ['1.74.0', '1.35.0'],
    ['1.74.0', '1.36.0'],
    ['1.74.0', '1.37.0'],
    ['1.74.0', '1.38.0'],
    ['1.74.0', '1.39.0'],
    ['1.74.0', '1.40.0'],
    ['1.74.0', '1.41.0'],
    ['1.74.0', '1.42.0'],
    ['1.74.0', '1.43.0'],
    [PATROL_GENERATOR_VERSION, PATROL_SORTIE_RULES_VERSION],
    [DETAIL_HALF_GENERATOR_VERSION, INERTIAL_SORTIE_RULES_VERSION],
    [DETAIL_HALF_GENERATOR_VERSION, COLLISION_SORTIE_RULES_VERSION],
    [AERIAL_FINE_GENERATOR_VERSION, AERIAL_SORTIE_RULES_VERSION],
    [GROUND_FINE_GENERATOR_VERSION, GROUND_SORTIE_RULES_VERSION],
  ] as const)('accepts published generator %s with compatible rules %s', (generatorVersion, rulesVersion) => {
    expect(resolveSweepVersions(generatorVersion, rulesVersion)).toEqual({ generatorVersion, rulesVersion });
  });

  it('rejects legacy versions outside the modern sweep scope with an explicit allowed set', () => {
    expect(() => resolveSweepVersions('1.1.0', undefined)).toThrow(
      '--generator must be 1.2.0, 1.3.0, 1.4.0, 1.5.0, 1.6.0, 1.7.0, 1.8.0, 1.9.0, 1.10.0, 1.11.0, 1.12.0, 1.13.0, 1.14.0, 1.15.0, 1.16.0, 1.17.0, 1.18.0, 1.19.0, 1.20.0, 1.21.0, 1.22.0, 1.23.0, 1.24.0, 1.25.0, 1.26.0, 1.27.0, 1.28.0, 1.29.0, 1.30.0, 1.31.0, 1.32.0, 1.33.0, 1.34.0, 1.35.0, 1.36.0, 1.37.0, 1.38.0, 1.39.0, 1.40.0, 1.41.0, 1.42.0, 1.43.0, 1.44.0, 1.45.0, 1.46.0, 1.47.0, 1.48.0, 1.49.0, 1.50.0, 1.51.0, 1.52.0, 1.53.0, 1.54.0, 1.55.0, 1.56.0, 1.57.0, 1.58.0, 1.59.0, 1.60.0, 1.61.0, 1.62.0, 1.63.0, 1.64.0, 1.65.0, 1.66.0, 1.67.0, 1.68.0, 1.69.0, 1.70.0, 1.71.0, 1.72.0, 1.73.0 or 1.74.0.',
    );
    expect(() => resolveSweepVersions(undefined, '1.1.0')).toThrow(
      '--rules must be 1.2.0, 1.3.0, 1.4.0, 1.5.0, 1.6.0, 1.7.0, 1.8.0, 1.9.0, 1.10.0, 1.11.0, 1.12.0, 1.13.0, 1.14.0, 1.15.0, 1.16.0, 1.17.0, 1.18.0, 1.19.0, 1.20.0, 1.21.0, 1.22.0, 1.23.0, 1.24.0, 1.25.0, 1.26.0, 1.27.0, 1.28.0, 1.29.0, 1.30.0, 1.31.0, 1.32.0, 1.33.0, 1.34.0, 1.35.0, 1.36.0, 1.37.0, 1.38.0, 1.39.0, 1.40.0, 1.41.0, 1.42.0 or 1.43.0.',
    );
  });

  it('rejects incompatible explicit and rules-only pairs through the rules contract', () => {
    expect(() => resolveSweepVersions(STRATEGIC_FINE_GENERATOR_VERSION, GROUND_SORTIE_RULES_VERSION)).toThrow(
      'Incompatible modern sortie generator 1.12.0 and rules 1.6.0.',
    );
    expect(() => resolveSweepVersions(undefined, PATROL_SORTIE_RULES_VERSION)).toThrow(
      'Incompatible modern sortie generator 1.20.0 and rules 1.2.0.',
    );
  });
});
