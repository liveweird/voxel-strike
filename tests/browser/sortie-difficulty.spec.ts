import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function exportRecord(page: Page, buttonName: string): Promise<Record<string, unknown>> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: buttonName, exact: true }).click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as Record<string, unknown>;
}

test('deploys, shares, restarts and restores a versioned difficulty while protecting another local preset', async ({
  page,
  context,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?seed=8&difficulty=relaxed&generator=1.1.0&rules=1.1.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  const status = page.locator('#sortie-status');
  const selector = page.getByLabel('Difficulty', { exact: true });
  await expect(status).toHaveAttribute('data-difficulty', 'relaxed');
  await expect(selector).toHaveValue('relaxed');
  await selector.selectOption('veteran');
  await expect(status).toHaveAttribute('data-difficulty', 'relaxed');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-difficulty', 'veteran');
  await expect(status).toHaveAttribute('data-generator-version', '1.20.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.10.0');
  await expect(page).toHaveURL(/difficulty=veteran/);
  await expect(page.locator('#mission-mode')).toContainText('Veteran');
  await selector.selectOption('relaxed');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(selector).toHaveValue('veteran');
  await expect(status).toHaveAttribute('data-difficulty', 'veteran');
  const exported = await exportRecord(page, 'Export');
  expect(exported).toMatchObject({
    formatVersion: '2.0.0',
    difficulty: 'veteran',
    seed: 8,
    generatorVersion: '1.20.0',
    rulesVersion: '1.10.0',
  });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(status).toHaveAttribute('data-difficulty', 'veteran');

  // The same seed with an explicitly different preset is a separate sortie.
  await page.goto('/?seed=8&difficulty=relaxed');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(status).toHaveAttribute('data-difficulty', 'relaxed');
  await expect(page.locator('#save-error')).toContainText('seed 8 already exists');
  const before = await exportRecord(page, 'Export existing local record');
  const updater = await context.newPage();
  await updater.goto('/');
  await expect(updater.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(updater.locator('#sortie-status')).toHaveAttribute('data-difficulty', 'veteran');
  await updater.bringToFront();
  await updater.keyboard.down('d');
  await updater.waitForTimeout(500);
  await updater.keyboard.up('d');
  await updater.getByRole('button', { name: 'Save', exact: true }).click();
  await updater.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(updater.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const newerTick = Number(await updater.locator('#save-state').getAttribute('data-saved-tick'));
  expect(newerTick).toBeGreaterThan(Number(before.lastTick));
  await updater.close();
  await page.bringToFront();
  if (await page.locator('#pause-dialog').isVisible())
    await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(status).toHaveAttribute('data-difficulty', 'relaxed');
  await expect(page.locator('#save-error')).toBeVisible();
  const existing = await exportRecord(page, 'Export existing local record');
  expect(existing).toMatchObject({ seed: 8, difficulty: 'veteran', formatVersion: '2.0.0' });
  expect(Number(existing.lastTick)).toBeGreaterThanOrEqual(newerTick);
  // Reading the latest record for recovery must not give an obsolete tab write access.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#save-error')).toContainText('changed in another tab');
  await page.goto('/?seed=99&generator=9.0.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(status).toHaveAttribute('data-seed', '8');
  await expect(status).toHaveAttribute('data-difficulty', 'veteran');
  await expect(page.locator('#seed-error')).toContainText('Restored the existing local sortie');
  expect(errors).toEqual([]);
});

test('imports and restarts a published legacy replay without changing its source identity', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const fixture = JSON.parse(await readFile('apps/game/src/game/fixtures/v050-active.json', 'utf8')) as {
    save: unknown;
    atSave: { removedVoxels: number; snapshot: { combat: { resources: { rockets: number } } } };
  };
  await page.goto('/?seed=8');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await page.locator('#save-file').setInputFiles({
    name: 'v050-save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture.save)),
  });
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-seed', '91');
  await expect(status).toHaveAttribute('data-difficulty', 'standard');
  await expect(status).toHaveAttribute('data-generator-version', '1.0.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.0.0');
  await expect(page.locator('#terrain-edits')).toHaveAttribute(
    'data-removed-voxels',
    String(fixture.atSave.removedVoxels),
  );
  await expect(page.locator('#rockets')).toHaveAttribute(
    'data-resource-rockets',
    String(fixture.atSave.snapshot.combat.resources.rockets),
  );
  const exported = await exportRecord(page, 'Export');
  expect(exported).toMatchObject({
    formatVersion: '1.0.0',
    seed: 91,
    generatorVersion: '1.0.0',
    rulesVersion: '1.0.0',
  });
  expect(exported).not.toHaveProperty('difficulty');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.0.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.0.0');
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '16');
});

test('keeps an incompatible new link protected until an explicit deployment', async ({ page }) => {
  await page.goto('/?seed=18&generator=1.2.0&rules=1.1.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#seed-error')).toContainText('Incompatible modern sortie');
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'error');
  await expect(page).toHaveURL(/generator=1.2.0&rules=1.1.0/);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('#seed-error')).toBeVisible();
  await expect(page).toHaveURL(/generator=1.2.0&rules=1.1.0/);
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(page.locator('#seed-error')).toBeHidden();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.20.0');
  await expect(page).toHaveURL(/rules=1\.10\.0/);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
});
