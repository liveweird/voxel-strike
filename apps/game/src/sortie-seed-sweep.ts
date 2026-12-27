import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute } from 'node:path';
import process from 'node:process';

import {
  validateContract,
  type DestroyStructureObjective,
  type DefenseSnapshot,
  type Difficulty,
  type ObjectiveProgress,
  type SortieSnapshot,
} from '@voxel-strike/contracts';
import {
  GENERATOR_ID,
  isAirfieldResponseGenerator,
  isAmmoDropGenerator,
  isCountermeasuresGenerator,
  isFieldObjectivesGenerator,
  isStructureObjectivesGenerator,
  isRecoveryObjectivesGenerator,
  isReconObjectivesGenerator,
  isDefenseObjectivesGenerator,
  isSceneryFireGenerator,
  isCargoGenerator,
  isCheckpointInfrastructureGenerator,
  isLargeBattlefieldGenerator,
  isLargeOperationsGenerator,
  isWideHoverPadsGenerator,
  isStrategicBatteryGenerator,
  isExpandedWideHoverPadsGenerator,
  isExpandedForestWideHoverPadsGenerator,
  isExpandedDesertExtraFineWideHoverPadsGenerator,
  isExpandedForestExtraFineWideHoverPadsGenerator,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import type { AirfieldResponseSnapshot } from '@voxel-strike/simulation';

import { version as gameVersion } from '../../../package.json';
import { flyReferenceSortie, type ReferenceSortieMetrics } from './game/sortie-balance-pilot.js';
import { createSortieRuntimeFromDescriptor, type SortieRuntime } from './game/sortie-replay.js';
import {
  CURRENT_SAVE_FORMAT_VERSION,
  DIFFICULTIES,
  isOperationsGenerator,
  isConvoyGenerator,
  latestSortieDescriptor,
} from './game/sortie-rules.js';
import {
  resolveSweepVersions,
  type SweepGeneratorVersion,
  type SweepRulesVersion,
} from './sortie-seed-sweep-options.js';
import {
  strategicBatterySweepEvidence,
  validateStrategicBatterySweep,
  type StrategicBatterySweepEvidence,
} from './sortie-seed-sweep-strategic-battery.js';
import {
  expandedWideHoverPadSweepEvidence,
  validateExpandedWideHoverPadSweep,
  type ExpandedWideHoverPadSweepEvidence,
} from './sortie-seed-sweep-expanded-hover-pads.js';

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
  readonly ammoDrop?: readonly [collected: number, total: number];
  readonly fieldAssignment?: {
    readonly kind: NonNullable<SortieRuntime['generated']['fieldObjective']>['kind'];
    readonly id: string;
    readonly label: string;
    readonly targetIds: readonly string[];
    readonly completedCount: number;
  };
  readonly structureAssignment?: StructureSweepEvidence;
  readonly reconnaissance?: {
    readonly kind: 'photo' | 'area';
    readonly observations: readonly ObjectiveProgress[];
  };
  readonly defense?: Pick<
    DefenseSnapshot,
    'phase' | 'targetHealth' | 'maximumTargetHealth' | 'wavesArrived' | 'totalWaves'
  >;
  readonly recoveryScenario?: NonNullable<SortieRuntime['generated']['recoveryScenario']> & {
    readonly wreckVoxels?: number;
  };
  readonly airfieldResponse?: AirfieldResponseSnapshot | null;
  readonly pickupPads?: readonly ExpandedWideHoverPadSweepEvidence[];
  readonly checkpoints?: { readonly actors: number; readonly disabled: number };
  readonly checkpointInfrastructure?: {
    readonly structures: number;
    readonly authoredCells: number;
    readonly removedCells: number;
  };
  readonly strategicBattery?: StrategicBatterySweepEvidence;
}

