import { expect, test, type Page } from '@playwright/test';

const PREFERENCE_KEY = 'voxel-strike-camera-framing-v1';

test.use({ deviceScaleFactor: 2 });

async function pause(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
}

async function renderedWidthRatio(page: Page): Promise<number> {
  return page.locator('#game').evaluate((canvas: HTMLCanvasElement) => canvas.width / canvas.clientWidth);
}

async function viewHeight(page: Page): Promise<number> {
  return Number(await page.locator('#game').getAttribute('data-camera-view-height'));
}

async function fireTerrainRocket(page: Page, x: number, y: number): Promise<void> {
  const rocketsBefore = Number(await page.locator('#rockets').getAttribute('data-resource-rockets'));
  const removedBefore = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  await page.mouse.move(x, y);
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
  await page.mouse.down({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#rockets').getAttribute('data-resource-rockets')), {
      timeout: 15_000,
    })
    .toBeLessThan(rocketsBefore);
  await page.mouse.up({ button: 'right' });
  await expect
    .poll(async () => Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels')), {
      timeout: 20_000,
    })
    .toBeGreaterThan(removedBefore);
}

test('shares bounded camera framing across flight entries and preserves pointer combat', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/flight.html');
  await page.evaluate((key) => localStorage.removeItem(key), PREFERENCE_KEY);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 45_000 });
  await expect(page.locator('#flight-status')).toHaveAttribute('data-flight-status', 'flying');
  await expect(page.locator('#game')).toHaveAttribute('data-camera-framing', 'standard');
  expect(await viewHeight(page)).toBeCloseTo(38);
  await pause(page);
  const framing = page.getByLabel('Camera framing');
  await expect(framing).toHaveValue('standard');
  await framing.selectOption('close');
  await expect(page.locator('#game')).toHaveAttribute('data-camera-framing', 'close');
  expect(await viewHeight(page)).toBeCloseTo(30.4);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  const initialAim = await page.locator('#heading').getAttribute('data-flight-aim');
  await page.mouse.move(700, 420);
  await expect.poll(() => page.locator('#heading').getAttribute('data-flight-aim')).not.toBe(initialAim);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 45_000 });
  await pause(page);
  await expect(page.getByLabel('Camera framing')).toHaveValue('close');
  await page.getByLabel('Camera framing').selectOption('wide');
  expect(await viewHeight(page)).toBeCloseTo(47.5);

  await page.goto('/?seed=42');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#game')).toHaveAttribute('data-camera-framing', 'wide');
  expect(await viewHeight(page)).toBeCloseTo(55);
  await pause(page);
  await expect(page.getByLabel('Camera framing')).toHaveValue('wide');
  await page.getByLabel('Camera framing').selectOption('close');
  expect(await viewHeight(page)).toBeCloseTo(35.2);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.screenshot({ path: testInfo.outputPath('sortie-camera-close.png') });
  await fireTerrainRocket(page, 605, 500);

  await pause(page);
  await page.getByLabel('Camera framing').selectOption('wide');
  await page.getByLabel('Render resolution').selectOption('50');
  expect(await viewHeight(page)).toBeCloseTo(55);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await expect.poll(() => renderedWidthRatio(page)).toBeCloseTo(0.5, 1);
  await page.screenshot({ path: testInfo.outputPath('sortie-camera-wide.png') });
  await fireTerrainRocket(page, 650, 500);
  expect(await page.evaluate(() => window.devicePixelRatio)).toBe(2);

  await pause(page);
  await page.setViewportSize({ width: 760, height: 600 });
  const dialogContained = await page.getByRole('dialog', { name: 'Paused' }).evaluate((dialog) => {
    const bounds = dialog.getBoundingClientRect();
    const card = dialog.querySelector('.dialog-card');
    if (!(card instanceof HTMLElement)) throw new Error('Missing pause card');
    const cardBounds = card.getBoundingClientRect();
    return (
      bounds.left >= 0 &&
      bounds.top >= 0 &&
      bounds.right <= window.innerWidth &&
      bounds.bottom <= window.innerHeight &&
      cardBounds.left >= 0 &&
      cardBounds.top >= 0 &&
      cardBounds.right <= window.innerWidth &&
      cardBounds.bottom <= window.innerHeight &&
      card.scrollHeight <= card.clientHeight + 1 &&
      card.scrollWidth <= card.clientWidth + 1
    );
  });
  expect(dialogContained).toBe(true);
  expect(errors, errors.join('\n')).toEqual([]);
});
