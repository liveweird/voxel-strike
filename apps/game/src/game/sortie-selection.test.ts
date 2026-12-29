import { describe, expect, it } from 'vitest';

import { battlefieldSizeForGenerator, generatorVersionForSelection } from './sortie-selection.js';

describe('sortie battlefield selection', () => {
  it.each([
    ['desert', 'compact', false, '1.20.0'],
    ['desert', 'compact', true, '1.21.0'],
    ['forest', 'compact', false, '1.22.0'],
    ['forest', 'compact', true, '1.23.0'],
    ['arctic', 'compact', false, '1.73.0'],
    ['arctic', 'compact', true, '1.74.0'],
    ['desert', 'expanded', false, '1.72.0'],
    ['desert', 'expanded', true, '1.63.0'],
    ['forest', 'expanded', false, '1.66.0'],
    ['forest', 'expanded', true, '1.64.0'],
    ['desert', 'large', false, '1.60.0'],
  ] as const)(
    'maps %s %s extra-fine=%s to generator %s',
    (biome, battlefieldSize, extraFine, generatorVersion) => {
      expect(generatorVersionForSelection(biome, battlefieldSize, extraFine)).toBe(generatorVersion);
    },
  );

  it('rejects unsupported Large biome and terrain combinations', () => {
    expect(() => generatorVersionForSelection('forest', 'large', false)).toThrow(/requires the Desert biome/);
    expect(() => generatorVersionForSelection('desert', 'large', true)).toThrow(/requires.*Fine terrain/);
  });

  it('rejects larger Arctic Tundra battlefields', () => {
    expect(() => generatorVersionForSelection('arctic', 'expanded', true)).toThrow(
      /requires a Compact battlefield/,
    );
    expect(() => generatorVersionForSelection('arctic', 'large', false)).toThrow(
      /requires a Compact battlefield/,
    );
  });

  it.each([
    ['1.20.0', 'compact'],
    ['1.73.0', 'compact'],
    ['1.74.0', 'compact'],
    ['1.44.0', 'expanded'],
    ['1.49.0', 'expanded'],
    ['1.48.0', 'large'],
    ['1.57.0', 'large'],
    ['1.58.0', 'large'],
    ['1.59.0', 'large'],
    ['1.60.0', 'large'],
    ['1.61.0', 'expanded'],
    ['1.62.0', 'expanded'],
    ['1.63.0', 'expanded'],
    ['1.64.0', 'expanded'],
    ['1.65.0', 'expanded'],
    ['1.66.0', 'expanded'],
    ['1.67.0', 'expanded'],
    ['1.68.0', 'expanded'],
    ['1.69.0', 'expanded'],
    ['1.70.0', 'expanded'],
    ['1.71.0', 'expanded'],
    ['1.72.0', 'expanded'],
    ['1.54.0', 'expanded'],
    ['1.55.0', 'expanded'],
    ['1.53.0', 'expanded'],
    ['1.56.0', 'expanded'],
  ] as const)('maps generator %s back to battlefield %s', (version, battlefield) => {
    expect(battlefieldSizeForGenerator(version)).toBe(battlefield);
  });
});
