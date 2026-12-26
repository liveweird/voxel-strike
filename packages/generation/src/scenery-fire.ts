import type { VoxelEdit } from '@voxel-strike/voxels';

import type { GeneratedSortie } from './types.js';

const CONCRETE = 3;
const CONIFER_WOOD = 6;
const TIMBER_BARRACKS_ID = 'installation-base-barracks-1';
const FOREST_TREE_PREFIX = 'forest-tree-';

/** Adds explicit combustible ownership to the published Forest/Fine battlefield. */
export function addSceneryFireOwnership(sortie: GeneratedSortie): GeneratedSortie {
  const timberBarracks = sortie.structures.find(({ id }) => id === TIMBER_BARRACKS_ID);
  if (timberBarracks === undefined) {
    throw new Error(`Scenery-fire sortie requires ${TIMBER_BARRACKS_ID}.`);
  }

  const timberEdits: VoxelEdit[] = [];
  for (const coordinate of timberBarracks.cells) {
    if (sortie.world.getVoxel(coordinate.x, coordinate.y, coordinate.z) === CONCRETE) {
      timberEdits.push({ coordinate, materialId: CONIFER_WOOD });
    }
  }
  if (timberEdits.length === 0) {
    throw new Error(`Scenery-fire sortie requires concrete walls on ${TIMBER_BARRACKS_ID}.`);
  }
  sortie.world.applyEdits(timberEdits);

  const structures = sortie.structures.map((structure) => {
    if (structure.id.startsWith(FOREST_TREE_PREFIX)) {
      return {
        ...structure,
        sceneryFire: { kind: 'vegetation' as const, cells: structure.cells },
      };
    }
    if (structure.id === TIMBER_BARRACKS_ID) {
      return {
        ...structure,
        sceneryFire: {
          kind: 'timber' as const,
          cells: timberEdits.map(({ coordinate }) => coordinate),
        },
      };
    }
    return structure;
  });

  if (!structures.some(({ sceneryFire }) => sceneryFire?.kind === 'vegetation')) {
    throw new Error('Scenery-fire sortie requires at least one owned forest tree.');
  }
  return { ...sortie, structures };
}
