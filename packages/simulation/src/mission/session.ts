import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  HOSTILE_COMBAT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  assertContract,
  type CombatSnapshot,
  type MissionDefinition,
  type MissionObjective,
  type ObjectiveCompleted,
  type ObjectiveFailed,
  type ObjectiveProgress,
  type SortieCommand,
  type SortieCompleted,
  type SortieEvent,
  type SortieSnapshot,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import type { CombatFrame, CombatSession } from '../combat/types.js';
import type { FlightEnvironment } from '../types.js';
import type { MissionConfig, MissionFrame, SortieSession } from './types.js';

export const DEFAULT_MISSION_CONFIG: Readonly<MissionConfig> = Object.freeze({
  objectiveInteractionTicks: Math.round(SIMULATION_TICKS_PER_SECOND * 1.5),
  extractionInteractionTicks: Math.round(SIMULATION_TICKS_PER_SECOND * 1.5),
  interactionRadius: 5,
  maximumHorizontalSpeed: 1.6,
  maximumVerticalSpeed: 1,
  maximumClearance: 4.5,
});

interface MutableMissionState {
  combat: CombatSnapshot;
  objectives: ObjectiveProgress[];
  status: SortieSnapshot['status'];
  extractionTicks: number;
}

/** Flight surface plus optional authoritative ownership counts for voxel objectives. */
export interface MissionEnvironment extends FlightEnvironment {
  readonly structureVoxelCount?: (id: string) => number | undefined;
  readonly structureContainsVoxel?: (id: string, voxel: Readonly<VoxelCoordinate>) => boolean;
  readonly traceTerrain?: (
    start: Readonly<WorldVector3>,
    end: Readonly<WorldVector3>,
  ) => Readonly<VoxelHit> | undefined;
}

export type ObjectiveAvailabilityInput =
  | { readonly type: 'destroy' | 'destroy-structure' | 'scan' | 'defend' }
  | {
      readonly type: 'rescue' | 'retrieve';
      readonly prerequisiteIds?: readonly string[];
    };

export type ObjectiveAvailabilityProgress = Readonly<Pick<ObjectiveProgress, 'id' | 'status'>>;

/** Returns whether an objective may progress from the supplied authoritative objective state. */
export function isObjectiveAvailable(
  objective: ObjectiveAvailabilityInput,
  progress: readonly ObjectiveAvailabilityProgress[],
): boolean {
  if (objective.type !== 'rescue' && objective.type !== 'retrieve') return true;
  if (objective.prerequisiteIds === undefined) return true;
  return objective.prerequisiteIds.every((id) =>
    progress.some((candidate) => candidate.id === id && candidate.status === 'complete'),
  );
}

