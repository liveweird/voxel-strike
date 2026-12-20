import { readFile, writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

// Comparable ordinary-control scenes at the same camera framing and seed. The
// generated cells and impact point vary with the terrain detail by design.
for (const [generator, size, rules] of [
  ['1.3.0', 1, '1.2.0'],
  ['1.12.0', 0.5, '1.7.0'],
  ['1.13.0', 0.25, '1.7.0'],
] as const) {
  test(`renders, destroys and restores terrain at ${size}-unit resolution`, async ({ page }, testInfo) => {
    test.setTimeout(size === 0.25 ? 300_000 : 180_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const started = Date.now();
    const ao = process.env.VOXEL_STRIKE_AO;
    const aoParameter = ao === '0' || ao === '1' ? `&ao=${ao}` : '';
    await page.goto(
      `/?seed=42&difficulty=relaxed&generator=${generator}&rules=${rules}&perf=1${aoParameter}`,
    );
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', String(size));
    const startupMs = Date.now() - started;
    await page.waitForTimeout(1500);
    await page.screenshot({ path: testInfo.outputPath('start.png') });
    await page.mouse.move(605, 500);
    await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
    await page.mouse.down({ button: 'right' });
    await expect
      .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')), {
        timeout: 30_000,
      })
      .toBeLessThan(16);
    await page.mouse.up({ button: 'right' });
    await expect
      .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
        timeout: 30_000,
      })
      .toBeGreaterThan(0);
    await page.screenshot({ path: testInfo.outputPath('blast.png') });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: testInfo.outputPath('crater.png') });
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    const removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
    const pending = page.waitForEvent('download');
    await page
      .getByRole('dialog', { name: 'Paused' })
      .getByRole('button', { name: 'Export performance JSON' })
      .click();
    const performance = JSON.parse(await readFile(await (await pending).path(), 'utf8'));
    expect(performance.descriptor.generatorVersion).toBe(generator);
    expect(performance.descriptor.rulesVersion).toBe(rules);
    expect(performance.ambientOcclusion.mode).toBe(ao === '0' ? 'off' : 'on');
    expect(performance.terrain.voxelSize).toBe(size);
    expect(performance.terrain.dimensions).toEqual({ x: 128 / size, y: 32 / size, z: 128 / size });
    expect(performance.terrain.renderTriangles).toBeGreaterThan(0);
    expect(performance.terrain.colliderTriangles).toBeGreaterThan(0);
    expect(performance.measurements.work.totalDirtyChunks).toBeGreaterThan(0);
    expect(performance.measurements.resources.peakAllocatedBodies).toBeLessThanOrEqual(300);
    await writeFile(
      testInfo.outputPath('measurements.json'),
      `${JSON.stringify({ startupMs, removed, ...performance }, null, 2)}\n`,
    );
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', String(size));
    await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', String(removed));
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', String(size));
    await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');
    if (size === 0.25) {
      const selector = page.getByLabel('Terrain detail');
      await expect(selector).toHaveValue('1.13.0');
      await selector.selectOption('1.12.0');
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', '0.25');
      await page.getByRole('button', { name: 'Deploy', exact: true }).click();
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-voxel-size', '0.5', {
        timeout: 90_000,
      });
      await expect(page.locator('#mission-mode')).toContainText('Fine terrain');
      await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');
    }
    expect(errors).toEqual([]);
  });
}
