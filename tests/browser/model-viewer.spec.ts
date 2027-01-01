import { expect, test } from '@playwright/test';
import { pauseFlightClock } from './flight-driver';

test('opens the viewer while the sortie is preparing and inspects a model', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  let allowWasm = () => {};
  const waitForNavigation = new Promise<void>((resolve) => {
    allowWasm = resolve;
  });
  await page.route('**/*.wasm', async (route) => {
    await waitForNavigation;
    await route.abort().catch(() => undefined);
  });
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#loading')).toBeVisible();
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Model Viewer' })
      .click();
    await expect(page).toHaveURL(/\/models\.html$/);
  } finally {
    allowWasm();
  }

  await expect(page.getByRole('heading', { name: 'AH-64D Longbow', exact: true })).toBeVisible();
  const canvas = page.locator('#viewer-canvas');
  const zoom = page.getByRole('slider', { name: 'Zoom' });
  const hitVolumes = page.getByRole('checkbox', { name: 'Hit volumes', exact: true });
  await expect(zoom).toBeEnabled({ timeout: 45_000 });
  await expect(hitVolumes).not.toBeChecked();
  await expect(zoom).toHaveValue('100');
  await canvas.press('Equal');
  await expect(zoom).toHaveValue('115');
  await canvas.hover();
  await page.mouse.wheel(0, -180);
  await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(115);

  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect(zoom).toHaveValue('100');
  const reset = await canvas.screenshot();
  const muzzles = page.getByRole('checkbox', { name: 'Muzzles', exact: true });
  await expect(muzzles).not.toBeChecked();
  await muzzles.press('Space');
  await expect.poll(async () => (await canvas.screenshot()).equals(reset)).toBe(false);
  await expect(hitVolumes).not.toBeChecked();
  await muzzles.uncheck();
  await expect.poll(async () => (await canvas.screenshot()).equals(reset)).toBe(true);
  const bounds = (await canvas.boundingBox())!;
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 80, centerY + 25, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await canvas.screenshot()).equals(reset)).toBe(false);

  await page.getByRole('button', { name: 'Front', exact: true }).click();
  const front = await canvas.screenshot();
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(front)).toBe(false);

  const withoutHitVolumes = await canvas.screenshot();
  await hitVolumes.press('Space');
  await expect(hitVolumes).toBeChecked();
  await expect.poll(async () => (await canvas.screenshot()).equals(withoutHitVolumes)).toBe(false);

  const original = await canvas.screenshot();
  await page.getByRole('radio', { name: 'Arctic' }).check();
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(false);
  await page.getByRole('radio', { name: 'Original' }).check();
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(true);

  await page.getByRole('button', { name: 'Front', exact: true }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(false);
  await page.getByRole('button', { name: 'Top', exact: true }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(true);
  await expect(hitVolumes).toBeChecked();
  await hitVolumes.uncheck();
  await expect.poll(async () => (await canvas.screenshot()).equals(withoutHitVolumes)).toBe(true);

  await expect(page.getByRole('link', { name: 'Back to sorties' })).toHaveAttribute('href', '/');
  expect(errors).toEqual([]);
});

test('previews the Apache weapons in independent firing sequences', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/models.html');

  const fire = page.getByRole('button', { name: 'Fire once', exact: true });
  const weapon = page.getByRole('combobox', { name: 'Weapon', exact: true });
  const shot = page.locator('#viewer-shot');
  await expect(fire).toBeEnabled({ timeout: 45_000 });
  await expect(weapon.getByRole('option')).toHaveText(['Cannon', 'Rockets', 'Missiles']);
  await expect(weapon.getByRole('option', { name: 'Cannon', selected: true })).toHaveCount(1);

  const canvas = page.locator('#viewer-canvas');
  const muzzles = page.getByRole('checkbox', { name: 'Muzzles', exact: true });
  const hitVolumes = page.getByRole('checkbox', { name: 'Hit volumes', exact: true });
  await weapon.selectOption({ label: 'Rockets' });
  const before = await canvas.screenshot();
  await fire.click();
  await expect(shot).toHaveText('Tube 1 / 16');
  await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
  await expect(muzzles).not.toBeChecked();
  await expect(hitVolumes).not.toBeChecked();

  await weapon.selectOption({ label: 'Missiles' });
  await fire.click();
  await expect(shot).toHaveText('Rail 1 / 8');
  await muzzles.check();
  await hitVolumes.check();
  await page.getByRole('button', { name: 'Side', exact: true }).click();
  await expect(shot).toHaveText('Rail 1 / 8');

  await weapon.selectOption({ label: 'Rockets' });
  await fire.click();
  await expect(shot).toHaveText('Tube 2 / 16');
  await expect(muzzles).toBeChecked();
  await expect(hitVolumes).toBeChecked();

  await weapon.selectOption({ label: 'Missiles' });
  await fire.click();
  await expect(shot).toHaveText('Rail 2 / 8');
  await page.getByRole('button', { name: 'Reset view' }).click();
  await expect(shot).toHaveText('8 rails');
  await fire.click();
  await expect(shot).toHaveText('Rail 1 / 8');
});

