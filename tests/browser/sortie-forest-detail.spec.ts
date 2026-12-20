import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { pauseFlightClock } from './flight-driver';

interface ForestDiagnostic {
  readonly terrain: {
    readonly voxelSize: number;
    readonly occupiedVoxels: number;
    readonly renderTriangles: number;
    readonly colliderTriangles: number;
    readonly structures: readonly {
      readonly id: string;
      readonly initialVoxels: number;
      readonly remainingVoxels: number;
    }[];
  };
  readonly presentation: {
    readonly biome: 'desert' | 'forest';
    readonly meshes: number;
    readonly textures: number;
    readonly particleSystems: number;
  };
  readonly measurements: {
    readonly resources: { readonly currentTrackedBytes: number; readonly currentAllocatedBodies: number };
  };
}

for (const [desert, forest, size] of [
  ['1.20.0', '1.22.0', 0.5],
  ['1.21.0', '1.23.0', 0.25],
] as const) {
  test(`presents destructible woodland at ${size}-unit resolution`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.clock.install();
    const baseline = await captureBiome(page, testInfo, desert, 'desert');
    await page.clock.resume();
    const woodland = await captureBiome(page, testInfo, forest, 'forest');

    expect(woodland.terrain.voxelSize).toBe(size);
    expect(baseline.terrain.voxelSize).toBe(size);
    const trees = woodland.terrain.structures.filter(({ id }) => id.startsWith('forest-tree-'));
    const shrubs = woodland.terrain.structures.filter(({ id }) => id.startsWith('forest-shrub-'));
    expect(trees.length).toBeGreaterThanOrEqual(76);
    expect(shrubs.length).toBeGreaterThanOrEqual(28);
    expect(trees.every(({ initialVoxels, remainingVoxels }) => initialVoxels === remainingVoxels)).toBe(true);
    expect(woodland.terrain.occupiedVoxels).toBeGreaterThan(baseline.terrain.occupiedVoxels);
    expect(woodland.terrain.renderTriangles).toBeGreaterThan(baseline.terrain.renderTriangles);
    expect(woodland.terrain.colliderTriangles).toBeGreaterThan(baseline.terrain.colliderTriangles);
    expect(woodland.presentation.biome).toBe('forest');
    expect(baseline.presentation.biome).toBe('desert');
    if (size === 0.5) {
      // Repeat the same in-page cycle without a reload. Each deployment starts at tick zero.
      await redeployBiome(page, 'desert', desert);
      const firstReset = await redeployBiome(page, 'forest', forest);
      await redeployBiome(page, 'desert', desert);
      const secondReset = await redeployBiome(page, 'forest', forest);
      expect(secondReset.terrain).toEqual(firstReset.terrain);
      expect(secondReset.presentation).toEqual(firstReset.presentation);
      expect(secondReset.measurements.resources.currentTrackedBytes).toBe(
        firstReset.measurements.resources.currentTrackedBytes,
      );
      expect(secondReset.measurements.resources.currentAllocatedBodies).toBe(0);
    }
    await page.clock.resume();
    expect(errors).toEqual([]);
  });
}

async function captureBiome(
  page: Page,
  testInfo: TestInfo,
  generator: string,
  biome: 'desert' | 'forest',
): Promise<ForestDiagnostic> {
  await page.goto(`/?seed=8&difficulty=relaxed&generator=${generator}&rules=1.11.0&perf=1`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-biome', biome);
  if ((await page.locator('#save-state').getAttribute('data-save-status')) === 'error') {
    await page.locator('#seed-form').getByRole('button', { name: 'Deploy' }).click();
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  }
  await pauseFlightClock(page);
  await expect
    .poll(async () => Number(await page.locator('#performance-metrics').getAttribute('data-observed-frames')))
    .toBeGreaterThan(0);
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  await page.screenshot({ path: testInfo.outputPath(`${generator}-${biome}.png`) });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const reportBuffer = await exportPerformance(page);
  await writeFile(testInfo.outputPath(`${generator}-${biome}-performance.json`), reportBuffer);
  return JSON.parse(reportBuffer.toString('utf8')) as ForestDiagnostic;
}

async function redeployBiome(
  page: Page,
  biome: 'desert' | 'forest',
  generator: string,
): Promise<ForestDiagnostic> {
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.getByLabel('Biome').selectOption(biome);
  await page.locator('#seed-form').getByRole('button', { name: 'Deploy' }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  await page.clock.fastForward(17);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const report = await exportPerformance(page);
  return JSON.parse(report.toString('utf8')) as ForestDiagnostic;
}

async function exportPerformance(page: Page): Promise<Buffer> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return readFile(await (await pending).path());
}
