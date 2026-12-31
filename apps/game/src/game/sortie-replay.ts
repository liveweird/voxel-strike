import {
  CONTRACT_FORMAT_VERSION,
  areSortieInputsEqual,
  assertContract,
  type Difficulty,
  type SortieCommand,
  type SortieCommandRun,
  type SortieInput,
  type SortieSave,
  type SortieSnapshot,
  type VoxelCoordinate,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  GENERATOR_ID,
  LATEST_GENERATOR_VERSION,
  generateSortie,
  type GeneratedSortie,
  type SortieGeneratorVersion,
} from '@voxel-strike/generation';
import {
  createCombatSession,
  createSortieSession,
  type CombatSession,
  type AirfieldResponseSnapshot,
  type MissionFrame,
  type SortieSession,
} from '@voxel-strike/simulation';
import type {
  ChunkMesh,
  ChunkSize,
  GreedyChunkMeshPair,
  MergedSurfaceMesh,
  MaterialId,
  VoxelHit,
  VoxelWorld,
  VoxelWorldStats,
  VoxelStreamingStats,
} from '@voxel-strike/voxels';

import {
  CURRENT_SAVE_FORMAT_VERSION,
  DEFAULT_DIFFICULTY,
  LEGACY_SAVE_FORMAT_VERSION,
  LEGACY_SORTIE_RULES_VERSION,
  latestSortieDescriptor,
  legacySortieDescriptor,
  resolveSortieRules,
  type SortieRulesVersion,
  type SortieRuntimeDescriptor,
} from './sortie-rules.js';
import { applyMissileAmmunition, applySortieResourceBudget } from './sortie-resource-budget.js';
import { battlefieldSizeForGenerator } from './sortie-selection.js';
import { prepareLargeTerrain } from './large-terrain.js';
import { TerrainPrefetch } from './terrain-prefetch.js';
import { SortieTerrain } from './sortie-terrain.js';

/** Compatibility alias for published legacy consumers. */
export const SORTIE_RULES_VERSION = LEGACY_SORTIE_RULES_VERSION;
export const MAX_REPLAY_TICKS = 72_000;

export interface SortieRecordingIdentity {
  readonly seed: number;
  readonly missionId: string;
  readonly playerId: string;
  readonly descriptor?: SortieRuntimeDescriptor;
}

export type DeepReadonly<T> = T extends (...arguments_: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
    : T;

/** Live voxel reads without any edit capability. */
export interface SortieWorldView {
  readonly dimensions: Readonly<VoxelCoordinate>;
  readonly chunkSize: ChunkSize;
  readonly voxelSize: VoxelWorld['voxelSize'];
  readonly occupiedHeightUpperBound: number;
  getVoxel(x: number, y: number, z: number): MaterialId;
  getMaterial(id: MaterialId): ReturnType<VoxelWorld['getMaterial']>;
  isSolidMaterial(id: MaterialId): boolean;
  getColumnSurfaceHeight(x: number, z: number): number | undefined;
  getSurfaceCacheBytes(): number;
  getStats(): VoxelWorldStats;
  sampleSurface(x: number, z: number): ReturnType<VoxelWorld['sampleSurface']>;
  getStreamingStats(): (VoxelStreamingStats & { generationThread?: 'worker' | 'main' }) | undefined;
}

/** Immutable generated metadata plus a narrow live view of authoritative voxels. */
export interface SortiePresentation {
  readonly mission: DeepReadonly<GeneratedSortie['mission']>;
  readonly world: SortieWorldView;
  readonly structures: DeepReadonly<GeneratedSortie['structures']>;
  readonly combat: DeepReadonly<GeneratedSortie['combat']>;
  readonly materials: DeepReadonly<GeneratedSortie['materials']>;
  readonly landmarks: DeepReadonly<GeneratedSortie['landmarks']>;
  readonly equipment?: DeepReadonly<NonNullable<GeneratedSortie['equipment']>>;
  readonly waterBodies?: DeepReadonly<NonNullable<GeneratedSortie['waterBodies']>>;
  readonly installations?: DeepReadonly<NonNullable<GeneratedSortie['installations']>>;
  readonly fieldObjective?: DeepReadonly<NonNullable<GeneratedSortie['fieldObjective']>>;
  readonly recoveryScenario?: DeepReadonly<NonNullable<GeneratedSortie['recoveryScenario']>>;
}

/** Presentation terrain capability; destructive combat methods are intentionally absent. */
export interface SortieTerrainView {
  readonly bounds: Readonly<SortieTerrain['bounds']>;
  surfaceHeight(x: number, z: number): number | undefined;
  waterSurfaceHeight?(x: number, z: number): number | undefined;
  waterLevel?(x: number, z: number): number | undefined;
  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): Readonly<VoxelHit> | undefined;
  prefetchChunks?(keys: readonly string[]): void;
  disposePrefetch?(): void;
  getChunks(): readonly string[];
  hasAllocatedChunk(key: string): boolean;
  meshChunk(key: string): ChunkMesh;
  meshCollisionChunk(key: string): MergedSurfaceMesh;
  meshChunkPair(key: string): GreedyChunkMeshPair | undefined;
}