/** Adds mission objectives and extraction to one authoritative combat session. */
export function createSortieSession(
  definition: MissionDefinition,
  combat: CombatSession,
  environment: MissionEnvironment,
  tuning: Readonly<MissionConfig> = DEFAULT_MISSION_CONFIG,
): SortieSession {
  const mission = structuredClone(definition);
  const config = { ...tuning };
  assertContract('MissionDefinition', mission);
  validateConfig(config);
  const initialCombat = combat.getSnapshot();
  assertContract('CombatSnapshot', initialCombat);
  validateMissionEnvironment(mission, initialCombat, environment);
  validateObjectiveReferences(mission, initialCombat);
  const hasObjectivePrerequisites = mission.objectives.some(
    (objective) =>
      (objective.type === 'rescue' || objective.type === 'retrieve') &&
      objective.prerequisiteIds !== undefined,
  );
  const hasScanObjectives = mission.objectives.some(({ type }) => type === 'scan');

  const state: MutableMissionState = {
    combat: structuredClone(initialCombat),
    objectives: mission.objectives.map((objective) => initialProgress(objective, initialCombat, config)),
    status: initialCombat.status === 'failed' ? 'failed' : 'active',
    extractionTicks: 0,
  };

  return {
    getSnapshot: () => snapshotOf(mission, state, config),
    step(command): MissionFrame {
      if (state.status !== 'active') {
        throw new RangeError(`Cannot advance a terminal ${state.status} sortie.`);
      }

      // Combat owns command validation and changes no state when validation fails.
      const combatFrame = combat.step(command);
      state.combat = structuredClone(combatFrame.snapshot);
      const events: SortieEvent[] = combatFrame.events.map((event) => structuredClone(event));
      let sequence = nextEventSequence(events);

      if (combatFrame.snapshot.status === 'failed') {
        state.status = 'failed';
        state.extractionTicks = 0;
        return frameOf(mission, state, config, combatFrame, events);
      }

      const clearance = combat.getClearance();
      const progressAtTickStart = hasObjectivePrerequisites
        ? state.objectives.map(({ id, status }) => ({ id, status }))
        : state.objectives;
      const scanStates = hasScanObjectives
        ? evaluateScanAcquisition(
            mission.objectives,
            state.objectives,
            combatFrame.snapshot,
            command,
            environment,
            config,
          )
        : undefined;

      for (let index = 0; index < mission.objectives.length; index += 1) {
        const objective = mission.objectives[index];
        const progress = state.objectives[index];
        if (!objective || !progress || progress.status === 'complete') continue;
        if (!isObjectiveAvailable(objective, progressAtTickStart)) {
          progress.interactionTicks = 0;
          continue;
        }

        if (objective.type === 'scan' && scanSubjectLost(objective, environment)) {
          progress.interactionTicks = 0;
          progress.scanState = 'lost';
          state.status = 'failed';
          state.extractionTicks = 0;
          events.push(objectiveFailed(mission.id, objective.id, 'subject-lost', command.tick, sequence));
          return frameOf(mission, state, config, combatFrame, events);
        }

        if (objective.type === 'defend' && defenseOf(combatFrame.snapshot)?.phase === 'lost') {
          progress.interactionTicks = 0;
          state.status = 'failed';
          state.extractionTicks = 0;
          events.push(objectiveFailed(mission.id, objective.id, 'target-lost', command.tick, sequence));
          return frameOf(mission, state, config, combatFrame, events);
        }

        const completed = updateObjective(
          progress,
          objective,
          combatFrame.snapshot,
          command,
          environment,
          clearance,
          config,
          scanStates?.get(objective.id),
        );
        if (completed) {
          events.push(objectiveCompleted(mission.id, objective.id, command.tick, sequence));
          sequence += 1;
        }
      }

      const objectivesComplete = state.objectives.every(({ status }) => status === 'complete');
      if (
        objectivesComplete &&
        stableInteraction(
          combatFrame.snapshot,
          command,
          mission.extractionPosition,
          environment,
          clearance,
          config,
        )
      ) {
        state.extractionTicks = Math.min(config.extractionInteractionTicks, state.extractionTicks + 1);
      } else {
        state.extractionTicks = 0;
      }

      if (objectivesComplete && state.extractionTicks === config.extractionInteractionTicks) {
        state.status = 'succeeded';
        events.push(sortieCompleted(mission.id, command.tick, sequence));
      }

      return frameOf(mission, state, config, combatFrame, events);
    },
  };
}

function initialProgress(
  objective: MissionObjective,
  combat: CombatSnapshot,
  config: Readonly<MissionConfig>,
): ObjectiveProgress {
  if (objective.type === 'destroy') {
    const completedCount = destroyedTargetCount(objective, combat);
    return {
      id: objective.id,
      type: objective.type,
      status: completedCount === objective.requiredCount ? 'complete' : 'pending',
      completedCount,
      requiredCount: objective.requiredCount,
      interactionTicks: 0,
      requiredInteractionTicks: 0,
    };
  }

  if (objective.type === 'destroy-structure') {
    return {
      id: objective.id,
      type: objective.type,
      status: 'pending',
      completedCount: 0,
      requiredCount: objective.requiredRemovedVoxels,
      interactionTicks: 0,
      requiredInteractionTicks: 0,
    };
  }

  if (objective.type === 'scan') {
    const distance = scanDistance(objective, combat);
    return {
      id: objective.id,
      type: objective.type,
      status: 'pending',
      completedCount: 0,
      requiredCount: 1,
      interactionTicks: 0,
      requiredInteractionTicks: objective.requiredScanTicks,
      scanState: distance > objective.maximumRange ? 'out-of-range' : 'unframed',
    };
  }

  if (objective.type === 'defend') {
    return {
      id: objective.id,
      type: objective.type,
      status: defenseOf(combat)?.phase === 'held' ? 'complete' : 'pending',
      completedCount: defenseOf(combat)?.phase === 'held' ? 1 : 0,
      requiredCount: 1,
      interactionTicks: 0,
      requiredInteractionTicks: 0,
    };
  }

  return {
    id: objective.id,
    type: objective.type,
    status: 'pending',
    completedCount: 0,
    requiredCount: 1,
    interactionTicks: 0,
    requiredInteractionTicks: config.objectiveInteractionTicks,
  };
}

