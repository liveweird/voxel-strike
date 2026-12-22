import { SIMULATION_TICKS_PER_SECOND } from '@voxel-strike/contracts';
import type { CargoDropDefinition } from '@voxel-strike/simulation';

import type { GeneratedSortie } from './types.js';

const CARGO_CARRIER_ID = 'road-convoy-leader';
const CARGO_SUPPLY_ID = 'supply-convoy-cargo';
const CARGO_RADIUS = 5;

/** Adds one finite recovery opportunity to a generated convoy, when that convoy exists. */
export function addConvoyCargo(sortie: GeneratedSortie): GeneratedSortie {
  const carrier = sortie.combat.threats?.find(
    ({ id, roadTravel }) => id === CARGO_CARRIER_ID && roadTravel !== undefined,
  );
  if (!carrier) return sortie;
  if (sortie.combat.cargoDrops?.length) {
    throw new Error('Generated sortie already contains convoy cargo.');
  }

  const excludedAreas = sortie.landmarks
    .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
    .map(({ position, radius }) => ({ position: { ...position }, radius }));
  const cargo: CargoDropDefinition = {
    carrierId: carrier.id,
    supplyId: CARGO_SUPPLY_ID,
    radius: CARGO_RADIUS,
    interactionTicks: SIMULATION_TICKS_PER_SECOND,
    resources: {
      fuelTicks: SIMULATION_TICKS_PER_SECOND * 30,
      cannonAmmo: 30,
      rockets: 1,
    },
    excludedAreas,
  };

  return {
    ...sortie,
    combat: {
      ...sortie.combat,
      cargoDrops: [cargo],
    },
  };
}
