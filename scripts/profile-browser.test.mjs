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
      repetitions: 1,
      output: '/output/voxel-strike-browser-profile.json',
      timeoutMs: 60_000,
      baseUrl: 'http://production:8080',
    });
    assert.deepEqual(planProfileRuns({ ...options, bodies: [300], repetitions: 2 }), [
      { profile: 'representative', bodyTarget: 300, chunkEdgeVoxels: 16, repetition: 1 },
      { profile: 'representative', bodyTarget: 300, chunkEdgeVoxels: 16, repetition: 2 },
      { profile: 'representative', bodyTarget: 300, chunkEdgeVoxels: 32, repetition: 1 },
      { profile: 'representative', bodyTarget: 300, chunkEdgeVoxels: 32, repetition: 2 },
    ]);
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
  const plan = [{ profile: 'prototype', bodyTarget: 100, chunkEdgeVoxels: 16, repetition: 1 }];
  const valid = {
    benchmark: 'voxel-strike-stack-validation',
    results: [
      {
        profile: 'prototype',
        bodyTarget: 100,
        workload: {
          id: 'fixture-v1-workload-r2-prototype-bodies-100-chunk-16',
          chunkEdgeVoxels: 16,
        },
        runtime: {
          gameVersion: '0.8.0',
          userAgent: 'HeadlessChrome',
          webGL: { majorVersion: 2, renderer: 'software renderer' },
        },
        bursts: [{ stageIndex: 0 }],
        frameMs: { samples: 400 },
        physicsMs: { samples: 400 },
      },
    ],
  };

  it('returns a valid ordered export unchanged', () => {
    assert.equal(validateProfileExport(valid, plan), valid);
  });

  it('rejects count, order, metadata and incomplete-sample drift', () => {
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
});
