import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type ExportedRun = {
  runtime: { gameVersion: string; userAgent: string; webGL: { majorVersion: number; renderer: string } };
  profile: string;
  bodyTarget: number;
  resolution: { width: number; height: number };
  workload: {
    id: string;
    workloadRevision: number;
    fragmentEdgeVoxels: number;
    allocatedBodies: number;
    peakMovingBodies: number;
    chunkEdgeVoxels: number;
    voxelsPerChunk: number;
    colliderTopology: 'full' | 'merged';
  };
  frameMs: { samples: number };
  physicsMs: { samples: number; p99: number };
  bursts: {
    stageIndex: number;
    scheduledAtMs: number;
    executedAtMs: number;
    removedVoxels: number;
    visibleLatencyMs: number;
    collisionGeometryMs: number;
    rigidDebrisSetupMs: number;
    dustSetupMs: number;
    totalMs: number;
  }[];
  geometry: {
    initialBuildMs: number;
    initial: GeometryStats;
    final: GeometryStats;
  };
  memory: {
    peakTotalTrackedBytes: number;
    final: {
      allocatedVoxelBytes: number;
      surfaceCacheBytes: number;
      meshTypedBufferBytes: number;
      collisionGeometryBytes: number;
      fragmentMatrixBytes: number;
      totalTrackedBytes: number;
    };
  };
};

type GeometryStats = {
  renderVertices: number;
  renderTriangles: number;
  colliderVertices: number;
  colliderTriangles: number;
  collisionGeometryBytes: number;
};