function updateObjective(
  progress: ObjectiveProgress,
  objective: MissionObjective,
  combat: CombatSnapshot,
  command: SortieCommand,
  environment: MissionEnvironment,
  clearance: number,
  config: Readonly<MissionConfig>,
  scanState: NonNullable<ObjectiveProgress['scanState']> | undefined,
): boolean {
  if (objective.type === 'destroy') {
    progress.completedCount = destroyedTargetCount(objective, combat);
    if (progress.completedCount === progress.requiredCount) progress.status = 'complete';
    return progress.status === 'complete';
  }

  if (objective.type === 'destroy-structure') {
    progress.completedCount = removedStructureVoxelCount(objective, environment);
    if (progress.completedCount === progress.requiredCount) progress.status = 'complete';
    return progress.status === 'complete';
  }

  if (objective.type === 'scan') {
    if (scanState === undefined) throw new RangeError(`Missing scan evaluation for ${objective.id}.`);
    progress.scanState = scanState;
    if (progress.scanState === 'scanning') {
      progress.interactionTicks = Math.min(progress.requiredInteractionTicks, progress.interactionTicks + 1);
    }
    if (progress.interactionTicks === progress.requiredInteractionTicks) {
      progress.completedCount = 1;
      progress.status = 'complete';
      progress.scanState = 'captured';
    }
    return progress.status === 'complete';
  }

  if (objective.type === 'defend') {
    if (defenseOf(combat)?.phase === 'held') {
      progress.completedCount = 1;
      progress.status = 'complete';
    }
    return progress.status === 'complete';
  }

  if (stableInteraction(combat, command, objective.pickupPosition, environment, clearance, config)) {
    progress.interactionTicks = Math.min(progress.requiredInteractionTicks, progress.interactionTicks + 1);
  } else {
    progress.interactionTicks = 0;
  }
  if (progress.interactionTicks === progress.requiredInteractionTicks) {
    progress.completedCount = 1;
    progress.status = 'complete';
  }
  return progress.status === 'complete';
}

function evaluateScanAcquisition(
  objectives: readonly MissionObjective[],
  progress: readonly ObjectiveProgress[],
  combat: CombatSnapshot,
  command: SortieCommand,
  environment: MissionEnvironment,
  config: Readonly<MissionConfig>,
): ReadonlyMap<string, NonNullable<ObjectiveProgress['scanState']>> {
  const states = new Map<string, NonNullable<ObjectiveProgress['scanState']>>();
  const candidates: Array<{ id: string; miss: number; distance: number }> = [];
  objectives.forEach((objective, index) => {
    if (objective.type !== 'scan' || progress[index]?.status === 'complete') return;
    const state = evaluateScanState(objective, combat, command, environment, config);
    states.set(objective.id, state);
    if (state !== 'ready' && state !== 'scanning') return;
    candidates.push({
      id: objective.id,
      miss: scanFramingMiss(objective, combat, command),
      distance: scanDistance(objective, combat),
    });
  });
  candidates.sort(
    (left, right) =>
      left.miss - right.miss || left.distance - right.distance || left.id.localeCompare(right.id),
  );
  for (const candidate of candidates.slice(1)) states.set(candidate.id, 'unframed');
  return states;
}

function scanDistance(
  objective: Extract<MissionObjective, { type: 'scan' }>,
  combat: CombatSnapshot,
): number {
  return Math.hypot(
    objective.targetPosition.x - combat.flight.position.x,
    objective.targetPosition.y - combat.flight.position.y,
    objective.targetPosition.z - combat.flight.position.z,
  );
}

function scanFramingMiss(
  objective: Extract<MissionObjective, { type: 'scan' }>,
  combat: CombatSnapshot,
  command: SortieCommand,
): number {
  const aimPoint = command.input.aimPoint;
  if (aimPoint !== null) {
    return Math.hypot(
      aimPoint.x - objective.targetPosition.x,
      aimPoint.y - objective.targetPosition.y,
      aimPoint.z - objective.targetPosition.z,
    );
  }
  const aim = command.input.flight.aim;
  const aimMagnitude = Math.hypot(aim.x, aim.z);
  if (aimMagnitude === 0) return Number.POSITIVE_INFINITY;
  const dx = objective.targetPosition.x - combat.flight.position.x;
  const dz = objective.targetPosition.z - combat.flight.position.z;
  return Math.abs(aim.x * dz - aim.z * dx) / aimMagnitude;
}

