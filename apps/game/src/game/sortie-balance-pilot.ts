import {
  CONTRACT_FORMAT_VERSION,
  type Difficulty,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { findWeaponImpact } from '@voxel-strike/simulation';

import type { SortieRuntime } from './sortie-replay.js';
import { resolveSortieRules } from './sortie-rules.js';

const MAX_REFERENCE_TICKS = 9_000;

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

export interface ReferenceSortieMetrics {
  readonly seed: number;
  readonly difficulty: Difficulty;
  readonly completionTick: number;
  readonly armorRemaining: number;
  readonly fuelRemaining: number;
  readonly cannonRemaining: number;
  readonly rocketsRemaining: number;
  readonly collectedSupplies: readonly string[];
}

export interface ReferenceSortiePilotOptions {
  /** Preserve the historical all-threat behavior unless a test explicitly exercises optional-aircraft pressure. */
  readonly engageOptionalAircraft?: boolean;
  /** Skip the authored optional road patrol when exercising required objectives. */
  readonly engageOptionalPatrol?: boolean;
}

/** A deterministic, deliberately simple pilot used only for generated-sortie balance checks. */
export function flyReferenceSortie(
  runtime: SortieRuntime,
  options: ReferenceSortiePilotOptions = {},
): {
  readonly runtime: SortieRuntime;
  readonly metrics: ReferenceSortieMetrics;
} {
  const combatConfig = resolveSortieRules(runtime.descriptor).combat;
  const ignoredThreatIds =
    options.engageOptionalAircraft === false || options.engageOptionalPatrol === false
      ? new Set(
          (runtime.generated.combat.threats ?? [])
            .filter(
              ({ aerial, patrol }) =>
                (options.engageOptionalAircraft === false && aerial !== undefined) ||
                (options.engageOptionalPatrol === false && patrol !== undefined),
            )
            .map(({ id }) => id),
        )
      : undefined;
  const protectionById = new Map(
    (runtime.generated.combat.threats ?? []).map(({ id, protectionClass }) => [id, protectionClass]),
  );
  let snapshot = runtime.snapshot;
  while (snapshot.status === 'active' && snapshot.combat.tick < MAX_REFERENCE_TICKS) {
    const position = snapshot.combat.flight.position;
    const threat = [...snapshot.combat.threats]
      .filter(({ id, armor }) => armor > 0 && !ignoredThreatIds?.has(id))
      .sort(
        (first, second) =>
          horizontalDistance(first.position, position) - horizontalDistance(second.position, position),
      )[0];
    const input: FlightInput = { ...IDLE };
    let aimPoint: WorldVector3 | null = null;

    if (threat) {
      const distance = horizontalDistance(threat.position, position);
      aimPoint = threat.position;
      input.aim = direction(position, aimPoint);
      if (distance > 30) input.move = direction(position, threat.position);
      if (distance < 14) input.move = direction(threat.position, position);
      const muzzle = { ...position, y: position.y + combatConfig.muzzleOffsetY };
      const impact = findWeaponImpact(runtime.terrain, muzzle, threat.position, snapshot.combat.threats);
      if (distance < 55) {
        const protection = protectionById.get(threat.id);
        if (protection === undefined) {
          input.firePrimary = true;
          input.fireSecondary = distance > 12 && (impact?.kind === 'terrain' || threat.armor >= 50);
        } else {
          const heavy = protection === 'heavy';
          input.fireSecondary =
            snapshot.combat.resources.rockets > 0 && distance > 12 && (impact?.kind === 'terrain' || heavy);
          input.firePrimary = !heavy || !input.fireSecondary;
        }
        if (impact?.kind === 'terrain' && distance > 14) {
          input.move = direction(position, threat.position);
        }
      }
    } else {
      const pending = runtime.generated.mission.objectives.find(
        (objective) =>
          objective.type !== 'destroy' &&
          snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete',
      );
      const target =
        pending && pending.type !== 'destroy'
          ? pending.pickupPosition
          : runtime.generated.mission.extractionPosition;
      const distance = horizontalDistance(target, position);
      input.hover = distance < 15;
      input.move = direction(position, target, input.hover ? Math.min(1, distance / 4) : 1);
      input.interact = input.hover;
    }

    const command: SortieCommand = {
      formatVersion: CONTRACT_FORMAT_VERSION,
      type: 'sortie-input',
      tick: snapshot.combat.tick + 1,
      playerId: snapshot.combat.flight.playerId,
      input: { flight: input, aimPoint },
    };
    snapshot = runtime.step(command).snapshot;
  }
  return {
    runtime,
    metrics: {
      seed: runtime.descriptor.seed,
      difficulty: runtime.descriptor.difficulty,
      completionTick: snapshot.combat.tick,
      armorRemaining: snapshot.combat.resources.armor,
      fuelRemaining: snapshot.combat.resources.fuelTicks,
      cannonRemaining: snapshot.combat.resources.cannonAmmo,
      rocketsRemaining: snapshot.combat.resources.rockets,
      collectedSupplies: snapshot.combat.supplies.filter(({ collected }) => collected).map(({ id }) => id),
    },
  };
}

function direction(from: WorldVector3, to: WorldVector3, scale = 1): { x: number; z: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance === 0) return { x: 0, z: 0 };
  return { x: (dx / distance) * scale, z: (dz / distance) * scale };
}

function horizontalDistance(
  first: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  second: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}
