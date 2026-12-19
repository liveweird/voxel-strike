import type { CombatEvent } from '@voxel-strike/contracts';

import { addScaled, directionBetween, distanceBetween } from './intersections.js';
import type { CombatConfig, CombatEnvironment, CombatState } from './types.js';
import { hasExplosionLineOfSight } from './weapons.js';

type WithoutEventEnvelope<Event> = Event extends CombatEvent
  ? Omit<Event, 'formatVersion' | 'tick' | 'sequence' | 'eventId'>
  : never;
type EventPayload = WithoutEventEnvelope<CombatEvent>;

/** Updates stationary turrets after player weapons, so destroyed threats never fire. */
export function updateThreats(
  state: CombatState,
  tick: number,
  environment: CombatEnvironment,
  config: Readonly<CombatConfig>,
  emit: (event: EventPayload) => void,
): void {
  for (const threat of [...state.threats].sort((a, b) => a.id.localeCompare(b.id))) {
    if (threat.armor <= 0) continue;
    const surface = environment.surfaceHeight(threat.position.x, threat.position.z);
    if (surface === undefined || surface < threat.supportHeight - config.threat.supportTolerance) {
      threat.armor = 0;
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
      emit({ type: 'actor-destroyed', targetId: threat.id });
      continue;
    }

    const playerPosition = state.flight.position;
    const canSeePlayer =
      distanceBetween(threat.position, playerPosition) <= config.threat.detectionRange &&
      hasExplosionLineOfSight(environment, threat.position, playerPosition);
    if (!canSeePlayer || tick < threat.readyAtTick) {
      threat.aimingAt = null;
      threat.windupTicksRemaining = 0;
      continue;
    }

    threat.aimingAt = { ...playerPosition };
    if (threat.windupTicksRemaining === 0) {
      threat.windupTicksRemaining = config.threat.windupTicks;
      continue;
    }
    threat.windupTicksRemaining -= 1;
    if (threat.windupTicksRemaining > 0) continue;

    const activeEnemyRounds = state.projectiles.filter(({ kind }) => kind === 'enemy-round').length;
    if (activeEnemyRounds >= config.threat.activeProjectileLimit) continue;

    const direction = directionBetween(threat.position, playerPosition);
    if (!direction) continue;
    const projectileId = `enemy-round-${state.nextProjectileSequence++}`;
    state.projectiles.push({
      id: projectileId,
      ownerId: threat.id,
      kind: 'enemy-round',
      position: { ...threat.position },
      velocity: addScaled({ x: 0, y: 0, z: 0 }, direction, config.threat.projectileSpeedPerTick),
      ticksRemaining: config.threat.projectileLifetimeTicks,
    });
    threat.readyAtTick = tick + config.threat.cooldownTicks;
    threat.aimingAt = null;
    emit({
      type: 'weapon-fired',
      shooterId: threat.id,
      weapon: 'enemy-round',
      origin: { ...threat.position },
      direction,
      projectileId,
    });
  }
}