/** The only mutation capability is recorded, authoritative `step`. */
export interface SortieRuntime {
  readonly descriptor: SortieRuntimeDescriptor;
  readonly generated: SortiePresentation;
  readonly terrain: SortieTerrainView;
  readonly snapshot: SortieSnapshot;
  readonly removedVoxels: number;
  step(command: SortieCommand): MissionFrame;
  getClearance(): number;
  getAirfieldResponse(): AirfieldResponseSnapshot | undefined;
  getSave(savedAt?: string): SortieSave;
}

/** Run-length encoded successful inputs for one deterministic sortie. */
export class SortieRecorder {
  readonly #identity: SortieRecordingIdentity;
  readonly #descriptor: SortieRuntimeDescriptor;
  readonly #runs: Array<{ count: number; input: SortieInput }> = [];
  #currentTick = 0;

  constructor(identity: SortieRecordingIdentity) {
    this.#identity = deepFreeze({ ...identity });
    this.#descriptor = resolveSortieRules(
      identity.descriptor ?? legacySortieDescriptor(identity.seed),
    ).descriptor;
    if (this.#descriptor.seed !== identity.seed) {
      throw new RangeError(
        `Replay descriptor seed ${this.#descriptor.seed} does not match recording seed ${identity.seed}.`,
      );
    }
  }

  get currentTick(): number {
    return this.#currentTick;
  }

  record(command: SortieCommand): void {
    assertContract('SortieCommand', command);
    this.assertSequence(command);
    this.append(command);
  }

  getSave(savedAt = new Date().toISOString()): SortieSave {
    const common = {
      generatorId: this.#descriptor.generatorId,
      generatorVersion: this.#descriptor.generatorVersion,
      rulesVersion: this.#descriptor.rulesVersion,
      seed: this.#identity.seed,
      missionId: this.#identity.missionId,
      playerId: this.#identity.playerId,
      lastTick: this.#currentTick,
      commandRuns: this.#runs.map(cloneRun),
      savedAt,
    };
    const save: SortieSave =
      this.#descriptor.saveFormatVersion === LEGACY_SAVE_FORMAT_VERSION
        ? { formatVersion: LEGACY_SAVE_FORMAT_VERSION, ...common }
        : {
            formatVersion: CURRENT_SAVE_FORMAT_VERSION,
            difficulty: this.#descriptor.difficulty,
            ...common,
          };
    assertContract('SortieSave', save);
    return save;
  }

  protected assertSequence(command: SortieCommand): void {
    const expectedTick = this.#currentTick + 1;
    if (command.tick !== expectedTick) {
      throw new RangeError(`Replay command tick ${command.tick} must be the next tick ${expectedTick}.`);
    }
    if (command.playerId !== this.#identity.playerId) {
      throw new RangeError(
        `Replay command player ${command.playerId} does not match ${this.#identity.playerId}.`,
      );
    }
    if (command.tick > MAX_REPLAY_TICKS) {
      throw new RangeError(`Replay cannot exceed ${MAX_REPLAY_TICKS} ticks.`);
    }
  }

  protected append(command: SortieCommand): void {
    const input = cloneInput(command.input);
    const previous = this.#runs.at(-1);
    if (previous && areSortieInputsEqual(previous.input, input)) previous.count += 1;
    else this.#runs.push({ count: 1, input });
    this.#currentTick = command.tick;
  }
}

