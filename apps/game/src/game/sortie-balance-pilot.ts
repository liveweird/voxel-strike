import {
  CONTRACT_FORMAT_VERSION,
  type DestroyStructureObjective,
  type Difficulty,
  type FlightInput,
  type SortieCommand,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { findWeaponImpact, isObjectiveAvailable, weaponAimPoint } from '@voxel-strike/simulation';
import {
  isAirfieldResponseGenerator,
  isAmmoDropGenerator,
  isCountermeasuresGenerator,
  isFieldObjectivesGenerator,
  isStructureObjectivesGenerator,
  isRecoveryObjectivesGenerator,
  isReconObjectivesGenerator,
  isDefenseObjectivesGenerator,
  isSceneryFireGenerator,
  isCargoGenerator,
  isCheckpointInfrastructureGenerator,
  isWideHoverPadsGenerator,
  isStrategicBatteryGenerator,
  isExpandedWideHoverPadsGenerator,
  isExpandedForestWideHoverPadsGenerator,
  isExpandedDesertExtraFineWideHoverPadsGenerator,
  isExpandedForestExtraFineWideHoverPadsGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
} from '@voxel-strike/generation';

import type { SortieRuntime } from './sortie-replay.js';
import { isConvoyGenerator, isOperationsGenerator, resolveSortieRules } from './sortie-rules.js';

const MAX_REFERENCE_TICKS = 9_000;
const MAX_OPERATIONS_REFERENCE_TICKS = 12_000;
const LARGE_CHECKPOINT_THREAT_IDS = new Set([
  'large-checkpoint-north-truck',
  'large-checkpoint-north-manpad',
  'large-checkpoint-south-truck',
  'large-checkpoint-south-manpad',
]);
type PilotMissionObjective = SortieRuntime['generated']['mission']['objectives'][number];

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
  readonly disabledTargets?: readonly string[];
}

export interface ReferenceSortiePilotOptions {
  /** Preserve the historical all-threat behavior unless a test explicitly exercises optional-aircraft pressure. */
  readonly engageOptionalAircraft?: boolean;
  /** Skip the authored optional road patrol when exercising required objectives. */
  readonly engageOptionalPatrol?: boolean;
  /** Bound only the installation-operations pilot for deterministic mid-sortie save coverage. */
  readonly maximumTicks?: number;
}

/** A deterministic, deliberately simple pilot used only for generated-sortie balance checks. */
export function flyReferenceSortie(
  runtime: SortieRuntime,
  options: ReferenceSortiePilotOptions = {},
): {
  readonly runtime: SortieRuntime;
  readonly metrics: ReferenceSortieMetrics;
} {
  if (
    isOperationsGenerator(runtime.descriptor.generatorVersion) ||
    isConvoyGenerator(runtime.descriptor.generatorVersion) ||
    isLargeBattlefieldGenerator(runtime.descriptor.generatorVersion) ||
    isLargeOperationsGenerator(runtime.descriptor.generatorVersion) ||
    isCargoGenerator(runtime.descriptor.generatorVersion) ||
    isCheckpointInfrastructureGenerator(runtime.descriptor.generatorVersion) ||
    isWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isStrategicBatteryGenerator(runtime.descriptor.generatorVersion) ||
    isExpandedWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isExpandedForestWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isExpandedDesertExtraFineWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isExpandedForestExtraFineWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isAmmoDropGenerator(runtime.descriptor.generatorVersion) ||
    isCountermeasuresGenerator(runtime.descriptor.generatorVersion) ||
    isFieldObjectivesGenerator(runtime.descriptor.generatorVersion) ||
    isStructureObjectivesGenerator(runtime.descriptor.generatorVersion) ||
    isRecoveryObjectivesGenerator(runtime.descriptor.generatorVersion) ||
    isReconObjectivesGenerator(runtime.descriptor.generatorVersion) ||
    isDefenseObjectivesGenerator(runtime.descriptor.generatorVersion) ||
    isSceneryFireGenerator(runtime.descriptor.generatorVersion) ||
    isAirfieldResponseGenerator(runtime.descriptor.generatorVersion)
  ) {
    return flyOperationsReferenceSortie(runtime, options.maximumTicks ?? MAX_OPERATIONS_REFERENCE_TICKS);
  }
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
      aimPoint = weaponAimPoint(threat);
      input.aim = direction(position, aimPoint);
      if (distance > 30) input.move = direction(position, threat.position);
      if (distance < 14) input.move = direction(threat.position, position);
      const muzzle = { ...position, y: position.y + combatConfig.muzzleOffsetY };
      const impact = findWeaponImpact(runtime.terrain, muzzle, aimPoint, snapshot.combat.threats);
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
          (objective.type === 'rescue' || objective.type === 'retrieve') &&
          snapshot.objectives.find(({ id }) => id === objective.id)?.status !== 'complete',
      );
      const target =
        pending?.type === 'rescue' || pending?.type === 'retrieve'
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

