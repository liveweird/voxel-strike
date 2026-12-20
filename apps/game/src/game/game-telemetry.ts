import { summarizeTimings, type TimingSummary } from '../benchmark';

export const DEFAULT_GAMEPLAY_TELEMETRY_CAPACITY = 600;
export const DEFAULT_DESTRUCTION_TELEMETRY_CAPACITY = 128;

/** Timings captured for one active gameplay frame. All durations use milliseconds. */
export interface GameplayFrameTelemetrySample {
  readonly frameIntervalMs: number;
  /** Main-thread game/render work through the indicator update, excluding telemetry collection. */
  readonly gameCpuMs: number;
  readonly simulationMs: number;
  readonly simulationSteps: number;
  readonly droppedTimeMs: number;
  /** Includes both surfaces when the paired greedy pass is used. */
  readonly meshGenerationMs: number;
  /** Separate collision generation phase, zero when extracted together with the visible mesh. */
  readonly collisionGeometryMs: number;
  readonly meshUpdateMs: number;
  readonly colliderRebuildMs: number;
  readonly dirtyChunks: number;
  readonly debrisSpawnMs: number;
  readonly physicsMs: number;
}

/** A low-frequency observation of the presentation resources used by a sortie. */
export interface GameplayResourceObservation {
  readonly allocatedBodies: number;
  readonly movingBodies: number;
  readonly trackedBytes: number;
  readonly collisionGeometryBytes: number;
}

/**
 * One rendered batch of authoritative voxel edits.
 *
 * A batch starts immediately before the first simulation step in a browser frame that
 * produces a non-empty destruction commit. `cpuToRenderCompletionMs` ends when the
 * matching synchronous `scene.render()` call returns. It therefore includes subsequent
 * catch-up steps, mesh/collider updates, debris setup and CPU-side render submission, but
 * is not a GPU-present or display latency measurement.
 */
export interface RenderedDestructionTelemetrySample {
  readonly firstTick: number;
  readonly lastTick: number;
  /** Non-empty authoritative destruction commits coalesced before the same render. */
  readonly commitCount: number;
  readonly removedVoxels: number;
  /** Unique authoritative dirty chunks from all commits in this rendered batch. */
  readonly dirtyChunks: number;
  /** Time from the batch start through completion of all authoritative simulation/edit steps. */
  readonly simulationAndEditMs: number;
  readonly meshGenerationMs: number;
  readonly collisionGeometryMs: number;
  readonly meshUpdateMs: number;
  readonly colliderRebuildMs: number;
  readonly debrisSpawnMs: number;
  readonly cpuToRenderCompletionMs: number;
}

export interface GameplayTelemetrySnapshot {
  readonly schemaVersion: 2;
  readonly sampleCapacity: number;
  readonly totalObservedFrames: number;
  readonly retainedFrames: number;
  readonly timingsMs: Readonly<{
    frameInterval: Readonly<TimingSummary>;
    gameCpu: Readonly<TimingSummary>;
    simulation: Readonly<TimingSummary>;
    meshGeneration: Readonly<TimingSummary>;
    collisionGeometry: Readonly<TimingSummary>;
    meshUpdate: Readonly<TimingSummary>;
    colliderRebuild: Readonly<TimingSummary>;
    debrisSpawn: Readonly<TimingSummary>;
    physics: Readonly<TimingSummary>;
  }>;
  readonly work: Readonly<{
    totalSimulationSteps: number;
    totalSimulationMs: number;
    totalDroppedTimeMs: number;
    droppedFrameCount: number;
    totalDirtyChunks: number;
    peakDirtyChunks: number;
    peakCollisionGeometryMs: number;
    peakRebuildMs: number;
    peakDestructionFrameMs: number;
  }>;
  readonly resources: Readonly<{
    observations: number;
    currentAllocatedBodies: number;
    peakAllocatedBodies: number;
    currentMovingBodies: number;
    peakMovingBodies: number;
    currentTrackedBytes: number;
    peakTrackedBytes: number;
    currentCollisionGeometryBytes: number;
    peakCollisionGeometryBytes: number;
  }>;
  readonly destructions: Readonly<{
    sampleCapacity: number;
    totalObserved: number;
    retainedSamples: readonly Readonly<RenderedDestructionTelemetrySample>[];
    timingsMs: Readonly<{
      simulationAndEdit: Readonly<TimingSummary>;
      meshGeneration: Readonly<TimingSummary>;
      collisionGeometry: Readonly<TimingSummary>;
      meshUpdate: Readonly<TimingSummary>;
      colliderRebuild: Readonly<TimingSummary>;
      debrisSpawn: Readonly<TimingSummary>;
      cpuToRenderCompletion: Readonly<TimingSummary>;
    }>;
  }>;
}