class RuntimeSortieRecorder extends SortieRecorder {
  preflight(command: SortieCommand): void {
    this.assertSequence(command);
  }

  appendSuccessful(command: SortieCommand): void {
    this.append(command);
  }
}

/** Apply the deployed weapon radius to both combat and map metadata, leaving authored routes intact. */
function applyAircraftHitRadius(generated: GeneratedSortie, radius: number | undefined): GeneratedSortie {
  const threats = generated.combat.threats;
  if (radius === undefined || !threats) return generated;
  const aircraft = new Set(
    threats.filter((threat) => threat.aerial && threat.radius !== radius).map(({ id }) => id),
  );
  if (aircraft.size === 0) return generated;
  return {
    ...generated,
    combat: {
      ...generated.combat,
      threats: threats.map((threat) => (aircraft.has(threat.id) ? { ...threat, radius } : threat)),
    },
    landmarks: generated.landmarks.map((landmark) =>
      landmark.kind === 'threat' && aircraft.has(landmark.id) ? { ...landmark, radius } : landmark,
    ),
  };
}

class AuthoritativeSortieRuntime implements SortieRuntime {
  readonly descriptor: SortieRuntimeDescriptor;
  readonly generated: SortiePresentation;
  readonly terrain: SortieTerrainView;
  readonly #combat: CombatSession;
  readonly #session: SortieSession;
  readonly #recorder: RuntimeSortieRecorder;
  #removedVoxels = 0;

  constructor(descriptor: SortieRuntimeDescriptor, prepared?: GeneratedSortie) {
    const rules = resolveSortieRules(descriptor);
    const generated = applyAircraftHitRadius(
      prepared ?? generateSortie(rules.descriptor.seed, rules.descriptor.generatorVersion),
      rules.aircraftHitRadius,
    );
    const baseCombat = applySortieResourceBudget(
      generated.combat,
      rules.resourceBudget,
      generated.mission.objectives,
    );
    const budgetedCombat = rules.missileAmmunition
      ? applyMissileAmmunition(baseCombat, rules.missileAmmunition)
      : baseCombat;
    const combatDefinition = rules.combat.missileTargeting
      ? {
          ...budgetedCombat,
          missileGroundTargets: generated.mission.objectives.flatMap((objective) =>
            objective.type === 'destroy-structure'
              ? [{ id: objective.structureId, position: objective.targetPosition }]
              : [],
          ),
        }
      : budgetedCombat;
    const effectiveGenerated =
      combatDefinition === generated.combat ? generated : { ...generated, combat: combatDefinition };
    const destructibleStructureIds = [
      ...new Set([
        ...(generated.combat.explosives?.map(({ id }) => id) ?? []),
        ...generated.mission.objectives.flatMap((objective) => {
          if (objective.type === 'destroy-structure') return [objective.structureId];
          if (objective.type === 'scan' && objective.subjectStructureId)
            return [objective.subjectStructureId];
          return [];
        }),
      ]),
    ];
    const terrain = new SortieTerrain(
      generated.world,
      generated.structures,
      generated.waterBodies,
      destructibleStructureIds,
    );
    this.#combat = createCombatSession(combatDefinition, terrain, rules.combat);
    this.#session = createSortieSession(generated.mission, this.#combat, terrain, rules.mission);
    this.#recorder = new RuntimeSortieRecorder({
      seed: rules.descriptor.seed,
      missionId: generated.mission.id,
      playerId: generated.combat.playerId,
      descriptor: rules.descriptor,
    });
    this.descriptor = rules.descriptor;
    this.generated = createPresentation(effectiveGenerated, prepared ? 'worker' : 'main');
    this.terrain = createTerrainView(terrain);
    Object.freeze(this);
  }

  get snapshot(): SortieSnapshot {
    return this.#session.getSnapshot();
  }

  get removedVoxels(): number {
    return this.#removedVoxels;
  }

  step(command: SortieCommand): MissionFrame {
    // Lightweight sequencing/cap checks run before mutation. Combat performs the single schema validation.
    this.#recorder.preflight(command);
    const frame = this.#session.step(command);
    this.#recorder.appendSuccessful(command);
    for (const commit of frame.destructionCommits) {
      this.#removedVoxels += commit.removedVoxels.length;
    }
    return frame;
  }

  getClearance(): number {
    return this.#combat.getClearance();
  }

  getAirfieldResponse(): AirfieldResponseSnapshot | undefined {
    return this.#combat.getAirfieldResponse();
  }

  getSave(savedAt?: string): SortieSave {
    return this.#recorder.getSave(savedAt);
  }
}

