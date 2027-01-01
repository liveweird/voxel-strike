import type { Difficulty } from '@voxel-strike/contracts';
import {
  AERIAL_FINE_GENERATOR_VERSION,
  ARMOR_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
  DESERT_DETAIL_FINE_GENERATOR_VERSION,
  EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION,
  OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  CONVOY_DESERT_FINE_GENERATOR_VERSION,
  CARGO_DESERT_FINE_GENERATOR_VERSION,
  AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION,
  AMMO_DROP_DESERT_FINE_GENERATOR_VERSION,
  COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION,
  FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
  CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION,
  WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION,
  EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  LARGE_DESERT_FINE_GENERATOR_VERSION,
  LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  VARIED_GENERATOR_VERSION,
  isSortieGeneratorVersion,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import {
  DEFAULT_DIFFICULTY,
  EXPLOSIVE_SORTIE_RULES_VERSION,
  OPERATIONS_SORTIE_RULES_VERSION,
  CONVOY_SORTIE_RULES_VERSION,
  CARGO_SORTIE_RULES_VERSION,
  AIRFIELD_RESPONSE_SORTIE_RULES_VERSION,
  AMMO_DROP_SORTIE_RULES_VERSION,
  COUNTERMEASURES_SORTIE_RULES_VERSION,
  FIELD_OBJECTIVES_SORTIE_RULES_VERSION,
  STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION,
  RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION,
  RECON_OBJECTIVES_SORTIE_RULES_VERSION,
  DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION,
  MISSILE_SORTIE_RULES_VERSION,
  INDEPENDENT_AMMO_SORTIE_RULES_VERSION,
  AIRCRAFT_HIT_SORTIE_RULES_VERSION,
  MODEL_HIT_SORTIE_RULES_VERSION,
  COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION,
  COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION,
  COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION,
  COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION,
  ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION,
  MUZZLE_SORTIE_RULES_VERSION,
  SCENERY_FIRE_SORTIE_RULES_VERSION,
  CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION,
  WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  STRATEGIC_BATTERY_SORTIE_RULES_VERSION,
  EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION,
  LARGE_BATTLEFIELD_SORTIE_RULES_VERSION,
  LARGE_OPERATIONS_SORTIE_RULES_VERSION,
  COLLISION_SORTIE_RULES_VERSION,
  LEGACY_SORTIE_RULES_VERSION,
  AERIAL_SORTIE_RULES_VERSION,
  GROUND_SORTIE_RULES_VERSION,
  STRATEGIC_SORTIE_RULES_VERSION,
  ARMOR_SORTIE_RULES_VERSION,
  CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION,
  HOSTILE_SORTIE_RULES_VERSION,
  STABILIZED_COLLISION_SORTIE_RULES_VERSION,
  INERTIAL_SORTIE_RULES_VERSION,
  PATROL_SORTIE_RULES_VERSION,
  VARIED_SORTIE_RULES_VERSION,
  isDifficulty,
  isSortieRulesVersion,
  defaultRulesForGenerator,
  currentSortieDescriptor,
  latestSortieDescriptor,
  legacySortieDescriptor,
  resolveSortieRules,
  type SortieRulesVersion,
  type SortieRuntimeDescriptor,
} from './sortie-rules';

export interface SortieLink {
  readonly seed?: number;
  readonly difficulty?: Difficulty;
  readonly generatorVersion?: SortieGeneratorVersion;
  readonly rulesVersion?: SortieRulesVersion;
  readonly issue?: string;
}

/** Parse explicit link fields. An unsupported version cannot silently select a different ruleset. */
export function parseSortieLink(search: string): SortieLink {
  const parameters = new URLSearchParams(search);
  const seedText = parameters.get('seed');
  const difficultyText = parameters.get('difficulty');
  const generatorText = parameters.get('generator');
  const rulesText = parameters.get('rules');
  const seed =
    seedText !== null && /^\d+$/.test(seedText) && Number(seedText) <= 0xffff_ffff
      ? Number(seedText)
      : undefined;
  const difficulty = difficultyText !== null && isDifficulty(difficultyText) ? difficultyText : undefined;
  const generatorVersion =
    generatorText !== null && isSortieGeneratorVersion(generatorText) ? generatorText : undefined;
  const rulesVersion = rulesText !== null && isSortieRulesVersion(rulesText) ? rulesText : undefined;
  const selection: SortieLink = { seed, difficulty, generatorVersion, rulesVersion };
  if (seedText !== null && seed === undefined) {
    return { ...selection, issue: 'The sortie link contains an invalid seed.' };
  }
  if (
    (difficultyText !== null && difficulty === undefined) ||
    (generatorText !== null && generatorVersion === undefined) ||
    (rulesText !== null && rulesVersion === undefined)
  ) {
    return { ...selection, issue: 'The sortie link references an unsupported difficulty or version.' };
  }
  try {
    descriptorForSortieLink(selection, 0);
    return selection;
  } catch (error) {
    return {
      ...selection,
      issue: error instanceof Error ? error.message : 'The sortie link is incompatible.',
    };
  }
}

/** Resolve a link to a new runtime descriptor, defaulting to current generation and rules. */
export function descriptorForSortieLink(link: SortieLink, defaultSeed: number): SortieRuntimeDescriptor {
  const seed = link.seed ?? defaultSeed;
  if (link.issue) throw new RangeError(link.issue);

  const generatorVersion = generatorForPartialLink(link);
  const rulesVersion = rulesForPartialLink(link);
  if (rulesVersion === LEGACY_SORTIE_RULES_VERSION) {
    const legacy = legacySortieDescriptor(seed);
    return resolveSortieRules({
      ...legacy,
      generatorVersion,
      difficulty: link.difficulty ?? legacy.difficulty,
    }).descriptor;
  }
  return resolveSortieRules({
    ...latestSortieDescriptor(seed, link.difficulty ?? DEFAULT_DIFFICULTY, generatorVersion),
    rulesVersion,
  }).descriptor;
}

/** Unspecified link fields permit continuation of an existing compatible local sortie. */
export function matchesSortieLink(link: SortieLink, descriptor: SortieRuntimeDescriptor): boolean {
  if (link.issue) return false;
  return (
    (link.seed === undefined || link.seed === descriptor.seed) &&
    (link.difficulty === undefined || link.difficulty === descriptor.difficulty) &&
    (link.generatorVersion === undefined || link.generatorVersion === descriptor.generatorVersion) &&
    (link.rulesVersion === undefined || link.rulesVersion === descriptor.rulesVersion)
  );
}

function generatorForPartialLink(link: SortieLink): SortieGeneratorVersion {
  if (link.generatorVersion !== undefined) return link.generatorVersion;
  switch (link.rulesVersion) {
    case LEGACY_SORTIE_RULES_VERSION:
      return GENERATOR_VERSION;
    case VARIED_SORTIE_RULES_VERSION:
      return VARIED_GENERATOR_VERSION;
    case PATROL_SORTIE_RULES_VERSION:
      return PATROL_GENERATOR_VERSION;
    case INERTIAL_SORTIE_RULES_VERSION:
      return DETAIL_HALF_GENERATOR_VERSION;
    case COLLISION_SORTIE_RULES_VERSION:
      return DETAIL_HALF_GENERATOR_VERSION;
    case AERIAL_SORTIE_RULES_VERSION:
      return AERIAL_FINE_GENERATOR_VERSION;
    case GROUND_SORTIE_RULES_VERSION:
      return GROUND_FINE_GENERATOR_VERSION;
    case STRATEGIC_SORTIE_RULES_VERSION:
      return STRATEGIC_FINE_GENERATOR_VERSION;
    case ARMOR_SORTIE_RULES_VERSION:
      return ARMOR_FINE_GENERATOR_VERSION;
    case HOSTILE_SORTIE_RULES_VERSION:
      return HOSTILE_FINE_GENERATOR_VERSION;
    case STABILIZED_COLLISION_SORTIE_RULES_VERSION:
    case CALIBRATED_DIFFICULTY_SORTIE_RULES_VERSION:
      return DESERT_DETAIL_FINE_GENERATOR_VERSION;
    case EXPLOSIVE_SORTIE_RULES_VERSION:
      return EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION;
    case OPERATIONS_SORTIE_RULES_VERSION:
      return OPERATIONS_DESERT_FINE_GENERATOR_VERSION;
    case CONVOY_SORTIE_RULES_VERSION:
      return CONVOY_DESERT_FINE_GENERATOR_VERSION;
    case CARGO_SORTIE_RULES_VERSION:
      return CARGO_DESERT_FINE_GENERATOR_VERSION;
    case AIRFIELD_RESPONSE_SORTIE_RULES_VERSION:
      return AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION;
    case LARGE_BATTLEFIELD_SORTIE_RULES_VERSION:
      return LARGE_DESERT_FINE_GENERATOR_VERSION;
    case LARGE_OPERATIONS_SORTIE_RULES_VERSION:
      return LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION;
    case CHECKPOINT_INFRASTRUCTURE_SORTIE_RULES_VERSION:
      return CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION;
    case WIDE_HOVER_PADS_SORTIE_RULES_VERSION:
      return WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION;
    case STRATEGIC_BATTERY_SORTIE_RULES_VERSION:
      return STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION;
    case EXPANDED_WIDE_HOVER_PADS_SORTIE_RULES_VERSION:
      return EXPANDED_WIDE_HOVER_PADS_DESERT_FINE_GENERATOR_VERSION;
    case EXPANDED_FOREST_WIDE_HOVER_PADS_SORTIE_RULES_VERSION:
      return EXPANDED_WIDE_HOVER_PADS_FOREST_FINE_GENERATOR_VERSION;
    case EXPANDED_DESERT_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION:
      return EXPANDED_WIDE_HOVER_PADS_DESERT_EXTRA_FINE_GENERATOR_VERSION;
    case EXPANDED_FOREST_EXTRA_FINE_WIDE_HOVER_PADS_SORTIE_RULES_VERSION:
      return EXPANDED_WIDE_HOVER_PADS_FOREST_EXTRA_FINE_GENERATOR_VERSION;
    case STRUCTURE_OBJECTIVES_SORTIE_RULES_VERSION:
      return STRUCTURE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
    case RECON_OBJECTIVES_SORTIE_RULES_VERSION:
      return RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
    case DEFENSE_OBJECTIVES_SORTIE_RULES_VERSION:
      return DEFENSE_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
    case RECOVERY_OBJECTIVES_SORTIE_RULES_VERSION:
      return RECOVERY_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
    case FIELD_OBJECTIVES_SORTIE_RULES_VERSION:
      return FIELD_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION;
    case COUNTERMEASURES_SORTIE_RULES_VERSION:
      return COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION;
    case SCENERY_FIRE_SORTIE_RULES_VERSION:
      return SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION;
    case AMMO_DROP_SORTIE_RULES_VERSION:
      return AMMO_DROP_DESERT_FINE_GENERATOR_VERSION;
    case MISSILE_SORTIE_RULES_VERSION:
    case INDEPENDENT_AMMO_SORTIE_RULES_VERSION:
    case AIRCRAFT_HIT_SORTIE_RULES_VERSION:
    case MODEL_HIT_SORTIE_RULES_VERSION:
    case COMPOUND_GROUND_HIT_SORTIE_RULES_VERSION:
    case COMPOUND_AIRCRAFT_HIT_SORTIE_RULES_VERSION:
    case COMPOUND_INFANTRY_HIT_SORTIE_RULES_VERSION:
    case COMPOUND_MORTAR_HIT_SORTIE_RULES_VERSION:
    case ALIGNED_MORTAR_HIT_SORTIE_RULES_VERSION:
    case MUZZLE_SORTIE_RULES_VERSION:
    case undefined:
      return LATEST_GENERATOR_VERSION;
  }
}

function rulesForPartialLink(link: SortieLink): SortieRulesVersion {
  if (link.rulesVersion !== undefined) return link.rulesVersion;
  return link.generatorVersion === undefined
    ? currentSortieDescriptor(0).rulesVersion
    : defaultRulesForGenerator(link.generatorVersion);
}

export function writeSortieLink(url: URL, descriptor: SortieRuntimeDescriptor): URL {
  const result = new URL(url);
  result.searchParams.set('seed', String(descriptor.seed));
  result.searchParams.set('difficulty', descriptor.difficulty);
  result.searchParams.set('generator', descriptor.generatorVersion);
  result.searchParams.set('rules', descriptor.rulesVersion);
  return result;
}
