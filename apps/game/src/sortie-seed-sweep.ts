import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import process from 'node:process';

import { validateContract, type Difficulty, type SortieSnapshot } from '@voxel-strike/contracts';
import {
  AERIAL_EXTRA_FINE_GENERATOR_VERSION,
  AERIAL_FINE_GENERATOR_VERSION,
  GROUND_EXTRA_FINE_GENERATOR_VERSION,
  GROUND_FINE_GENERATOR_VERSION,
  GENERATOR_ID,
  HALF_RESOLUTION_GENERATOR_VERSION,
  DETAIL_HALF_GENERATOR_VERSION,
  DETAIL_QUARTER_GENERATOR_VERSION,
  QUARTER_RESOLUTION_GENERATOR_VERSION,
  STRATEGIC_EXTRA_FINE_GENERATOR_VERSION,
  STRATEGIC_FINE_GENERATOR_VERSION,
  LATEST_GENERATOR_VERSION,
  PATROL_GENERATOR_VERSION,
  RIDGE_GENERATOR_VERSION,
} from '@voxel-strike/generation';

import { version as gameVersion } from '../../../package.json';
import { flyReferenceSortie, type ReferenceSortieMetrics } from './game/sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor, type SortieRuntime } from './game/sortie-replay.js';
import {
  AERIAL_SORTIE_RULES_VERSION,
  COLLISION_SORTIE_RULES_VERSION,
  CURRENT_SAVE_FORMAT_VERSION,
  DIFFICULTIES,
  GROUND_SORTIE_RULES_VERSION,
  STRATEGIC_SORTIE_RULES_VERSION,
  INERTIAL_SORTIE_RULES_VERSION,
  PATROL_SORTIE_RULES_VERSION,
  latestSortieDescriptor,
  resolveSortieRules,
  type SortieRulesVersion,
} from './game/sortie-rules.js';

const WORKLOAD_ID = 'sortie-reference-pilot-seed-sweep-v2';
const DEFAULT_SEQUENTIAL_SEEDS = 100;
const MAX_EXPLICIT_SEEDS = 500;
const DEFAULT_OUTPUT = '/output/voxel-strike-sortie-seed-sweep.json';

interface SweepCaseResult {
  readonly seed: number;
  readonly difficulty: Difficulty;
  readonly status: SortieSnapshot['status'];
  readonly failureReason: SortieSnapshot['combat']['failureReason'];
  readonly ticks: number;
  readonly elapsedMs: number;
  readonly objectivesComplete: number;
  readonly objectivesTotal: number;
  readonly disabledThreats: number;
  readonly threatsTotal: number;
  readonly removedVoxels: number;
  readonly resources: {
    readonly armor: number;
    readonly fuelTicks: number;
    readonly cannonAmmo: number;
    readonly rockets: number;
  };
  readonly collectedSupplies: readonly string[];
}

interface SweepFailure {
  readonly seed: number;
  readonly difficulty: Difficulty;
  readonly reason: string;
  readonly reproduction: string;
}

interface Options {
  readonly output: string;
  readonly seeds: readonly number[];
  readonly difficulties: readonly Difficulty[];
  readonly generatorVersion: SweepGeneratorVersion;
  readonly rulesVersion: SortieRulesVersion;
}

type SweepGeneratorVersion =
  | typeof PATROL_GENERATOR_VERSION
  | typeof RIDGE_GENERATOR_VERSION
  | typeof HALF_RESOLUTION_GENERATOR_VERSION
  | typeof QUARTER_RESOLUTION_GENERATOR_VERSION
  | typeof DETAIL_HALF_GENERATOR_VERSION
  | typeof DETAIL_QUARTER_GENERATOR_VERSION
  | typeof AERIAL_FINE_GENERATOR_VERSION
  | typeof AERIAL_EXTRA_FINE_GENERATOR_VERSION
  | typeof GROUND_FINE_GENERATOR_VERSION
  | typeof GROUND_EXTRA_FINE_GENERATOR_VERSION
  | typeof STRATEGIC_FINE_GENERATOR_VERSION
  | typeof STRATEGIC_EXTRA_FINE_GENERATOR_VERSION;

