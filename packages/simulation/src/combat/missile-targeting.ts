import {
  SIMULATION_TICKS_PER_SECOND,
  type MissileMode,
  type PlayerResources,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';

import { addScaled, directionBetween, distanceBetween } from './intersections.js';
import type { CombatConfig, CombatEnvironment, CombatState, MissileTarget } from './types.js';
import { weaponAimPoint } from './vehicle-hits.js';
import { hasExplosionLineOfSight, weaponMuzzlePosition } from './weapons.js';

export const MISSILE_LOCK_TICKS = SIMULATION_TICKS_PER_SECOND;
export const RELAY_HIT_RADIUS = 1.25;

export const MISSILE_ACQUIRE_TOLERANCE = 2;
export const MISSILE_RETAIN_TOLERANCE = 4;
export const MISSILE_MAX_LOCK_RANGE = 70;

export const GUIDED_AMMO_KEYS = ['airToAirMissiles', 'airToGroundMissiles'] as const;
export type MissileAmmoResource = 'rockets' | (typeof GUIDED_AMMO_KEYS)[number];

/** Earlier sortie loadouts draw every missile mode from their rocket stock. */
export function missileAmmoResource(
  resources: Readonly<PlayerResources>,
  mode: MissileMode,
): MissileAmmoResource {
  if (mode === 'guided-a2a' && resources.airToAirMissiles !== undefined) return 'airToAirMissiles';
  if (mode === 'guided-a2g' && resources.airToGroundMissiles !== undefined) return 'airToGroundMissiles';
  return 'rockets';
}

export function updateMissileTargeting(
  state: CombatState,
  command: SortieCommand,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const targeting = state.missileTargeting;
  if (!targeting) return;
  const mode = command.input.missileMode ?? 'rocket';
  const previous = mode === targeting.mode ? targeting.target : null;
  const previousTicks = targeting.acquiredTicks;
  targeting.mode = mode;
  targeting.target = null;
  targeting.acquiredTicks = 0;
  if (mode === 'rocket') return;

  const input = command.input;
  const aim = input.missileAimPoint !== undefined ? input.missileAimPoint : input.aimPoint;
  if (!aim) return;
  const origin = weaponMuzzlePosition(state.flight.position, config.muzzleOffsetY);
  const maxRange = Math.min(MISSILE_MAX_LOCK_RANGE, config.rocket.speedPerTick * config.rocket.lifetimeTicks);
  const candidates: MissileTarget[] = state.threats
    .filter((threat) => threat.armor > 0 && Boolean(threat.aerial) === (mode === 'guided-a2a'))
    .map((threat) => ({ id: threat.id, position: weaponAimPoint(threat), kind: 'threat' }));

  if (mode === 'guided-a2g' && targeting.groundTargets.length > 0) {
    // Trace slightly past the picked surface so a position on a cell face selects its solid cell.
    const rawDirection = directionBetween(origin, aim);
    const aimedHit = rawDirection
      ? environment.traceTerrain(origin, addScaled(aim, rawDirection, 0.02))
      : undefined;
    for (const structure of targeting.groundTargets) {
      if ((environment.structureVoxelCount?.(structure.id) ?? 0) <= 0) continue;
      const position =
        aimedHit &&
        distanceBetween(aim, aimedHit.point) <= MISSILE_ACQUIRE_TOLERANCE &&
        environment.structureContainsVoxel?.(structure.id, aimedHit.voxel) &&
        rawDirection
          ? addScaled(aimedHit.point, rawDirection, 0.01)
          : { ...structure.position };
      candidates.push({ id: structure.id, position, kind: 'structure' });
    }
  }

  const selected = candidates
    .map((target) => ({ target, error: distanceBetween(aim, target.position) }))
    .filter(
      ({ target, error }) =>
        error <= (target.id === previous?.id ? MISSILE_RETAIN_TOLERANCE : MISSILE_ACQUIRE_TOLERANCE) &&
        distanceBetween(origin, target.position) <= maxRange,
    )
    .sort(
      (left, right) =>
        Number(right.target.id === previous?.id) - Number(left.target.id === previous?.id) ||
        left.error - right.error ||
        left.target.id.localeCompare(right.target.id),
    )
    .find(({ target }) => hasMissileLineOfSight(environment, origin, target));
  if (!selected) return;

  targeting.target = selected.target;
  targeting.acquiredTicks =
    selected.target.id === previous?.id ? Math.min(MISSILE_LOCK_TICKS, previousTicks + 1) : 1;
}

export function resolveMissileTargetPosition(
  state: CombatState,
  environment: CombatEnvironment,
  target: MissileTarget,
): Readonly<WorldVector3> | undefined {
  if (target.kind === 'threat') {
    const threat = state.threats.find(({ id, armor }) => id === target.id && armor > 0);
    return threat ? weaponAimPoint(threat) : undefined;
  }
  if (target.kind === 'structure') {
    return (environment.structureVoxelCount?.(target.id) ?? 0) > 0 ? target.position : undefined;
  }
  return state.defense?.phase === 'active' && state.defense.targetHealth > 0 ? target.position : undefined;
}

export function activeRelayTarget(state: CombatState): MissileTarget | undefined {
  const defense = state.defense;
  if (defense?.phase !== 'active' || defense.targetHealth <= 0) return undefined;
  const { position, targetId } = defense.definition;
  return {
    id: targetId,
    kind: 'relay',
    position: { ...position, y: position.y + RELAY_HIT_RADIUS },
  };
}

function hasMissileLineOfSight(
  environment: CombatEnvironment,
  origin: Readonly<WorldVector3>,
  target: MissileTarget,
): boolean {
  if (target.kind !== 'structure') return hasExplosionLineOfSight(environment, origin, target.position);
  const hit = environment.traceTerrain(origin, target.position);
  return hit !== undefined && environment.structureContainsVoxel?.(target.id, hit.voxel) === true;
}
