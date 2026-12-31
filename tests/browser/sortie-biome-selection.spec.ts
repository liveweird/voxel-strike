import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function exportSave(page: Page): Promise<Record<string, unknown>> {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as Record<string, unknown>;
}

test('deploys, restarts and restores independently selected battlefield, biome and terrain detail', async ({
  page,
}) => {
  test.setTimeout(720_000);
  await page.goto('/?seed=42&difficulty=standard&generator=1.20.0&rules=1.11.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });

  const status = page.locator('#sortie-status');
  const biome = page.getByLabel('Biome');
  const battlefield = page.getByRole('combobox', { name: 'Battlefield', exact: true });
  const detail = page.getByLabel('Terrain detail');
  await expect(biome).toHaveValue('desert');
  await expect(battlefield).toHaveValue('compact');
  await expect(detail).toHaveValue('1.20.0');
  await biome.selectOption('forest');
  await detail.selectOption('1.21.0');
  await expect(status).toHaveAttribute('data-generator-version', '1.20.0');
  await expect(status).toHaveAttribute('data-biome', 'desert');

  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.23.0', { timeout: 90_000 });
  await expect(status).toHaveAttribute('data-biome', 'forest');
  await expect(status).toHaveAttribute('data-battlefield-size', 'compact');
  await expect(status).toHaveAttribute('data-world-width', '128');
  await expect(status).toHaveAttribute('data-voxel-size', '0.25');
  await expect(page).toHaveURL(/generator=1\.23\.0/);
  await expect(page).not.toHaveURL(/[?&]biome=/);
  await expect(page.locator('#mission-mode')).toContainText('Forest');
  await expect(page.locator('#mission-title')).toHaveText('Forest operation');

  await biome.selectOption('desert');
  await battlefield.selectOption('expanded');
  await detail.selectOption('1.20.0');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(biome).toHaveValue('forest');
  await expect(battlefield).toHaveValue('compact');
  await expect(detail).toHaveValue('1.21.0');
  await expect(status).toHaveAttribute('data-generator-version', '1.23.0');

  const saved = await exportSave(page);
  expect(saved).toMatchObject({ generatorVersion: '1.23.0', rulesVersion: '1.37.0' });
  expect(saved).not.toHaveProperty('biome');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(biome).toHaveValue('forest');
  await expect(battlefield).toHaveValue('compact');
  await expect(detail).toHaveValue('1.21.0');
  await expect(status).toHaveAttribute('data-generator-version', '1.23.0');

  await biome.selectOption('forest');
  await detail.selectOption('1.20.0');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.22.0', { timeout: 90_000 });
  await expect(status).toHaveAttribute('data-voxel-size', '0.5');

  await biome.selectOption('desert');
  await detail.selectOption('1.21.0');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.21.0', { timeout: 90_000 });
  await expect(status).toHaveAttribute('data-biome', 'desert');
  await expect(status).toHaveAttribute('data-voxel-size', '0.25');

  await biome.selectOption('forest');
  await battlefield.selectOption('expanded');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.64.0', { timeout: 180_000 });
  await expect(status).toHaveAttribute('data-rules-version', '1.37.0');
  await expect(status).toHaveAttribute('data-biome', 'forest');
  await expect(status).toHaveAttribute('data-voxel-size', '0.25');
  await expect(status).toHaveAttribute('data-battlefield-size', 'expanded');
  await expect(status).toHaveAttribute('data-world-width', '256');
  await expect(page.locator('#mission-mode')).toContainText('Expanded');
  await expect(page.locator('#objective-list li')).toHaveCount(5);
  await expect(page.locator('#objective-list li[data-objective-status="locked"]')).toHaveCount(3);
  await expect(page).toHaveURL(/generator=1\.64\.0/);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 180_000 });
  await expect(battlefield).toHaveValue('expanded');
  await expect(biome).toHaveValue('forest');
  await expect(detail).toHaveValue('1.21.0');
  await expect(status).toHaveAttribute('data-generator-version', '1.64.0');
  await expect(status).toHaveAttribute('data-world-width', '256');

  await battlefield.selectOption('large');
  await expect(biome).toHaveValue('desert');
  await expect(detail).toHaveValue('1.20.0');
  await expect(biome.locator('option[value="forest"]')).toBeDisabled();
  await expect(detail.locator('option[value="1.21.0"]')).toBeDisabled();
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(status).toHaveAttribute('data-generator-version', '1.60.0', { timeout: 300_000 });
  await expect(status).toHaveAttribute('data-rules-version', '1.37.0');
  await expect(status).toHaveAttribute('data-battlefield-size', 'large');
  await expect(status).toHaveAttribute('data-world-width', '512');
  await expect(status).toHaveAttribute('data-voxel-size', '0.5');
  await expect(page.locator('#mission-mode')).toContainText('Large experimental');
  await expect(page).toHaveURL(/generator=1\.60\.0/);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  await expect(battlefield).toHaveValue('large');
  await expect(biome).toHaveValue('desert');
  await expect(detail).toHaveValue('1.20.0');
  await expect(status).toHaveAttribute('data-generator-version', '1.60.0');
  await expect(status).toHaveAttribute('data-world-width', '512');
});

