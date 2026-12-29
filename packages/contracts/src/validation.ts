import { LEGACY_SAVE_FORMAT_VERSION } from './conventions.js';
import { areSortieInputsEqual } from './sortie-input.js';
import type {
  AmmoDropSnapshot,
  CombatSnapshot,
  CountermeasureSnapshot,
  MissionDefinition,
  ObjectiveProgress,
  SortieSave,
  SortieSnapshot,
} from './types.generated.js';
import * as validators from './validators.generated.js';
import type { StandaloneValidationIssue, StandaloneValidator } from './validators.generated.js';

/** Public type mapping derived from the schema-generated validators. */
export type ContractTypes = {
  [Name in keyof typeof validators]: (typeof validators)[Name] extends StandaloneValidator<infer Value>
    ? Value
    : never;
};

export type ContractName = keyof ContractTypes;

export const CONTRACT_NAMES = Object.freeze(Object.keys(validators) as ContractName[]);

function formatIssue(error: StandaloneValidationIssue): string {
  const path = error.instancePath === '' ? '$' : `$${error.instancePath}`;
  return `${path} ${error.message ?? 'is invalid'}`;
}

export class ContractValidationError extends TypeError {
  public readonly issues: readonly string[];

  public constructor(
    public readonly contractName: ContractName,
    issues: readonly string[],
  ) {
    super(`Invalid ${contractName}: ${issues.join('; ')}`);
    this.name = 'ContractValidationError';
    this.issues = [...issues];
  }
}

type MissionPosition = MissionDefinition['spawnPosition'];
type MissionWorldSize = MissionDefinition['worldSize'];

function isWithinWorldBounds(position: MissionPosition, size: MissionWorldSize): boolean {
  return (
    position.x >= 0 &&
    position.x < size.x &&
    position.y >= 0 &&
    position.y < size.y &&
    position.z >= 0 &&
    position.z < size.z
  );
}

function validateMissionSemantics(mission: MissionDefinition): string[] {
  const issues: string[] = [];
  const objectiveIds = new Set<string>();
  const destroyObjectiveIds = new Set(
    mission.objectives.filter((objective) => objective.type === 'destroy').map((objective) => objective.id),
  );

  const checkPosition = (path: string, position: MissionPosition): void => {
    if (!isWithinWorldBounds(position, mission.worldSize)) {
      issues.push(
        `${path} is outside world bounds [0, ${mission.worldSize.x}) x [0, ${mission.worldSize.y}) x [0, ${mission.worldSize.z})`,
      );
    }
  };

  checkPosition('$.spawnPosition', mission.spawnPosition);
  checkPosition('$.extractionPosition', mission.extractionPosition);

  mission.objectives.forEach((objective, index) => {
    const path = `$.objectives/${index}`;
    if (objectiveIds.has(objective.id)) {
      issues.push(`${path}/id is a duplicate objective id: ${objective.id}`);
    } else {
      objectiveIds.add(objective.id);
    }
    if (objective.type === 'destroy' && objective.requiredCount > objective.targetIds.length) {
      issues.push(
        `${path}/requiredCount (${objective.requiredCount}) exceeds targetIds length (${objective.targetIds.length})`,
      );
    }
    if (objective.type === 'destroy-structure') {
      checkPosition(`${path}/targetPosition`, objective.targetPosition);
      if (objective.requiredRemovedVoxels > objective.initialVoxelCount) {
        issues.push(
          `${path}/requiredRemovedVoxels (${objective.requiredRemovedVoxels}) exceeds initialVoxelCount (${objective.initialVoxelCount})`,
        );
      }
    }
    if (objective.type === 'scan') {
      checkPosition(`${path}/targetPosition`, objective.targetPosition);
      if (objective.framingRadius > objective.maximumRange) {
        issues.push(`${path}/framingRadius must not exceed maximumRange`);
      }
    }
    if (objective.type === 'defend') {
      checkPosition(`${path}/targetPosition`, objective.targetPosition);
    }
    if (objective.type === 'rescue' || objective.type === 'retrieve') {
      checkPosition(`${path}/pickupPosition`, objective.pickupPosition);
      objective.prerequisiteIds?.forEach((prerequisiteId, prerequisiteIndex) => {
        if (!destroyObjectiveIds.has(prerequisiteId)) {
          issues.push(
            `${path}/prerequisiteIds/${prerequisiteIndex} must reference a destroy objective: ${prerequisiteId}`,
          );
        }
      });
    }
  });
  return issues;
}