test('loads roster assets on demand and retries a failed model on a narrow screen', async ({ page }) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.setViewportSize({ width: 375, height: 812 });
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.endsWith('.glb')) requests.push(path);
  });
  let failShilka = true;
  await page.route('**/zsu-23-4-*.glb', async (route) => {
    if (failShilka) {
      failShilka = false;
      await route.fulfill({ contentType: 'model/gltf-binary', body: 'Invalid GLB' });
    } else {
      await route.continue();
    }
  });

  await page.goto('/models.html');
  await expect(page.getByRole('slider', { name: 'Zoom' })).toBeEnabled({ timeout: 45_000 });
  const fire = page.getByRole('button', { name: 'Fire once', exact: true });
  await expect(fire).toBeEnabled();
  expect(requests).toEqual([expect.stringMatching(/\/assets\/apache-[^/]+\.glb$/)]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  const hitVolumes = page.getByRole('checkbox', { name: 'Hit volumes', exact: true });
  const muzzles = page.getByRole('checkbox', { name: 'Muzzles', exact: true });
  await muzzles.check();
  await hitVolumes.check();
  const roster = page.getByRole('combobox', { name: 'Model roster', exact: true });
  await roster.selectOption('mortar-team');
  await expect(page.getByRole('slider', { name: 'Zoom' })).toBeEnabled();
  await expect(hitVolumes).toBeChecked();
  const canvas = page.locator('#viewer-canvas');
  const mortarOverlay = await canvas.screenshot();
  await hitVolumes.uncheck();
  await expect.poll(async () => (await canvas.screenshot()).equals(mortarOverlay)).toBe(false);
  await hitVolumes.check();
  await expect.poll(async () => (await canvas.screenshot()).equals(mortarOverlay)).toBe(true);
  await roster.selectOption('zsu-23-4');
  await expect(page.getByRole('alert')).toHaveText('Could not load ZSU-23-4 Shilka.');
  await expect(fire).toBeDisabled();
  await expect(hitVolumes).toBeChecked();
  await page.getByRole('radio', { name: 'Desert' }).check();
  await page.getByRole('button', { name: 'Retry model' }).click();
  await expect(page.getByRole('heading', { name: 'ZSU-23-4 Shilka', exact: true })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'Zoom' })).toBeEnabled({ timeout: 45_000 });
  await expect(page.getByRole('radio', { name: 'Desert' })).toBeChecked();
  await expect(muzzles).toBeChecked();
  await expect(hitVolumes).toBeChecked();
  const withHitVolumes = await canvas.screenshot();
  await muzzles.uncheck();
  await expect.poll(async () => (await canvas.screenshot()).equals(withHitVolumes)).toBe(false);
  await muzzles.check();
  await expect.poll(async () => (await canvas.screenshot()).equals(withHitVolumes)).toBe(true);
  await hitVolumes.uncheck();
  await expect.poll(async () => (await canvas.screenshot()).equals(withHitVolumes)).toBe(false);
  await hitVolumes.check();
  await expect.poll(async () => (await canvas.screenshot()).equals(withHitVolumes)).toBe(true);
  expect(requests.filter((request) => request.includes('/zsu-23-4-'))).toHaveLength(2);
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByRole('combobox', { name: 'Weapon', exact: true })).toBeHidden();
  const shot = page.locator('#viewer-shot');
  for (const barrel of [1, 2, 3, 4, 1]) {
    await fire.click();
    await expect(shot).toHaveText(`Barrel ${barrel} / 4`);
  }

  const autoFire = page.locator('#viewer-auto');
  await expect(autoFire).toHaveAccessibleName('Auto fire');
  await pauseFlightClock(page);
  await autoFire.press('Enter');
  await expect(fire).toBeDisabled();
  await expect(autoFire).toHaveAccessibleName('Stop');
  await expect(shot).toHaveText('Barrel 2 / 4');
  await page.clock.runFor(600);
  await expect(shot).toHaveText('Barrel 3 / 4');

  await autoFire.press('Enter');
  await expect(autoFire).toHaveAccessibleName('Auto fire');
  const stoppedShot = await shot.innerText();
  await page.clock.runFor(600);
  await expect(shot).toHaveText(stoppedShot);

  await autoFire.press('Enter');
  await page.clock.resume();
  await roster.selectOption('apache');
  await expect(fire).toBeEnabled({ timeout: 45_000 });
  await expect(autoFire).toHaveAccessibleName('Auto fire');
  await roster.selectOption('zsu-23-4');
  await fire.click({ timeout: 45_000 });
  await expect(shot).toHaveText('Barrel 1 / 4');
});

test.describe('mobile touch controls', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 812 } });

  test('pinches to zoom and refits at reset', async ({ page }) => {
    await page.goto('/models.html');
    const zoom = page.getByRole('slider', { name: 'Zoom' });
    await expect(zoom).toBeEnabled({ timeout: 25_000 });
    const bounds = (await page.locator('#viewer-canvas').boundingBox())!;
    const centerX = Math.round(bounds.x + bounds.width / 2);
    const centerY = Math.round(bounds.y + bounds.height / 2);
    const touchPoints = (radius: number) => [
      { x: centerX - radius, y: centerY, id: 1 },
      { x: centerX + radius, y: centerY, id: 2 },
    ];
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoints(18) });
    for (const radius of [25, 38, 55, 75]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touchPoints(radius) });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(100);
    await page.getByRole('button', { name: 'Reset view' }).tap();
    await expect(zoom).toHaveValue('100');
  });
});
