import { expect, test } from '@playwright/test';

import { parsePosition } from './flight-driver';

test('pointer-activated sound, save and export actions return keyboard flight to the battlefield', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?seed=42&difficulty=relaxed');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });

  const canvas = page.locator('#game');
  const sound = page.locator('#sound-toggle');
  await sound.click();
  await expect(canvas).toBeFocused();
  const before = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  await page.keyboard.down('s');
  try {
    await expect
      .poll(async () => {
        const after = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
        return Math.hypot(after.x - before.x, after.z - before.z);
      })
      .toBeGreaterThan(1);
  } finally {
    await page.keyboard.up('s');
  }

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(canvas).toBeFocused();
  const download = page.waitForEvent('download', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await download;
  await expect(canvas).toBeFocused();

  // Keyboard activation keeps focus on its control so ordinary tab navigation is uninterrupted.
  await sound.focus();
  await page.keyboard.press('Enter');
  await expect(sound).toBeFocused();
  expect(errors).toEqual([]);
});
