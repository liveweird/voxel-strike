/**
 * Generated from schema/contracts.schema.json by scripts/generate-validators.mjs.
 * Do not edit by hand.
 */
import type * as Contracts from './types.generated.js';

export interface StandaloneValidationIssue {
  readonly instancePath: string;
  readonly message?: string;
}

export interface StandaloneValidator<T = unknown> {
  (value: unknown): value is T;
  readonly errors: readonly StandaloneValidationIssue[] | null;
}

export const StableId: StandaloneValidator<Contracts.StableId>;
export const FlightInput: StandaloneValidator<Contracts.FlightInput>;
export const FlightCommand: StandaloneValidator<Contracts.FlightCommand>;
export const FlightSnapshot: StandaloneValidator<Contracts.FlightSnapshot>;
export const MaterialDefinition: StandaloneValidator<Contracts.MaterialDefinition>;
export const MissionDefinition: StandaloneValidator<Contracts.MissionDefinition>;
export const GameEvent: StandaloneValidator<Contracts.GameEvent>;
export const SortieInput: StandaloneValidator<Contracts.SortieInput>;
export const SortieCommand: StandaloneValidator<Contracts.SortieCommand>;
export const PlayerResources: StandaloneValidator<Contracts.PlayerResources>;
export const VehicleHitBoxes: StandaloneValidator<Contracts.VehicleHitBoxes>;
export const ThreatSnapshot: StandaloneValidator<Contracts.ThreatSnapshot>;
export const ProjectileSnapshot: StandaloneValidator<Contracts.ProjectileSnapshot>;
export const SupplySnapshot: StandaloneValidator<Contracts.SupplySnapshot>;
export const CombatSnapshot: StandaloneValidator<Contracts.CombatSnapshot>;
export const CombatEvent: StandaloneValidator<Contracts.CombatEvent>;
export const ObjectiveProgress: StandaloneValidator<Contracts.ObjectiveProgress>;
export const SortieSnapshot: StandaloneValidator<Contracts.SortieSnapshot>;
export const SortieCompleted: StandaloneValidator<Contracts.SortieCompleted>;
export const SortieEvent: StandaloneValidator<Contracts.SortieEvent>;
export const SortieCommandRun: StandaloneValidator<Contracts.SortieCommandRun>;
export const SortieSave: StandaloneValidator<Contracts.SortieSave>;