function scanSubjectLost(
  objective: Extract<MissionObjective, { type: 'scan' }>,
  environment: MissionEnvironment,
): boolean {
  if (objective.subjectStructureId === undefined) return false;
  return environment.structureVoxelCount?.(objective.subjectStructureId) === 0;
}

function evaluateScanState(
  objective: Extract<MissionObjective, { type: 'scan' }>,
  combat: CombatSnapshot,
  command: SortieCommand,
  environment: MissionEnvironment,
  config: Readonly<MissionConfig>,
): NonNullable<ObjectiveProgress['scanState']> {
  const { flight } = combat;
  const dx = objective.targetPosition.x - flight.position.x;
  const dy = objective.targetPosition.y - flight.position.y;
  const dz = objective.targetPosition.z - flight.position.z;
  if (Math.hypot(dx, dy, dz) > objective.maximumRange) return 'out-of-range';
  if (!scanIsFramed(objective, command, dx, dz)) return 'unframed';

  const hit = environment.traceTerrain?.(flight.position, objective.targetPosition);
  if (
    hit !== undefined &&
    (objective.subjectStructureId === undefined ||
      !environment.structureContainsVoxel?.(objective.subjectStructureId, hit.voxel))
  ) {
    return 'obstructed';
  }

  const horizontalSpeed = Math.hypot(flight.velocity.x, flight.velocity.z);
  if (
    horizontalSpeed > config.maximumHorizontalSpeed ||
    Math.abs(flight.velocity.y) > config.maximumVerticalSpeed
  ) {
    return 'unstable';
  }
  return command.input.flight.interact ? 'scanning' : 'ready';
}

function scanIsFramed(
  objective: Extract<MissionObjective, { type: 'scan' }>,
  command: SortieCommand,
  targetDx: number,
  targetDz: number,
): boolean {
  const aimPoint = command.input.aimPoint;
  if (aimPoint !== null) {
    return (
      Math.hypot(
        aimPoint.x - objective.targetPosition.x,
        aimPoint.y - objective.targetPosition.y,
        aimPoint.z - objective.targetPosition.z,
      ) <= objective.framingRadius
    );
  }

  const aim = command.input.flight.aim;
  const aimMagnitude = Math.hypot(aim.x, aim.z);
  const targetDistance = Math.hypot(targetDx, targetDz);
  if (aimMagnitude === 0 || targetDistance === 0) return false;
  const along = (aim.x * targetDx + aim.z * targetDz) / aimMagnitude;
  if (along <= 0) return false;
  const lateral = Math.abs(aim.x * targetDz - aim.z * targetDx) / aimMagnitude;
  return lateral <= objective.framingRadius;
}

function destroyedTargetCount(
  objective: Extract<MissionObjective, { type: 'destroy' }>,
  combat: CombatSnapshot,
): number {
  const armorById = new Map(combat.threats.map(({ id, armor }) => [id, armor]));
  return Math.min(
    objective.requiredCount,
    objective.targetIds.filter((id) => armorById.get(id) === 0).length,
  );
}

function removedStructureVoxelCount(
  objective: Extract<MissionObjective, { type: 'destroy-structure' }>,
  environment: MissionEnvironment,
): number {
  const remaining = environment.structureVoxelCount?.(objective.structureId);
  if (!Number.isSafeInteger(remaining) || remaining === undefined || remaining < 0) {
    throw new RangeError(
      `Structure objective ${objective.id} requires a nonnegative authoritative voxel count for ${objective.structureId}.`,
    );
  }
  if (remaining > objective.initialVoxelCount) {
    throw new RangeError(
      `Structure ${objective.structureId} voxel count ${remaining} exceeds its declared initial count ${objective.initialVoxelCount}.`,
    );
  }
  return Math.min(objective.requiredRemovedVoxels, objective.initialVoxelCount - remaining);
}

