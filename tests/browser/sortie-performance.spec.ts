import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

interface PerformanceExport {
  schemaVersion: number;
  runtime: { gameVersion: string; webGL: { majorVersion: number } };
  descriptor: { seed: number; generatorVersion: string; rulesVersion: string; difficulty: string };
  startTick: number;
  endTick: number;
  terrain: {
    geometryScope: string;
    geometryMode: string;
    chunkCount: number;
    collisionGeometryBytes: number;
  };
  residency: {
    admittedChunks: number;
    totalDirtyRebuilds: number;
    collisionGeometryBytes: number;
    colliderActivation: 'eager' | 'manual';
  };
  measurements: {
    schemaVersion: number;
    totalObservedFrames: number;
    retainedFrames: number;
    sampleCapacity: number;
    timingsMs: {
      frameInterval: { p95: number; p99: number; samples: number };
      collisionGeometry: { p95: number; p99: number; samples: number };
      physics: { samples: number };
    };
    work: {
      totalSimulationSteps: number;
      totalDirtyChunks: number;
      peakCollisionGeometryMs: number;
      peakDestructionFrameMs: number;
      totalDroppedTimeMs: number;
    };
    resources: {
      peakAllocatedBodies: number;
      peakMovingBodies: number;
      peakTrackedBytes: number;
      currentCollisionGeometryBytes: number;
      peakCollisionGeometryBytes: number;
    };
    destructions: {
      sampleCapacity: number;
      totalObserved: number;
      retainedSamples: Array<{
        firstTick: number;
        lastTick: number;
        commitCount: number;
        removedVoxels: number;
        dirtyChunks: number;
        simulationAndEditMs: number;
        meshGenerationMs: number;
        collisionGeometryMs: number;
        meshUpdateMs: number;
        colliderRebuildMs: number;
        debrisSpawnMs: number;
        cpuToRenderCompletionMs: number;
      }>;
      timingsMs: {
        simulationAndEdit: { samples: number };
        cpuToRenderCompletion: { p95: number; p99: number; samples: number };
      };
    };
  };
}

async function exportPausedPerformance(page: Page): Promise<PerformanceExport> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as PerformanceExport;
}

