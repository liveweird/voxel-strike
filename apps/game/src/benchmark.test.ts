import { describe, expect, it } from 'vitest';

import {
  BENCHMARK_FIXTURE_VERSION,
  BENCHMARK_SCENARIOS,
  BENCHMARK_WORKLOAD_REVISION,
  canCompleteRun,
  createBenchmarkWorkloadId,
  formatBytes,
  nextDueStage,
  percentile,
  sampleFrameInterval,
  summarizeTimings,
} from './benchmark';
import { geometryByteLength } from './chunk-geometry';

describe('benchmark contracts', () => {
  it('identifies repeatable chunk-size comparison workloads without changing the workload revision', () => {
    expect(BENCHMARK_FIXTURE_VERSION).toBe(1);
    expect(BENCHMARK_WORKLOAD_REVISION).toBe(2);
    expect(
      createBenchmarkWorkloadId({
        profile: 'representative',
        bodyTarget: 500,
        chunkEdgeVoxels: 16,
      }),
    ).toBe('fixture-v1-workload-r2-representative-bodies-500-chunk-16');
    expect(
      createBenchmarkWorkloadId({
        profile: 'representative',
        bodyTarget: 500,
        chunkEdgeVoxels: 32,
      }),
    ).toBe('fixture-v1-workload-r2-representative-bodies-500-chunk-32');
    expect(
      createBenchmarkWorkloadId({
        profile: 'representative',
        bodyTarget: 500,
        chunkEdgeVoxels: 16,
        colliderTopology: 'full',
      }),
    ).toBe('fixture-v1-workload-r2-representative-bodies-500-chunk-16');
    expect(
      createBenchmarkWorkloadId({
        profile: 'representative',
        bodyTarget: 500,
        chunkEdgeVoxels: 16,
        colliderTopology: 'merged',
      }),
    ).toBe('fixture-v1-workload-r2-representative-bodies-500-chunk-16-collider-merged');
  });

  it('keeps the original fixture sequence and adds simultaneous representative bursts', () => {
    expect(BENCHMARK_SCENARIOS.prototype.stages.flatMap((stage) => stage.centers)).toHaveLength(3);
    expect(BENCHMARK_SCENARIOS.representative.stages.flatMap((stage) => stage.centers)).toHaveLength(6);
    expect(BENCHMARK_SCENARIOS.representative.stages.some((stage) => stage.centers.length > 1)).toBe(true);
    expect(BENCHMARK_SCENARIOS.representative.stages.map((stage) => stage.atMs)).toEqual(
      [...BENCHMARK_SCENARIOS.representative.stages].map((stage) => stage.atMs).sort((a, b) => a - b),
    );
  });

  it('calculates nearest-rank percentiles without mutating input', () => {
    const values = [10, 2, 8, 4, 6];
    expect(percentile(values, 0.5)).toBe(6);
    expect(percentile(values, 0.95)).toBe(10);
    expect(summarizeTimings(values)).toEqual({ p50: 6, p95: 10, p99: 10, samples: 5 });
    expect(values).toEqual([10, 2, 8, 4, 6]);
  });

  it('reports explicit typed-buffer memory', () => {
    const mesh = {
      positions: new Float32Array(9),
      indices: new Uint32Array(3),
      colors: new Float32Array(12),
    };
    const normals = new Float32Array(9);
    expect(geometryByteLength(mesh, normals)).toBe(132);
    expect(formatBytes(132)).toBe('132 B');
    expect(formatBytes(2_048)).toBe('2.0 KiB');
  });

  it('executes overdue stages one rendered frame at a time', () => {
    const stages = BENCHMARK_SCENARIOS.representative.stages;

    expect(nextDueStage(stages, 0, 9_000, false)).toBe(0);
    expect(nextDueStage(stages, 1, 9_010, true)).toBeUndefined();
    expect(nextDueStage(stages, 1, 9_020, false)).toBe(1);
  });

  it('completes only after every stage has a render-complete latency', () => {
    const base = {
      elapsedMs: 9_000,
      durationMs: 8_000,
      nextStage: 4,
      stageCount: 4,
      pendingVisibleLatency: false,
      visibleBurstCount: 4,
    };

    expect(canCompleteRun(base)).toBe(true);
    expect(canCompleteRun({ ...base, nextStage: 3 })).toBe(false);
    expect(canCompleteRun({ ...base, pendingVisibleLatency: true })).toBe(false);
    expect(canCompleteRun({ ...base, visibleBurstCount: 3 })).toBe(false);
  });

  it('discards the partial first callback then samples run-local frame intervals', () => {
    expect(sampleFrameInterval(undefined, 1_020)).toEqual({ nextFrameAt: 1_020 });
    expect(sampleFrameInterval(1_020, 1_037)).toEqual({ nextFrameAt: 1_037, sampleMs: 17 });
  });
});