function stableInteraction(
  combat: CombatSnapshot,
  command: SortieCommand,
  target: Readonly<WorldVector3>,
  environment: MissionEnvironment,
  clearance: number,
  config: Readonly<MissionConfig>,
): boolean {
  const { flight } = combat;
  const surface = environment.surfaceHeight(flight.position.x, flight.position.z);
  if (surface === undefined || !Number.isFinite(surface)) return false;
  const water = environment.waterLevel?.(flight.position.x, flight.position.z);
  if (water !== undefined && surface < water) return false;
  const horizontalDistance = Math.hypot(flight.position.x - target.x, flight.position.z - target.z);
  const horizontalSpeed = Math.hypot(flight.velocity.x, flight.velocity.z);
  return (
    command.input.flight.interact &&
    flight.hoverActive &&
    horizontalDistance <= config.interactionRadius &&
    horizontalSpeed <= config.maximumHorizontalSpeed &&
    Math.abs(flight.velocity.y) <= config.maximumVerticalSpeed &&
    clearance >= 0 &&
    clearance <= config.maximumClearance
  );
}

function validateObjectiveReferences(mission: MissionDefinition, combat: CombatSnapshot): void {
  const threatIds = new Set(combat.threats.map(({ id }) => id));
  const defense = defenseOf(combat);
  if (defense && mission.objectives.filter(({ type }) => type === 'defend').length !== 1) {
    throw new RangeError('Combat defense requires exactly one defend objective.');
  }
  for (const objective of mission.objectives) {
    if (objective.type === 'destroy') {
      for (const id of objective.targetIds) {
        if (!threatIds.has(id)) {
          throw new RangeError(`Destroy objective ${objective.id} references unknown threat ${id}.`);
        }
      }
    } else if (objective.type === 'defend') {
      if (
        !defense ||
        defense.targetId !== objective.targetId ||
        defense.targetPosition.x !== objective.targetPosition.x ||
        defense.targetPosition.y !== objective.targetPosition.y ||
        defense.targetPosition.z !== objective.targetPosition.z
      ) {
        throw new RangeError(`Defend objective ${objective.id} does not match the combat defense target.`);
      }
    }
  }
}

function defenseOf(combat: CombatSnapshot) {
  return combat.formatVersion === '3.0.0' ? combat.defense : undefined;
}

function validateMissionEnvironment(
  mission: MissionDefinition,
  combat: CombatSnapshot,
  environment: MissionEnvironment,
): void {
  const { bounds } = environment;
  if (
    bounds.minX !== 0 ||
    bounds.minZ !== 0 ||
    bounds.maxX !== mission.worldSize.x ||
    bounds.maxZ !== mission.worldSize.z
  ) {
    throw new RangeError('Mission world size must match the flight environment bounds.');
  }
  const spawn = combat.flight.position;
  if (
    spawn.x !== mission.spawnPosition.x ||
    spawn.z !== mission.spawnPosition.z ||
    spawn.y < mission.spawnPosition.y
  ) {
    throw new RangeError('Combat spawn must match the mission spawn position and safe altitude.');
  }
  const groundTargets = [
    mission.extractionPosition,
    ...mission.objectives.flatMap((objective) => {
      if (objective.type === 'rescue' || objective.type === 'retrieve') return [objective.pickupPosition];
      return objective.type === 'defend' ? [objective.targetPosition] : [];
    }),
  ];
  for (const target of groundTargets) {
    const surface = environment.surfaceHeight(target.x, target.z);
    if (surface === undefined || !Number.isFinite(surface) || Math.abs(target.y - surface) > 1e-6) {
      throw new RangeError(
        'Mission pickup and extraction positions must start on the authoritative ground surface.',
      );
    }
    const water = environment.waterLevel?.(target.x, target.z);
    if (water !== undefined && surface < water) {
      throw new RangeError('Mission pickup and extraction positions must start on dry ground.');
    }
  }
  for (const objective of mission.objectives) {
    if (objective.type !== 'destroy-structure') continue;
    const initialVoxelCount = environment.structureVoxelCount?.(objective.structureId);
    if (initialVoxelCount === undefined) {
      throw new RangeError(
        `Structure objective ${objective.id} references unknown structure ${objective.structureId}.`,
      );
    }
    if (!Number.isSafeInteger(initialVoxelCount) || initialVoxelCount <= 0) {
      throw new RangeError(
        `Structure objective ${objective.id} requires a positive safe authoritative voxel count.`,
      );
    }
    if (initialVoxelCount !== objective.initialVoxelCount) {
      throw new RangeError(
        `Structure objective ${objective.id} declares ${objective.initialVoxelCount} initial voxels but ${objective.structureId} has ${initialVoxelCount}.`,
      );
    }
  }
  for (const objective of mission.objectives) {
    if (objective.type !== 'scan') continue;
    if (!environment.traceTerrain) {
      throw new RangeError(`Scan objective ${objective.id} requires authoritative terrain sightlines.`);
    }
    if (objective.subjectStructureId === undefined) continue;
    const initialVoxelCount = environment.structureVoxelCount?.(objective.subjectStructureId);
    if (
      !Number.isSafeInteger(initialVoxelCount) ||
      initialVoxelCount === undefined ||
      initialVoxelCount <= 0
    ) {
      throw new RangeError(
        `Scan objective ${objective.id} references unknown or empty structure ${objective.subjectStructureId}.`,
      );
    }
    if (!environment.structureContainsVoxel) {
      throw new RangeError(`Scan objective ${objective.id} requires authoritative structure ownership.`);
    }
  }
}