/** A site-aware pilot that exercises gated objectives and deliberate resupply through ordinary inputs. */
function flyOperationsReferenceSortie(
  runtime: SortieRuntime,
  maximumTicks: number,
): {
  readonly runtime: SortieRuntime;
  readonly metrics: ReferenceSortieMetrics;
} {
  const combatConfig = resolveSortieRules(runtime.descriptor).combat;
  const ammoDropId = runtime.generated.combat.ammoDrop?.id;
  const protectionById = new Map(
    (runtime.generated.combat.threats ?? []).map(({ id, protectionClass }) => [id, protectionClass]),
  );
  const hostileWeapons = new Map(
    (runtime.generated.combat.threats ?? [])
      .filter(({ hostileWeapon }) => hostileWeapon !== undefined)
      .map(({ id, hostileWeapon }) => [id, hostileWeapon!] as const),
  );
  const convoyWeapons = new Map(
    (runtime.generated.combat.threats ?? [])
      .filter(({ roadTravel, hostileWeapon }) => roadTravel !== undefined && hostileWeapon !== undefined)
      .map(({ id, hostileWeapon }) => [id, hostileWeapon!] as const),
  );
  const requiredTargetIds = new Set(
    runtime.generated.mission.objectives.flatMap((objective) =>
      objective.type === 'destroy' ? objective.targetIds : [],
    ),
  );
  const structureAimCells = orderStructureAimCells(runtime);
  const hasScanObjectives = runtime.generated.mission.objectives.some(({ type }) => type === 'scan');
  const defense = runtime.generated.combat.defense;
  const waveThreatIds = new Set(defense?.waves.flatMap(({ threatIds }) => threatIds));
  const handlesLargeCheckpoints =
    isLargeOperationsGenerator(runtime.descriptor.generatorVersion) ||
    isCheckpointInfrastructureGenerator(runtime.descriptor.generatorVersion) ||
    isWideHoverPadsGenerator(runtime.descriptor.generatorVersion) ||
    isStrategicBatteryGenerator(runtime.descriptor.generatorVersion);
  let snapshot = runtime.snapshot;
  while (snapshot.status === 'active' && snapshot.combat.tick < maximumTicks) {
    const position = snapshot.combat.flight.position;
    const availableObjectives = runtime.generated.mission.objectives.filter((objective) => {
      const progress = snapshot.objectives.find(({ id }) => id === objective.id);
      return progress?.status !== 'complete' && isObjectiveAvailable(objective, snapshot.objectives);
    });
    const availableTargetIds = objectiveTargets(availableObjectives);
    const requiredThreats = snapshot.combat.threats.filter(
      ({ id, armor }) => armor > 0 && requiredTargetIds.has(id) && availableTargetIds.has(id),
    );
    const structureObjectives = availableObjectives
      .filter((objective) => objective.type === 'destroy-structure')
      .filter(
        ({ id, targetKind }) =>
          targetKind !== 'bridge' ||
          snapshot.objectives.every((progress) => progress.id === id || progress.status === 'complete'),
      );
    const rocketsNeeded =
      structureObjectives.length > 0 || requiredThreats.some(({ id }) => protectionById.get(id) === 'heavy');

    const muzzle = { ...position, y: position.y + combatConfig.muzzleOffsetY };
    function visibleInRange(
      threat: SortieRuntime['snapshot']['combat']['threats'][number],
      range: number,
    ): boolean {
      if (horizontalDistance(threat.position, position) > range) return false;
      const impact = findWeaponImpact(
        runtime.terrain,
        muzzle,
        weaponAimPoint(threat),
        snapshot.combat.threats,
      );
      return impact?.kind === 'threat' && impact.threatId === threat.id;
    }
    const immediateRequiredThreat =
      convoyWeapons.size > 0 ||
      runtime.generated.combat.airfieldResponse !== undefined ||
      handlesLargeCheckpoints
        ? nearest(
            requiredThreats.filter((threat) => {
              const weapon = hostileWeapons.get(threat.id);
              if (!weapon) return false;
              const heavy = protectionById.get(threat.id) === 'heavy';
              if (
                (heavy && snapshot.combat.resources.rockets <= 0) ||
                (!heavy && snapshot.combat.resources.cannonAmmo <= 0)
              ) {
                return false;
              }
              const range = combatConfig.hostileWeapons?.[weapon].detectionRange ?? 0;
              return visibleInRange(threat, range);
            }),
            position,
          )
        : undefined;
    const response = runtime.getAirfieldResponse();
    const responseThreat =
      immediateRequiredThreat === undefined &&
      response &&
      response.phase !== 'ready' &&
      response.phase !== 'destroyed' &&
      snapshot.combat.resources.cannonAmmo > 0
        ? snapshot.combat.threats.find(
            (threat) =>
              threat.id === response.aircraftId &&
              threat.armor > 0 &&
              visibleInRange(threat, Math.min(44, combatConfig.cannon.range)),
          )
        : undefined;
    const checkpointThreat =
      immediateRequiredThreat === undefined &&
      responseThreat === undefined &&
      handlesLargeCheckpoints &&
      snapshot.combat.resources.cannonAmmo > 0
        ? nearest(
            snapshot.combat.threats.filter((threat) => {
              if (!LARGE_CHECKPOINT_THREAT_IDS.has(threat.id) || threat.armor <= 0) return false;
              const weapon = hostileWeapons.get(threat.id);
              if (!weapon) return false;
              const range = combatConfig.hostileWeapons?.[weapon].detectionRange ?? 0;
              return visibleInRange(threat, range);
            }),
            position,
          )
        : undefined;
    const supply =
      immediateRequiredThreat === undefined &&
      responseThreat === undefined &&
      checkpointThreat === undefined &&
      shouldResupply(snapshot.combat.resources, rocketsNeeded)
        ? nearest(
            snapshot.combat.supplies.filter(
              ({ id, collected }) =>
                !collected && (id !== ammoDropId || snapshot.combat.resources.fuelTicks > 3_600),
            ),
            position,
          )
        : undefined;
    const interactionObjectives = availableObjectives.filter(
      (objective) => objective.type === 'rescue' || objective.type === 'retrieve',
    );
    const scanObjectives =
      requiredThreats.length === 0
        ? availableObjectives.filter((objective) => objective.type === 'scan')
        : [];
    const nearbyThreat =
      immediateRequiredThreat === undefined &&
      responseThreat === undefined &&
      checkpointThreat === undefined &&
      supply === undefined &&
      (hasScanObjectives || defense !== undefined || snapshot.combat.resources.armor <= 80)
        ? nearest(
            snapshot.combat.threats.filter((threat) => {
              const weapon = (
                hasScanObjectives || defense !== undefined ? hostileWeapons : convoyWeapons
              ).get(threat.id);
              if (!weapon || threat.armor <= 0) return false;
              const range = combatConfig.hostileWeapons?.[weapon].detectionRange ?? 0;
              return visibleInRange(threat, range);
            }),
            position,
          )
        : undefined;
    const immediateThreat = immediateRequiredThreat ?? responseThreat ?? checkpointThreat ?? nearbyThreat;
    const operationDestination =
      immediateThreat !== undefined
        ? {
            kind: 'threat' as const,
            id: immediateThreat.id,
            position: immediateThreat.position,
            threat: immediateThreat,
          }
        : supply === undefined
          ? nearest<OperationsDestination>(
              [
                ...requiredThreats.map((threat): OperationsDestination => ({
                  kind: 'threat',
                  id: threat.id,
                  position: threat.position,
                  threat,
                })),
                ...structureObjectives.map((objective): OperationsDestination => ({
                  kind: 'structure',
                  id: objective.id,
                  position: objective.targetPosition,
                  structureId: objective.structureId,
                  targetKind: objective.targetKind,
                })),
                ...scanObjectives.map((objective): OperationsDestination => ({
                  kind: 'scan',
                  id: objective.id,
                  position: objective.targetPosition,
                  maximumRange: objective.maximumRange,
                })),
                ...interactionObjectives.map((objective): OperationsDestination => ({
                  kind: 'interaction',
                  id: objective.id,
                  position: objective.pickupPosition,
                })),
              ],
              position,
            )
          : undefined;
    const input: FlightInput = { ...IDLE };
    let aimPoint: WorldVector3 | null = null;
    const defenseState = 'defense' in snapshot.combat ? snapshot.combat.defense : undefined;

    if (defense && (defenseState?.phase === 'ready' || defenseState?.phase === 'active')) {
      // Protect the relay even when the installations or a supply stop are nearby.
      const pursuer = nearest(
        snapshot.combat.threats.filter(
          (threat) =>
            threat.armor > 0 &&
            waveThreatIds.has(threat.id) &&
            visibleInRange(threat, combatConfig.cannon.range),
        ),
        defense.position,
      );
      const distance = horizontalDistance(position, defense.position);
      if (distance > 4) input.move = direction(position, defense.position, Math.min(1, distance / 12));
      const threat = pursuer ?? immediateThreat;
      if (threat && snapshot.combat.resources.cannonAmmo > 0) {
        aimPoint = weaponAimPoint(threat);
        input.aim = direction(position, aimPoint);
        input.firePrimary = true;
      }
    } else if (supply) {
      moveToInteraction(input, position, supply.position);
    } else if (operationDestination?.kind === 'threat') {
      const { threat } = operationDestination;
      const distance = horizontalDistance(threat.position, position);
      aimPoint = weaponAimPoint(threat);
      input.aim = direction(position, aimPoint);
      if (distance > 30) input.move = direction(position, threat.position);
      if (distance < 14) input.move = direction(threat.position, position);
      const terrainBlocked =
        immediateThreat === undefined &&
        findWeaponImpact(runtime.terrain, muzzle, aimPoint, snapshot.combat.threats)?.kind === 'terrain';
      if (distance < 55) {
        const heavy = protectionById.get(threat.id) === 'heavy';
        input.fireSecondary =
          snapshot.combat.resources.rockets > 0 && distance > 12 && (heavy || terrainBlocked);
        input.firePrimary = !heavy || !input.fireSecondary;
        if (terrainBlocked && distance > 14) input.move = direction(position, threat.position);
      }
    } else if (operationDestination?.kind === 'structure') {
      const target = operationDestination.position;
      const distance = horizontalDistance(target, position);
      const bridge = operationDestination.targetKind === 'bridge';
      const approachRange = 23;
      const minimumRange = 13;
      if (distance > approachRange) input.move = direction(position, target);
      if (distance < minimumRange) input.move = direction(target, position);
      const burning =
        'explosives' in snapshot.combat &&
        snapshot.combat.explosives.some(
          ({ id, status }) => id === operationDestination.structureId && status === 'burning',
        );
      if (distance < 34 && !burning) {
        const cells = structureAimCells.get(operationDestination.id)!;
        const aim = findStructureAim(runtime, muzzle, cells);
        if (aim) {
          if (bridge && distance >= minimumRange && distance <= approachRange) {
            input.move = direction(
              position,
              {
                x: position.x + position.z - target.z,
                y: position.y,
                z: position.z + target.x - position.x,
              },
              0.6,
            );
          }
          aimPoint = aim.point;
          input.aim = direction(position, aimPoint);
          input.firePrimary = aim.resistance < combatConfig.cannon.terrainBlastStrength;
          input.fireSecondary =
            distance > minimumRange - 1 &&
            snapshot.combat.resources.rockets > 0 &&
            !snapshot.combat.projectiles.some(({ kind }) => kind === 'rocket');
        } else if (distance >= minimumRange && distance <= approachRange) {
          input.move = direction(position, {
            x: position.x + position.z - target.z,
            y: position.y,
            z: position.z + target.x - position.x,
          });
        }
      }
    } else if (operationDestination?.kind === 'scan') {
      const target = operationDestination.position;
      const distance = Math.hypot(position.x - target.x, position.y - target.y, position.z - target.z);
      const obstruction = runtime.terrain.traceTerrain(position, target);
      if (distance > operationDestination.maximumRange - 2 || obstruction) {
        input.move = direction(position, target);
      } else {
        input.interact = true;
        input.aim = direction(position, target);
        aimPoint = target;
      }
    } else if (operationDestination?.kind === 'interaction') {
      moveToInteraction(input, position, operationDestination.position);
    } else {
      moveToInteraction(input, position, runtime.generated.mission.extractionPosition);
    }

    const countermeasures =
      'countermeasures' in snapshot.combat ? snapshot.combat.countermeasures : undefined;
    const deployCountermeasure =
      (structureAimCells.size > 0 || hasScanObjectives || defense !== undefined) &&
      countermeasures !== undefined &&
      countermeasures.incoming > 0 &&
      countermeasures.charges > 0 &&
      snapshot.combat.tick + 1 >= countermeasures.readyAtTick;
    snapshot = runtime.step(sortieCommand(snapshot, input, aimPoint, deployCountermeasure)).snapshot;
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
      disabledTargets: snapshot.combat.threats
        .filter(({ id, armor }) => armor === 0 && requiredTargetIds.has(id))
        .map(({ id }) => id),
    },
  };
}