const options = parseOptions(process.argv.slice(2));
const results: SweepCaseResult[] = [];
const failures: SweepFailure[] = [];
const sweepStartedAt = performance.now();
const runCount = options.seeds.length * options.difficulties.length;
let completedRuns = 0;

for (const seed of options.seeds) {
  for (const difficulty of options.difficulties) {
    const startedAt = performance.now();
    try {
      const { runtime, metrics } = flyReferenceSortie(
        createSortieRuntimeFromDescriptor({
          ...latestSortieDescriptor(seed, difficulty, options.generatorVersion),
          rulesVersion: options.rulesVersion,
        }),
      );
      const snapshot = runtime.snapshot;
      const result: SweepCaseResult = {
        seed,
        difficulty,
        status: snapshot.status,
        failureReason: snapshot.combat.failureReason,
        ticks: snapshot.combat.tick,
        elapsedMs: roundMilliseconds(performance.now() - startedAt),
        objectivesComplete: snapshot.objectives.filter(({ status }) => status === 'complete').length,
        objectivesTotal: snapshot.objectives.length,
        disabledThreats: snapshot.combat.threats.filter(({ armor }) => armor === 0).length,
        threatsTotal: snapshot.combat.threats.length,
        removedVoxels: runtime.removedVoxels,
        resources: {
          armor: metrics.armorRemaining,
          fuelTicks: metrics.fuelRemaining,
          cannonAmmo: metrics.cannonRemaining,
          rockets: metrics.rocketsRemaining,
        },
        collectedSupplies: [...metrics.collectedSupplies],
      };
      results.push(result);
      const reason = validateCompletedResult(runtime, metrics, snapshot, result);
      if (reason) failures.push(failure(seed, difficulty, options.generatorVersion, reason));
    } catch (error) {
      failures.push(failure(seed, difficulty, options.generatorVersion, describeError(error)));
    }
    completedRuns += 1;
    if (completedRuns % 25 === 0 || completedRuns === runCount) {
      process.stderr.write(
        `Completed ${completedRuns}/${runCount} generator ${options.generatorVersion} reference runs.\n`,
      );
    }
  }
}

const canonicalResults = results.map((result) =>
  Object.fromEntries(Object.entries(result).filter(([key]) => key !== 'elapsedMs')),
);
const report = {
  schemaVersion: 1,
  workload: {
    id: WORKLOAD_ID,
    seeds: options.seeds,
    difficulties: options.difficulties,
    generatorVersion: options.generatorVersion,
    seedCount: options.seeds.length,
    runCount,
  },
  identity: {
    gameVersion,
    nodeVersion: process.version,
    platform: process.platform,
    architecture: process.arch,
    saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
    generatorId: GENERATOR_ID,
    generatorVersion: options.generatorVersion,
    rulesVersion: options.rulesVersion,
  },
  summary: {
    succeeded: runCount - failures.length,
    failed: failures.length,
    elapsedMs: roundMilliseconds(performance.now() - sweepStartedAt),
    perRunMs: summarize(results.map(({ elapsedMs }) => elapsedMs)),
    ticks: summarize(results.map(({ ticks }) => ticks)),
    armorRemaining: summarize(results.map(({ resources }) => resources.armor)),
    fuelRemaining: summarize(results.map(({ resources }) => resources.fuelTicks)),
  },
  deterministicResultSha256: createHash('sha256').update(JSON.stringify(canonicalResults)).digest('hex'),
  failures,
  results,
};

await writeJsonAtomically(options.output, report);
process.stderr.write(
  `Wrote ${results.length} results and ${failures.length} failures to ${options.output}.\n`,
);
if (failures.length > 0) {
  for (const item of failures) {
    process.stderr.write(`${item.seed}/${item.difficulty}: ${item.reason}\n${item.reproduction}\n`);
  }
  process.exitCode = 1;
}

