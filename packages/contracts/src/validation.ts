import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import contractsSchema from '../schema/contracts.schema.json';
import { CONTRACT_SCHEMA_ID } from './conventions.js';
import { areSortieInputsEqual } from './sortie-input.js';
import type {
  CombatEvent,
  CombatSnapshot,
  FlightCommand,
  FlightInput,
  FlightSnapshot,
  GameEvent,
  MaterialDefinition,
  MissionDefinition,
  ObjectiveProgress,
  PlayerResources,
  ProjectileSnapshot,
  SortieCommand,
  SortieCommandRun,
  SortieCompleted,
  SortieEvent,
  SortieInput,
  SortieSave,
  SortieSnapshot,
  StableId,
  SupplySnapshot,
  ThreatSnapshot,
} from './types.generated.js';

export interface ContractTypes {
  StableId: StableId;
  FlightInput: FlightInput;
  FlightCommand: FlightCommand;
  FlightSnapshot: FlightSnapshot;
  MaterialDefinition: MaterialDefinition;
  MissionDefinition: MissionDefinition;
  GameEvent: GameEvent;
  SortieInput: SortieInput;
  SortieCommand: SortieCommand;
  PlayerResources: PlayerResources;
  ThreatSnapshot: ThreatSnapshot;
  ProjectileSnapshot: ProjectileSnapshot;
  SupplySnapshot: SupplySnapshot;
  CombatSnapshot: CombatSnapshot;
  CombatEvent: CombatEvent;
  ObjectiveProgress: ObjectiveProgress;
  SortieSnapshot: SortieSnapshot;
  SortieCompleted: SortieCompleted;
  SortieEvent: SortieEvent;
  SortieCommandRun: SortieCommandRun;
  SortieSave: SortieSave;
}

export type ContractName = keyof ContractTypes;

const ajv = new Ajv2020({
  allErrors: true,
  strict: true,
  strictNumbers: true,
});

ajv.addSchema(contractsSchema);

function compileContract<T>(definitionName: ContractName): ValidateFunction<T> {
  return ajv.compile<T>({ $ref: `${CONTRACT_SCHEMA_ID}#/$defs/${definitionName}` });
}

const validators = {
  StableId: compileContract<StableId>('StableId'),
  FlightInput: compileContract<FlightInput>('FlightInput'),
  FlightCommand: compileContract<FlightCommand>('FlightCommand'),
  FlightSnapshot: compileContract<FlightSnapshot>('FlightSnapshot'),
  MaterialDefinition: compileContract<MaterialDefinition>('MaterialDefinition'),
  MissionDefinition: compileContract<MissionDefinition>('MissionDefinition'),
  GameEvent: compileContract<GameEvent>('GameEvent'),
  SortieInput: compileContract<SortieInput>('SortieInput'),
  SortieCommand: compileContract<SortieCommand>('SortieCommand'),
  PlayerResources: compileContract<PlayerResources>('PlayerResources'),
  ThreatSnapshot: compileContract<ThreatSnapshot>('ThreatSnapshot'),
  ProjectileSnapshot: compileContract<ProjectileSnapshot>('ProjectileSnapshot'),
  SupplySnapshot: compileContract<SupplySnapshot>('SupplySnapshot'),
  CombatSnapshot: compileContract<CombatSnapshot>('CombatSnapshot'),
  CombatEvent: compileContract<CombatEvent>('CombatEvent'),
  ObjectiveProgress: compileContract<ObjectiveProgress>('ObjectiveProgress'),
  SortieSnapshot: compileContract<SortieSnapshot>('SortieSnapshot'),
  SortieCompleted: compileContract<SortieCompleted>('SortieCompleted'),
  SortieEvent: compileContract<SortieEvent>('SortieEvent'),
  SortieCommandRun: compileContract<SortieCommandRun>('SortieCommandRun'),
  SortieSave: compileContract<SortieSave>('SortieSave'),
} satisfies { [Name in ContractName]: ValidateFunction<ContractTypes[Name]> };

function formatIssue(error: ErrorObject): string {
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

    if (objective.type === 'rescue' || objective.type === 'retrieve') {
      checkPosition(`${path}/pickupPosition`, objective.pickupPosition);
    }
  });

  return issues;
}

function validateCombatSnapshotSemantics(snapshot: CombatSnapshot, path = '$'): string[] {
  if (snapshot.status === 'active' && snapshot.failureReason !== null) {
    return [`${path}.failureReason must be null while status is active`];
  }

  if (snapshot.status === 'failed' && snapshot.failureReason === null) {
    return [`${path}.failureReason must identify why the sortie failed`];
  }

  return [];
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

  if (progress.type === 'destroy') {
    if (progress.interactionTicks !== 0 || progress.requiredInteractionTicks !== 0) {
      issues.push(`${path}.interactionTicks and requiredInteractionTicks must both be zero for destroy`);
    }
  } else {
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
  const sortieFailed = snapshot.status === 'failed';
  if (combatFailed !== sortieFailed) {
    issues.push('$.combat.status must be failed exactly when sortie status is failed');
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
  const validator = validators[contractName] as ValidateFunction<ContractTypes[Name]>;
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
