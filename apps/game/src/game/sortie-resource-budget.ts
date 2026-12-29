import type { MissionObjective, PlayerResources } from '@voxel-strike/contracts';
import type { CombatDefinition, SupplyDefinition } from '@voxel-strike/simulation';

const BRIDGE_ROCKET_LOADOUT = 6;

export interface SortieResourceBudget {
  readonly initial: Readonly<PlayerResources>;
  readonly capacities: Readonly<PlayerResources>;
  readonly supplies: Readonly<Record<'supply-forward' | 'supply-deep', Readonly<Partial<PlayerResources>>>>;
}

export type MissileAmmunition = Readonly<
  Required<Pick<PlayerResources, 'cannonAmmo' | 'rockets' | 'airToAirMissiles' | 'airToGroundMissiles'>>
>;

/** Apply a versioned resource policy without mutating generated content or its stable placements. */
export function applySortieResourceBudget(
  generated: Readonly<CombatDefinition>,
  budget: Readonly<SortieResourceBudget> | undefined,
  objectives: readonly MissionObjective[] = [],
): CombatDefinition {
  if (budget === undefined) return generated;
  const supplies = generated.supplies?.map((supply) => applySupplyBudget(supply, budget));
  for (const id of Object.keys(budget.supplies) as Array<keyof SortieResourceBudget['supplies']>) {
    if (!supplies?.some((supply) => supply.id === id)) {
      throw new RangeError(`Resource budget references missing generated supply ${id}.`);
    }
  }
  const resources = { ...budget.initial };
  if (
    objectives.some(
      (objective) => objective.type === 'destroy-structure' && objective.targetKind === 'bridge',
    )
  ) {
    resources.rockets = Math.min(
      budget.capacities.rockets,
      Math.max(resources.rockets, BRIDGE_ROCKET_LOADOUT),
    );
  }
  return {
    ...generated,
    resources,
    resourceCapacities: { ...budget.capacities },
    ...(supplies === undefined ? {} : { supplies }),
  };
}

function applySupplyBudget(
  supply: Readonly<SupplyDefinition>,
  budget: Readonly<SortieResourceBudget>,
): SupplyDefinition {
  const resources = budget.supplies[supply.id as keyof SortieResourceBudget['supplies']];
  return resources === undefined ? supply : { ...supply, resources: { ...resources } };
}

/** Refit aircraft and authored ammunition caches for the independent weapon stocks. */
export function applyMissileAmmunition(
  combat: Readonly<CombatDefinition>,
  ammunition: MissileAmmunition,
): CombatDefinition {
  const supplies = combat.supplies?.map((supply) => {
    if ((supply.resources.rockets ?? 0) <= 0) return supply;
    return {
      ...supply,
      resources: { ...supply.resources, rockets: 6, airToAirMissiles: 1, airToGroundMissiles: 2 },
    };
  });
  return {
    ...combat,
    resources: { ...combat.resources, ...ammunition },
    resourceCapacities: { ...combat.resourceCapacities, ...ammunition },
    ...(supplies === undefined ? {} : { supplies }),
  };
}