type OperationsDestination =
  | {
      readonly kind: 'threat';
      readonly id: string;
      readonly position: WorldVector3;
      readonly threat: SortieRuntime['snapshot']['combat']['threats'][number];
    }
  | {
      readonly kind: 'structure';
      readonly id: string;
      readonly position: WorldVector3;
      readonly structureId: string;
      readonly targetKind: DestroyStructureObjective['targetKind'];
    }
  | {
      readonly kind: 'scan';
      readonly id: string;
      readonly position: WorldVector3;
      readonly maximumRange: number;
    }
  | { readonly kind: 'interaction'; readonly id: string; readonly position: WorldVector3 };

interface StructureAimCells {
  readonly candidates: readonly VoxelCoordinate[];
  readonly owned: ReadonlySet<string>;
}

/** Index only the assigned structures. The pilot moves to another owned cell as blasts open holes. */
function orderStructureAimCells(runtime: SortieRuntime): ReadonlyMap<string, StructureAimCells> {
  const targets = new Map<string, StructureAimCells>();
  const world = runtime.generated.world;
  for (const objective of runtime.generated.mission.objectives) {
    if (objective.type !== 'destroy-structure') continue;
    const structure = runtime.generated.structures.find(({ id }) => id === objective.structureId);
    if (!structure) throw new Error(`Missing owned cells for ${objective.structureId}.`);
    const { x, y, z } = objective.targetPosition;
    const distanceToMarker = (cell: Readonly<VoxelCoordinate>) =>
      (cell.x + 0.5 - x / world.voxelSize) ** 2 +
      (cell.y + 0.5 - y / world.voxelSize) ** 2 +
      (cell.z + 0.5 - z / world.voxelSize) ** 2;
    targets.set(objective.id, {
      candidates: [...structure.cells].sort(
        (a, b) => distanceToMarker(a) - distanceToMarker(b) || b.y - a.y || a.z - b.z || a.x - b.x,
      ),
      owned: new Set(structure.cells.map(voxelKey)),
    });
  }
  return targets;
}

