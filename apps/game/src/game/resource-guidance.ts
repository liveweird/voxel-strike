import {
  SIMULATION_TICKS_PER_SECOND,
  type PlayerResources,
  type SupplySnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';

export type LowResource = 'armor' | 'fuelTicks' | 'cannonAmmo' | 'rockets';

export const RESOURCE_ADVISORY_THRESHOLDS = Object.freeze({
  armorCapacityPercent: 30,
  fuelSeconds: 60,
  cannonCapacityPercent: 10,
  rockets: 2,
});

export interface ResourceGuidanceDefinition {
  readonly resourceCapacities: Readonly<PlayerResources>;
  readonly supplies?: readonly Readonly<{
    id: string;
    resources: Partial<PlayerResources>;
  }>[];
  readonly cargoDrops?: readonly Readonly<{
    supplyId: string;
    resources: Readonly<Partial<PlayerResources>>;
  }>[];
}

export interface ResourceGuidanceState {
  readonly status: 'active' | 'succeeded' | 'failed';
  readonly flightPosition: Readonly<WorldVector3>;
  readonly resources: Readonly<PlayerResources>;
  readonly supplies: readonly Readonly<SupplySnapshot>[];
}

export interface ResourceAdvisory {
  readonly resource: LowResource;
  readonly message: string;
  readonly supply:
    | Readonly<{
        id: string;
        position: Readonly<WorldVector3>;
        distance: number;
      }>
    | undefined;
}

const PRIORITY: readonly LowResource[] = ['armor', 'fuelTicks', 'cannonAmmo', 'rockets'];
const LABELS: Readonly<Record<LowResource, string>> = {
  armor: 'armor',
  fuelTicks: 'fuel',
  cannonAmmo: 'cannon',
  rockets: 'rockets',
};

/**
 * Select one actionable low-resource warning. Thresholds are inclusive and priority is
 * armor, fuel, cannon, then rockets. Definitions are optional for published legacy sorties.
 */
export function selectResourceAdvisory(
  definition: ResourceGuidanceDefinition,
  state: ResourceGuidanceState,
): ResourceAdvisory | undefined {
  if (state.status !== 'active') return undefined;
  const resource = PRIORITY.find((candidate) => isLow(candidate, definition, state));
  if (resource === undefined) return undefined;

  const definitions = new Map([
    ...(definition.supplies ?? []).map((supply) => [supply.id, supply] as const),
    ...(definition.cargoDrops ?? []).map(
      (cargo) => [cargo.supplyId, { id: cargo.supplyId, resources: cargo.resources }] as const,
    ),
  ]);
  const supply = state.supplies
    .filter((snapshot) => {
      const authored = definitions.get(snapshot.id);
      return !snapshot.collected && (authored?.resources[resource] ?? 0) > 0;
    })
    .map((snapshot) => ({
      id: snapshot.id,
      position: snapshot.position,
      distance: Math.hypot(
        snapshot.position.x - state.flightPosition.x,
        snapshot.position.z - state.flightPosition.z,
      ),
    }))
    .sort((left, right) => left.distance - right.distance || left.id.localeCompare(right.id))[0];
  const label = LABELS[resource];
  return {
    resource,
    supply,
    message: supply ? `Low ${label} · Supply` : `Low ${label} · Resupply unavailable`,
  };
}

function isLow(
  resource: LowResource,
  definition: ResourceGuidanceDefinition,
  state: ResourceGuidanceState,
): boolean {
  const { resources } = state;
  const capacities = definition.resourceCapacities;
  switch (resource) {
    case 'armor':
      return resources.armor * 100 <= capacities.armor * RESOURCE_ADVISORY_THRESHOLDS.armorCapacityPercent;
    case 'fuelTicks':
      return resources.fuelTicks <= RESOURCE_ADVISORY_THRESHOLDS.fuelSeconds * SIMULATION_TICKS_PER_SECOND;
    case 'cannonAmmo':
      return (
        resources.cannonAmmo * 100 <=
        capacities.cannonAmmo * RESOURCE_ADVISORY_THRESHOLDS.cannonCapacityPercent
      );
    case 'rockets':
      return resources.rockets <= RESOURCE_ADVISORY_THRESHOLDS.rockets;
  }
}
