import type { SortieCommand } from '@voxel-strike/contracts';

import { distanceBetween } from './intersections.js';
import type { CombatConfig, CombatEnvironment, CombatState, MutableProjectile } from './types.js';

const MAX_TRACKED_COUNTERMEASURE_PROJECTILES = 12;
const DECOY_OFFSET = 4;

/** Fictional swept-interception radius in arbitrary game units. */
export const COUNTERMEASURE_INTERCEPT_RADIUS = 1.25;

export function processCountermeasureDeployment(
  state: CombatState,
  command: SortieCommand,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
): void {
  const tuning = config.countermeasures;
  const countermeasures = state.countermeasures;
  if (!tuning || !countermeasures) return;
  if (countermeasures.decoy && countermeasures.decoy.expiresAtTick <= command.tick) {
    countermeasures.decoy = null;
  }
  if (
    !command.input.deployCountermeasure ||
    countermeasures.charges <= 0 ||
    command.tick < countermeasures.readyAtTick
  ) {
    return;
  }

  const divertedProjectileIds = state.projectiles
    .filter(
      (projectile) =>
        isCountermeasureEligible(projectile, state.flight.playerId) &&
        distanceBetween(projectile.position, state.flight.position) <= tuning.attractionRadius,
    )
    .sort(
      (left, right) =>
        distanceBetween(left.position, state.flight.position) -
          distanceBetween(right.position, state.flight.position) || left.id.localeCompare(right.id),
    )
    .slice(0, MAX_TRACKED_COUNTERMEASURE_PROJECTILES)
    .map(({ id }) => id);
  const offsetX = Math.cos(state.flight.yawRadians) * DECOY_OFFSET;
  const offsetZ = -Math.sin(state.flight.yawRadians) * DECOY_OFFSET;
  countermeasures.charges -= 1;
  countermeasures.readyAtTick = command.tick + tuning.cooldownTicks;
  countermeasures.decoy = {
    position: {
      x: clampToHalfOpenBounds(
        state.flight.position.x + offsetX,
        environment.bounds.minX,
        environment.bounds.maxX,
      ),
      y: state.flight.position.y + 1,
      z: clampToHalfOpenBounds(
        state.flight.position.z + offsetZ,
        environment.bounds.minZ,
        environment.bounds.maxZ,
      ),
    },
    deployedAtTick: command.tick,
    expiresAtTick: command.tick + tuning.durationTicks,
    divertedProjectileIds,
  };
}

export function isCountermeasureEligible(projectile: MutableProjectile, playerId: string): boolean {
  return (
    projectile.ownerId !== playerId &&
    projectile.trajectory === 'guided' &&
    (projectile.kind === 'manpad' || projectile.kind === 'sam' || projectile.kind === 'air-to-air-missile')
  );
}

export function pruneCountermeasureLocks(state: CombatState): void {
  if (!state.countermeasures?.decoy) return;
  const survivingIds = new Set(state.projectiles.map(({ id }) => id));
  state.countermeasures.decoy.divertedProjectileIds =
    state.countermeasures.decoy.divertedProjectileIds.filter((id) => survivingIds.has(id));
}

export function countIncomingProjectiles(state: CombatState, warningRadius: number): number {
  const divertedIds = new Set(state.countermeasures?.decoy?.divertedProjectileIds ?? []);
  return Math.min(
    MAX_TRACKED_COUNTERMEASURE_PROJECTILES,
    state.projectiles.filter(
      (projectile) =>
        !divertedIds.has(projectile.id) &&
        isCountermeasureEligible(projectile, state.flight.playerId) &&
        distanceBetween(projectile.position, state.flight.position) <= warningRadius,
    ).length,
  );
}

export function replenishCountermeasures(
  state: CombatState,
  supplyId: string,
  config: Readonly<CombatConfig>,
): void {
  const charges = config.countermeasures?.supplyCharges[supplyId] ?? 0;
  if (!state.countermeasures || charges <= 0) return;
  state.countermeasures.charges = Math.min(
    state.countermeasures.maxCharges,
    state.countermeasures.charges + charges,
  );
}

function clampToHalfOpenBounds(value: number, minimum: number, maximumExclusive: number): number {
  return Math.max(minimum, Math.min(maximumExclusive - 1e-6, value));
}
