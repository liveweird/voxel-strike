import Ajv2020, { type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';

import contractsSchema from '../schema/contracts.schema.json';
import { CONTRACT_SCHEMA_ID } from './conventions.js';
import type {
  FlightCommand,
  FlightInput,
  FlightSnapshot,
  GameEvent,
  MaterialDefinition,
  MissionDefinition,
} from './types.generated.js';

export interface ContractTypes {
  FlightInput: FlightInput;
  FlightCommand: FlightCommand;
  FlightSnapshot: FlightSnapshot;
  MaterialDefinition: MaterialDefinition;
  MissionDefinition: MissionDefinition;
  GameEvent: GameEvent;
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
  FlightInput: compileContract<FlightInput>('FlightInput'),
  FlightCommand: compileContract<FlightCommand>('FlightCommand'),
  FlightSnapshot: compileContract<FlightSnapshot>('FlightSnapshot'),
  MaterialDefinition: compileContract<MaterialDefinition>('MaterialDefinition'),
  MissionDefinition: compileContract<MissionDefinition>('MissionDefinition'),
  GameEvent: compileContract<GameEvent>('GameEvent'),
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

function validationIssues<Name extends ContractName>(contractName: Name, value: unknown): readonly string[] {
  const validator = validators[contractName] as ValidateFunction<ContractTypes[Name]>;
  if (!validator(value)) {
    return (validator.errors ?? []).map(formatIssue);
  }

  if (contractName === 'MissionDefinition') {
    return validateMissionSemantics(value as MissionDefinition);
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
