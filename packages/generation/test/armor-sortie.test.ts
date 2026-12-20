import { describe, expect, it } from 'vitest';
import type { ThreatProtectionClass } from '@voxel-strike/simulation';

import {
  ARMOR_EXTRA_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  generateSortie,
  type GroundEquipmentId,
} from '../src/index.js';
import { generatorSignature } from './generator-signature.test-helper.js';

const EXPECTED_PROTECTION = {
  'uaz-469': 'unarmored',
  'btr-80': 'light',
  igla: 'unarmored',
  strela: 'unarmored',
  'mortar-team': 'unarmored',
  'bmp-2': 'light',
  't-72': 'heavy',
  't-80': 'heavy',
  'zsu-23-4': 'light',
  '2k22-tunguska-m': 'light',
  '9k33-osa': 'light',
  '9k37-buk': 'light',
  's-300ps': 'light',
  'scud-b': 'light',
  'bm-21-grad': 'light',
} as const satisfies Record<GroundEquipmentId, ThreatProtectionClass>;

const SEEDS = [8, 4, 5, 2, 67, 10, 16, 23] as const;

describe('armor effectiveness sortie generation', () => {
  it.each([
    [ARMOR_FINE_GENERATOR_VERSION, STRATEGIC_FINE_GENERATOR_VERSION, 0.5, 'v114'],
    [ARMOR_EXTRA_FINE_GENERATOR_VERSION, STRATEGIC_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v115'],
  ] as const)(
    'assigns protection deterministically without changing published content in %s',
    (version, baselineVersion, voxelSize, suffix) => {
      for (const seed of SEEDS) {
        const baseline = generateSortie(seed, baselineVersion);
        const sortie = generateSortie(seed, version);
        expect(sortie.world.voxelSize).toBe(voxelSize);
        expect(sortie.mission).toEqual({
          ...baseline.mission,
          id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
          source: { ...baseline.mission.source, generatorVersion: version },
        });
        expect(sortie.combat).toEqual({
          ...baseline.combat,
          threats: baseline.combat.threats!.map((threat) => ({
            ...threat,
            protectionClass: threat.aerial
              ? 'aircraft'
              : EXPECTED_PROTECTION[baseline.equipment![threat.id]!],
          })),
        });
        expect(sortie.equipment).toEqual(baseline.equipment);
        expect(sortie.landmarks).toEqual(baseline.landmarks);
        expect(sortie.structures).toEqual(baseline.structures);
        expect(sortie.world.getStats()).toEqual(baseline.world.getStats());
      }
      const baseline = generateSortie(67, baselineVersion);
      const sortie = generateSortie(67, version);
      expect(generatorSignature(sortie, 'crosswind').worldHash).toBe(
        generatorSignature(baseline, 'crosswind').worldHash,
      );
    },
    180_000,
  );
});