test('deploys Arctic Tundra in both terrain densities and restores the versioned sortie', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.goto('/?seed=42&difficulty=standard&generator=1.20.0&rules=1.11.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });

  const status = page.locator('#sortie-status');
  const biome = page.getByLabel('Biome');
  const battlefield = page.getByRole('combobox', { name: 'Battlefield', exact: true });
  const detail = page.getByLabel('Terrain detail');
  const deploy = page.getByRole('button', { name: 'Deploy', exact: true });
  await battlefield.selectOption('large');
  await expect(biome.locator('option[value="arctic"]')).toBeDisabled();

  await battlefield.selectOption('expanded');
  await biome.selectOption({ label: 'Arctic Tundra' });
  await expect(battlefield).toHaveValue('compact');
  await expect(battlefield.locator('option[value="expanded"]')).toBeDisabled();
  await expect(battlefield.locator('option[value="large"]')).toBeDisabled();
  await expect(status).toHaveAttribute('data-biome', 'desert');

  await deploy.click();
  await expect(status).toHaveAttribute('data-generator-version', '1.73.0', { timeout: 90_000 });
  await expect(status).toHaveAttribute('data-rules-version', '1.37.0');
  await expect(status).toHaveAttribute('data-biome', 'arctic');
  await expect(status).toHaveAttribute('data-world-width', '128');
  await expect(status).toHaveAttribute('data-voxel-size', '0.5');
  await expect(page.locator('#mission-mode')).toContainText('Arctic Tundra');
  await expect(page.locator('#mission-title')).toHaveText('Arctic tundra operation');

  await detail.selectOption('1.21.0');
  await deploy.click();
  await expect(status).toHaveAttribute('data-generator-version', '1.74.0', { timeout: 90_000 });
  await expect(status).toHaveAttribute('data-voxel-size', '0.25');
  await expect(page).toHaveURL(/[?&]generator=1\.74\.0(?:&|$)/);

  await biome.selectOption('desert');
  await expect(battlefield.locator('option[value="expanded"]')).toBeEnabled();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(biome).toHaveValue('arctic');
  await expect(battlefield).toHaveValue('compact');
  await expect(detail).toHaveValue('1.21.0');

  await page.mouse.move(605, 500);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')))
    .toBeLessThan(28);
  await page.mouse.up({ button: 'right' });
  const terrainEdits = page.locator('#terrain-edits');
  await expect
    .poll(async () => Number(await terrainEdits.getAttribute('data-removed-voxels')), { timeout: 20_000 })
    .toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const saveState = page.locator('#save-state');
  await expect(saveState).toHaveAttribute('data-save-status', 'saved');
  const savedTick = (await saveState.getAttribute('data-saved-tick'))!;
  const removedVoxels = (await terrainEdits.getAttribute('data-removed-voxels'))!;
  expect(Number(savedTick)).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(saveState).toHaveAttribute('data-saved-tick', savedTick);
  await expect(terrainEdits).toHaveAttribute('data-removed-voxels', removedVoxels);
  expect(await exportSave(page)).toMatchObject({ generatorVersion: '1.74.0', rulesVersion: '1.37.0' });
  await expect(status).toHaveAttribute('data-biome', 'arctic');
  await expect(biome).toHaveValue('arctic');
  await expect(battlefield).toHaveValue('compact');
  await expect(battlefield.locator('option[value="expanded"]')).toBeDisabled();
  await expect(detail).toHaveValue('1.21.0');
});
