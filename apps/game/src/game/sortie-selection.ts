import {
  ARCTIC_FINE_GENERATOR_VERSION,
  ARCTIC_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  LATEST_EXTRA_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  isCheckpointInfrastructureGenerator,
  isWideHoverPadsGenerator,
  isStrategicBatteryGenerator,
  isExpandedGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import type { MissionDefinition } from '@voxel-strike/contracts';

export type BattlefieldSize = 'compact' | 'expanded' | 'large';

export function generatorVersionForSelection(
  biome: MissionDefinition['biome'],
  battlefieldSize: BattlefieldSize,
  extraFine: boolean,
): SortieGeneratorVersion {
  if (biome === 'arctic') {
    if (battlefieldSize !== 'compact') {
      throw new RangeError('Arctic Tundra requires a Compact battlefield.');
    }
    return extraFine ? ARCTIC_EXTRA_FINE_GENERATOR_VERSION : ARCTIC_FINE_GENERATOR_VERSION;
  }
  if (battlefieldSize === 'large') {
    if (biome !== 'desert' || extraFine) {
      throw new RangeError('The experimental Large battlefield requires the Desert biome and Fine terrain.');
    }
    return STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION;
  }
  if (biome === 'forest') {
    if (battlefieldSize === 'expanded') {
      return extraFine
        ? EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION
        : SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION;
    }
    return extraFine ? FOREST_EXTRA_FINE_GENERATOR_VERSION : FOREST_FINE_GENERATOR_VERSION;
  }
  if (battlefieldSize === 'expanded') {
    return extraFine
      ? EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION
      : DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
  }
  return extraFine ? LATEST_EXTRA_FINE_GENERATOR_VERSION : LATEST_GENERATOR_VERSION;
}

export function battlefieldSizeForGenerator(version: SortieGeneratorVersion): BattlefieldSize {
  if (
    isLargeBattlefieldGenerator(version) ||
    isLargeOperationsGenerator(version) ||
    isCheckpointInfrastructureGenerator(version) ||
    isWideHoverPadsGenerator(version) ||
    isStrategicBatteryGenerator(version)
  )
    return 'large';
  return isExpandedGenerator(version) ? 'expanded' : 'compact';
}