function validateCombatSnapshotSemantics(snapshot: CombatSnapshot, path = '$'): string[] {
  const issues: string[] = [];
  if (snapshot.status === 'active' && snapshot.failureReason !== null) {
    issues.push(`${path}.failureReason must be null while status is active`);
  }
  if (snapshot.status === 'failed' && snapshot.failureReason === null) {
    issues.push(`${path}.failureReason must identify why the sortie failed`);
  }
  if ('explosives' in snapshot) {
    const ids = new Set<string>();
    snapshot.explosives.forEach((explosive, index) => {
      const explosivePath = `${path}.explosives/${index}`;
      if (ids.has(explosive.id)) issues.push(`${explosivePath}/id is a duplicate explosive id`);
      ids.add(explosive.id);
      if (explosive.remainingVoxelCount > explosive.initialVoxelCount) {
        issues.push(`${explosivePath}/remainingVoxelCount must not exceed initialVoxelCount`);
      }
      const shouldHaveFuse = explosive.status === 'burning';
      if ((explosive.readyAtTick !== null) !== shouldHaveFuse) {
        issues.push(`${explosivePath}/readyAtTick must be set exactly while status is burning`);
      }
      if (explosive.status === 'detonated' && explosive.remainingVoxelCount !== 0) {
        issues.push(`${explosivePath}/remainingVoxelCount must be zero after detonation`);
      }
    });
  }
  if ('ammoDrop' in snapshot && snapshot.ammoDrop) {
    issues.push(...validateAmmoDropProgress(snapshot.ammoDrop, snapshot, `${path}.ammoDrop`));
  }
  if ('countermeasures' in snapshot && snapshot.countermeasures) {
    issues.push(...validateCountermeasures(snapshot.countermeasures, snapshot, `${path}.countermeasures`));
  }
  if ('sceneryFires' in snapshot && snapshot.sceneryFires) {
    const ids = new Set<string>();
    snapshot.sceneryFires.forEach((fire, index) => {
      const firePath = `${path}.sceneryFires/${index}`;
      if (ids.has(fire.id)) issues.push(`${firePath}/id is a duplicate scenery owner id`);
      ids.add(fire.id);
      if (fire.ignitedAtTick > snapshot.tick || fire.expiresAtTick <= snapshot.tick) {
        issues.push(`${firePath} must be active at the snapshot tick`);
      }
    });
  }
  if ('defense' in snapshot && snapshot.defense) {
    const {
      phase,
      targetHealth,
      maximumTargetHealth,
      ticksRemaining,
      nextWaveTicks,
      wavesArrived,
      totalWaves,
    } = snapshot.defense;
    if (targetHealth > maximumTargetHealth || (targetHealth === 0) !== (phase === 'lost')) {
      issues.push(`${path}.defense target health must be within capacity and zero exactly on loss`);
    }
    if (wavesArrived > totalWaves || (phase === 'held' && wavesArrived !== totalWaves)) {
      issues.push(`${path}.defense wave arrivals must match the bounded schedule`);
    }
    const terminal = phase === 'held' || phase === 'lost';
    if ((terminal || wavesArrived === totalWaves) !== (nextWaveTicks === null)) {
      issues.push(`${path}.defense next wave requires a remaining wave and an ongoing defense`);
    }
    if ((phase === 'held' && ticksRemaining !== 0) || (!terminal && ticksRemaining === 0)) {
      issues.push(`${path}.defense remaining time must match its phase`);
    }
    if (phase === 'ready' && (wavesArrived !== 0 || targetHealth !== maximumTargetHealth)) {
      issues.push(`${path}.defense must start at full health with no waves arrived`);
    }
  }
  return issues;
}

function validateCountermeasures(
  countermeasures: CountermeasureSnapshot,
  snapshot: CombatSnapshot,
  path: string,
): string[] {
  const { charges, maxCharges, decoy, incoming, readyAtTick } = countermeasures;
  const issues: string[] = [];
  if (charges > maxCharges) issues.push(`${path}/charges exceeds maxCharges`);
  const divertedIds = decoy?.divertedProjectileIds ?? [];
  if (incoming + divertedIds.length > snapshot.projectiles.length) {
    issues.push(`${path} incoming and diverted projectiles exceed active projectiles`);
  }
  if (decoy) {
    if (decoy.deployedAtTick > snapshot.tick || decoy.expiresAtTick <= snapshot.tick) {
      issues.push(`${path}/decoy must be active at the snapshot tick`);
    }
    if (decoy.expiresAtTick > readyAtTick) {
      issues.push(`${path}/readyAtTick must be at or after decoy expiry`);
    }
    const activeIds = new Set(snapshot.projectiles.map(({ id }) => id));
    if (divertedIds.length > 12 || divertedIds.some((id) => !activeIds.has(id))) {
      issues.push(`${path}/decoy/divertedProjectileIds must identify up to 12 active projectiles`);
    }
  }
  return issues;
}

