import type { GeneratedSortie } from '@voxel-strike/generation';
import type { CombatConfig, CombatDefinition } from '@voxel-strike/simulation';
import type { EnemyHelicopterVariant } from './enemy-aircraft.js';
import { GROUND_MUZZLE_LAYOUTS } from './models/ground-muzzle-layout.js';
import {
  apacheCannonOffset,
  apacheMissileLaunchOffsets,
  apacheRocketLaunchOffsets,
  enemyCannonOffsets,
  enemyMissileLaunchOffsets,
  enemyRocketLaunchOffsets,
} from './models/helicopter-launches.js';

export const APACHE_MUZZLES = {
  cannon: apacheCannonOffset,
  rockets: apacheRocketLaunchOffsets,
  missiles: apacheMissileLaunchOffsets,
} satisfies NonNullable<CombatConfig['playerMuzzles']>;

export function withWeaponMuzzles(
  combat: CombatDefinition,
  equipment: GeneratedSortie['equipment'],
  aircraft: EnemyHelicopterVariant,
): CombatDefinition {
  if (!combat.threats) return combat;
  const threats = combat.threats.map((threat) => {
    if (!threat.weaponHitBoxes || threat.attackProfile === 'passive') return threat;
    if (threat.aerial) {
      const missiles = threat.hostileWeapon === 'air-to-air-missile';
      return {
        ...threat,
        weaponMuzzles: missiles
          ? { points: enemyMissileLaunchOffsets[aircraft], rockets: enemyRocketLaunchOffsets[aircraft] }
          : { points: [enemyCannonOffsets[aircraft]] },
      };
    }
    const variant = equipment?.[threat.id];
    if (!variant || variant === 'scud-b' || variant === 'bm-21-grad') return threat;
    const { points, pivot } = GROUND_MUZZLE_LAYOUTS[variant];
    return { ...threat, weaponHitBoxes: { ...threat.weaponHitBoxes, pivot }, weaponMuzzles: { points } };
  });
  return { ...combat, threats };
}