function validateConfig(config: Readonly<MissionConfig>): void {
  for (const [label, value] of [
    ['objectiveInteractionTicks', config.objectiveInteractionTicks],
    ['extractionInteractionTicks', config.extractionInteractionTicks],
  ] as const) {
    if (!Number.isSafeInteger(value) || value <= 0 || value > 3600) {
      throw new RangeError(`Mission ${label} must be an integer from 1 through 3600.`);
    }
  }
  for (const [label, value] of [
    ['interactionRadius', config.interactionRadius],
    ['maximumHorizontalSpeed', config.maximumHorizontalSpeed],
    ['maximumVerticalSpeed', config.maximumVerticalSpeed],
    ['maximumClearance', config.maximumClearance],
  ] as const) {
    if (!Number.isFinite(value) || value <= 0 || value > 128) {
      throw new RangeError(`Mission ${label} must be finite and in (0, 128].`);
    }
  }
}

function objectiveCompleted(
  missionId: string,
  objectiveId: string,
  tick: number,
  sequence: number,
): ObjectiveCompleted {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'objective-completed',
    eventId: `objective-completed-${tick}-${sequence}`,
    tick,
    sequence,
    missionId,
    objectiveId,
  };
}

function objectiveFailed(
  missionId: string,
  objectiveId: string,
  reason: ObjectiveFailed['reason'],
  tick: number,
  sequence: number,
): ObjectiveFailed {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'objective-failed',
    eventId: `objective-failed-${tick}-${sequence}`,
    tick,
    sequence,
    missionId,
    objectiveId,
    reason,
  };
}

function sortieCompleted(missionId: string, tick: number, sequence: number): SortieCompleted {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-completed',
    eventId: `sortie-completed-${tick}-${sequence}`,
    tick,
    sequence,
    missionId,
  };
}

function nextEventSequence(events: readonly SortieEvent[]): number {
  return events.reduce((highest, event) => Math.max(highest, event.sequence), -1) + 1;
}

function snapshotOf(
  mission: MissionDefinition,
  state: Readonly<MutableMissionState>,
  config: Readonly<MissionConfig>,
): SortieSnapshot {
  return structuredClone({
    formatVersion:
      state.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
        ? EXPLOSIVE_COMBAT_FORMAT_VERSION
        : state.combat.formatVersion === HOSTILE_COMBAT_FORMAT_VERSION
          ? HOSTILE_COMBAT_FORMAT_VERSION
          : CONTRACT_FORMAT_VERSION,
    missionId: mission.id,
    combat: state.combat,
    objectives: state.objectives,
    status: state.status,
    extractionTicks: state.extractionTicks,
    requiredExtractionTicks: config.extractionInteractionTicks,
  } as SortieSnapshot);
}

function frameOf(
  mission: MissionDefinition,
  state: Readonly<MutableMissionState>,
  config: Readonly<MissionConfig>,
  combatFrame: CombatFrame,
  events: readonly SortieEvent[],
): MissionFrame {
  return {
    snapshot: snapshotOf(mission, state, config),
    events: events.map((event) => structuredClone(event)),
    dirtyChunks: [...combatFrame.dirtyChunks],
    destructionCommits: combatFrame.destructionCommits.map((commit) => structuredClone(commit)),
  };
}
