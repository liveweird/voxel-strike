import type { PlayerResources } from '@voxel-strike/contracts';
import type { CombatDefinition, SupplyDefinition } from '@voxel-strike/simulation';

export interface SortieResourceBudget {
  readonly initial: Readonly<PlayerResources>;
  readonly capacities: Readonly<PlayerResources>;
  readonly supplies: Readonly<Record<'supply-forward' | 'supply-deep', Readonly<Partial<PlayerResources>>>>;
}

/** Apply a versioned resource policy without mutating generated content or its stable placements. */
export function applySortieResourceBudget(
  generated: Readonly<CombatDefinition>,
  budget: Readonly<SortieResourceBudget> | undefined,
): CombatDefinition {
  if (budget === undefined) return generated;
  const supplies = generated.supplies?.map((supply) => applySupplyBudget(supply, budget));
  for (const id of Object.keys(budget.supplies) as Array<keyof SortieResourceBudget['supplies']>) {
    if (!supplies?.some((supply) => supply.id === id)) {
      throw new RangeError(`Resource budget references missing generated supply ${id}.`);
    }
  }
  return {
    ...generated,
    resources: { ...budget.initial },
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
