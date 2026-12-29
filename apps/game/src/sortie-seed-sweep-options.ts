import {
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  SUPPORTED_GENERATOR_VERSIONS,
  isSortieGeneratorVersion,
  type LEGACY_GENERATOR_VERSION,
  type SortieGeneratorVersion,
  type VARIED_GENERATOR_VERSION,
} from '@voxel-strike/generation';

import {
  LATEST_SORTIE_RULES_VERSION,
  PATROL_SORTIE_RULES_VERSION,
  currentSortieDescriptor,
  isSortieRulesVersion,
  latestSortieDescriptor,
  resolveSortieRules,
  type SortieRulesVersion,
} from './game/sortie-rules.js';

export type SweepGeneratorVersion = Exclude<
  SortieGeneratorVersion,
  typeof LEGACY_GENERATOR_VERSION | typeof VARIED_GENERATOR_VERSION
>;
export type SweepRulesVersion = SortieRulesVersion;

export interface SweepVersions {
  readonly generatorVersion: SweepGeneratorVersion;
  readonly rulesVersion: SortieRulesVersion;
}

const MODERN_GENERATOR_VERSIONS = supportedGeneratorVersionsFrom(PATROL_GENERATOR_VERSION);
const MODERN_RULES_VERSIONS = supportedRulesVersionsFrom(
  PATROL_SORTIE_RULES_VERSION,
  LATEST_SORTIE_RULES_VERSION,
);

/** Resolves the sweep's explicit or current version pair through the authoritative rules contract. */
export function resolveSweepVersions(
  generatorText: string | undefined,
  rulesText: string | undefined,
): SweepVersions {
  const generatorVersion =
    generatorText === undefined ? parseGenerator(LATEST_GENERATOR_VERSION) : parseGenerator(generatorText);
  const defaultDescriptor =
    generatorText === undefined
      ? currentSortieDescriptor(0)
      : latestSortieDescriptor(0, 'standard', generatorVersion);
  const rulesVersion = rulesText === undefined ? defaultDescriptor.rulesVersion : parseRules(rulesText);
  resolveSortieRules({ ...defaultDescriptor, rulesVersion });
  return { generatorVersion, rulesVersion };
}

function parseGenerator(value: string): SweepGeneratorVersion {
  if (!isSortieGeneratorVersion(value) || !MODERN_GENERATOR_VERSIONS.includes(value)) {
    throw new Error(`--generator must be ${formatAllowed(MODERN_GENERATOR_VERSIONS)}.`);
  }
  return value as SweepGeneratorVersion;
}

function parseRules(value: string): SortieRulesVersion {
  if (!isSortieRulesVersion(value) || !MODERN_RULES_VERSIONS.includes(value)) {
    throw new Error(`--rules must be ${formatAllowed(MODERN_RULES_VERSIONS)}.`);
  }
  return value;
}

function supportedGeneratorVersionsFrom(minimum: SortieGeneratorVersion): readonly SortieGeneratorVersion[] {
  const start = SUPPORTED_GENERATOR_VERSIONS.indexOf(minimum);
  if (start < 0) throw new Error(`Sweep minimum generator ${minimum} is not supported.`);
  return SUPPORTED_GENERATOR_VERSIONS.slice(start);
}

function supportedRulesVersionsFrom(
  minimum: SortieRulesVersion,
  maximum: SortieRulesVersion,
): readonly SortieRulesVersion[] {
  const first = parseVersion(minimum);
  const last = parseVersion(maximum);
  if (first.major !== last.major || first.patch !== 0 || last.patch !== 0 || first.minor > last.minor) {
    throw new Error('Sweep rules bounds must be an ordered minor-version series.');
  }
  return Array.from({ length: last.minor - first.minor + 1 }, (_, index) => {
    return `${first.major}.${first.minor + index}.0`;
  }).filter(isSortieRulesVersion);
}

function parseVersion(value: string): {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
} {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (match === null) throw new Error(`Invalid semantic version contract ${value}.`);
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

function formatAllowed(versions: readonly string[]): string {
  if (versions.length === 0) throw new Error('Sweep version contract must not be empty.');
  if (versions.length === 1) return versions[0]!;
  return `${versions.slice(0, -1).join(', ')} or ${versions.at(-1)!}`;
}