test('completes both benchmark profiles and a controlled chunk-size sweep without page errors', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const browserErrors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') {
      browserErrors.push(`console: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => {
    browserErrors.push(`page: ${error.message}`);
  });

  await page.goto('/benchmark.html');

  await expect(page.locator('#status')).toHaveText('Ready', { timeout: 30_000 });
  await expect(page.locator('#runtime')).toContainText('WebGL');

  await expect(page.locator('#runtime')).toContainText('192² validation fixture');
  await expect(page.locator('#runtime')).toContainText('16³ chunks');
  await expect(page.locator('[data-chunk-edge="16"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-collider-topology="full"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-body-count="100"]').click();

  await expect(page.locator('#status')).toHaveText('Running 100');
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#body-count')).toHaveText('100');
  await expect(page.locator('#run-count')).toHaveText('1 completed run');
  await expect(page.locator('#runtime')).toContainText('1920 × 1080');

  await page.locator('#reset').click();

  await expect(page.locator('#status')).toHaveText('Ready');
  await expect(page.locator('#body-count')).toHaveText('0');

  await page.locator('[data-chunk-edge="32"]').click();
  await expect(page.locator('#runtime')).toContainText('192² validation fixture');
  await expect(page.locator('#runtime')).toContainText('32³ chunks');
  await expect(page.locator('[data-chunk-edge="32"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-body-count="100"]').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#run-count')).toHaveText('2 completed runs');

  await page.locator('[data-world-profile="prototype"]').click();
  await page.locator('[data-chunk-edge="16"]').click();
  await expect(page.locator('#runtime')).toContainText('96² original fixture');
  await expect(page.locator('#runtime')).toContainText('16³ chunks');
  await page.locator('[data-body-count="100"]').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#run-count')).toHaveText('3 completed runs');

  await page.locator('[data-world-profile="representative"]').click();
  await page.locator('[data-collider-topology="merged"]').click();
  await expect(page.locator('#runtime')).toContainText('192² validation fixture');
  await expect(page.locator('#runtime')).toContainText('16³ chunks');
  await expect(page.locator('#runtime')).toContainText('Merged collider');
  await expect(page.locator('[data-collider-topology="merged"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-body-count="100"]').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#run-count')).toHaveText('4 completed runs');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-results').click();
  const download = await downloadPromise;
  const file = await download.path();
  if (!file) throw new Error('Benchmark export was not written');
  const payload = JSON.parse(await readFile(file, 'utf8')) as { benchmark: string; results: ExportedRun[] };

  expect(payload.benchmark).toBe('voxel-strike-stack-validation');
  for (const run of payload.results) {
    expect(run.runtime.gameVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(run.runtime.userAgent).toContain('Chrome');
    expect(run.runtime.webGL.majorVersion).toBe(2);
    expect(typeof run.runtime.webGL.renderer).toBe('string');
    const memory = run.memory.final;
    expect(memory.surfaceCacheBytes).toBeGreaterThanOrEqual(0);
    expect(memory.totalTrackedBytes).toBe(
      memory.allocatedVoxelBytes +
        memory.surfaceCacheBytes +
        memory.meshTypedBufferBytes +
        memory.collisionGeometryBytes +
        memory.fragmentMatrixBytes,
    );
  }
  expect(payload.results.map((run) => run.profile)).toEqual([
    'representative',
    'representative',
    'prototype',
    'representative',
  ]);
  expect(payload.results.map((run) => run.workload.chunkEdgeVoxels)).toEqual([16, 32, 16, 16]);
  expect(payload.results.map((run) => run.workload.colliderTopology)).toEqual([
    'full',
    'full',
    'full',
    'merged',
  ]);
  expect(payload.results.map((run) => run.workload.id)).toEqual([
    'fixture-v1-workload-r2-representative-bodies-100-chunk-16',
    'fixture-v1-workload-r2-representative-bodies-100-chunk-32',
    'fixture-v1-workload-r2-prototype-bodies-100-chunk-16',
    'fixture-v1-workload-r2-representative-bodies-100-chunk-16-collider-merged',
  ]);
  expect(payload.results.map((run) => run.bursts.length)).toEqual([4, 4, 3, 4]);
  expect(payload.results.some((run) => run.physicsMs.p99 > 0)).toBe(true);
  expect(payload.results[0]!.bursts.map((burst) => burst.removedVoxels)).toEqual(
    payload.results[1]!.bursts.map((burst) => burst.removedVoxels),
  );
  expect(payload.results[0]!.bursts.map((burst) => burst.removedVoxels)).toEqual(
    payload.results[3]!.bursts.map((burst) => burst.removedVoxels),
  );
  expect(payload.results[3]!.geometry.initial.renderVertices).toBe(
    payload.results[0]!.geometry.initial.renderVertices,
  );
  expect(payload.results[3]!.geometry.initial.renderTriangles).toBe(
    payload.results[0]!.geometry.initial.renderTriangles,
  );
  expect(payload.results[3]!.geometry.final.renderVertices).toBe(
    payload.results[0]!.geometry.final.renderVertices,
  );
  expect(payload.results[3]!.geometry.final.renderTriangles).toBe(
    payload.results[0]!.geometry.final.renderTriangles,
  );
  expect(payload.results[3]!.geometry.initial.colliderTriangles).toBeLessThan(
    payload.results[0]!.geometry.initial.colliderTriangles,
  );
  expect(payload.results[3]!.geometry.final.colliderTriangles).toBeLessThan(
    payload.results[0]!.geometry.final.colliderTriangles,
  );
  expect(payload.results[3]!.memory.final.collisionGeometryBytes).toBeGreaterThan(0);

  for (const run of payload.results) {
    expect(run.bodyTarget).toBe(100);
    expect(run.resolution).toEqual({ width: 1920, height: 1080 });
    expect(run.workload).toMatchObject({
      workloadRevision: 2,
      fragmentEdgeVoxels: 0.72,
      allocatedBodies: 100,
    });
    expect(run.workload.voxelsPerChunk).toBe(run.workload.chunkEdgeVoxels ** 3);
    expect(run.workload.peakMovingBodies).toBeGreaterThan(0);
    expect(run.frameMs.samples).toBeGreaterThan(0);
    expect(run.physicsMs.samples).toBeGreaterThan(0);
    expect(run.geometry.initialBuildMs).toBeGreaterThan(0);
    expect(run.memory.peakTotalTrackedBytes).toBeGreaterThan(0);
    for (const [index, burst] of run.bursts.entries()) {
      expect(burst.stageIndex).toBe(index);
      expect(burst.executedAtMs).toBeGreaterThanOrEqual(burst.scheduledAtMs);
      expect(burst.removedVoxels).toBeGreaterThan(0);
      expect(burst.visibleLatencyMs).toBeGreaterThanOrEqual(0);
      expect(burst.collisionGeometryMs).toBeGreaterThanOrEqual(0);
      expect(burst.rigidDebrisSetupMs).toBeGreaterThanOrEqual(0);
      expect(burst.dustSetupMs).toBeGreaterThanOrEqual(0);
      expect(burst.rigidDebrisSetupMs + burst.dustSetupMs).toBeLessThanOrEqual(burst.totalMs + 0.001);
    }
  }

  expect(browserErrors, browserErrors.join('\n')).toEqual([]);
});