interface StructureSweepEvidence {
  readonly kind: DestroyStructureObjective['targetKind'];
  readonly id: string;
  readonly label: string;
  readonly structureId: string;
  readonly initialVoxelCount: number;
  readonly remainingVoxelCount: number;
  readonly requiredRemovedVoxels: number;
  readonly completedCount: number;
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
  readonly rulesVersion: SweepRulesVersion;
}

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
      const field = runtime.generated.fieldObjective;
      const assignment = runtime.generated.mission.objectives.find(({ id }) => id === field?.objectiveId);
      const assignmentProgress = snapshot.objectives.find(({ id }) => id === field?.objectiveId);
      const hasStrategicBattery = isStrategicBatteryGenerator(runtime.descriptor.generatorVersion);
      const hasExpandedWideHoverPads = hasExpandedInstallationHoverPads(runtime.descriptor.generatorVersion);
      const hasWideHoverPads =
        isWideHoverPadsGenerator(runtime.descriptor.generatorVersion) || hasStrategicBattery;
      const hasCheckpointInfrastructure =
        isCheckpointInfrastructureGenerator(runtime.descriptor.generatorVersion) || hasWideHoverPads;
      const hasCheckpoints =
        isLargeOperationsGenerator(runtime.descriptor.generatorVersion) || hasCheckpointInfrastructure;
      const checkpointActors = hasCheckpoints
        ? snapshot.combat.threats.filter(({ id }) => id.startsWith('large-checkpoint-'))
        : undefined;
      const checkpointStructures = hasCheckpointInfrastructure
        ? runtime.generated.structures.filter(({ id }) => id.startsWith('large-checkpoint-'))
        : undefined;
      const ammoDrop = 'ammoDrop' in snapshot.combat ? snapshot.combat.ammoDrop : undefined;
      const structureAssignment = structureSweepEvidence(runtime, snapshot);
      const recovery = runtime.generated.recoveryScenario;
      const scanObjectives = runtime.generated.mission.objectives.filter(
        (objective) => objective.type === 'scan',
      );
      const scanProgress = snapshot.objectives.filter(({ type }) => type === 'scan');
      const defense = 'defense' in snapshot.combat ? snapshot.combat.defense : undefined;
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
        ...(ammoDrop === undefined
          ? {}
          : { ammoDrop: [ammoDrop.deliveriesCollected, ammoDrop.deliveriesTotal] }),
        ...(field && assignment?.type === 'destroy' && assignment.label && assignmentProgress
          ? {
              fieldAssignment: {
                kind: field.kind,
                id: assignment.id,
                label: assignment.label,
                targetIds: assignment.targetIds,
                completedCount: assignmentProgress.completedCount,
              },
            }
          : {}),
        ...(structureAssignment ? { structureAssignment } : {}),
        ...(scanObjectives.length > 0
          ? {
              reconnaissance: {
                kind: scanObjectives.some(({ subjectStructureId }) => subjectStructureId) ? 'photo' : 'area',
                observations: scanProgress,
              },
            }
          : {}),
        ...(defense
          ? {
              defense: {
                phase: defense.phase,
                targetHealth: defense.targetHealth,
                maximumTargetHealth: defense.maximumTargetHealth,
                wavesArrived: defense.wavesArrived,
                totalWaves: defense.totalWaves,
              },
            }
          : {}),
        ...(recovery
          ? {
              recoveryScenario: {
                ...recovery,
                ...(recovery.kind === 'crash-black-box'
                  ? {
                      wreckVoxels:
                        runtime.generated.structures.find(({ id }) => id === 'recovery-crash-wreck')?.cells
                          .length ?? 0,
                    }
                  : {}),
              },
            }
          : {}),
        ...(isAirfieldResponseGenerator(runtime.descriptor.generatorVersion) ||
        isAmmoDropGenerator(runtime.descriptor.generatorVersion) ||
        isCountermeasuresGenerator(runtime.descriptor.generatorVersion) ||
        isFieldObjectivesGenerator(runtime.descriptor.generatorVersion) ||
        isStructureObjectivesGenerator(runtime.descriptor.generatorVersion) ||
        isRecoveryObjectivesGenerator(runtime.descriptor.generatorVersion) ||
        isReconObjectivesGenerator(runtime.descriptor.generatorVersion) ||
        isDefenseObjectivesGenerator(runtime.descriptor.generatorVersion) ||
        isSceneryFireGenerator(runtime.descriptor.generatorVersion) ||
        hasExpandedWideHoverPads ||
        hasCheckpoints
          ? { airfieldResponse: runtime.getAirfieldResponse() ?? null }
          : {}),
        ...(hasExpandedWideHoverPads
          ? {
              pickupPads: expandedWideHoverPadSweepEvidence(
                runtime.generated,
                recoveryPadIds(runtime.generated),
              ),
            }
          : hasWideHoverPads
            ? {
                pickupPads: runtime.generated.landmarks.flatMap(({ objectiveId, position, radius }) =>
                  objectiveId ? [{ objectiveId, position, radius }] : [],
                ),
              }
            : {}),
        ...(hasStrategicBattery
          ? { strategicBattery: strategicBatterySweepEvidence(runtime.generated, snapshot) }
          : {}),
        ...(checkpointStructures === undefined
          ? {}
          : {
              checkpointInfrastructure: {
                structures: checkpointStructures.length,
                authoredCells: checkpointStructures.reduce((sum, { cells }) => sum + cells.length, 0),
                removedCells: checkpointStructures.reduce(
                  (sum, { cells }) =>
                    sum +
                    cells.filter(({ x, y, z }) => runtime.generated.world.getVoxel(x, y, z) === 0).length,
                  0,
                ),
              },
            }),
        ...(checkpointActors === undefined
          ? {}
          : {
              checkpoints: {
                actors: checkpointActors.length,
                disabled: checkpointActors.filter(({ armor }) => armor === 0).length,
              },
            }),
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
  const { generatorVersion, rulesVersion } = resolveSweepVersions(
    values.get('--generator'),
    values.get('--rules'),
  );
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
  const hasFieldObjectives = isFieldObjectivesGenerator(descriptor.generatorVersion);
  const hasDefenseObjectives = isDefenseObjectivesGenerator(descriptor.generatorVersion);
  const hasReconObjectives = isReconObjectivesGenerator(descriptor.generatorVersion) || hasDefenseObjectives;
  const hasRecoveryObjectives =
    isRecoveryObjectivesGenerator(descriptor.generatorVersion) || hasReconObjectives || hasDefenseObjectives;
  const hasStructureObjectives =
    isStructureObjectivesGenerator(descriptor.generatorVersion) || hasRecoveryObjectives;
  const hasDefenseAssignment = generated.mission.objectives.some(({ type }) => type === 'defend');
  const hasExpandedWideHoverPads = hasExpandedInstallationHoverPads(descriptor.generatorVersion);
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
    const structure = result.structureAssignment;
    const progress = structure
      ? ` ${structure.structureId}: ${structure.completedCount}/${structure.requiredRemovedVoxels} voxels removed toward completion.`
      : '';
    const scans =
      result.reconnaissance?.observations.map(({ id, scanState }) => ` ${id}: ${scanState}.`).join('') ?? '';
    return `Reference pilot ended ${result.status} at tick ${result.ticks} (${result.failureReason ?? 'no reason'}).${progress}${scans}`;
  }
  if (result.objectivesComplete !== result.objectivesTotal) {
    return `Only ${result.objectivesComplete}/${result.objectivesTotal} objectives completed.`;
  }
  if (
    hasRecoveryObjectives &&
    !snapshot.objectives.some(
      ({ id, type, status }) =>
        id === result.recoveryScenario?.objectiveId &&
        (type === 'rescue' || type === 'retrieve') &&
        status === 'complete',
    )
  ) {
    return 'The named personnel or equipment recovery must be completed.';
  }
  if (
    result.recoveryScenario?.kind === 'crash-black-box' &&
    (result.recoveryScenario.wreckVoxels ?? 0) === 0
  ) {
    return 'The black-box recovery requires an authored crash wreck.';
  }
  if (
    (isAmmoDropGenerator(descriptor.generatorVersion) ||
      isCountermeasuresGenerator(descriptor.generatorVersion) ||
      hasFieldObjectives ||
      hasStructureObjectives) &&
    result.ammoDrop === undefined
  ) {
    return 'Missing ammo-drop lifecycle evidence.';
  }
  if (
    (isCountermeasuresGenerator(descriptor.generatorVersion) ||
      hasFieldObjectives ||
      hasStructureObjectives) &&
    !('countermeasures' in snapshot.combat && snapshot.combat.countermeasures)
  ) {
    return 'Missing countermeasure state on the completed sortie.';
  }
  if (
    (hasFieldObjectives ||
      (hasStructureObjectives &&
        !result.structureAssignment &&
        !result.reconnaissance &&
        !hasDefenseAssignment)) &&
    (!result.fieldAssignment ||
      result.fieldAssignment.completedCount !== result.fieldAssignment.targetIds.length)
  ) {
    return 'The field assignment must complete its entire named target roster.';
  }
  if (hasStructureObjectives && result.structureAssignment) {
    const target = result.structureAssignment;
    if (result.fieldAssignment) return 'Expected exactly one field assignment.';
    if (
      target.completedCount !== target.requiredRemovedVoxels ||
      target.initialVoxelCount - target.remainingVoxelCount < target.requiredRemovedVoxels
    ) {
      return `Structure assignment ${target.structureId} must reach its owned voxel damage threshold.`;
    }
  }
  if (result.reconnaissance) {
    const { kind, observations } = result.reconnaissance;
    if (
      !hasReconObjectives ||
      result.fieldAssignment ||
      result.structureAssignment ||
      observations.length !== (kind === 'photo' ? 1 : 3) ||
      observations.some(({ scanState }) => scanState !== 'captured')
    ) {
      return 'The reconnaissance assignment must capture every required observation.';
    }
  }
  if (
    hasDefenseAssignment &&
    (!result.defense ||
      result.defense.phase !== 'held' ||
      result.defense.targetHealth <= 0 ||
      result.defense.wavesArrived !== result.defense.totalWaves)
  ) {
    return 'The timed defense must hold the named target through every bounded wave.';
  }
  if (isStrategicBatteryGenerator(descriptor.generatorVersion)) {
    const batteryIssue =
      result.strategicBattery === undefined
        ? 'Missing strategic battery sweep evidence.'
        : validateStrategicBatterySweep(result.strategicBattery);
    if (batteryIssue !== undefined) return batteryIssue;
  }
  if (hasExpandedWideHoverPads) {
    const padIssue =
      result.pickupPads === undefined
        ? 'Missing Expanded hover pad sweep evidence.'
        : validateExpandedWideHoverPadSweep(generated, result.pickupPads, recoveryPadIds(generated));
    if (padIssue !== undefined) return padIssue;
  }
  if (
    isOperationsGenerator(descriptor.generatorVersion) ||
    isConvoyGenerator(descriptor.generatorVersion) ||
    isLargeBattlefieldGenerator(descriptor.generatorVersion) ||
    isCargoGenerator(descriptor.generatorVersion) ||
    isAirfieldResponseGenerator(descriptor.generatorVersion) ||
    isAmmoDropGenerator(descriptor.generatorVersion) ||
    isCountermeasuresGenerator(descriptor.generatorVersion) ||
    hasFieldObjectives ||
    hasStructureObjectives ||
    isSceneryFireGenerator(descriptor.generatorVersion) ||
    isLargeOperationsGenerator(descriptor.generatorVersion) ||
    isCheckpointInfrastructureGenerator(descriptor.generatorVersion) ||
    isWideHoverPadsGenerator(descriptor.generatorVersion) ||
    isStrategicBatteryGenerator(descriptor.generatorVersion) ||
    hasExpandedWideHoverPads
  ) {
    const requiredTargetIds = new Set(
      generated.mission.objectives.flatMap((objective) =>
        objective.type === 'destroy' ? objective.targetIds : [],
      ),
    );
    const disabledTargets = new Set(metrics.disabledTargets ?? []);
    const missingTargets = [...requiredTargetIds].filter((id) => !disabledTargets.has(id));
    if (missingTargets.length > 0) {
      return `Required operation targets remained active: ${missingTargets.join(', ')}.`;
    }
  } else if (result.disabledThreats !== result.threatsTotal) {
    return `Only ${result.disabledThreats}/${result.threatsTotal} threats were disabled.`;
  }
  return undefined;
}