function findStructureAim(runtime: SortieRuntime, muzzle: WorldVector3, cells: StructureAimCells) {
  const { world } = runtime.generated;
  let probes = 0;
  for (const cell of cells.candidates) {
    if (world.getColumnSurfaceHeight(cell.x, cell.z) !== cell.y + 1) continue;
    const point = voxelCenter(cell, world.voxelSize);
    const hit = runtime.terrain.traceTerrain(muzzle, point);
    if (hit && cells.owned.has(voxelKey(hit.voxel))) {
      return { point, resistance: world.getMaterial(hit.materialId)?.blastResistance ?? 1 };
    }
    probes += 1;
    if (probes >= 24) break;
  }
  return undefined;
}

function voxelKey({ x, y, z }: Readonly<VoxelCoordinate>): string {
  return `${x},${y},${z}`;
}

function voxelCenter(cell: Readonly<VoxelCoordinate>, voxelSize: number): WorldVector3 {
  return { x: (cell.x + 0.5) * voxelSize, y: (cell.y + 0.5) * voxelSize, z: (cell.z + 0.5) * voxelSize };
}

function objectiveTargets(objectives: readonly PilotMissionObjective[]): ReadonlySet<string> {
  return new Set(
    objectives.flatMap((objective) => (objective.type === 'destroy' ? objective.targetIds : [])),
  );
}

