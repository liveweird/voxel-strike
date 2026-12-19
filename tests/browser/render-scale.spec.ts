import { expect, test, type Page } from '@playwright/test';

const PREFERENCE_KEY = 'voxel-strike-render-scale-v1';

test.use({ deviceScaleFactor: 2 });

async function pauseTraining(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
}

async function renderedWidthRatio(page: Page): Promise<number> {
  return page.locator('#game').evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
}

test('persists render scale while pointer aim and terrain targeting stay in CSS coordinates', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/flight.html');
  await page.evaluate((key) => localStorage.removeItem(key), PREFERENCE_KEY);
  await page.reload();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-flight-status', 'flying');
  expect(await renderedWidthRatio(page)).toBeCloseTo(1, 1);
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);

  const initialAim = await page.locator('#heading').getAttribute('data-flight-aim');
  await page.mouse.move(700, 420);
  await expect.poll(() => page.locator('#heading').getAttribute('data-flight-aim')).not.toBe(initialAim);
  const fullResolutionAim = Number(await page.locator('#heading').getAttribute('data-flight-aim'));

  await pauseTraining(page);
  const scaleSelect = page.getByLabel('Render resolution');
  await scaleSelect.focus();
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await scaleSelect.press('Home');
  await expect(scaleSelect).toHaveValue('100');
  await scaleSelect.press('ArrowDown');
  await expect(scaleSelect).toHaveValue('75');
  await scaleSelect.press('ArrowDown');
  await expect(scaleSelect).toHaveValue('50');
  await expect.poll(() => renderedWidthRatio(page)).toBeCloseTo(0.5, 1);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.mouse.move(700, 420);
  await expect
    .poll(async () => Number(await page.locator('#heading').getAttribute('data-flight-aim')))
    .toBeCloseTo(fullResolutionAim, 2);

  await page.reload();
  await expect(page.locator('#flight-status')).toHaveAttribute('data-flight-status', 'flying');
  expect(await renderedWidthRatio(page)).toBeCloseTo(0.5, 1);
  await pauseTraining(page);
  await expect(page.getByLabel('Render resolution')).toHaveValue('50');

  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  expect(await renderedWidthRatio(page)).toBeCloseTo(0.5, 1);
  const removedBefore = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  await page.mouse.move(605, 500);
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')), {
      timeout: 15_000,
    })
    .toBeLessThan(16);
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(removedBefore);

  await page.goto('/benchmark.html');
  await expect(page.locator('#status')).toHaveText('Ready', {
    timeout: 30_000,
  });
  expect(await renderedWidthRatio(page)).toBeCloseTo(1, 1);
  await expect(page.getByLabel('Render resolution')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});
