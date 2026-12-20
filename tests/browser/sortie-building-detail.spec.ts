import { expect, test } from '@playwright/test';
import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

// The original ridge-outpost layout puts this service shelter close to spawn.
// A historical fine-generator override produces the same building viewpoint for visual comparison.
const SHELTER_VIEW = { x: 115.5, y: 16, z: 70.5 };

test('approaches the detailed service shelter using ordinary flight controls', async ({ page }, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const generator = process.env.VOXEL_STRIKE_DETAIL_GENERATOR === '1.4.0' ? '1.4.0' : '1.12.0';
  const ao = process.env.VOXEL_STRIKE_AO === '0' ? '0' : '1';
  await page.clock.install();
  await page.goto(`/?seed=43&generator=${generator}&difficulty=relaxed&ao=${ao}`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  await pauseFlightClock(page);
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < 110; frame += 1) {
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const distance = Math.hypot(position.x - SHELTER_VIEW.x, position.z - SHELTER_VIEW.z);
      if (distance < 1.8) break;
      const desired = movementKeys(position, SHELTER_VIEW);
      if (distance < 12) desired.push('Space');
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 18; frame += 1) await page.clock.fastForward(140);
    const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
    expect(Math.hypot(position.x - SHELTER_VIEW.x, position.z - SHELTER_VIEW.z)).toBeLessThan(4);
    expect(await page.locator('#flight-mode').textContent()).toBe('Low hover');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    await page.screenshot({ path: testInfo.outputPath('shelter-low-hover.png') });
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  expect(errors).toEqual([]);
});
