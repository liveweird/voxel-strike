import { SIMULATION_TICKS_PER_SECOND, type StableId, type WorldVector3 } from '@voxel-strike/contracts';
import type { AmmoDropDefinition } from '@voxel-strike/simulation';
import { surfaceHeight } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

const AMMO_DROP_ID = 'ammo-drop-resupply';
const SITE_RADIUS = 6.5;
const INTERACTION_TICKS = Math.round(SIMULATION_TICKS_PER_SECOND * 1.5);
const CANNON_AMMO = 100;
const ROCKETS = 3;
const RESERVED_SITE_IDS = ['pilot-spawn', 'sortie-extraction'] as const satisfies readonly StableId[];

/** Adds recurring ammunition delivery to the two immutable, reserved 1.61 helipads. */
export function addAmmoDrop(sortie: GeneratedSortie): GeneratedSortie {
  if (
    sortie.mission.source.type !== 'seeded' ||
    sortie.mission.source.generatorVersion !== '1.61.0' ||
    sortie.mission.biome !== 'desert' ||
    sortie.world.voxelSize !== 0.5 ||
    sortie.mission.worldSize.x !== 256 ||
    sortie.mission.worldSize.z !== 256
  ) {
    throw new RangeError('Ammo drops require the exact Expanded Desert Fine 1.61.0 input profile.');
  }

  const sites = RESERVED_SITE_IDS.map((id) => reservedSite(sortie, id)) as [WorldVector3, WorldVector3];
  if (horizontalDistance(sites[0], sites[1]) < SITE_RADIUS * 2) {
    throw new Error('Reserved ammo-drop sites do not provide distinct rotor envelopes.');
  }
  const definition: AmmoDropDefinition = Object.freeze({
    id: AMMO_DROP_ID,
    landingSites: Object.freeze(sites.map((site) => Object.freeze(site)) as [WorldVector3, WorldVector3]),
    radius: SITE_RADIUS,
    interactionTicks: INTERACTION_TICKS,
    resources: Object.freeze({ cannonAmmo: CANNON_AMMO, rockets: ROCKETS }),
  });
  return { ...sortie, combat: { ...sortie.combat, ammoDrop: definition } };
}

function reservedSite(sortie: GeneratedSortie, id: StableId): WorldVector3 {
  const landmark = sortie.landmarks.find((candidate) => candidate.id === id);
  if (!landmark) throw new Error(`Ammo-drop generation lacks reserved site ${id}.`);
  const y = surfaceHeight(sortie.world, landmark.position.x, landmark.position.z);
  if (y === undefined) throw new Error(`Reserved ammo-drop site ${id} lacks ground support.`);
  return { x: landmark.position.x, y, z: landmark.position.z };
}

function horizontalDistance(
  left: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  right: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
): number {
  return Math.hypot(left.x - right.x, left.z - right.z);
}