/** Bounded, engine-independent telemetry for one deployed sortie. */
export class GameplayTelemetry {
  readonly #capacity: number;
  readonly #frames: Array<GameplayFrameTelemetrySample | undefined>;
  readonly #destructionCapacity: number;
  readonly #destructions: Array<RenderedDestructionTelemetrySample | undefined>;
  #nextFrame = 0;
  #retainedFrames = 0;
  #totalObservedFrames = 0;
  #totalSimulationSteps = 0;
  #totalSimulationMs = 0;
  #totalDroppedTimeMs = 0;
  #droppedFrameCount = 0;
  #totalDirtyChunks = 0;
  #peakDirtyChunks = 0;
  #peakCollisionGeometryMs = 0;
  #peakRebuildMs = 0;
  #peakDestructionFrameMs = 0;
  #resourceObservations = 0;
  #currentAllocatedBodies = 0;
  #peakAllocatedBodies = 0;
  #currentMovingBodies = 0;
  #peakMovingBodies = 0;
  #currentTrackedBytes = 0;
  #peakTrackedBytes = 0;
  #currentCollisionGeometryBytes = 0;
  #peakCollisionGeometryBytes = 0;
  #nextDestruction = 0;
  #retainedDestructions = 0;
  #totalObservedDestructions = 0;

  constructor(
    capacity = DEFAULT_GAMEPLAY_TELEMETRY_CAPACITY,
    destructionCapacity = DEFAULT_DESTRUCTION_TELEMETRY_CAPACITY,
  ) {
    assertInteger('capacity', capacity);
    if (capacity === 0) throw new RangeError('capacity must be greater than zero.');
    assertInteger('destructionCapacity', destructionCapacity);
    if (destructionCapacity === 0) throw new RangeError('destructionCapacity must be greater than zero.');
    this.#capacity = capacity;
    this.#frames = new Array<GameplayFrameTelemetrySample | undefined>(capacity);
    this.#destructionCapacity = destructionCapacity;
    this.#destructions = new Array<RenderedDestructionTelemetrySample | undefined>(destructionCapacity);
  }

  recordRenderedDestruction(sample: RenderedDestructionTelemetrySample): void {
    assertRenderedDestructionSample(sample);
    this.#destructions[this.#nextDestruction] = { ...sample };
    this.#nextDestruction = (this.#nextDestruction + 1) % this.#destructionCapacity;
    this.#retainedDestructions = Math.min(this.#retainedDestructions + 1, this.#destructionCapacity);
    this.#totalObservedDestructions += 1;
  }

  recordFrame(sample: GameplayFrameTelemetrySample): void {
    assertFrameSample(sample);
    this.#frames[this.#nextFrame] = { ...sample };
    this.#nextFrame = (this.#nextFrame + 1) % this.#capacity;
    this.#retainedFrames = Math.min(this.#retainedFrames + 1, this.#capacity);
    this.#totalObservedFrames += 1;
    this.#totalSimulationSteps += sample.simulationSteps;
    this.#totalSimulationMs += sample.simulationMs;
    this.#totalDroppedTimeMs += sample.droppedTimeMs;
    if (sample.droppedTimeMs > 0) this.#droppedFrameCount += 1;
    this.#totalDirtyChunks += sample.dirtyChunks;
    this.#peakDirtyChunks = Math.max(this.#peakDirtyChunks, sample.dirtyChunks);
    this.#peakCollisionGeometryMs = Math.max(this.#peakCollisionGeometryMs, sample.collisionGeometryMs);
    const rebuildMs =
      sample.meshGenerationMs + sample.collisionGeometryMs + sample.meshUpdateMs + sample.colliderRebuildMs;
    this.#peakRebuildMs = Math.max(this.#peakRebuildMs, rebuildMs);
    this.#peakDestructionFrameMs = Math.max(this.#peakDestructionFrameMs, rebuildMs + sample.debrisSpawnMs);
  }

