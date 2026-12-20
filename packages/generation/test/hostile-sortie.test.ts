import type { HostileWeaponKind } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  ARMOR_EXTRA_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  generateSortie,
  type GroundEquipmentId,
} from '../src/index.js';

const EXPECTED_WEAPONS = {
  'uaz-469': 'machine-gun',
  'btr-80': 'machine-gun',
  igla: 'manpad',
  strela: 'manpad',
  'mortar-team': 'mortar',
  'bmp-2': 'autocannon',
  't-72': 'tank-shell',
  't-80': 'tank-shell',
  'zsu-23-4': 'autocannon',
  '2k22-tunguska-m': 'autocannon',
  '9k33-osa': 'sam',
  '9k37-buk': 'sam',
  's-300ps': 'sam',
  'scud-b': undefined,
  'bm-21-grad': undefined,
} as const satisfies Record<GroundEquipmentId, HostileWeaponKind | undefined>;

const CORPUS = [
  [0, false],
  [1, false],
  [2, false],
  [5, true],
  [42, true],
  [67, true],
  [10, false],
  [16, false],
  [23, false],
] as const;

describe('hostile equipment sortie generation', () => {
  it.each([
    [HOSTILE_FINE_GENERATOR_VERSION, ARMOR_FINE_GENERATOR_VERSION, 0.5, 'v116'],
    [HOSTILE_EXTRA_FINE_GENERATOR_VERSION, ARMOR_EXTRA_FINE_GENERATOR_VERSION, 0.25, 'v117'],
  ] as const)(
    'assigns one deterministic weapon per active actor without changing the world in %s',
    (version, baselineVersion, voxelSize, suffix) => {
      const weapons = new Set<HostileWeaponKind>();
      for (const [seed, mortar] of CORPUS) {
        const baseline = generateSortie(seed, baselineVersion);
        const sortie = generateSortie(seed, version);
        expect(sortie.world.voxelSize).toBe(voxelSize);
        expect(sortie.mission).toEqual({
          ...baseline.mission,
          id: `desert-sortie-${suffix}-${seed.toString(16).padStart(8, '0')}`,
          source: { ...baseline.mission.source, generatorVersion: version },
        });
        const infantrySlot = Object.keys(baseline.equipment!).find((id) =>
          ['igla', 'strela'].includes(baseline.equipment![id]!),
        )!;
        expect(sortie.equipment).toEqual({
          ...baseline.equipment,
          ...(mortar ? { [infantrySlot]: 'mortar-team' } : {}),
        });
        const expected = baseline.combat.threats!.map((threat) => {
          const hostileWeapon = threat.aerial
            ? 'air-to-air-missile'
            : EXPECTED_WEAPONS[sortie.equipment![threat.id]!];
          if (hostileWeapon) weapons.add(hostileWeapon);
          return hostileWeapon ? { ...threat, hostileWeapon } : threat;
        });
        expect(sortie.combat).toEqual({ ...baseline.combat, threats: expected });
        expect(sortie.landmarks).toEqual(baseline.landmarks);
        expect(sortie.structures).toEqual(baseline.structures);
        expect(sortie.world.getStats()).toEqual(baseline.world.getStats());
      }
      expect(weapons).toEqual(
        new Set(['machine-gun', 'autocannon', 'tank-shell', 'manpad', 'sam', 'air-to-air-missile', 'mortar']),
      );
    },
    180_000,
  );
});
