import { describe, expect, it } from 'vitest';

import golden from './fixtures/v130-generator-goldens.json';
import { generatorSignature } from './generator-signature.test-helper.js';
import { RIDGE_GENERATOR_VERSION, generateSortie, type GeneratedSortie } from '../src/index.js';

type Layout = 'crosswind' | 'crescent' | 'diagonal' | 'ridge-outpost';

const EXPECTED_BRANCHES = [
  branch(8, 'crosswind', ['turret-north', 'turret-south']),
  branch(0, 'crosswind', ['turret-north', 'turret-watch']),
  branch(14, 'crosswind', ['turret-south', 'turret-watch']),
  branch(11, 'crescent', ['turret-north', 'turret-south']),
  branch(4, 'crescent', ['turret-north', 'turret-watch']),
  branch(3, 'crescent', ['turret-south', 'turret-watch']),
  branch(5, 'diagonal', ['turret-north', 'turret-south']),
  branch(1, 'diagonal', ['turret-north', 'turret-watch']),
  branch(13, 'diagonal', ['turret-south', 'turret-watch']),
  branch(43, 'ridge-outpost', ['turret-north', 'turret-south']),
  branch(20, 'ridge-outpost', ['turret-north', 'turret-watch']),
  branch(2, 'ridge-outpost', ['turret-south', 'turret-watch']),
] as const;

describe('published generator 1.3.0 compatibility', () => {
  it('pins all twelve layout and destroy-target branches, including ridge-gap terrain', () => {
    expect(golden.provenance).toEqual({
      sourceCommit: 'fd876a078a7d4eed815026a8ed5e130652ac5beb',
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.3.0',
      traversal: 'voxel-material-z-y-x',
      numericNormalizationDigits: 9,
      hash: 'fnv1a-uint32',
    });
    expect(RIDGE_GENERATOR_VERSION).toBe('1.3.0');
    expect(golden.signatures).toHaveLength(EXPECTED_BRANCHES.length);
    expect(
      golden.signatures.map(({ seed, layout, destroyTargets }) => ({ seed, layout, destroyTargets })),
    ).toEqual(EXPECTED_BRANCHES);

    for (const expected of golden.signatures) {
      const generated = generateSortie(expected.seed, RIDGE_GENERATOR_VERSION);
      const layout = layoutFromSpawn(generated);
      expect({ seed: expected.seed, layout, destroyTargets: destroyTargets(generated) }).toEqual(
        EXPECTED_BRANCHES.find(({ seed }) => seed === expected.seed),
      );
      expect(generatorSignature(generated, layout)).toEqual(expected);
    }
  }, 30_000);
});

function layoutFromSpawn(sortie: GeneratedSortie): Layout {
  const { x, z } = sortie.mission.spawnPosition;
  if (x > 90 && z > 80) return 'ridge-outpost';
  if (x > 90) return 'diagonal';
  return z > 80 ? 'crescent' : 'crosswind';
}

function destroyTargets(sortie: GeneratedSortie): readonly string[] {
  const objective = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (objective?.type !== 'destroy') throw new Error('Expected generated destroy objective.');
  return objective.targetIds;
}

function branch(seed: number, layout: Layout, destroyTargets: readonly [string, string]) {
  return { seed, layout, destroyTargets } as const;
}