  observeResources(observation: GameplayResourceObservation): void {
    assertInteger('allocatedBodies', observation.allocatedBodies);
    assertInteger('movingBodies', observation.movingBodies);
    assertInteger('trackedBytes', observation.trackedBytes);
    assertInteger('collisionGeometryBytes', observation.collisionGeometryBytes);
    if (observation.movingBodies > observation.allocatedBodies) {
      throw new RangeError('movingBodies cannot exceed allocatedBodies.');
    }
    if (observation.collisionGeometryBytes > observation.trackedBytes) {
      throw new RangeError('collisionGeometryBytes cannot exceed trackedBytes.');
    }
    this.#resourceObservations += 1;
    this.#currentAllocatedBodies = observation.allocatedBodies;
    this.#peakAllocatedBodies = Math.max(this.#peakAllocatedBodies, observation.allocatedBodies);
    this.#currentMovingBodies = observation.movingBodies;
    this.#peakMovingBodies = Math.max(this.#peakMovingBodies, observation.movingBodies);
    this.#currentTrackedBytes = observation.trackedBytes;
    this.#peakTrackedBytes = Math.max(this.#peakTrackedBytes, observation.trackedBytes);
    this.#currentCollisionGeometryBytes = observation.collisionGeometryBytes;
    this.#peakCollisionGeometryBytes = Math.max(
      this.#peakCollisionGeometryBytes,
      observation.collisionGeometryBytes,
    );
  }

  snapshot(): GameplayTelemetrySnapshot {
    const frames = this.#orderedFrames();
    const values = (select: (sample: GameplayFrameTelemetrySample) => number) => frames.map(select);
    const destructions = this.#orderedDestructions();
    const destructionValues = (select: (sample: RenderedDestructionTelemetrySample) => number) =>
      destructions.map(select);
    return deepFreeze({
      schemaVersion: 2,
      sampleCapacity: this.#capacity,
      totalObservedFrames: this.#totalObservedFrames,
      retainedFrames: this.#retainedFrames,
      timingsMs: {
        frameInterval: summarizeTimings(values((sample) => sample.frameIntervalMs)),
        gameCpu: summarizeTimings(values((sample) => sample.gameCpuMs)),
        simulation: summarizeTimings(values((sample) => sample.simulationMs)),
        meshGeneration: summarizeTimings(values((sample) => sample.meshGenerationMs)),
        collisionGeometry: summarizeTimings(values((sample) => sample.collisionGeometryMs)),
        meshUpdate: summarizeTimings(values((sample) => sample.meshUpdateMs)),
        colliderRebuild: summarizeTimings(values((sample) => sample.colliderRebuildMs)),
        debrisSpawn: summarizeTimings(values((sample) => sample.debrisSpawnMs)),
        physics: summarizeTimings(values((sample) => sample.physicsMs)),
      },
      work: {
        totalSimulationSteps: this.#totalSimulationSteps,
        totalSimulationMs: this.#totalSimulationMs,
        totalDroppedTimeMs: this.#totalDroppedTimeMs,
        droppedFrameCount: this.#droppedFrameCount,
        totalDirtyChunks: this.#totalDirtyChunks,
        peakDirtyChunks: this.#peakDirtyChunks,
        peakCollisionGeometryMs: this.#peakCollisionGeometryMs,
        peakRebuildMs: this.#peakRebuildMs,
        peakDestructionFrameMs: this.#peakDestructionFrameMs,
      },
      resources: {
        observations: this.#resourceObservations,
        currentAllocatedBodies: this.#currentAllocatedBodies,
        peakAllocatedBodies: this.#peakAllocatedBodies,
        currentMovingBodies: this.#currentMovingBodies,
        peakMovingBodies: this.#peakMovingBodies,
        currentTrackedBytes: this.#currentTrackedBytes,
        peakTrackedBytes: this.#peakTrackedBytes,
        currentCollisionGeometryBytes: this.#currentCollisionGeometryBytes,
        peakCollisionGeometryBytes: this.#peakCollisionGeometryBytes,
      },
      destructions: {
        sampleCapacity: this.#destructionCapacity,
        totalObserved: this.#totalObservedDestructions,
        retainedSamples: destructions,
        timingsMs: {
          simulationAndEdit: summarizeTimings(destructionValues((sample) => sample.simulationAndEditMs)),
          meshGeneration: summarizeTimings(destructionValues((sample) => sample.meshGenerationMs)),
          collisionGeometry: summarizeTimings(destructionValues((sample) => sample.collisionGeometryMs)),
          meshUpdate: summarizeTimings(destructionValues((sample) => sample.meshUpdateMs)),
          colliderRebuild: summarizeTimings(destructionValues((sample) => sample.colliderRebuildMs)),
          debrisSpawn: summarizeTimings(destructionValues((sample) => sample.debrisSpawnMs)),
          cpuToRenderCompletion: summarizeTimings(
            destructionValues((sample) => sample.cpuToRenderCompletionMs),
          ),
        },
      },
    });
  }

  reset(): void {
    this.#frames.fill(undefined);
    this.#nextFrame = 0;
    this.#retainedFrames = 0;
    this.#totalObservedFrames = 0;
    this.#totalSimulationSteps = 0;
    this.#totalSimulationMs = 0;
    this.#totalDroppedTimeMs = 0;
    this.#droppedFrameCount = 0;
    this.#totalDirtyChunks = 0;
    this.#peakDirtyChunks = 0;
    this.#peakCollisionGeometryMs = 0;
    this.#peakRebuildMs = 0;
    this.#peakDestructionFrameMs = 0;
    this.#resourceObservations = 0;
    this.#currentAllocatedBodies = 0;
    this.#peakAllocatedBodies = 0;
    this.#currentMovingBodies = 0;
    this.#peakMovingBodies = 0;
    this.#currentTrackedBytes = 0;
    this.#peakTrackedBytes = 0;
    this.#currentCollisionGeometryBytes = 0;
    this.#peakCollisionGeometryBytes = 0;
    this.#destructions.fill(undefined);
    this.#nextDestruction = 0;
    this.#retainedDestructions = 0;
    this.#totalObservedDestructions = 0;
  }

  #orderedFrames(): GameplayFrameTelemetrySample[] {
    const start = this.#retainedFrames === this.#capacity ? this.#nextFrame : 0;
    return Array.from({ length: this.#retainedFrames }, (_, index) => {
      const sample = this.#frames[(start + index) % this.#capacity];
      if (!sample) throw new Error('Gameplay telemetry ring buffer is inconsistent.');
      return sample;
    });
  }

  #orderedDestructions(): RenderedDestructionTelemetrySample[] {
    const start = this.#retainedDestructions === this.#destructionCapacity ? this.#nextDestruction : 0;
    return Array.from({ length: this.#retainedDestructions }, (_, index) => {
      const sample = this.#destructions[(start + index) % this.#destructionCapacity];
      if (!sample) throw new Error('Destruction telemetry ring buffer is inconsistent.');
      return { ...sample };
    });
  }
}

