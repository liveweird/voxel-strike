import type { Difficulty, HostileWeaponKind } from '@voxel-strike/contracts';
import type { HostileWeaponConfig, ThreatAttackConfig } from '@voxel-strike/simulation';

const STANDARD_WEAPONS = {
  'machine-gun': profile({
    detectionRange: 36,
    windupTicks: 30,
    cooldownTicks: 90,
    projectileSpeedPerTick: 1,
    projectileLifetimeTicks: 90,
    projectileDamage: 3,
    burstCount: 3,
    burstIntervalTicks: 4,
  }),
  autocannon: profile({
    detectionRange: 48,
    windupTicks: 40,
    cooldownTicks: 105,
    projectileSpeedPerTick: 0.9,
    projectileLifetimeTicks: 120,
    projectileDamage: 6,
    burstCount: 2,
    burstIntervalTicks: 5,
  }),
  'tank-shell': profile({
    detectionRange: 46,
    windupTicks: 55,
    cooldownTicks: 135,
    projectileSpeedPerTick: 0.75,
    projectileLifetimeTicks: 120,
    projectileDamage: 14,
  }),
  manpad: profile({
    detectionRange: 42,
    windupTicks: 65,
    cooldownTicks: 180,
    projectileSpeedPerTick: 0.42,
    projectileLifetimeTicks: 180,
    projectileDamage: 18,
    trajectory: 'guided',
    turnRateRadiansPerTick: 0.025,
  }),
  sam: profile({
    detectionRange: 60,
    windupTicks: 80,
    cooldownTicks: 220,
    projectileSpeedPerTick: 0.52,
    projectileLifetimeTicks: 210,
    projectileDamage: 22,
    trajectory: 'guided',
    turnRateRadiansPerTick: 0.018,
  }),
  'air-to-air-missile': profile({
    detectionRange: 44,
    windupTicks: 50,
    cooldownTicks: 150,
    projectileSpeedPerTick: 0.6,
    projectileLifetimeTicks: 150,
    projectileDamage: 16,
    trajectory: 'guided',
    turnRateRadiansPerTick: 0.03,
  }),
  mortar: profile({
    detectionRange: 38,
    windupTicks: 75,
    cooldownTicks: 180,
    projectileSpeedPerTick: 0.4,
    projectileLifetimeTicks: 180,
    projectileDamage: 20,
    trajectory: 'ballistic',
    gravityPerTick: 0.012,
    blastRadius: 6,
  }),
} satisfies Record<HostileWeaponKind, HostileWeaponConfig>;

const DIFFICULTY_MULTIPLIERS: Readonly<
  Record<Difficulty, { damage: number; windup: number; cooldown: number }>
> = {
  relaxed: { damage: 2 / 3, windup: 5 / 3, cooldown: 4 / 3 },
  standard: { damage: 1, windup: 1, cooldown: 1 },
  veteran: { damage: 4 / 3, windup: 7 / 9, cooldown: 5 / 6 },
};

/** Fictional arcade values pinned by rules 1.9; difficulty adjusts damage and warning time. */
export function hostileWeaponProfiles(
  difficulty: Difficulty,
): Readonly<Record<HostileWeaponKind, HostileWeaponConfig>> {
  const multipliers = DIFFICULTY_MULTIPLIERS[difficulty];
  return Object.freeze(
    Object.fromEntries(
      Object.entries(STANDARD_WEAPONS).map(([kind, weapon]) => [
        kind,
        Object.freeze({
          ...weapon,
          projectileDamage: Math.round(weapon.projectileDamage * multipliers.damage),
          windupTicks: Math.ceil(weapon.windupTicks * multipliers.windup),
          cooldownTicks: Math.ceil(weapon.cooldownTicks * multipliers.cooldown),
        }),
      ]),
    ) as Record<HostileWeaponKind, HostileWeaponConfig>,
  );
}

/** Rules 1.11 raises launch pressure while preserving each weapon's damage and trajectory. */
export function recalibratedHostileWeaponProfiles(
  difficulty: Difficulty,
): Readonly<Record<HostileWeaponKind, HostileWeaponConfig>> {
  const established = hostileWeaponProfiles(difficulty);
  if (difficulty === 'relaxed') return established;
  return Object.freeze(
    Object.fromEntries(
      Object.entries(established).map(([kind, weapon]) => [
        kind,
        Object.freeze({
          ...weapon,
          windupTicks: Math.ceil(weapon.windupTicks * 0.85),
          cooldownTicks: Math.ceil(weapon.cooldownTicks * 0.8),
        }),
      ]),
    ) as Record<HostileWeaponKind, HostileWeaponConfig>,
  );
}

function profile(
  attack: ThreatAttackConfig & Partial<Omit<HostileWeaponConfig, keyof ThreatAttackConfig>>,
): HostileWeaponConfig {
  return Object.freeze({
    trajectory: 'straight',
    burstCount: 1,
    burstIntervalTicks: 0,
    turnRateRadiansPerTick: 0,
    gravityPerTick: 0,
    blastRadius: 0,
    ...attack,
  });
}