function validateAmmoDropProgress(drop: AmmoDropSnapshot, snapshot: CombatSnapshot, path: string): string[] {
  const issues: string[] = [];
  const timed = drop.phase === 'waiting' || drop.phase === 'descending' || drop.phase === 'delayed';
  const deadline = drop.phaseEndsAtTick;
  if (drop.phaseStartedAtTick > snapshot.tick) {
    issues.push(`${path}/phaseStartedAtTick must not exceed the snapshot tick`);
  }
  if (timed ? deadline === null || deadline <= snapshot.tick : deadline !== null) {
    issues.push(`${path}/phaseEndsAtTick must be in the future exactly during timed phases`);
  }
  if (
    drop.deliveriesCollected > drop.deliveriesTotal ||
    (drop.phase === 'exhausted') !== (drop.deliveriesCollected === drop.deliveriesTotal)
  ) {
    issues.push(`${path}/phase must be exhausted exactly when all deliveries were collected`);
  }
  const crates = snapshot.supplies.filter(({ id }) => id === drop.id);
  if (drop.phase === 'ready' ? crates.length !== 1 || crates[0]?.collected : crates.length !== 0) {
    issues.push(`${path}/id must identify one collectible supply exactly during the ready phase`);
  }
  return issues;
}

function validateObjectiveProgressSemantics(progress: ObjectiveProgress, path = '$'): string[] {
  const issues: string[] = [];
  if (progress.completedCount > progress.requiredCount) {
    issues.push(`${path}.completedCount must not exceed requiredCount`);
  }
  if (progress.interactionTicks > progress.requiredInteractionTicks) {
    issues.push(`${path}.interactionTicks must not exceed requiredInteractionTicks`);
  }
  const countIsComplete = progress.completedCount === progress.requiredCount;
  if ((progress.status === 'complete') !== countIsComplete) {
    issues.push(`${path}.status must be complete exactly when completedCount equals requiredCount`);
  }
  if (progress.type === 'destroy' || progress.type === 'destroy-structure' || progress.type === 'defend') {
    if (progress.type === 'defend' && progress.requiredCount !== 1) {
      issues.push(`${path}.requiredCount must be one for defend`);
    }
    if (progress.scanState !== undefined) {
      issues.push(`${path}.scanState is only valid for scan`);
    }
    if (progress.interactionTicks !== 0 || progress.requiredInteractionTicks !== 0) {
      issues.push(
        `${path}.interactionTicks and requiredInteractionTicks must both be zero for count-only objectives`,
      );
    }
  } else if (progress.type === 'scan') {
    if (progress.requiredCount !== 1) {
      issues.push(`${path}.requiredCount must be one for scan`);
    }
    if (progress.requiredInteractionTicks === 0) {
      issues.push(`${path}.requiredInteractionTicks must be positive for scan`);
    }
    if (progress.scanState === undefined) {
      issues.push(`${path}.scanState is required for scan`);
    } else if (countIsComplete !== (progress.scanState === 'captured')) {
      issues.push(`${path}.completion must match captured scan state`);
    }
    if (
      progress.scanState === 'captured' &&
      progress.interactionTicks !== progress.requiredInteractionTicks
    ) {
      issues.push(`${path}.captured scan must retain its exact required interaction duration`);
    } else if (
      progress.scanState === 'scanning' &&
      (progress.interactionTicks < 1 || progress.interactionTicks >= progress.requiredInteractionTicks)
    ) {
      issues.push(`${path}.scanning progress must be within its unfinished interaction duration`);
    } else if (
      progress.scanState !== undefined &&
      progress.scanState !== 'captured' &&
      progress.interactionTicks >= progress.requiredInteractionTicks
    ) {
      issues.push(`${path}.${progress.scanState} scan must remain below its completion duration`);
    }
    if (progress.scanState === 'lost' && progress.interactionTicks !== 0) {
      issues.push(`${path}.lost scan must have zero interaction progress`);
    }
  } else {
    if (progress.scanState !== undefined) {
      issues.push(`${path}.scanState is only valid for scan`);
    }
    if (progress.requiredCount !== 1) {
      issues.push(`${path}.requiredCount must be one for ${progress.type}`);
    }
    if (progress.requiredInteractionTicks === 0) {
      issues.push(`${path}.requiredInteractionTicks must be positive for ${progress.type}`);
    }
    if (countIsComplete !== (progress.interactionTicks === progress.requiredInteractionTicks)) {
      issues.push(`${path}.completion must match the required interaction duration`);
    }
  }
  return issues;
}