function assertFrameSample(sample: GameplayFrameTelemetrySample): void {
  assertDuration('frameIntervalMs', sample.frameIntervalMs);
  assertDuration('gameCpuMs', sample.gameCpuMs);
  assertDuration('simulationMs', sample.simulationMs);
  assertInteger('simulationSteps', sample.simulationSteps);
  assertDuration('droppedTimeMs', sample.droppedTimeMs);
  assertDuration('meshGenerationMs', sample.meshGenerationMs);
  assertDuration('collisionGeometryMs', sample.collisionGeometryMs);
  assertDuration('meshUpdateMs', sample.meshUpdateMs);
  assertDuration('colliderRebuildMs', sample.colliderRebuildMs);
  assertInteger('dirtyChunks', sample.dirtyChunks);
  assertDuration('debrisSpawnMs', sample.debrisSpawnMs);
  assertDuration('physicsMs', sample.physicsMs);
}

function assertRenderedDestructionSample(sample: RenderedDestructionTelemetrySample): void {
  assertInteger('firstTick', sample.firstTick);
  assertInteger('lastTick', sample.lastTick);
  if (sample.lastTick < sample.firstTick) throw new RangeError('lastTick cannot precede firstTick.');
  assertPositiveInteger('commitCount', sample.commitCount);
  assertPositiveInteger('removedVoxels', sample.removedVoxels);
  assertInteger('dirtyChunks', sample.dirtyChunks);
  assertDuration('simulationAndEditMs', sample.simulationAndEditMs);
  assertDuration('meshGenerationMs', sample.meshGenerationMs);
  assertDuration('collisionGeometryMs', sample.collisionGeometryMs);
  assertDuration('meshUpdateMs', sample.meshUpdateMs);
  assertDuration('colliderRebuildMs', sample.colliderRebuildMs);
  assertDuration('debrisSpawnMs', sample.debrisSpawnMs);
  assertDuration('cpuToRenderCompletionMs', sample.cpuToRenderCompletionMs);
  if (sample.cpuToRenderCompletionMs < sample.simulationAndEditMs) {
    throw new RangeError('cpuToRenderCompletionMs cannot be shorter than simulationAndEditMs.');
  }
}

function assertDuration(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a finite, non-negative number of milliseconds.`);
  }
}

function assertInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer.`);
  }
}

function assertPositiveInteger(name: string, value: number): void {
  assertInteger(name, value);
  if (value === 0) throw new RangeError(`${name} must be greater than zero.`);
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
