import {
  SIMULATION_TICKS_PER_SECOND,
  type AmmoDropSnapshot,
  type MissileMode,
  type PlayerResources,
  type SupplySnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { missileAmmoResource, type MissileAmmoResource } from '@voxel-strike/simulation';

export type LowResource = 'armor' | 'fuelTicks' | 'cannonAmmo' | MissileAmmoResource;

export const RESOURCE_ADVISORY_THRESHOLDS = Object.freeze({
  armorCapacityPercent: 30,
  fuelSeconds: 60,
  cannonCapacityPercent: 10,
  rockets: 2,
  guidedMissiles: 1,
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
  readonly ammoDrop?: Readonly<{
    id: string;
    resources: Readonly<Partial<PlayerResources>>;
  }>;
}

export interface ResourceGuidanceState {
  readonly status: 'active' | 'succeeded' | 'failed';
  readonly flightPosition: Readonly<WorldVector3>;
  readonly resources: Readonly<PlayerResources>;
  readonly supplies: readonly Readonly<SupplySnapshot>[];
  readonly tick?: number;
  readonly ammoDrop?: Readonly<AmmoDropSnapshot>;
  readonly missileMode?: MissileMode;
}

export interface ResourceAdvisory {
  readonly resource: LowResource;
  readonly message: string;
  readonly supply:
    | Readonly<{
        id: string;
        position: Readonly<WorldVector3>;
        distance: number;
        source?: 'cache' | 'ammo-drop';
      }>
    | undefined;
}

const PRIORITY: readonly LowResource[] = ['armor', 'fuelTicks', 'cannonAmmo'];
const LABELS: Readonly<Record<LowResource, string>> = {
  armor: 'armor',
  fuelTicks: 'fuel',
  cannonAmmo: 'cannon',
  rockets: 'rockets',
  airToAirMissiles: 'guided A2A stock',
  airToGroundMissiles: 'guided A2G stock',
};

/**
 * Select one actionable low-resource warning. Thresholds are inclusive and priority is
 * armor, fuel, cannon, then the selected missile stock.
 */
export function selectResourceAdvisory(
  definition: ResourceGuidanceDefinition,
  state: ResourceGuidanceState,
): ResourceAdvisory | undefined {
  if (state.status !== 'active') return undefined;
  const selectedStock = missileAmmoResource(state.resources, state.missileMode ?? 'rocket');
  const resource =
    PRIORITY.find((candidate) => isLow(candidate, definition, state)) ??
    (isLow(selectedStock, definition, state) ? selectedStock : undefined);
  if (resource === undefined) return undefined;

  const definitions = new Map([
    ...(definition.supplies ?? []).map((supply) => [supply.id, supply] as const),
    ...(definition.cargoDrops ?? []).map(
      (cargo) => [cargo.supplyId, { id: cargo.supplyId, resources: cargo.resources }] as const,
    ),
    ...(definition.ammoDrop ? [[definition.ammoDrop.id, definition.ammoDrop] as const] : []),
  ]);
  const supply = state.supplies
    .filter((snapshot) => {
      const authored = definitions.get(snapshot.id);
      return !snapshot.collected && (authored?.resources[resource] ?? 0) > 0;
    })
    .map((snapshot) => {
      const base = {
        id: snapshot.id,
        position: snapshot.position,
        distance: Math.hypot(
          snapshot.position.x - state.flightPosition.x,
          snapshot.position.z - state.flightPosition.z,
        ),
      };
      return snapshot.id === definition.ammoDrop?.id ? { ...base, source: 'ammo-drop' as const } : base;
    })
    .sort((left, right) => left.distance - right.distance || left.id.localeCompare(right.id))[0];
  const label = LABELS[resource];
  if (supply) {
    const isAmmoDrop = 'source' in supply && supply.source === 'ammo-drop';
    return {
      resource,
      supply,
      message: `Low ${label} · ${isAmmoDrop ? 'Ammo drop' : 'Supply'}`,
    };
  }
  const ammoDrop = state.ammoDrop;
  const dropResources = definition.ammoDrop?.resources;
  const dropSupportsResource =
    (resource === 'cannonAmmo' || resource === 'rockets') && (dropResources?.[resource] ?? 0) > 0;
  if (ammoDrop && dropSupportsResource && ammoDrop.phase !== 'exhausted') {
    const distance = Math.hypot(
      ammoDrop.position.x - state.flightPosition.x,
      ammoDrop.position.z - state.flightPosition.z,
    );
    return {
      resource,
      supply: { id: ammoDrop.id, position: ammoDrop.position, distance, source: 'ammo-drop' },
      message: `Low ${label} · ${ammoDropGuidanceLabel(ammoDrop, state.tick ?? 0)}`,
    };
  }
  return {
    resource,
    supply: undefined,
    message: `Low ${label} · Resupply unavailable`,
  };
}

function ammoDropGuidanceLabel(drop: Readonly<AmmoDropSnapshot>, tick: number): string {
  switch (drop.phase) {
    case 'ready':
      return 'Ammo drop';
    case 'descending':
      return 'Ammo drop descending';
    case 'delayed':
      return 'Ammo drop delayed';
    case 'waiting': {
      const ticks = Math.max(0, (drop.phaseEndsAtTick ?? tick) - tick);
      return `Ammo drop in ${Math.ceil(ticks / SIMULATION_TICKS_PER_SECOND)} s`;
    }
    case 'exhausted':
      return 'Resupply unavailable';
  }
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
    case 'airToAirMissiles':
    case 'airToGroundMissiles':
      return (resources[resource] ?? Infinity) <= RESOURCE_ADVISORY_THRESHOLDS.guidedMissiles;
  }
}
