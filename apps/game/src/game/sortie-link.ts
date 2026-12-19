import type { Difficulty } from '@voxel-strike/contracts';
import { isSortieGeneratorVersion, type SortieGeneratorVersion } from '@voxel-strike/generation';
import {
  DEFAULT_DIFFICULTY,
  LEGACY_SORTIE_RULES_VERSION,
  LATEST_SORTIE_RULES_VERSION,
  isDifficulty,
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
  const rulesVersion: SortieRulesVersion | undefined =
    rulesText === LEGACY_SORTIE_RULES_VERSION
      ? LEGACY_SORTIE_RULES_VERSION
      : rulesText === LATEST_SORTIE_RULES_VERSION
        ? LATEST_SORTIE_RULES_VERSION
        : undefined;
  const selection: SortieLink = { seed, difficulty, generatorVersion, rulesVersion };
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
  if (link.issue) return latestSortieDescriptor(seed, link.difficulty ?? DEFAULT_DIFFICULTY);
  if (link.rulesVersion === LEGACY_SORTIE_RULES_VERSION) {
    const legacy = legacySortieDescriptor(seed);
    return resolveSortieRules({
      ...legacy,
      generatorVersion: link.generatorVersion ?? legacy.generatorVersion,
      difficulty: link.difficulty ?? legacy.difficulty,
    }).descriptor;
  }
  return resolveSortieRules(latestSortieDescriptor(seed, link.difficulty, link.generatorVersion)).descriptor;
}

/** Unspecified link fields permit continuation of an existing compatible local sortie. */
export function matchesSortieLink(link: SortieLink, descriptor: SortieRuntimeDescriptor): boolean {
  return (
    (link.seed === undefined || link.seed === descriptor.seed) &&
    (link.difficulty === undefined || link.difficulty === descriptor.difficulty) &&
    (link.generatorVersion === undefined || link.generatorVersion === descriptor.generatorVersion) &&
    (link.rulesVersion === undefined || link.rulesVersion === descriptor.rulesVersion)
  );
}

export function writeSortieLink(url: URL, descriptor: SortieRuntimeDescriptor): URL {
  const result = new URL(url);
  result.searchParams.set('seed', String(descriptor.seed));
  result.searchParams.set('difficulty', descriptor.difficulty);
  result.searchParams.set('generator', descriptor.generatorVersion);
  result.searchParams.set('rules', descriptor.rulesVersion);
  return result;
}
