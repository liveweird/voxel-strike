import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

type ExportedRun = {
  profile: string;
  bodyTarget: number;
  resolution: { width: number; height: number };
  workload: {
    workloadRevision: number;
    fragmentEdgeVoxels: number;
    allocatedBodies: number;
    peakMovingBodies: number;
    chunkEdgeVoxels: number;
    voxelsPerChunk: number;
  };
  frameMs: { samples: number };
  physicsMs: { samples: number };
  bursts: {
    stageIndex: number;
    scheduledAtMs: number;
    executedAtMs: number;
    removedVoxels: number;
    visibleLatencyMs: number;
  }[];
  memory: { peakTotalTrackedBytes: number };
};

test('completes, exports and resets both benchmark profiles without page errors', async ({ page }) => {
  test.setTimeout(90_000);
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
  await page.locator('[data-body-count="100"]').click();

  await expect(page.locator('#status')).toHaveText('Running 100');
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#body-count')).toHaveText('100');
  await expect(page.locator('#run-count')).toHaveText('1 completed run');
  await expect(page.locator('#runtime')).toContainText('1920 × 1080');

  await page.locator('#reset').click();

  await expect(page.locator('#status')).toHaveText('Ready');
  await expect(page.locator('#body-count')).toHaveText('0');

  await page.locator('[data-world-profile="prototype"]').click();
  await expect(page.locator('#runtime')).toContainText('96² original fixture');
  await page.locator('[data-body-count="100"]').click();
  await expect(page.locator('#status')).toHaveText('Complete', { timeout: 35_000 });
  await expect(page.locator('#run-count')).toHaveText('2 completed runs');

  const downloadPromise = page.waitForEvent('download');
  await page.locator('#export-results').click();
  const download = await downloadPromise;
  const file = await download.path();
  if (!file) throw new Error('Benchmark export was not written');
  const payload = JSON.parse(await readFile(file, 'utf8')) as { benchmark: string; results: ExportedRun[] };

  expect(payload.benchmark).toBe('voxel-strike-stack-validation');
  expect(payload.results.map((run) => run.profile)).toEqual(['representative', 'prototype']);
  expect(payload.results.map((run) => run.bursts.length)).toEqual([4, 3]);

  for (const run of payload.results) {
    expect(run.bodyTarget).toBe(100);
    expect(run.resolution).toEqual({ width: 1920, height: 1080 });
    expect(run.workload).toMatchObject({
      workloadRevision: 2,
      fragmentEdgeVoxels: 0.72,
      allocatedBodies: 100,
      chunkEdgeVoxels: 16,
      voxelsPerChunk: 4096,
    });
    expect(run.workload.peakMovingBodies).toBeGreaterThan(0);
    expect(run.frameMs.samples).toBeGreaterThan(0);
    expect(run.physicsMs.samples).toBeGreaterThan(0);
    expect(run.memory.peakTotalTrackedBytes).toBeGreaterThan(0);
    for (const [index, burst] of run.bursts.entries()) {
      expect(burst.stageIndex).toBe(index);
      expect(burst.executedAtMs).toBeGreaterThanOrEqual(burst.scheduledAtMs);
      expect(burst.removedVoxels).toBeGreaterThan(0);
      expect(burst.visibleLatencyMs).toBeGreaterThanOrEqual(0);
    }
  }

  expect(browserErrors, browserErrors.join('\n')).toEqual([]);
});
