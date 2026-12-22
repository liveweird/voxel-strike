import {
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  OPERATIONS_FOREST_FINE_GENERATOR_VERSION,
  LATEST_EXTRA_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import type { MissionDefinition } from '@voxel-strike/contracts';

export type BattlefieldSize = 'compact' | 'expanded';

export function generatorVersionForSelection(
  biome: MissionDefinition['biome'],
  battlefieldSize: BattlefieldSize,
  extraFine: boolean,
): SortieGeneratorVersion {
  if (biome === 'forest') {
    if (battlefieldSize === 'expanded') {
      return extraFine
        ? OPERATIONS_FOREST_EXTRA_FINE_GENERATOR_VERSION
        : OPERATIONS_FOREST_FINE_GENERATOR_VERSION;
    }
    return extraFine ? FOREST_EXTRA_FINE_GENERATOR_VERSION : FOREST_FINE_GENERATOR_VERSION;
  }
  if (battlefieldSize === 'expanded') {
    return extraFine
      ? OPERATIONS_DESERT_EXTRA_FINE_GENERATOR_VERSION
      : OPERATIONS_DESERT_FINE_GENERATOR_VERSION;
  }
  return extraFine ? LATEST_EXTRA_FINE_GENERATOR_VERSION : LATEST_GENERATOR_VERSION;
}
