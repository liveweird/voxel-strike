import { describe, expect, it } from 'vitest';

import golden from './fixtures/v120-generator-goldens.json';
import { generatorSignature } from './generator-signature.test-helper.js';
import { PATROL_GENERATOR_VERSION, generateSortie, type GeneratedSortie } from '../src/index.js';

type Layout = 'crosswind' | 'crescent' | 'diagonal';

describe('published generator 1.2.0 compatibility', () => {
  it('pins all nine layout and destroy-target branches, including patrol routes', () => {
    expect(golden.provenance).toEqual({
      sourceCommit: '037760f6a2158b9288f0bce943f17d860a3cd3ae',
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.2.0',
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(PATROL_GENERATOR_VERSION).toBe('1.2.0');
    expect(golden.signatures).toHaveLength(9);

    for (const expected of golden.signatures) {
      const generated = generateSortie(expected.seed, PATROL_GENERATOR_VERSION);
      expect(generatorSignature(generated, layoutFromSpawn(generated))).toEqual(expected);
    }
  }, 20_000);
});

function layoutFromSpawn(sortie: GeneratedSortie): Layout {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}