function parseOptions(arguments_: readonly string[]): Options {
  if (arguments_[0] === '--') arguments_ = arguments_.slice(1);
  const values = new Map<string, string>();
  for (let index = 0; index < arguments_.length; index += 2) {
    const option = arguments_[index];
    const value = arguments_[index + 1];
    if (!option?.startsWith('--') || value === undefined || value.startsWith('--')) {
      throw new Error('Options require --name value pairs.');
    }
    if (values.has(option)) throw new Error(`${option} may only be specified once.`);
    values.set(option, value);
  }
  for (const option of values.keys()) {
    if (!['--output', '--seeds', '--difficulties', '--generator', '--rules'].includes(option)) {
      throw new Error(`Unknown option ${option}.`);
    }
  }
  const output = values.get('--output') ?? DEFAULT_OUTPUT;
  if (!isAbsolute(output)) throw new Error('--output must be an absolute container path.');
  const generatorVersion = values.has('--generator')
    ? parseGeneratorVersion(values.get('--generator')!)
    : LATEST_GENERATOR_VERSION;
  const base = latestSortieDescriptor(0, 'standard', generatorVersion);
  const rulesVersion = values.get('--rules') ?? base.rulesVersion;
  if (
    rulesVersion !== PATROL_SORTIE_RULES_VERSION &&
    rulesVersion !== INERTIAL_SORTIE_RULES_VERSION &&
    rulesVersion !== COLLISION_SORTIE_RULES_VERSION &&
    rulesVersion !== AERIAL_SORTIE_RULES_VERSION &&
    rulesVersion !== GROUND_SORTIE_RULES_VERSION &&
    rulesVersion !== STRATEGIC_SORTIE_RULES_VERSION
  ) {
    throw new Error('--rules must be 1.2.0, 1.3.0, 1.4.0, 1.5.0, 1.6.0 or 1.7.0.');
  }
  resolveSortieRules({ ...base, rulesVersion });
  return {
    output,
    seeds: values.has('--seeds') ? parseSeeds(values.get('--seeds')!) : defaultSeeds(),
    difficulties: values.has('--difficulties')
      ? parseDifficulties(values.get('--difficulties')!)
      : [...DIFFICULTIES],
    generatorVersion,
    rulesVersion,
  };
}

function parseGeneratorVersion(value: string): SweepGeneratorVersion {
  if (
    value !== PATROL_GENERATOR_VERSION &&
    value !== RIDGE_GENERATOR_VERSION &&
    value !== HALF_RESOLUTION_GENERATOR_VERSION &&
    value !== QUARTER_RESOLUTION_GENERATOR_VERSION &&
    value !== DETAIL_HALF_GENERATOR_VERSION &&
    value !== DETAIL_QUARTER_GENERATOR_VERSION &&
    value !== AERIAL_FINE_GENERATOR_VERSION &&
    value !== AERIAL_EXTRA_FINE_GENERATOR_VERSION &&
    value !== GROUND_FINE_GENERATOR_VERSION &&
    value !== GROUND_EXTRA_FINE_GENERATOR_VERSION &&
    value !== STRATEGIC_FINE_GENERATOR_VERSION &&
    value !== STRATEGIC_EXTRA_FINE_GENERATOR_VERSION
  ) {
    throw new Error(
      '--generator must be 1.2.0, 1.3.0, 1.4.0, 1.5.0, 1.6.0, 1.7.0, 1.8.0, 1.9.0, 1.10.0, 1.11.0, 1.12.0 or 1.13.0.',
    );
  }
  return value;
}

function parseSeeds(value: string): readonly number[] {
  const fields = value.split(',');
  if (fields.length === 0 || fields.length > MAX_EXPLICIT_SEEDS) {
    throw new Error(`--seeds must contain 1..${MAX_EXPLICIT_SEEDS} values.`);
  }
  const seeds = fields.map((field) => {
    if (!/^\d+$/.test(field)) throw new Error('--seeds must be comma-separated uint32 decimal values.');
    const seed = Number(field);
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
      throw new Error('--seeds must be comma-separated uint32 decimal values.');
    }
    return seed;
  });
  if (new Set(seeds).size !== seeds.length) throw new Error('--seeds cannot contain duplicates.');
  return seeds;
}

