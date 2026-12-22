import { describe, expect, it } from 'vitest';

import { generatorVersionForSelection } from './sortie-selection.js';

describe('sortie battlefield selection', () => {
  it.each([
    ['desert', 'compact', false, '1.20.0'],
    ['desert', 'compact', true, '1.21.0'],
    ['forest', 'compact', false, '1.22.0'],
    ['forest', 'compact', true, '1.23.0'],
    ['desert', 'expanded', false, '1.36.0'],
    ['desert', 'expanded', true, '1.37.0'],
    ['forest', 'expanded', false, '1.38.0'],
    ['forest', 'expanded', true, '1.39.0'],
  ] as const)(
    'maps %s %s extra-fine=%s to generator %s',
    (biome, battlefieldSize, extraFine, generatorVersion) => {
      expect(generatorVersionForSelection(biome, battlefieldSize, extraFine)).toBe(generatorVersion);
    },
  );
});
