import assert from 'node:assert/strict';
import { access, mkdtemp, readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  assertLiveState,
  buildSessionUrl,
  validatePresentationCounters,
  assertResetState,
  parseSessionOptions,
  sessionResult,
  validateMemorySample,
  writeSessionResult,
} from './profile-session.mjs';

describe('session profile options', () => {
  it('uses a stable long-session workload by default', () => {
    assert.deepEqual(parseSessionOptions([], {}), {
      help: false,
      cycles: 16,
      seed: 42,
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
        seed: 42,
        mode: 'idle',
        output: '/results/session.json',
        timeoutMs: 90_000,
        baseUrl: 'http://game:8080',
      },
    );
  });

  it('accepts paired explicit generator and rules versions', () => {
    const options = parseSessionOptions(['--generator', '1.12.0', '--rules', '1.7.0'], {});
    assert.equal(options.generatorVersion, '1.12.0');
    assert.equal(options.rulesVersion, '1.7.0');
  });

  it('preserves routed base URLs and existing query parameters while pinning the workload', () => {
    const options = parseSessionOptions(
      [
        '--url',
        'https://example.test/game?context=abc%2F#start',
        '--seed',
        '67',
        '--generator',
        '1.12.0',
        '--rules',
        '1.7.0',
      ],
      {},
    );
    const url = new URL(buildSessionUrl(options));
    assert.equal(url.pathname, '/game/');
    assert.equal(url.searchParams.get('context'), 'abc/');
    assert.equal(url.searchParams.get('seed'), '67');
    assert.equal(url.searchParams.get('perf'), '1');
    assert.equal(url.searchParams.get('generator'), '1.12.0');
    assert.equal(url.searchParams.get('rules'), '1.7.0');
    assert.equal(url.hash, '#start');
  });

  it('rejects ambiguous and unsafe inputs', () => {
    for (const arguments_ of [
      ['--seed', '-1'],
      ['--seed', '4294967296'],
      ['--cycles', '0'],
      ['--cycles', '41'],
      ['--cycles', '1.5'],
      ['--mode', 'unknown'],
      ['--output', 'relative.json'],
      ['--timeout-ms', '5000'],
      ['--url', 'file:///tmp/game'],
      ['--unknown', 'value'],
      ['--generator', '1.12.0'],
      ['--rules', '1.7.0'],
      ['--generator', '01.12.0', '--rules', '1.7.0'],
      ['--generator', '1.12.0', '--rules', 'latest'],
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

  it('accepts an exact tick-zero presentation reset and rejects a later gameplay tick', () => {
    assert.doesNotThrow(() => assertResetState(baseline, state(resources), 1));
    assert.throws(
      () => assertResetState(baseline, state(resources, 21_540, { tick: 1, savedTick: 1 }), 1),
      /exact initial tick/,
    );
    assert.throws(() => assertResetState(baseline, state(resources, 21_539), 1), /exact initial baseline/);
  });

  it('requires exact reset of scene mesh, texture, shadow and combat-effect resources when observed', () => {
    const initial = state(resources);
    initial.telemetry.runtime.gameVersion = '0.24.0';
    initial.telemetry.presentation = {
      shadowMapSize: { width: 2048, height: 2048 },
      meshes: 220,
      textures: 15,
      particleSystems: 1,
      combatEffects: {
        supported: true,
        activeExplosions: 0,
        activeImpacts: 0,
        activeTracers: 0,
        activeRocketTrails: 0,
        activeWrecks: 0,
        particleSystems: 0,
        activeParticles: 0,
        explosionParticles: 0,
      },
    };
    assert.doesNotThrow(() => assertResetState(initial, structuredClone(initial), 1));
    for (const key of ['meshes', 'textures', 'particleSystems']) {
      const reset = structuredClone(initial);
      reset.telemetry.presentation[key] += 1;
      assert.throws(() => assertResetState(initial, reset, 2), /scene presentation resources/);
    }
    const active = structuredClone(initial);
    active.telemetry.presentation.combatEffects.activeWrecks = 1;
    assert.throws(() => assertResetState(initial, active, 3), /scene presentation resources/);
    const missing = structuredClone(initial);
    delete missing.telemetry.presentation;
    assert.throws(() => assertResetState(initial, missing, 4), /scene presentation resources/);
    assert.throws(() => assertResetState(missing, missing, 5), /scene presentation resources/);
    const incomplete = structuredClone(initial);
    delete incomplete.telemetry.presentation.combatEffects;
    assert.throws(() => validatePresentationCounters(incomplete.telemetry), /scene presentation resources/);
    incomplete.telemetry.presentation.combatEffects = { supported: true };
    assert.throws(() => validatePresentationCounters(incomplete.telemetry), /scene presentation resources/);
    assert.equal(validatePresentationCounters(state(resources).telemetry), undefined);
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

describe('durable partial session output', () => {
  it('atomically records incomplete checkpoints and a complete final envelope', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'voxel-strike-session-'));
    const output = join(directory, 'session.json');
    const options = { cycles: 2, seed: 42, mode: 'destruction' };
    const baseline = {
      telemetry: {
        runtime: { gameVersion: '0.15.0' },
        descriptor: { generatorVersion: '1.3.0', rulesVersion: '1.2.0' },
      },
    };
    const partial = sessionResult(options, baseline, [{ cycle: 1 }], [], false, null);
    await writeSessionResult(output, partial);
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), partial);
    await assert.rejects(() => access(`${output}.tmp`));

    const complete = sessionResult(options, baseline, [{ cycle: 1 }, { cycle: 2 }], [], true, null);
    await writeSessionResult(output, complete);
    assert.deepEqual(JSON.parse(await readFile(output, 'utf8')), complete);
    assert.equal(complete.complete, true);
    assert.equal(complete.workload.completedCycles, 2);

    const failed = sessionResult(options, baseline, [{ cycle: 1 }], [], false, 'reset failed', {
      cycle: 2,
      live: { observed: true },
      reset: { observed: true },
    });
    await writeSessionResult(output, failed);
    const persistedFailure = JSON.parse(await readFile(output, 'utf8'));
    assert.deepEqual(persistedFailure.failureSample, failed.failureSample);
    assert.equal(persistedFailure.workload.completedCycles, 1);
  });
});

function state(resourceOverrides, fuelTicks = 21_540, uiOverrides = {}) {
  return {
    ui: {
      status: 'paused',
      tick: 0,
      savedTick: 0,
      armor: 100,
      fuelTicks,
      cannon: 500,
      rockets: 16,
      removedVoxels: 0,
      ...uiOverrides,
    },
    telemetry: {
      runtime: { gameVersion: '0.19.1' },
      startTick: 0,
      endTick: 0,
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