export function createSortieRuntime(seed: number): SortieRuntime {
  return createSortieRuntimeFromDescriptor(legacySortieDescriptor(seed));
}

/** Create a sortie with the generator's default published rules. */
export function createLatestSortieRuntime(
  seed: number,
  difficulty: Difficulty = DEFAULT_DIFFICULTY,
  generatorVersion: SortieGeneratorVersion = LATEST_GENERATOR_VERSION,
): SortieRuntime {
  return createSortieRuntimeFromDescriptor(latestSortieDescriptor(seed, difficulty, generatorVersion));
}

/** Restart or reconstruct a new runtime using an already resolved identity. */
export function createSortieRuntimeFromDescriptor(descriptor: SortieRuntimeDescriptor): SortieRuntime {
  return new AuthoritativeSortieRuntime(descriptor);
}

/** Offload the Large battlefield planner and hand back a cold, compressed world. */
export async function createSortieRuntimeAsync(
  descriptor: SortieRuntimeDescriptor,
  signal?: AbortSignal,
): Promise<SortieRuntime> {
  signal?.throwIfAborted();
  const resolved = resolveSortieRules(descriptor).descriptor;
  const prepared =
    battlefieldSizeForGenerator(resolved.generatorVersion) === 'large'
      ? await prepareLargeTerrain(resolved, signal)
      : undefined;
  signal?.throwIfAborted();
  return new AuthoritativeSortieRuntime(resolved, prepared);
}

function validatedSave(value: unknown): SortieSave {
  assertContract('SortieSave', value);
  return structuredClone(value);
}

/** Validate untrusted persistence data, regenerate its world and replay every authoritative input. */
export function restoreSortie(value: unknown): SortieRuntime {
  const save = validatedSave(value);
  const replay = replaySortie(save, createSortieRuntimeFromDescriptor(sortieDescriptorFromSave(save)));
  let result = replay.next();
  while (!result.done) result = replay.next();
  return result.value;
}

/** Restore lengthy records in bounded batches so the browser can paint loading progress. */
export async function restoreSortieAsync(
  value: unknown,
  onProgress: (completed: number, total: number) => void,
  signal?: AbortSignal,
): Promise<SortieRuntime> {
  signal?.throwIfAborted();
  const save = validatedSave(value);
  const runtime = await createSortieRuntimeAsync(sortieDescriptorFromSave(save), signal);
  const replay = replaySortie(save, runtime);
  let result = replay.next();
  while (!result.done) {
    onProgress(result.value.completed, result.value.total);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    result = replay.next();
  }
  const tick = result.value.snapshot.combat.tick;
  onProgress(tick, tick);
  return result.value;
}

