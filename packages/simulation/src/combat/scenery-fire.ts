import { validateContract, type SceneryFireSnapshot, type WorldVector3 } from '@voxel-strike/contracts';

import type { CombatEnvironment, DestructionCommit, SceneryFireConfig, SceneryFireDamage } from './types.js';

const SCENERY_FIRE_KINDS = ['timber', 'vegetation'] as const;

/**
 * Applies all combustible-owner changes from one fixed tick. The last change for
 * an owner wins, matching the authoritative terrain state after chained edits.
 */
export function updateSceneryFires(
  active: SceneryFireSnapshot[],
  commits: readonly DestructionCommit[],
  tick: number,
  config: Readonly<SceneryFireConfig>,
  environment: CombatEnvironment,
): void {
  for (let index = active.length - 1; index >= 0; index -= 1) {
    if (active[index]!.expiresAtTick <= tick) active.splice(index, 1);
  }

  let changes: Map<string, SceneryFireDamage> | undefined;
  for (const commit of commits) {
    for (const damage of commit.sceneryFireDamage ?? []) {
      validateSceneryFireDamage(damage, environment);
      changes ??= new Map();
      changes.set(damage.id, damage);
    }
  }
  if (!changes) return;

  for (let index = active.length - 1; index >= 0; index -= 1) {
    const fire = active[index]!;
    const change = changes.get(fire.id);
    if (change === undefined) continue;
    changes.delete(fire.id);
    if (change.kind !== fire.kind) {
      throw new RangeError(`Scenery fire ${fire.id} changed combustible kind.`);
    }
    if (change.position === null) {
      active.splice(index, 1);
      continue;
    }
    active[index] = { ...fire, position: { ...change.position } };
  }

  for (const change of [...changes.values()].sort(compareId)) {
    if (active.length >= config.maximumActive) break;
    if (change.position === null) continue;
    active.push({
      id: change.id,
      kind: change.kind,
      position: { ...change.position },
      ignitedAtTick: tick,
      expiresAtTick: tick + config.durationTicks,
    });
  }
  active.sort(compareId);
}

function compareId(left: { readonly id: string }, right: { readonly id: string }): number {
  return left.id < right.id ? -1 : Number(left.id > right.id);
}

function validateSceneryFireDamage(damage: SceneryFireDamage, environment: CombatEnvironment): void {
  if (!validateContract('StableId', damage.id)) {
    throw new RangeError(`Scenery fire id ${damage.id} is invalid.`);
  }
  if (!SCENERY_FIRE_KINDS.includes(damage.kind)) {
    throw new RangeError(`Scenery fire ${damage.id} has an invalid combustible kind.`);
  }
  if (damage.position !== null && !isValidPosition(damage.position, environment)) {
    throw new RangeError(`Scenery fire ${damage.id} has an invalid surviving anchor.`);
  }
}

function isValidPosition(position: Readonly<WorldVector3>, environment: CombatEnvironment): boolean {
  return (
    [position.x, position.y, position.z].every(Number.isFinite) &&
    position.x >= environment.bounds.minX &&
    position.x <= environment.bounds.maxX &&
    position.z >= environment.bounds.minZ &&
    position.z <= environment.bounds.maxZ
  );
}
