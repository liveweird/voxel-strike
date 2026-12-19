import type { BenchmarkChunkSize, Vec3, VoxelWorldProfile } from './voxel-world';
import type { ColliderTopology } from './chunk-renderer';

export const BENCHMARK_DURATION_MS = 8_000;
export const BENCHMARK_WIDTH = 1_920;
export const BENCHMARK_HEIGHT = 1_080;
export const BENCHMARK_FIXTURE_VERSION = 1;
export const BENCHMARK_WORKLOAD_REVISION = 2;

export type BenchmarkStage = { atMs: number; centers: readonly Vec3[] };
export type BenchmarkScenario = {
  id: VoxelWorldProfile;
  label: string;
  cameraRadius: number;
  stages: readonly BenchmarkStage[];
};
export type BurstTiming = {
  stageIndex: number;
  scheduledAtMs: number;
  executedAtMs: number;
  voxelEditMs: number;
  meshGenerationMs: number;
  meshUpdateMs: number;
  collisionGeometryMs: number;
  colliderRebuildMs: number;
  /** Synchronous CPU body-pool and rigid relaunch setup. */
  rigidDebrisSetupMs: number;
  /** Synchronous CPU particle emit/start setup; deferred GPU work is not captured. */
  dustSetupMs: number;
  totalMs: number;
  removedVoxels: number;
  dirtyChunks: number;
};
export type TimingSummary = { p50: number; p95: number; p99: number; samples: number };

export type RunCompletionState = {
  elapsedMs: number;
  durationMs: number;
  nextStage: number;
  stageCount: number;
  pendingVisibleLatency: boolean;
  visibleBurstCount: number;
};

export type BenchmarkWorkloadSelection = {
  profile: VoxelWorldProfile;
  bodyTarget: number;
  chunkEdgeVoxels: BenchmarkChunkSize;
  colliderTopology?: ColliderTopology;
};

export const BENCHMARK_SCENARIOS: Readonly<Record<VoxelWorldProfile, BenchmarkScenario>> = {
  prototype: {
    id: 'prototype',
    label: '96² original fixture',
    cameraRadius: 105,
    stages: [
      { atMs: 250, centers: [{ x: 44, y: 9, z: 44 }] },
      { atMs: 1_350, centers: [{ x: 50, y: 12, z: 45 }] },
      { atMs: 2_450, centers: [{ x: 48, y: 10, z: 54 }] },
    ],
  },
  representative: {
    id: 'representative',
    label: '192² validation fixture',
    cameraRadius: 205,
    stages: [
      { atMs: 250, centers: [{ x: 48, y: 10, z: 48 }] },
      {
        atMs: 1_350,
        centers: [
          { x: 91, y: 12, z: 91 },
          { x: 102, y: 12, z: 101 },
        ],
      },
      { atMs: 2_450, centers: [{ x: 148, y: 12, z: 40 }] },
      {
        atMs: 3_550,
        centers: [
          { x: 44, y: 11, z: 149 },
          { x: 148, y: 11, z: 147 },
        ],
      },
    ],
  },
};

/** Stable identity for comparisons that vary only an explicit workload selection. */
export function createBenchmarkWorkloadId(selection: BenchmarkWorkloadSelection): string {
  const identity = [
    `fixture-v${BENCHMARK_FIXTURE_VERSION}`,
    `workload-r${BENCHMARK_WORKLOAD_REVISION}`,
    selection.profile,
    `bodies-${selection.bodyTarget}`,
    `chunk-${selection.chunkEdgeVoxels}`,
  ].join('-');
  return selection.colliderTopology === 'merged' ? `${identity}-collider-merged` : identity;
}

export function summarizeTimings(values: readonly number[]): TimingSummary {
  return {
    p50: percentile(values, 0.5),
    p95: percentile(values, 0.95),
    p99: percentile(values, 0.99),
    samples: values.length,
  };
}

export function nextDueStage(
  stages: readonly BenchmarkStage[],
  nextStage: number,
  elapsedMs: number,
  pendingVisibleLatency: boolean,
): number | undefined {
  if (pendingVisibleLatency) return undefined;
  const stage = stages[nextStage];
  return stage && elapsedMs >= stage.atMs ? nextStage : undefined;
}

export function sampleFrameInterval(
  previousFrameAt: number | undefined,
  frameAt: number,
): { nextFrameAt: number; sampleMs?: number } {
  if (previousFrameAt === undefined) return { nextFrameAt: frameAt };
  return { nextFrameAt: frameAt, sampleMs: Math.max(0, frameAt - previousFrameAt) };
}

export function canCompleteRun(state: RunCompletionState): boolean {
  return (
    state.elapsedMs >= state.durationMs &&
    state.nextStage === state.stageCount &&
    !state.pendingVisibleLatency &&
    state.visibleBurstCount === state.stageCount
  );
}

export function percentile(values: readonly number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const boundedFraction = Math.min(1, Math.max(0, fraction));
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * boundedFraction) - 1));
  return sorted[index] ?? 0;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_024 ** 2) return `${(bytes / 1_024).toFixed(1)} KiB`;
  return `${(bytes / 1_024 ** 2).toFixed(1)} MiB`;
}