function* replaySortie(
  save: SortieSave,
  runtime: SortieRuntime,
): Generator<{ completed: number; total: number }, SortieRuntime, void> {
  if (runtime.generated.mission.id !== save.missionId) {
    throw new RangeError(
      `Saved mission ${save.missionId} does not match generated mission ${runtime.generated.mission.id}.`,
    );
  }
  if (runtime.generated.combat.playerId !== save.playerId) {
    throw new RangeError(
      `Saved player ${save.playerId} does not match generated player ${runtime.generated.combat.playerId}.`,
    );
  }

  let status = runtime.snapshot.status;
  let tick = 0;
  for (const run of save.commandRuns) {
    for (let offset = 0; offset < run.count; offset += 1) {
      tick += 1;
      if (status !== 'active') {
        throw new RangeError(`Saved replay continues after terminal sortie tick ${tick - 1}.`);
      }
      const frame = runtime.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick,
        playerId: save.playerId,
        input: cloneInput(run.input),
      });
      status = frame.snapshot.status;
      if (tick % 120 === 0) yield { completed: tick, total: save.lastTick };
    }
  }

  if (tick !== save.lastTick) {
    throw new RangeError(`Saved last tick ${save.lastTick} does not match replay tick ${tick}.`);
  }
  return runtime;
}

function createPresentation(
  generated: GeneratedSortie,
  generationThread: 'worker' | 'main',
): SortiePresentation {
  return Object.freeze({
    mission: deepFreeze(structuredClone(generated.mission)),
    world: createWorldView(generated.world, generationThread),
    structures: deepFreeze(structuredClone(generated.structures)),
    combat: deepFreeze(structuredClone(generated.combat)),
    materials: deepFreeze(structuredClone(generated.materials)),
    landmarks: deepFreeze(structuredClone(generated.landmarks)),
    ...(generated.equipment === undefined
      ? {}
      : { equipment: deepFreeze(structuredClone(generated.equipment)) }),
    ...(generated.waterBodies === undefined
      ? {}
      : { waterBodies: deepFreeze(structuredClone(generated.waterBodies)) }),
    ...(generated.installations === undefined
      ? {}
      : { installations: deepFreeze(structuredClone(generated.installations)) }),
    ...(generated.fieldObjective === undefined
      ? {}
      : { fieldObjective: deepFreeze(structuredClone(generated.fieldObjective)) }),
    ...(generated.recoveryScenario === undefined
      ? {}
      : { recoveryScenario: deepFreeze(structuredClone(generated.recoveryScenario)) }),
  });
}

function createWorldView(world: VoxelWorld, generationThread: 'worker' | 'main'): SortieWorldView {
  return Object.freeze({
    dimensions: deepFreeze({ ...world.dimensions }),
    chunkSize: world.chunkSize,
    voxelSize: world.voxelSize,
    get occupiedHeightUpperBound() {
      return world.occupiedHeightUpperBound;
    },
    getVoxel: (x: number, y: number, z: number) => world.getVoxel(x, y, z),
    getMaterial: (id: MaterialId) => world.getMaterial(id),
    isSolidMaterial: (id: MaterialId) => world.isSolidMaterial(id),
    getColumnSurfaceHeight: (x: number, z: number) => world.getColumnSurfaceHeight(x, z),
    getSurfaceCacheBytes: () => world.getSurfaceCacheBytes(),
    sampleSurface: (x: number, z: number) => world.sampleSurface(x, z),
    getStreamingStats: () => {
      const stats = world.getStreamingStats();
      return stats && { ...stats, generationThread };
    },
    getStats: () => {
      const stats = world.getStats();
      return { ...stats, dimensions: { ...stats.dimensions } };
    },
  });
}

