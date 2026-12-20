import { describe, expect, it } from 'vitest';

import {
  GameplayTelemetry,
  type GameplayFrameTelemetrySample,
  type RenderedDestructionTelemetrySample,
} from './game-telemetry';

const emptyFrame: GameplayFrameTelemetrySample = {
  frameIntervalMs: 16,
  gameCpuMs: 1,
  simulationMs: 0,
  simulationSteps: 0,
  droppedTimeMs: 0,
  meshGenerationMs: 0,
  collisionGeometryMs: 0,
  meshUpdateMs: 0,
  colliderRebuildMs: 0,
  dirtyChunks: 0,
  debrisSpawnMs: 0,
  physicsMs: 0,
};

const renderedDestruction: RenderedDestructionTelemetrySample = {
  firstTick: 40,
  lastTick: 42,
  commitCount: 3,
  removedVoxels: 90,
  dirtyChunks: 5,
  simulationAndEditMs: 2,
  meshGenerationMs: 3,
  collisionGeometryMs: 4,
  meshUpdateMs: 5,
  colliderRebuildMs: 6,
  debrisSpawnMs: 7,
  cpuToRenderCompletionMs: 30,
};

describe('GameplayTelemetry', () => {
  it('reports explicit zero-valued millisecond, work and resource summaries before sampling', () => {
    const snapshot = new GameplayTelemetry().snapshot();

    expect(snapshot.timingsMs.frameInterval).toEqual({ p50: 0, p95: 0, p99: 0, samples: 0 });
    expect(snapshot.work).toEqual({
      totalSimulationSteps: 0,
      totalSimulationMs: 0,
      totalDroppedTimeMs: 0,
      droppedFrameCount: 0,
      totalDirtyChunks: 0,
      peakDirtyChunks: 0,
      peakCollisionGeometryMs: 0,
      peakRebuildMs: 0,
      peakDestructionFrameMs: 0,
    });
    expect(snapshot.resources.observations).toBe(0);
    expect(snapshot.destructions.totalObserved).toBe(0);
    expect(snapshot.destructions.retainedSamples).toEqual([]);
    expect(snapshot.destructions.timingsMs.cpuToRenderCompletion).toEqual({
      p50: 0,
      p95: 0,
      p99: 0,
      samples: 0,
    });
  });

  it('retains only the newest bounded frame window while keeping deployment totals', () => {
    const telemetry = new GameplayTelemetry(3);
    for (const frameIntervalMs of [10, 20, 30, 40]) {
      telemetry.recordFrame({
        ...emptyFrame,
        frameIntervalMs,
        simulationMs: frameIntervalMs / 10,
        simulationSteps: 1,
      });
    }

    const snapshot = telemetry.snapshot();
    expect(snapshot.totalObservedFrames).toBe(4);
    expect(snapshot.retainedFrames).toBe(3);
    expect(snapshot.timingsMs.frameInterval).toEqual({ p50: 30, p95: 40, p99: 40, samples: 3 });
    expect(snapshot.work.totalSimulationSteps).toBe(4);
    expect(snapshot.work.totalSimulationMs).toBe(10);
  });

  it('aggregates dropped time, destruction work and low-frequency resource peaks', () => {
    const telemetry = new GameplayTelemetry();
    telemetry.recordFrame({
      ...emptyFrame,
      simulationMs: 2.5,
      simulationSteps: 3,
      droppedTimeMs: 12,
      meshGenerationMs: 4,
      collisionGeometryMs: 3,
      meshUpdateMs: 2,
      colliderRebuildMs: 7,
      dirtyChunks: 5,
      debrisSpawnMs: 3,
      physicsMs: 1.5,
    });
    telemetry.recordFrame({ ...emptyFrame, simulationSteps: 1, dirtyChunks: 2 });
    telemetry.observeResources({
      allocatedBodies: 300,
      movingBodies: 280,
      trackedBytes: 2_000_000,
      collisionGeometryBytes: 250_000,
    });
    telemetry.observeResources({
      allocatedBodies: 100,
      movingBodies: 80,
      trackedBytes: 1_000_000,
      collisionGeometryBytes: 125_000,
    });

    const snapshot = telemetry.snapshot();
    expect(snapshot.work).toEqual({
      totalSimulationSteps: 4,
      totalSimulationMs: 2.5,
      totalDroppedTimeMs: 12,
      droppedFrameCount: 1,
      totalDirtyChunks: 7,
      peakDirtyChunks: 5,
      peakCollisionGeometryMs: 3,
      peakRebuildMs: 16,
      peakDestructionFrameMs: 19,
    });
    expect(snapshot.timingsMs.collisionGeometry.p99).toBe(3);
    expect(snapshot.timingsMs.physics.p99).toBe(1.5);
    expect(snapshot.resources).toEqual({
      observations: 2,
      currentAllocatedBodies: 100,
      peakAllocatedBodies: 300,
      currentMovingBodies: 80,
      peakMovingBodies: 280,
      currentTrackedBytes: 1_000_000,
      peakTrackedBytes: 2_000_000,
      currentCollisionGeometryBytes: 125_000,
      peakCollisionGeometryBytes: 250_000,
    });
  });

  it('retains rendered destruction batches independently of the rolling frame window', () => {
    const telemetry = new GameplayTelemetry(2, 2);
    telemetry.recordRenderedDestruction({ ...renderedDestruction, firstTick: 10, lastTick: 10 });
    telemetry.recordRenderedDestruction({
      ...renderedDestruction,
      firstTick: 20,
      lastTick: 21,
      cpuToRenderCompletionMs: 40,
    });
    telemetry.recordRenderedDestruction({
      ...renderedDestruction,
      firstTick: 30,
      lastTick: 32,
      cpuToRenderCompletionMs: 50,
    });
    for (let index = 0; index < 10; index += 1) telemetry.recordFrame(emptyFrame);

    const snapshot = telemetry.snapshot();
    expect(snapshot.totalObservedFrames).toBe(10);
    expect(snapshot.retainedFrames).toBe(2);
    expect(snapshot.destructions).toMatchObject({
      sampleCapacity: 2,
      totalObserved: 3,
      retainedSamples: [
        { firstTick: 20, lastTick: 21, commitCount: 3, dirtyChunks: 5 },
        { firstTick: 30, lastTick: 32, commitCount: 3, dirtyChunks: 5 },
      ],
    });
    expect(snapshot.destructions.timingsMs.cpuToRenderCompletion).toEqual({
      p50: 40,
      p95: 50,
      p99: 50,
      samples: 2,
    });
    expect(snapshot.destructions.timingsMs.simulationAndEdit.samples).toBe(2);
  });

  it('returns deeply frozen snapshots that cannot mutate later collector state', () => {
    const telemetry = new GameplayTelemetry();
    telemetry.recordFrame(emptyFrame);
    telemetry.recordRenderedDestruction(renderedDestruction);
    const first = telemetry.snapshot();

    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.timingsMs)).toBe(true);
    expect(Object.isFrozen(first.timingsMs.gameCpu)).toBe(true);
    expect(Object.isFrozen(first.destructions.retainedSamples)).toBe(true);
    expect(Object.isFrozen(first.destructions.retainedSamples[0])).toBe(true);
    expect(() => Object.assign(first.work, { totalDirtyChunks: 99 })).toThrow(TypeError);

    telemetry.recordFrame({ ...emptyFrame, frameIntervalMs: 24 });
    expect(first.totalObservedFrames).toBe(1);
    expect(telemetry.snapshot().totalObservedFrames).toBe(2);
  });

  it('clears rolling samples, deployment totals and resource peaks on reset', () => {
    const telemetry = new GameplayTelemetry();
    telemetry.recordFrame({ ...emptyFrame, simulationSteps: 2, droppedTimeMs: 5, dirtyChunks: 1 });
    telemetry.recordRenderedDestruction(renderedDestruction);
    telemetry.observeResources({
      allocatedBodies: 300,
      movingBodies: 200,
      trackedBytes: 4_096,
      collisionGeometryBytes: 512,
    });

    telemetry.reset();

    const snapshot = telemetry.snapshot();
    expect(snapshot.totalObservedFrames).toBe(0);
    expect(snapshot.retainedFrames).toBe(0);
    expect(snapshot.work.totalSimulationSteps).toBe(0);
    expect(snapshot.resources.peakAllocatedBodies).toBe(0);
    expect(snapshot.destructions.totalObserved).toBe(0);
    expect(snapshot.destructions.retainedSamples).toEqual([]);
  });

  it('rejects invalid units and impossible resource observations', () => {
    expect(() => new GameplayTelemetry(0)).toThrow('capacity must be greater than zero');
    expect(() => new GameplayTelemetry(1, 0)).toThrow('destructionCapacity must be greater than zero');
    expect(() => new GameplayTelemetry().recordFrame({ ...emptyFrame, gameCpuMs: Number.NaN })).toThrow(
      'gameCpuMs must be a finite, non-negative number of milliseconds',
    );
    expect(() => new GameplayTelemetry().recordFrame({ ...emptyFrame, simulationSteps: 0.5 })).toThrow(
      'simulationSteps must be a non-negative safe integer',
    );
    expect(() =>
      new GameplayTelemetry().observeResources({
        allocatedBodies: 100,
        movingBodies: 101,
        trackedBytes: 1_024,
        collisionGeometryBytes: 0,
      }),
    ).toThrow('movingBodies cannot exceed allocatedBodies');
    expect(() =>
      new GameplayTelemetry().observeResources({
        allocatedBodies: 100,
        movingBodies: 50,
        trackedBytes: 1_024,
        collisionGeometryBytes: 1_025,
      }),
    ).toThrow('collisionGeometryBytes cannot exceed trackedBytes');
    expect(() =>
      new GameplayTelemetry().recordRenderedDestruction({
        ...renderedDestruction,
        firstTick: 43,
        lastTick: 42,
      }),
    ).toThrow('lastTick cannot precede firstTick');
    expect(() =>
      new GameplayTelemetry().recordRenderedDestruction({
        ...renderedDestruction,
        commitCount: 0,
      }),
    ).toThrow('commitCount must be greater than zero');
    expect(() =>
      new GameplayTelemetry().recordRenderedDestruction({
        ...renderedDestruction,
        cpuToRenderCompletionMs: 1,
      }),
    ).toThrow('cpuToRenderCompletionMs cannot be shorter than simulationAndEditMs');
  });
});
