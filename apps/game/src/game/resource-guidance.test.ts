import type { PlayerResources, SupplySnapshot, WorldVector3 } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import {
  selectResourceAdvisory,
  type ResourceGuidanceDefinition,
  type ResourceGuidanceState,
} from './resource-guidance';

const capacities: PlayerResources = { armor: 100, fuelTicks: 18_000, cannonAmmo: 500, rockets: 16 };
const definitions: ResourceGuidanceDefinition = {
  resourceCapacities: capacities,
  supplies: [
    { id: 'near', resources: { fuelTicks: 600, cannonAmmo: 100, rockets: 2 } },
    { id: 'far', resources: { armor: 20, fuelTicks: 600, cannonAmmo: 100, rockets: 2 } },
  ],
  cargoDrops: [{ supplyId: 'cargo', resources: { fuelTicks: 1_800, cannonAmmo: 30, rockets: 1 } }],
};

describe('resource guidance', () => {
  it('stays absent while resources are healthy', () => {
    expect(selectResourceAdvisory(definitions, state())).toBeUndefined();
  });

  it.each([
    ['armor', { armor: 30 }],
    ['fuelTicks', { fuelTicks: 3_600 }],
    ['cannonAmmo', { cannonAmmo: 50 }],
    ['rockets', { rockets: 2 }],
  ] as const)('includes the %s threshold', (resource, resources) => {
    expect(selectResourceAdvisory(definitions, state(resources))?.resource).toBe(resource);
  });

  it('uses armor, fuel, cannon and rockets priority order', () => {
    const allLow = state({ armor: 30, fuelTicks: 3_600, cannonAmmo: 50, rockets: 2 });
    expect(selectResourceAdvisory(definitions, allLow)?.resource).toBe('armor');
    expect(
      selectResourceAdvisory(definitions, state({ fuelTicks: 3_600, cannonAmmo: 50, rockets: 2 }))?.resource,
    ).toBe('fuelTicks');
    expect(selectResourceAdvisory(definitions, state({ cannonAmmo: 50, rockets: 2 }))?.resource).toBe(
      'cannonAmmo',
    );
  });

  it('chooses the nearest uncollected cache that replenishes the selected resource', () => {
    expect(selectResourceAdvisory(definitions, state({ fuelTicks: 3_600 }))).toMatchObject({
      resource: 'fuelTicks',
      supply: { id: 'near', distance: 5 },
    });
    const advisory = selectResourceAdvisory(definitions, state({ armor: 30 }));
    expect(advisory).toMatchObject({ resource: 'armor', supply: { id: 'far', distance: 20 } });

    const collectedFar = state({ armor: 30 }, [{ ...supply('far', 20), collected: true }, supply('near', 5)]);
    expect(selectResourceAdvisory(definitions, collectedFar)).toMatchObject({
      resource: 'armor',
      supply: undefined,
      message: 'Low armor · Resupply unavailable',
    });
  });

  it('guides to a cache with the selected guided stock while keeping survival resources ahead of it', () => {
    const stocks = { airToAirMissiles: 7, airToGroundMissiles: 10 };
    const definition = {
      ...definitions,
      resourceCapacities: { ...capacities, ...stocks },
      supplies: [
        { id: 'near', resources: { rockets: 6, airToGroundMissiles: 2 } },
        { id: 'far', resources: { armor: 20, airToAirMissiles: 1 } },
      ],
    };
    const airToAirLow = {
      ...state({ ...stocks, airToAirMissiles: 1 }),
      missileMode: 'guided-a2a' as const,
    };
    expect(selectResourceAdvisory(definition, airToAirLow)).toMatchObject({
      resource: 'airToAirMissiles',
      message: 'Low guided A2A stock · Supply',
      supply: { id: 'far' },
    });
    expect(selectResourceAdvisory(definition, { ...airToAirLow, missileMode: 'guided-a2g' })).toBeUndefined();
    expect(
      selectResourceAdvisory(definition, {
        ...airToAirLow,
        resources: { ...airToAirLow.resources, armor: 30 },
      })?.resource,
    ).toBe('armor');
  });

  it('routes a shared legacy loadout to rocket supplies even when a guided mode is selected', () => {
    expect(
      selectResourceAdvisory(definitions, { ...state({ rockets: 1 }), missileMode: 'guided-a2g' }),
    ).toMatchObject({ resource: 'rockets', supply: { id: 'near' } });
  });

  it('reports unavailable when all capable caches are consumed or legacy definitions have none', () => {
    const consumed = state(
      { fuelTicks: 3_600 },
      [supply('near', 5), supply('far', 20)].map((cache) => ({ ...cache, collected: true })),
    );
    expect(selectResourceAdvisory(definitions, consumed)?.supply).toBeUndefined();
    expect(selectResourceAdvisory({ resourceCapacities: capacities }, state({ rockets: 2 }))).toMatchObject({
      resource: 'rockets',
      supply: undefined,
    });
  });

  it('guides only to cargo that has become an available supply snapshot', () => {
    const pending = state({ fuelTicks: 3_600 }, [supply('near', 5), supply('far', 20)]);
    expect(selectResourceAdvisory(definitions, pending)?.supply?.id).toBe('near');

    const available = state({ fuelTicks: 3_600 }, [supply('cargo', 4), supply('near', 5)]);
    expect(selectResourceAdvisory(definitions, available)?.supply).toMatchObject({
      id: 'cargo',
      distance: 4,
    });

    const collected = state({ fuelTicks: 3_600 }, [{ ...supply('cargo', 4), collected: true }]);
    expect(selectResourceAdvisory(definitions, collected)).toMatchObject({
      supply: undefined,
      message: 'Low fuel · Resupply unavailable',
    });
  });

  it('clears for terminal sorties', () => {
    expect(selectResourceAdvisory(definitions, state({ armor: 0 }, undefined, 'failed'))).toBeUndefined();
    expect(
      selectResourceAdvisory(definitions, state({ rockets: 0 }, undefined, 'succeeded')),
    ).toBeUndefined();
  });

  it('clears after resupply moves the resource above its threshold', () => {
    expect(selectResourceAdvisory(definitions, state({ armor: 30 }))).toBeDefined();
    expect(
      selectResourceAdvisory(
        definitions,
        state({ armor: 60 }, [supply('near', 5), { ...supply('far', 20), collected: true }]),
      ),
    ).toBeUndefined();
  });
});

function state(
  resources: Partial<PlayerResources> = {},
  supplies: SupplySnapshot[] = [supply('near', 5), supply('far', 20)],
  status: ResourceGuidanceState['status'] = 'active',
): ResourceGuidanceState {
  return {
    status,
    flightPosition: position(0),
    resources: { ...capacities, ...resources },
    supplies,
  };
}

function supply(id: string, x: number): SupplySnapshot {
  return { id, position: position(x), radius: 3, collected: false, interactionTicks: 0 };
}

function position(x: number): WorldVector3 {
  return { x, y: 1, z: 0 };
}
