import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import contractsSchema from '../schema/contracts.schema.json';
import { CONTRACT_SCHEMA_ID } from './conventions.js';
import type {
  CombatEvent,
  CombatSnapshot,
  FlightCommand,
  FlightInput,
  FlightSnapshot,
  GameEvent,
  MaterialDefinition,
  MissionDefinition,
  PlayerResources,
  ProjectileSnapshot,
  SortieCommand,
  SortieInput,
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

function validateCombatSnapshotSemantics(snapshot: CombatSnapshot): string[] {
  if (snapshot.status === 'active' && snapshot.failureReason !== null) {
    return ['$.failureReason must be null while status is active'];
  }

  if (snapshot.status === 'failed' && snapshot.failureReason === null) {
    return ['$.failureReason must identify why the sortie failed'];
  }

  return [];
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
