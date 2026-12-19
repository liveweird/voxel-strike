import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseProfileOptions, planProfileRuns, validateProfileExport } from './profile-browser.mjs';

describe('browser profile options', () => {
  it('uses reproducible defaults and creates a stable body/chunk/repetition plan', () => {
    const options = parseProfileOptions([], {});
    assert.deepEqual(options, {
      help: false,
      profile: 'representative',
      bodies: [100, 300, 500, 1000],
      chunks: [16, 32],
      colliders: ['full'],
      repetitions: 1,
      output: '/output/voxel-strike-browser-profile.json',
      timeoutMs: 60_000,
      baseUrl: 'http://production:8080',
    });
    assert.deepEqual(
      planProfileRuns({ ...options, bodies: [300], colliders: ['full', 'merged'], repetitions: 2 }),
      [
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 16,
          colliderTopology: 'full',
          repetition: 1,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 16,
          colliderTopology: 'merged',
          repetition: 1,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 16,
          colliderTopology: 'merged',
          repetition: 2,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 16,
          colliderTopology: 'full',
          repetition: 2,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 32,
          colliderTopology: 'full',
          repetition: 1,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 32,
          colliderTopology: 'merged',
          repetition: 1,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 32,
          colliderTopology: 'merged',
          repetition: 2,
        },
        {
          profile: 'representative',
          bodyTarget: 300,
          chunkEdgeVoxels: 32,
          colliderTopology: 'full',
          repetition: 2,
        },
      ],
    );
  });

  it('accepts explicit bounded options and the environment URL', () => {
    assert.deepEqual(
      parseProfileOptions(
        [
          '--profile',
          'prototype',
          '--bodies',
          '500,100',
          '--chunks',
          '32',
          '--colliders',
          'merged,full',
          '--repetitions',
          '5',
          '--output',
          '/results/profile.json',
          '--timeout-ms',
          '90000',
        ],
        { VOXEL_STRIKE_TEST_URL: 'http://server:8080/' },
      ),
      {
        help: false,
        profile: 'prototype',
        bodies: [500, 100],
        chunks: [32],
        colliders: ['merged', 'full'],
        repetitions: 5,
        output: '/results/profile.json',
        timeoutMs: 90_000,
        baseUrl: 'http://server:8080',
      },
    );
  });

  it('rejects ambiguous or unsafe inputs', () => {
    for (const arguments_ of [
      ['--profile', 'unknown'],
      ['--bodies', '100,100'],
      ['--bodies', '200'],
      ['--chunks', '64'],
      ['--colliders', 'full,full'],
      ['--colliders', 'convex'],
      ['--repetitions', '0'],
      ['--repetitions', '6'],
      ['--output', 'relative.json'],
      ['--timeout-ms', '5000'],
      ['--url', 'file:///tmp/page'],
      ['--unknown', 'value'],
      ['--profile'],
    ]) {
      assert.throws(() => parseProfileOptions(arguments_, {}));
    }
  });
});

