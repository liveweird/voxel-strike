import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  assertLiveState,
  assertResetState,
  parseSessionOptions,
  validateMemorySample,
} from './profile-session.mjs';

describe('session profile options', () => {
  it('uses a stable long-session workload by default', () => {
    assert.deepEqual(parseSessionOptions([], {}), {
      help: false,
      cycles: 16,
      mode: 'destruction',
      output: '/output/voxel-strike-session-profile.json',
      timeoutMs: 60_000,
      baseUrl: 'http://production:8080',
    });
  });

  it('accepts explicit bounded options and the environment URL', () => {
    assert.deepEqual(
      parseSessionOptions(
        ['--cycles', '20', '--mode', 'idle', '--output', '/results/session.json', '--timeout-ms', '90000'],
        { VOXEL_STRIKE_TEST_URL: 'http://game:8080/' },
      ),
      {
        help: false,
        cycles: 20,
        mode: 'idle',
        output: '/results/session.json',
        timeoutMs: 90_000,
        baseUrl: 'http://game:8080',
      },
    );
  });

  it('rejects ambiguous and unsafe inputs', () => {
    for (const arguments_ of [
      ['--cycles', '0'],
      ['--cycles', '41'],
      ['--cycles', '1.5'],
      ['--mode', 'unknown'],
      ['--output', 'relative.json'],
      ['--timeout-ms', '5000'],
      ['--url', 'file:///tmp/game'],
      ['--unknown', 'value'],
      ['--cycles'],
      ['--cycles', '12', '--cycles', '14'],
    ]) {
      assert.throws(() => parseSessionOptions(arguments_, {}));
    }
  });
});

describe('session reset validation', () => {
  const resources = {
    observations: 1,
    currentAllocatedBodies: 0,
    currentMovingBodies: 0,
    peakAllocatedBodies: 0,
    peakMovingBodies: 0,
    currentTrackedBytes: 123_456,
    peakTrackedBytes: 123_456,
    currentCollisionGeometryBytes: 12_345,
    peakCollisionGeometryBytes: 12_345,
  };
  const baseline = state(resources);

  it('accepts an exact presentation reset with bounded fuel sampling drift', () => {
    assert.doesNotThrow(() => assertResetState(baseline, state(resources, 21_480), 1));
  });

  it('rejects retained bodies, edits, resource loss and changed tracked geometry', () => {
    const invalid = [
      state({ ...resources, currentAllocatedBodies: 1 }),
      state(resources, 21_000),
      { ...state(resources), ui: { ...state(resources).ui, removedVoxels: 1 } },
      { ...state(resources), ui: { ...state(resources).ui, rockets: 15 } },
      state({ ...resources, currentTrackedBytes: resources.currentTrackedBytes + 1 }),
      state({ ...resources, peakTrackedBytes: resources.peakTrackedBytes + 1 }),
      {
        ...state(resources),
        telemetry: {
          ...state(resources).telemetry,
          measurements: {
            ...state(resources).telemetry.measurements,
            work: { totalDirtyChunks: 1 },
          },
        },
      },
    ];
    for (const reset of invalid) assert.throws(() => assertResetState(baseline, reset, 2));
  });
});

describe('live cycle validation', () => {
  const live = state(
    {
      observations: 2,
      currentAllocatedBodies: 65,
      currentMovingBodies: 60,
      peakAllocatedBodies: 65,
      peakMovingBodies: 65,
      currentTrackedBytes: 130_000,
      peakTrackedBytes: 130_000,
      currentCollisionGeometryBytes: 12_000,
      peakCollisionGeometryBytes: 12_345,
    },
    21_400,
    { rockets: 15, removedVoxels: 65 },
  );

  it('requires current debris bodies for a destruction cycle', () => {
    assert.doesNotThrow(() => assertLiveState(live, 1, 'destruction'));
    const resetBodies = structuredClone(live);
    resetBodies.telemetry.measurements.resources.currentAllocatedBodies = 0;
    assert.throws(() => assertLiveState(resetBodies, 1, 'destruction'));
  });

  it('accepts a clean idle cycle and rejects destruction evidence in idle mode', () => {
    const idle = state({
      ...live.telemetry.measurements.resources,
      currentAllocatedBodies: 0,
      currentMovingBodies: 0,
      peakAllocatedBodies: 0,
      peakMovingBodies: 0,
    });
    assert.doesNotThrow(() => assertLiveState(idle, 1, 'idle'));
    assert.throws(() => assertLiveState(live, 1, 'idle'));
  });
});

describe('browser memory sample validation', () => {
  const valid = {
    heap: { usedSize: 10, totalSize: 20, embedderHeapUsedSize: 5, backingStorageSize: 3 },
    dom: { documents: 1, nodes: 100, jsEventListeners: 12 },
    performance: { JSHeapUsedSize: 10, Nodes: 100 },
  };

  it('accepts finite counters and an omitted optional backing-storage counter', () => {
    assert.equal(validateMemorySample(valid), valid);
    const withoutBacking = structuredClone(valid);
    delete withoutBacking.heap.backingStorageSize;
    assert.equal(validateMemorySample(withoutBacking), withoutBacking);
  });

  it('rejects missing, negative and non-finite memory counters', () => {
    for (const invalid of [
      { ...structuredClone(valid), heap: { ...valid.heap, usedSize: Number.NaN } },
      { ...structuredClone(valid), heap: { ...valid.heap, embedderHeapUsedSize: undefined } },
      { ...structuredClone(valid), dom: { ...valid.dom, nodes: -1 } },
      { ...structuredClone(valid), performance: { Nodes: Number.POSITIVE_INFINITY } },
    ]) {
      assert.throws(() => validateMemorySample(invalid));
    }
  });
});

function state(resourceOverrides, fuelTicks = 21_540, uiOverrides = {}) {
  return {
    ui: {
      status: 'paused',
      tick: 60,
      savedTick: 60,
      armor: 100,
      fuelTicks,
      cannon: 500,
      rockets: 16,
      removedVoxels: 0,
      ...uiOverrides,
    },
    telemetry: {
      startTick: 0,
      measurements: {
        work: {
          totalDirtyChunks: 0,
          peakCollisionGeometryMs: 0,
          peakRebuildMs: 0,
          peakDestructionFrameMs: 0,
        },
        resources: resourceOverrides,
      },
    },
  };
}