function parseDifficulties(value: string): readonly Difficulty[] {
  const fields = value.split(',');
  if (
    fields.length === 0 ||
    fields.some((field) => !DIFFICULTIES.includes(field as Difficulty)) ||
    new Set(fields).size !== fields.length
  ) {
    throw new Error('--difficulties must be a unique comma-separated subset of relaxed,standard,veteran.');
  }
  return fields as Difficulty[];
}

function defaultSeeds(): readonly number[] {
  const seeds = Array.from({ length: DEFAULT_SEQUENTIAL_SEEDS }, (_, seed) => seed);
  seeds.push(0x7fff_ffff, 0x8000_0000, 0xffff_ffff);
  let dispersed = 0x9e37_79b9;
  for (let index = 0; index < 16; index += 1) {
    dispersed = (Math.imul(dispersed, 1_664_525) + 1_013_904_223) >>> 0;
    seeds.push(dispersed);
  }
  return [...new Set(seeds)].sort((left, right) => left - right);
}

function validateCompletedResult(
  runtime: SortieRuntime,
  metrics: ReferenceSortieMetrics,
  snapshot: SortieSnapshot,
  result: SweepCaseResult,
): string | undefined {
  const { descriptor, generated } = runtime;
  if (
    descriptor.saveFormatVersion !== CURRENT_SAVE_FORMAT_VERSION ||
    descriptor.generatorId !== GENERATOR_ID ||
    descriptor.generatorVersion !== options.generatorVersion ||
    descriptor.rulesVersion !== options.rulesVersion ||
    descriptor.seed !== result.seed ||
    descriptor.difficulty !== result.difficulty ||
    generated.mission.seed !== result.seed ||
    snapshot.missionId !== generated.mission.id ||
    metrics.seed !== result.seed ||
    metrics.difficulty !== result.difficulty
  ) {
    return `Runtime identity drifted: ${JSON.stringify(descriptor)} (mission seed ${generated.mission.seed}, pilot ${metrics.seed}/${metrics.difficulty}).`;
  }
  if (!validateContract('SortieSnapshot', snapshot)) return 'Final sortie snapshot failed its contract.';
  if (result.status !== 'succeeded') {
    return `Reference pilot ended ${result.status} at tick ${result.ticks} (${result.failureReason ?? 'no reason'}).`;
  }
  if (result.objectivesComplete !== result.objectivesTotal) {
    return `Only ${result.objectivesComplete}/${result.objectivesTotal} objectives completed.`;
  }
  if (result.disabledThreats !== result.threatsTotal) {
    return `Only ${result.disabledThreats}/${result.threatsTotal} threats were disabled.`;
  }
  return undefined;
}

function failure(
  seed: number,
  difficulty: Difficulty,
  generatorVersion: SweepGeneratorVersion,
  reason: string,
): SweepFailure {
  return {
    seed,
    difficulty,
    reason,
    reproduction:
      'mkdir -p artifacts/performance && docker compose run --rm ' +
      '-v "$PWD/artifacts/performance:/output" game ' +
      'pnpm --filter @voxel-strike/game sweep:sorties -- ' +
      `--generator ${generatorVersion} --rules ${options.rulesVersion} --seeds ${seed} --difficulties ${difficulty} ` +
      '--output /output/reproduction.json',
  };
}

function summarize(values: readonly number[]) {
  if (values.length === 0) return { minimum: 0, p50: 0, p95: 0, maximum: 0 };
  const sorted = [...values].sort((left, right) => left - right);
  return {
    minimum: sorted[0]!,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    maximum: sorted.at(-1)!,
  };
}

function percentile(sorted: readonly number[], percentileValue: number): number {
  return sorted[Math.max(0, Math.ceil(sorted.length * percentileValue) - 1)]!;
}

function roundMilliseconds(value: number): number {
  return Math.round(value * 1_000) / 1_000;
}

function describeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

async function writeJsonAtomically(output: string, value: unknown): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const temporary = `${output}.tmp-${process.pid}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
  await rename(temporary, output);
}