describe('browser profile export validation', () => {
  const stages = [
    { atMs: 250, centers: [{ x: 44, y: 9, z: 44 }] },
    { atMs: 1_350, centers: [{ x: 50, y: 12, z: 45 }] },
    { atMs: 2_450, centers: [{ x: 48, y: 10, z: 54 }] },
  ];
  const plan = [
    {
      profile: 'prototype',
      bodyTarget: 100,
      chunkEdgeVoxels: 16,
      colliderTopology: 'full',
      repetition: 1,
    },
  ];
  const runtime = {
    gameVersion: '0.8.0',
    userAgent: 'HeadlessChrome',
    logicalProcessors: 4,
    devicePixelRatio: 1,
    webGL: { majorVersion: 2, renderer: 'software renderer' },
    resolution: { width: 1_920, height: 1_080 },
  };
  const bursts = stages.map((stage, stageIndex) => ({
    stageIndex,
    scheduledAtMs: stage.atMs,
    executedAtMs: stage.atMs + 1,
    voxelEditMs: 1,
    meshGenerationMs: 2,
    meshUpdateMs: 3,
    colliderRebuildMs: 4,
    totalMs: 10,
    removedVoxels: [120, 80, 60][stageIndex],
    dirtyChunks: 2,
    visibleLatencyMs: 12,
  }));
  const memory = (collisionGeometryBytes) => ({
    peakTotalTrackedBytes: 2_500 + collisionGeometryBytes,
    final: {
      allocatedVoxelBytes: 1_000,
      surfaceCacheBytes: 200,
      meshTypedBufferBytes: 300,
      collisionGeometryBytes,
      fragmentMatrixBytes: 400,
      totalTrackedBytes: 1_900 + collisionGeometryBytes,
    },
  });
  const valid = {
    benchmark: 'voxel-strike-stack-validation',
    results: [
      {
        profile: 'prototype',
        bodyTarget: 100,
        workload: {
          id: 'fixture-v1-workload-r2-prototype-bodies-100-chunk-16',
          fixtureVersion: 1,
          workloadRevision: 2,
          fragmentEdgeVoxels: 0.72,
          stages,
          blastRadius: 4.25,
          allocatedBodies: 100,
          chunkEdgeVoxels: 16,
          voxelsPerChunk: 16 ** 3,
        },
        resolution: { width: 1_920, height: 1_080 },
        runtime,
        bursts,
        frameMs: { samples: 400 },
        physicsMs: { samples: 400 },
      },
    ],
  };

  it('returns a valid ordered export unchanged', () => {
    assert.equal(validateProfileExport(valid, plan), valid);
  });

  it('accepts a complete debris setup phase pair while preserving historical exports', () => {
    assert.equal(validateProfileExport(valid, plan), valid);
    const measured = structuredClone(valid);
    measured.results[0].bursts.forEach((burst) => {
      burst.rigidDebrisSetupMs = 1.5;
      burst.dustSetupMs = 0.25;
    });
    assert.equal(validateProfileExport(measured, plan), measured);

    for (const mutate of [
      (burst) => delete burst.dustSetupMs,
      (burst) => (burst.rigidDebrisSetupMs = Number.NaN),
      (burst) => (burst.dustSetupMs = -1),
    ]) {
      const invalid = structuredClone(measured);
      mutate(invalid.results[0].bursts[0]);
      assert.throws(() => validateProfileExport(invalid, plan), /debris setup phase pair/);
    }

    const impossible = structuredClone(measured);
    impossible.results[0].bursts[0].rigidDebrisSetupMs = 9.5;
    impossible.results[0].bursts[0].dustSetupMs = 1;
    assert.throws(() => validateProfileExport(impossible, plan), /phases exceed totalMs/);
  });

  it('requires collision evidence when a full-only export advertises the new topology format', () => {
    const advertised = structuredClone(valid);
    advertised.results[0].workload.colliderTopology = 'full';
    assert.throws(() => validateProfileExport(advertised, plan), /collisionGeometryMs/);
    advertised.results[0].bursts.forEach((burst) => (burst.collisionGeometryMs = 0));
    advertised.results[0].geometry = {
      initialBuildMs: 8,
      initial: {
        renderVertices: 200,
        renderTriangles: 100,
        colliderVertices: 200,
        colliderTriangles: 100,
        collisionGeometryBytes: 0,
      },
      final: {
        renderVertices: 160,
        renderTriangles: 80,
        colliderVertices: 160,
        colliderTriangles: 80,
        collisionGeometryBytes: 0,
      },
    };
    assert.throws(() => validateProfileExport(advertised, plan), /collision memory evidence/);
    advertised.results[0].memory = memory(0);
    assert.equal(validateProfileExport(advertised, plan), advertised);
    const wrongFullGeometry = structuredClone(advertised);
    wrongFullGeometry.results[0].geometry.initial.colliderTriangles -= 1;
    assert.throws(
      () => validateProfileExport(wrongFullGeometry, plan),
      /inconsistent initial collider geometry/,
    );
    const missingFinalGeometry = structuredClone(advertised);
    delete missingFinalGeometry.results[0].geometry.final;
    assert.throws(
      () => validateProfileExport(missingFinalGeometry, plan),
      /invalid final geometry statistics/,
    );
    const missingInitialBuild = structuredClone(advertised);
    delete missingInitialBuild.results[0].geometry.initialBuildMs;
    assert.throws(() => validateProfileExport(missingInitialBuild, plan), /initial geometry build evidence/);
  });

  it('rejects count, order, runtime metadata and incomplete-sample drift', () => {
    assert.throws(() => validateProfileExport({ ...valid, results: [] }, plan), /Expected 1 exported runs/);
    assert.throws(
      () => validateProfileExport({ ...valid, results: [{ ...valid.results[0], bodyTarget: 300 }] }, plan),
      /profile and body target/,
    );
    assert.throws(
      () =>
        validateProfileExport(
          {
            ...valid,
            results: [
              { ...valid.results[0], runtime: { ...valid.results[0].runtime, webGL: { majorVersion: 1 } } },
            ],
          },
          plan,
        ),
      /runtime metadata/,
    );
    assert.throws(
      () =>
        validateProfileExport(
          { ...valid, results: [{ ...valid.results[0], frameMs: { samples: 0 } }] },
          plan,
        ),
      /frame samples/,
    );
  });

  it('rejects workload identity, fixture, allocation and stage evidence drift', () => {
    for (const [mutate, pattern] of [
      [(run) => (run.workload.fixtureVersion = 2), /revision-2 workload/],
      [(run) => (run.workload.workloadRevision = 3), /revision-2 workload/],
      [(run) => (run.workload.allocatedBodies = 99), /revision-2 workload/],
      [(run) => (run.workload.fragmentEdgeVoxels = 0.7), /revision-2 workload/],
      [(run) => (run.workload.id += '-drift'), /workload identity/],
      [(run) => (run.workload.stages[0].atMs = 251), /revision-2 workload/],
      [(run) => (run.bursts[1].stageIndex = 0), /stage 1 evidence/],
      [(run) => (run.bursts[1].scheduledAtMs = 1_351), /stage 1 evidence/],
      [(run) => (run.bursts[1].removedVoxels = Number.NaN), /stage 1 evidence/],
      [(run) => (run.resolution.width = 1_280), /1920x1080/],
    ]) {
      const drifted = structuredClone(valid);
      mutate(drifted.results[0]);
      assert.throws(() => validateProfileExport(drifted, plan), pattern);
    }
  });

  it('requires equivalent deterministic evidence and render geometry for paired runs', () => {
    const pairedPlan = [plan[0], { ...plan[0], colliderTopology: 'merged' }];
    const fullGeometry = {
      initialBuildMs: 8,
      initial: {
        renderVertices: 200,
        renderTriangles: 100,
        colliderVertices: 200,
        colliderTriangles: 100,
        collisionGeometryBytes: 0,
      },
      final: {
        renderVertices: 160,
        renderTriangles: 80,
        colliderVertices: 160,
        colliderTriangles: 80,
        collisionGeometryBytes: 0,
      },
    };
    const mergedGeometry = {
      initialBuildMs: 6,
      initial: {
        renderVertices: 200,
        renderTriangles: 100,
        colliderVertices: 30,
        colliderTriangles: 10,
        collisionGeometryBytes: 256,
      },
      final: {
        renderVertices: 160,
        renderTriangles: 80,
        colliderVertices: 36,
        colliderTriangles: 12,
        collisionGeometryBytes: 300,
      },
    };
    const paired = {
      ...valid,
      results: [
        {
          ...valid.results[0],
          bursts: bursts.map((burst) => ({ ...burst, collisionGeometryMs: 0 })),
          workload: { ...valid.results[0].workload, colliderTopology: 'full' },
          geometry: fullGeometry,
          memory: memory(0),
        },
        {
          ...valid.results[0],
          runtime: structuredClone(runtime),
          bursts: bursts.map((burst) => ({ ...burst, collisionGeometryMs: 1 })),
          workload: {
            ...valid.results[0].workload,
            id: 'fixture-v1-workload-r2-prototype-bodies-100-chunk-16-collider-merged',
            colliderTopology: 'merged',
          },
          geometry: mergedGeometry,
          memory: memory(300),
        },
      ],
    };
    assert.equal(validateProfileExport(paired, pairedPlan), paired);

    const removalDrift = structuredClone(paired);
    removalDrift.results[1].bursts[1].removedVoxels += 1;
    assert.throws(() => validateProfileExport(removalDrift, pairedPlan), /voxel removals/);

    const runtimeDrift = structuredClone(paired);
    runtimeDrift.results[1].runtime.gameVersion = '0.9.0';
    assert.throws(() => validateProfileExport(runtimeDrift, pairedPlan), /runtime identity/);

    const geometryDrift = structuredClone(paired);
    geometryDrift.results[1].geometry.final.renderTriangles += 2;
    assert.throws(() => validateProfileExport(geometryDrift, pairedPlan), /render geometry/);

    const invalidInitialBuild = structuredClone(paired);
    invalidInitialBuild.results[1].geometry.initialBuildMs = Number.NaN;
    assert.throws(
      () => validateProfileExport(invalidInitialBuild, pairedPlan),
      /initial geometry build evidence/,
    );

    const missingFullTiming = structuredClone(paired);
    delete missingFullTiming.results[0].bursts[0].collisionGeometryMs;
    assert.throws(() => validateProfileExport(missingFullTiming, pairedPlan), /collisionGeometryMs/);

    const missingMergedTiming = structuredClone(paired);
    delete missingMergedTiming.results[1].bursts[0].collisionGeometryMs;
    assert.throws(() => validateProfileExport(missingMergedTiming, pairedPlan), /collisionGeometryMs/);

    const missingMergedMemory = structuredClone(paired);
    delete missingMergedMemory.results[1].memory;
    assert.throws(() => validateProfileExport(missingMergedMemory, pairedPlan), /collision memory evidence/);

    const inconsistentMergedMemory = structuredClone(paired);
    inconsistentMergedMemory.results[1].memory.final.collisionGeometryBytes += 1;
    inconsistentMergedMemory.results[1].memory.final.totalTrackedBytes += 1;
    assert.throws(
      () => validateProfileExport(inconsistentMergedMemory, pairedPlan),
      /inconsistent collision memory evidence/,
    );

    assert.throws(
      () =>
        validateProfileExport(
          { ...paired, results: [paired.results[0], { ...paired.results[1], geometry: undefined }] },
          pairedPlan,
        ),
      /geometry build evidence/,
    );
  });
});