function createTerrainView(terrain: SortieTerrain): SortieTerrainView {
  const prefetch = terrain.world.getStreamingStats() ? new TerrainPrefetch(terrain.world) : undefined;
  return Object.freeze({
    ...(prefetch
      ? {
          prefetchChunks: (keys: readonly string[]) => prefetch.prefetchChunks(keys),
          disposePrefetch: () => prefetch.dispose(),
        }
      : {}),
    bounds: deepFreeze({ ...terrain.bounds }),
    surfaceHeight: (x: number, z: number) => terrain.surfaceHeight(x, z),
    ...(terrain.waterLevel === undefined
      ? {}
      : {
          waterLevel: terrain.waterLevel,
          waterSurfaceHeight: (x: number, z: number) => terrain.waterSurfaceHeight(x, z),
        }),
    traceTerrain: (start: Readonly<WorldVector3>, end: Readonly<WorldVector3>) => {
      const hit = terrain.traceTerrain(start, end);
      return hit ? deepFreeze(structuredClone(hit)) : undefined;
    },
    getChunks: () => terrain.getChunks(),
    hasAllocatedChunk: (key: string) => terrain.hasAllocatedChunk(key),
    meshChunk: (key: string) => terrain.meshChunk(key),
    meshCollisionChunk: (key: string) => terrain.meshCollisionChunk(key),
    meshChunkPair: (key: string) => terrain.meshChunkPair(key),
  });
}

export function sortieDescriptorFromSave(save: SortieSave): SortieRuntimeDescriptor {
  if (save.generatorId !== GENERATOR_ID) {
    throw new RangeError(`Unsupported sortie generator ${save.generatorId}.`);
  }
  const descriptor: SortieRuntimeDescriptor =
    save.formatVersion === LEGACY_SAVE_FORMAT_VERSION
      ? {
          saveFormatVersion: LEGACY_SAVE_FORMAT_VERSION,
          seed: save.seed,
          generatorId: GENERATOR_ID,
          generatorVersion: save.generatorVersion as SortieGeneratorVersion,
          rulesVersion: save.rulesVersion as typeof LEGACY_SORTIE_RULES_VERSION,
          difficulty: DEFAULT_DIFFICULTY,
        }
      : {
          saveFormatVersion: CURRENT_SAVE_FORMAT_VERSION,
          seed: save.seed,
          generatorId: GENERATOR_ID,
          generatorVersion: save.generatorVersion as SortieGeneratorVersion,
          rulesVersion: save.rulesVersion as SortieRulesVersion,
          difficulty: save.difficulty,
        };
  return resolveSortieRules(descriptor).descriptor;
}

function cloneRun(run: SortieCommandRun): SortieCommandRun {
  return { count: run.count, input: cloneInput(run.input) };
}

function cloneInput(input: SortieInput): SortieInput {
  return {
    flight: {
      move: { ...input.flight.move },
      aim: { ...input.flight.aim },
      hover: input.flight.hover,
      firePrimary: input.flight.firePrimary,
      fireSecondary: input.flight.fireSecondary,
      interact: input.flight.interact,
    },
    aimPoint: input.aimPoint === null ? null : { ...input.aimPoint },
    ...(input.deployCountermeasure ? { deployCountermeasure: true } : {}),
    ...(input.missileMode === undefined ? {} : { missileMode: input.missileMode }),
    ...(input.missileAimPoint === undefined
      ? {}
      : { missileAimPoint: input.missileAimPoint === null ? null : { ...input.missileAimPoint } }),
  };
}

function deepFreeze<T>(value: T): DeepReadonly<T> {
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) {
    return value as DeepReadonly<T>;
  }
  for (const nested of Object.values(value as Record<string, unknown>)) deepFreeze(nested);
  return Object.freeze(value) as DeepReadonly<T>;
}
