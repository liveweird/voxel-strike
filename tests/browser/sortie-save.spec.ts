import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

/** Simulate corruption originating outside the game via its local browser database. */
async function replaceLocalRecord(page: Page, value: unknown): Promise<void> {
  await page.evaluate(async (record) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('voxel-strike', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction('sorties', 'readwrite');
      transaction.objectStore('sorties').put(record, 'active');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, value);
}

test('autosaves edited terrain and resources, reloads and imports a portable replay', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');

  await page.mouse.move(605, 500);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')))
    .toBeLessThan(16);
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const removed = await page.locator('#terrain-edits').getAttribute('data-removed-voxels');
  const rockets = await page.locator('#rockets').getAttribute('data-resource-rockets');
  const tick = Number(await page.locator('#save-state').getAttribute('data-saved-tick'));
  expect(tick).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', removed!);
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', rockets!);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  const exported = JSON.parse(await readFile(path, 'utf8')) as {
    seed: number;
    lastTick: number;
    commandRuns: { count: number }[];
  };
  expect(exported.seed).toBe(42);
  expect(exported.lastTick).toBeGreaterThanOrEqual(tick);
  expect(exported.commandRuns.reduce((sum, run) => sum + run.count, 0)).toBe(exported.lastTick);

  await page.getByLabel('Sortie seed', { exact: true }).fill('99');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '99');
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');
  await page.locator('#save-file').setInputFiles(path);
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', removed!);
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', rockets!);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.locator('#save-file').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"seed":99}'),
  });
  await expect(page.locator('#save-error')).toBeVisible();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', removed!);
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', rockets!);
  expect(errors).toEqual([]);
});

test('preserves a malformed local record until the pilot explicitly saves a new sortie', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await replaceLocalRecord(page, { seed: 42, malformed: true });
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#save-error')).toBeVisible();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  const recoveryDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export existing local record' }).click();
  const recovery = await recoveryDownload;
  expect(JSON.parse(await readFile(await recovery.path(), 'utf8'))).toEqual({ seed: 42, malformed: true });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#save-error')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await expect(page.locator('#save-error')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Export existing local record' })).toBeHidden();
});

test('preserves a present local record with an undefined value', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await replaceLocalRecord(page, undefined);
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  await expect(page.getByRole('button', { name: 'Export existing local record' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#save-error')).toBeVisible();
  await page.getByRole('button', { name: 'Export existing local record' }).click();
  await expect(page.locator('#save-error')).toContainText('cannot be represented as JSON');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
});

test('a stale tab cannot overwrite a newer local sortie and seed links preserve the existing slot', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');

  const second = await context.newPage();
  await second.goto('/?seed=99');
  await expect(second.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(second.locator('#sortie-status')).toHaveAttribute('data-seed', '99');
  await expect(second.locator('#save-error')).toContainText('seed 42 already exists');
  await second.getByRole('button', { name: 'Save', exact: true }).click();
  await second.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(second.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await second.close();

  await page.bringToFront();
  await page.getByRole('button', { name: 'Resume flight' }).click();
  // Advance the older session before requesting a save from that tab.
  await page.keyboard.down('d');
  await page.waitForTimeout(500);
  await page.keyboard.up('d');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#save-error')).toContainText('changed in another tab');
  await page.goto('/?seed=invalid');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '99');
  await expect(page.locator('#save-error')).toBeHidden();
});
