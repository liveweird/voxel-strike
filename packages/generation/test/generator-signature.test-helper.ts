import type { VoxelWorld } from '@voxel-strike/voxels';

import type { GeneratedSortie } from '../src/index.js';

export interface GeneratorSignature<Layout extends string = string> {
  readonly seed: number;
  readonly layout: Layout;
  readonly destroyTargets: readonly string[];
  readonly patrolWaypoints: readonly string[];
  readonly occupiedVoxels: number;
  readonly worldHash: number;
  readonly missionHash: number;
  readonly combatHash: number;
  readonly structuresHash: number;
  readonly structureCount: number;
  readonly structureCellCount: number;
}

/** Fixed traversal and normalization used by published generator compatibility fixtures. */
export function generatorSignature<Layout extends string>(
  sortie: GeneratedSortie,
  layout: Layout,
): GeneratorSignature<Layout> {
  const patrol = sortie.combat.threats?.find(({ id }) => id === 'patrol-scout');
  if (patrol?.patrol === undefined) throw new Error('Expected generated patrol scout.');
  const destroy = sortie.mission.objectives.find(({ type }) => type === 'destroy');
  if (destroy?.type !== 'destroy') throw new Error('Expected generated destroy objective.');
  return {
    seed: sortie.mission.seed,
    layout,
    destroyTargets: destroy.targetIds,
    patrolWaypoints: patrol.patrol.waypoints.map(({ x, z }) => `${x},${z}`),
    occupiedVoxels: sortie.world.getStats().occupiedVoxels,
    worldHash: voxelWorldHash(sortie.world),
    missionHash: canonicalHash(sortie.mission),
    combatHash: canonicalHash(sortie.combat),
    structuresHash: canonicalHash(sortie.structures),
    structureCount: sortie.structures.length,
    structureCellCount: sortie.structures.reduce((total, structure) => total + structure.cells.length, 0),
  };
}

function voxelWorldHash(world: VoxelWorld): number {
  let hash = 0x811c_9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1) {
    for (let y = 0; y < world.dimensions.y; y += 1) {
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash = Math.imul(hash ^ world.getVoxel(x, y, z), 0x0100_0193);
      }
    }
  }
  return hash >>> 0;
}

export function canonicalHash(value: unknown): number {
  const text = JSON.stringify(normalize(value));
  let hash = 0x811c_9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x0100_0193);
  }
  return hash >>> 0;
}

function normalize(value: unknown): unknown {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? value : Number(value.toFixed(9));
  }
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, normalize(nested)]),
    );
  }
  return value;
}