function validateSortieSnapshotSemantics(snapshot: SortieSnapshot): string[] {
  const issues = validateCombatSnapshotSemantics(snapshot.combat, '$.combat');
  const objectiveIds = new Set<string>();
  snapshot.objectives.forEach((objective, index) => {
    const path = `$.objectives/${index}`;
    issues.push(...validateObjectiveProgressSemantics(objective, path));
    if (objectiveIds.has(objective.id)) {
      issues.push(`${path}/id is a duplicate objective id: ${objective.id}`);
    } else {
      objectiveIds.add(objective.id);
    }
  });
  if (snapshot.extractionTicks > snapshot.requiredExtractionTicks) {
    issues.push('$.extractionTicks must not exceed requiredExtractionTicks');
  }
  const allObjectivesComplete = snapshot.objectives.every((objective) => objective.status === 'complete');
  if ((!allObjectivesComplete || snapshot.status === 'failed') && snapshot.extractionTicks !== 0) {
    issues.push(
      '$.extractionTicks must be zero unless all objectives are complete and the sortie has not failed',
    );
  }
  const successRequirementsMet =
    allObjectivesComplete && snapshot.extractionTicks === snapshot.requiredExtractionTicks;
  if ((snapshot.status === 'succeeded') !== successRequirementsMet) {
    issues.push(
      '$.status must be succeeded exactly when every objective and the extraction requirement are complete',
    );
  }
  const combatFailed = snapshot.combat.status === 'failed';
  const objectiveFailed =
    snapshot.objectives.some((objective) => objective.type === 'scan' && objective.scanState === 'lost') ||
    (snapshot.combat.formatVersion === '3.0.0' && snapshot.combat.defense?.phase === 'lost');
  const sortieFailed = snapshot.status === 'failed';
  if (sortieFailed !== (combatFailed || objectiveFailed)) {
    issues.push('$.status must be failed exactly when combat or a required objective has failed');
  }
  return issues;
}

function isValidUtcCalendarDate(timestamp: string): boolean {
  const [date] = timestamp.split('T');
  const [yearText, monthText, dayText] = date?.split('-') ?? [];
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return Number.isInteger(year) && day >= 1 && day <= (daysInMonth[month - 1] ?? 0);
}

function validateSortieSaveSemantics(save: SortieSave): string[] {
  const issues: string[] = [];
  const totalCommands = save.commandRuns.reduce((total, run) => total + run.count, 0);
  if (totalCommands !== save.lastTick) {
    issues.push('$.commandRuns counts must sum exactly to lastTick');
  }
  if ((save.commandRuns.length === 0) !== (save.lastTick === 0)) {
    issues.push('$.commandRuns must be empty exactly when lastTick is zero');
  }
  if (totalCommands > 72000) {
    issues.push('$.commandRuns total must not exceed 72000 ticks');
  }
  if (
    save.formatVersion === LEGACY_SAVE_FORMAT_VERSION &&
    save.commandRuns.some(({ input }) => input.deployCountermeasure)
  ) {
    issues.push('$.commandRuns cannot deploy countermeasures in legacy saves');
  }
  if (
    save.formatVersion === LEGACY_SAVE_FORMAT_VERSION &&
    save.commandRuns.some(
      ({ input }) => input.missileMode !== undefined || input.missileAimPoint !== undefined,
    )
  ) {
    issues.push('$.commandRuns cannot select guided missile controls in legacy saves');
  }
  for (let index = 1; index < save.commandRuns.length; index += 1) {
    if (areSortieInputsEqual(save.commandRuns[index - 1].input, save.commandRuns[index].input)) {
      issues.push(`$.commandRuns/${index} must merge with the adjacent command run before it`);
    }
  }
  if (!isValidUtcCalendarDate(save.savedAt)) {
    issues.push('$.savedAt must contain a valid UTC calendar date');
  }
  return issues;
}

function validationIssues<Name extends ContractName>(contractName: Name, value: unknown): readonly string[] {
  const validator = validators[contractName];
  if (!validator(value)) {
    return (validator.errors ?? []).map(formatIssue);
  }
  if (contractName === 'MissionDefinition') {
    return validateMissionSemantics(value as MissionDefinition);
  }
  if (contractName === 'CombatSnapshot') {
    return validateCombatSnapshotSemantics(value as CombatSnapshot);
  }
  if (contractName === 'ObjectiveProgress') {
    return validateObjectiveProgressSemantics(value as ObjectiveProgress);
  }
  if (contractName === 'SortieSnapshot') {
    return validateSortieSnapshotSemantics(value as SortieSnapshot);
  }
  if (contractName === 'SortieSave') {
    return validateSortieSaveSemantics(value as SortieSave);
  }
  return [];
}

/** Validate untrusted data once, where it crosses into the trusted game domain. */
export function validateContract<Name extends ContractName>(
  contractName: Name,
  value: unknown,
): value is ContractTypes[Name] {
  return validationIssues(contractName, value).length === 0;
}

/** Validate and narrow untrusted data, throwing actionable boundary errors on failure. */
export function assertContract<Name extends ContractName>(
  contractName: Name,
  value: unknown,
): asserts value is ContractTypes[Name] {
  const issues = validationIssues(contractName, value);
  if (issues.length > 0) {
    throw new ContractValidationError(contractName, issues);
  }
}
