import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

const SEED = 8;
// The two detail densities place a scrub cluster around (8, 7) in this seed.
// A short northwest approach from the staging pad keeps it readable at ordinary camera scale.
const SCRUB_VIEW = { x: 13, z: 12 };

interface TerrainDiagnostic {
  readonly voxelSize: number;
  readonly occupiedVoxels: number;
  readonly renderTriangles: number;
  readonly colliderTriangles: number;
  readonly structures: readonly {
    readonly id: string;
    readonly initialVoxels: number;
    readonly remainingVoxels: number;
  }[];
}

for (const [historical, detailed, size] of [
  ['1.18.0', '1.20.0', 0.5],
  ['1.19.0', '1.21.0', 0.25],
] as const) {
  test(`shows biome-specific detail at ${size}-unit resolution`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.clock.install();
    const before = await photographAndExport(page, testInfo, historical, size);
    await page.clock.resume();
    const after = await photographAndExport(page, testInfo, detailed, size);
    expect(before.structures.filter(({ id }) => id.startsWith('desert-'))).toHaveLength(0);
    const props = after.structures.filter(({ id }) => id.startsWith('desert-'));
    expect(props.filter(({ id }) => id.startsWith('desert-shrub-'))).toHaveLength(35);
    expect(props.filter(({ id }) => id.startsWith('desert-grass-'))).toHaveLength(9);
    expect(props.filter(({ id }) => id.startsWith('desert-rock-'))).toHaveLength(7);
    expect(
      props.every(
        ({ initialVoxels, remainingVoxels }) => initialVoxels > 0 && remainingVoxels === initialVoxels,
      ),
    ).toBe(true);
    expect(after.occupiedVoxels).toBeGreaterThan(before.occupiedVoxels);
    expect(after.renderTriangles).toBeGreaterThan(before.renderTriangles);
    expect(after.colliderTriangles).toBeGreaterThan(before.colliderTriangles);
    await page.clock.resume();
    expect(errors).toEqual([]);
  });
}

async function photographAndExport(
  page: Page,
  testInfo: TestInfo,
  generator: string,
  size: number,
): Promise<TerrainDiagnostic> {
  await page.goto(`/?seed=${SEED}&difficulty=relaxed&generator=${generator}&rules=1.9.0&perf=1`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', String(size));
  if ((await page.locator('#save-state').getAttribute('data-save-status')) === 'error') {
    await page.locator('#seed-form').getByRole('button', { name: 'Deploy' }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  }
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < 110; frame += 1) {
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const distance = Math.hypot(SCRUB_VIEW.x - position.x, SCRUB_VIEW.z - position.z);
      if (distance < 1.8) break;
      const desired = movementKeys(position, { ...SCRUB_VIEW, y: position.y });
      if (distance < 12) desired.push('Space');
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 18; frame += 1) await page.clock.fastForward(140);
    const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
    expect(Math.hypot(position.x - SCRUB_VIEW.x, position.z - SCRUB_VIEW.z)).toBeLessThan(4);
    await expect(page.locator('#flight-mode')).toHaveText('Low hover');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
      panel.open = false;
    });
    await page.screenshot({ path: testInfo.outputPath(`${size}-${generator}-desert-scrub.png`) });
  } finally {
    await updateKeys(page, held, []);
  }
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = true;
  });
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const reportBuffer = await readFile(await (await pending).path());
  await writeFile(testInfo.outputPath(`${size}-${generator}-performance.json`), reportBuffer);
  await testInfo.attach(`${size}-${generator}-performance`, {
    body: reportBuffer,
    contentType: 'application/json',
  });
  const report = JSON.parse(reportBuffer.toString('utf8')) as { terrain: TerrainDiagnostic };
  return report.terrain;
}
