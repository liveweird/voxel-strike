import type { VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';
import type { CombatConfig, CombatState, MutableThreat } from './types.js';
import { modelPointToWorld } from './vehicle-hits.js';
import { weaponMuzzlePosition } from './weapons.js';

export function cannonOrigin(
  position: Readonly<WorldVector3>,
  pose: Readonly<VehicleHitBoxes> | undefined,
  config: Pick<CombatConfig, 'playerMuzzles' | 'muzzleOffsetY'>,
): WorldVector3 {
  return pose && config.playerMuzzles
    ? modelPointToWorld(position, pose, config.playerMuzzles.cannon, true)
    : weaponMuzzlePosition(position, config.muzzleOffsetY);
}

/** Seeking a lock and testing a trigger never consume a tube. */
export function launchOrigin(
  state: CombatState,
  config: Readonly<CombatConfig>,
  guided: boolean,
): WorldVector3 {
  const { playerMuzzles } = config;
  const { playerHitBoxes, flight } = state;
  if (!playerHitBoxes || !playerMuzzles) return weaponMuzzlePosition(flight.position, config.muzzleOffsetY);
  const marker = guided
    ? playerMuzzles.missiles[state.nextMissileIndex ?? 0]!
    : playerMuzzles.rockets[state.nextRocketIndex ?? 0]!;
  return modelPointToWorld(flight.position, playerHitBoxes, marker);
}

export function threatOrigin(threat: MutableThreat, rocket = false): WorldVector3 {
  const { weaponMuzzles, weaponHitBoxes, position } = threat;
  if (!weaponHitBoxes || !weaponMuzzles) return { ...position };
  const marker =
    rocket && weaponMuzzles.rockets
      ? weaponMuzzles.rockets[threat.nextRocketIndex ?? 0]!
      : weaponMuzzles.points[threat.nextMuzzleIndex ?? 0]!;
  return modelPointToWorld(position, weaponHitBoxes, marker, !threat.aerial && !threat.aimsAtRoot);
}

export function advanceThreatMuzzle(threat: MutableThreat, rocket = false): void {
  if (!threat.weaponMuzzles) return;
  if (rocket && threat.weaponMuzzles.rockets) {
    threat.nextRocketIndex = ((threat.nextRocketIndex ?? 0) + 1) % threat.weaponMuzzles.rockets.length;
  } else {
    threat.nextMuzzleIndex = ((threat.nextMuzzleIndex ?? 0) + 1) % threat.weaponMuzzles.points.length;
  }
}

export function validateMuzzles(points: readonly Readonly<WorldVector3>[]): void {
  if (
    !Array.isArray(points) ||
    !points.length ||
    points.length > 64 ||
    Array.from(points).some(
      (point) =>
        !point ||
        ![point.x, point.y, point.z].every(Number.isFinite) ||
        Math.hypot(point.x, point.y, point.z) > 8,
    )
  ) {
    throw new RangeError('Weapon muzzles require 1 to 64 finite points within the model bounds.');
  }
}