test('collects optional live destruction diagnostics, excludes pause and resets on redeployment', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#performance-panel')).toBeHidden();
  await page.goto('/?seed=42&perf=1&colliders=eager');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#performance-panel')).toBeVisible();
  await expect(page.locator('#perf-blast-cpu')).toHaveText('— · 0 samples');
  await expect
    .poll(
      async () => Number(await page.locator('#performance-metrics').getAttribute('data-observed-frames')),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);
  const removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  await page.mouse.move(605, 500);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')), {
      timeout: 15_000,
    })
    .toBeLessThan(28);
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(removed);
  await page.screenshot({ path: testInfo.outputPath('sortie-performance.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const captured = await exportPausedPerformance(page);
  expect(captured.schemaVersion).toBe(3);
  expect(captured.measurements.schemaVersion).toBe(2);
  expect(captured.terrain.geometryScope).toBe('resident');
  expect(captured.terrain.geometryMode).toBe('paired-greedy');
  expect(captured.residency.colliderActivation).toBe('eager');
  expect(captured.residency.admittedChunks).toBeLessThanOrEqual(captured.terrain.chunkCount);
  expect(captured.residency.totalDirtyRebuilds).toBeGreaterThan(0);
  expect(captured.residency.collisionGeometryBytes).toBe(captured.terrain.collisionGeometryBytes);
  expect(captured.runtime.webGL.majorVersion).toBe(2);
  expect(captured.runtime.gameVersion).toMatch(/^\d+\.\d+\.\d+$/);
  expect(captured.descriptor.seed).toBe(42);
  expect(captured.endTick).toBeGreaterThan(captured.startTick);
  const { measurements } = captured;
  expect(measurements.totalObservedFrames).toBeGreaterThan(0);
  expect(measurements.retainedFrames).toBeLessThanOrEqual(measurements.sampleCapacity);
  expect(measurements.timingsMs.frameInterval.samples).toBe(measurements.retainedFrames);
  expect(measurements.timingsMs.physics.samples).toBe(measurements.retainedFrames);
  expect(measurements.timingsMs.collisionGeometry.samples).toBe(measurements.retainedFrames);
  expect(measurements.timingsMs.frameInterval.p95).toBeGreaterThan(0);
  expect(measurements.timingsMs.frameInterval.p99).toBeGreaterThanOrEqual(
    measurements.timingsMs.frameInterval.p95,
  );
  expect(measurements.work.totalSimulationSteps).toBe(captured.endTick - captured.startTick);
  expect(measurements.work.totalDirtyChunks).toBeGreaterThan(0);
  expect(measurements.work.peakDestructionFrameMs).toBeGreaterThan(0);
  expect(measurements.timingsMs.collisionGeometry.p99).toBeGreaterThanOrEqual(0);
  // Fast mesh generation can complete within one browser timer quantum.
  expect(measurements.work.peakCollisionGeometryMs).toBeGreaterThanOrEqual(
    measurements.timingsMs.collisionGeometry.p99,
  );
  expect(measurements.work.peakDestructionFrameMs).toBeGreaterThanOrEqual(
    measurements.work.peakCollisionGeometryMs,
  );
  expect(measurements.work.totalDroppedTimeMs).toBeGreaterThanOrEqual(0);
  expect(measurements.resources.peakAllocatedBodies).toBeGreaterThan(0);
  expect(measurements.resources.peakMovingBodies).toBeLessThanOrEqual(
    measurements.resources.peakAllocatedBodies,
  );
  expect(measurements.resources.peakTrackedBytes).toBeGreaterThan(0);
  expect(measurements.resources.currentCollisionGeometryBytes).toBeGreaterThan(0);
  expect(measurements.resources.peakCollisionGeometryBytes).toBeGreaterThanOrEqual(
    measurements.resources.currentCollisionGeometryBytes,
  );
  expect(measurements.destructions.totalObserved).toBeGreaterThan(0);
  expect(measurements.destructions.retainedSamples).toHaveLength(
    Math.min(measurements.destructions.totalObserved, measurements.destructions.sampleCapacity),
  );
  expect(measurements.destructions.timingsMs.simulationAndEdit.samples).toBe(
    measurements.destructions.retainedSamples.length,
  );
  expect(measurements.destructions.timingsMs.cpuToRenderCompletion.samples).toBe(
    measurements.destructions.retainedSamples.length,
  );
  expect(measurements.destructions.timingsMs.cpuToRenderCompletion.p95).toBeGreaterThan(0);
  expect(measurements.destructions.timingsMs.cpuToRenderCompletion.p99).toBeGreaterThanOrEqual(
    measurements.destructions.timingsMs.cpuToRenderCompletion.p95,
  );
  await expect(page.locator('#perf-blast-cpu')).toContainText('ms · ');
  for (const sample of measurements.destructions.retainedSamples) {
    expect(sample.firstTick).toBeGreaterThanOrEqual(captured.startTick);
    expect(sample.lastTick).toBeGreaterThanOrEqual(sample.firstTick);
    expect(sample.lastTick).toBeLessThanOrEqual(captured.endTick);
    expect(sample.commitCount).toBeGreaterThan(0);
    expect(sample.removedVoxels).toBeGreaterThan(0);
    expect(sample.dirtyChunks).toBeGreaterThan(0);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.simulationAndEditMs);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.meshGenerationMs);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.collisionGeometryMs);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.meshUpdateMs);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.colliderRebuildMs);
    expect(sample.cpuToRenderCompletionMs).toBeGreaterThanOrEqual(sample.debrisSpawnMs);
  }
  await page.waitForTimeout(500);
  const duringPause = await exportPausedPerformance(page);
  expect(duringPause.endTick).toBe(captured.endTick);
  expect(duringPause.measurements).toEqual(captured.measurements);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const restarted = await exportPausedPerformance(page);
  expect(restarted.startTick).toBe(0);
  expect(restarted.measurements.work.totalDirtyChunks).toBe(0);
  expect(restarted.measurements.resources.peakAllocatedBodies).toBe(0);
  expect(restarted.measurements.destructions.totalObserved).toBe(0);
  expect(restarted.measurements.destructions.retainedSamples).toEqual([]);
  await expect(page.locator('#perf-blast-cpu')).toHaveText('— · 0 samples');
  expect(errors, errors.join('\n')).toEqual([]);
});