function shouldResupply(
  resources: Readonly<{ fuelTicks: number; cannonAmmo: number; rockets: number }>,
  rocketsNeeded: boolean,
): boolean {
  return (
    resources.fuelTicks <= 3_600 || resources.cannonAmmo <= 24 || (rocketsNeeded && resources.rockets <= 1)
  );
}

function moveToInteraction(input: FlightInput, position: WorldVector3, target: WorldVector3): void {
  const distance = horizontalDistance(target, position);
  input.hover = distance < 15;
  input.move = direction(position, target, input.hover ? Math.min(1, distance / 4) : 1);
  input.interact = input.hover;
}

function sortieCommand(
  snapshot: SortieRuntime['snapshot'],
  input: FlightInput,
  aimPoint: WorldVector3 | null,
  deployCountermeasure: boolean,
): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: snapshot.combat.tick + 1,
    playerId: snapshot.combat.flight.playerId,
    input: { flight: input, aimPoint, ...(deployCountermeasure ? { deployCountermeasure: true } : {}) },
  };
}

function nearest<T>(
  values: readonly T[],
  position: WorldVector3,
  positionOf: (value: T) => WorldVector3 = (value) => (value as { readonly position: WorldVector3 }).position,
): T | undefined {
  return [...values].sort((first, second) => {
    const distance =
      horizontalDistance(positionOf(first), position) - horizontalDistance(positionOf(second), position);
    if (distance !== 0) return distance;
    return stableCandidateId(first).localeCompare(stableCandidateId(second));
  })[0];
}

function stableCandidateId(value: unknown): string {
  return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
    ? value.id
    : '';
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