function structureSweepEvidence(
  runtime: SortieRuntime,
  snapshot: SortieSnapshot,
): StructureSweepEvidence | undefined {
  const { mission, world, structures } = runtime.generated;
  const objective = mission.objectives.find((candidate) => candidate.type === 'destroy-structure');
  if (!objective) return undefined;
  const owned = structures.find(({ id }) => id === objective.structureId);
  const progress = snapshot.objectives.find(({ id }) => id === objective.id);
  if (!owned || !progress) throw new Error(`Missing owned target or progress for ${objective.structureId}.`);
  const remainingVoxelCount = owned.cells.filter(({ x, y, z }) =>
    world.isSolidMaterial(world.getVoxel(x, y, z)),
  ).length;
  return {
    kind: objective.targetKind,
    id: objective.id,
    label: objective.label,
    structureId: objective.structureId,
    initialVoxelCount: objective.initialVoxelCount,
    remainingVoxelCount,
    requiredRemovedVoxels: objective.requiredRemovedVoxels,
    completedCount: progress.completedCount,
  };
}

function hasExpandedInstallationHoverPads(version: SortieGeneratorVersion): boolean {
  return (
    isExpandedWideHoverPadsGenerator(version) ||
    isRecoveryObjectivesGenerator(version) ||
    isReconObjectivesGenerator(version) ||
    isDefenseObjectivesGenerator(version) ||
    isExpandedForestWideHoverPadsGenerator(version) ||
    isExpandedDesertExtraFineWideHoverPadsGenerator(version) ||
    isExpandedForestExtraFineWideHoverPadsGenerator(version)
  );
}

function recoveryPadIds(generated: SortieRuntime['generated']): string[] | undefined {
  if (!generated.recoveryScenario) return undefined;
  return generated.mission.objectives.flatMap(({ id, type }) =>
    type === 'rescue' || type === 'retrieve' ? [id] : [],
  );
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
  const temporary = `${output}.tmp-${randomUUID()}`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
  await rename(temporary, output);
}
