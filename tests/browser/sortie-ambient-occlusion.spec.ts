import { expect, test } from '@playwright/test';

test('enables ambient shading, releases it while disabled and shares the preference with training', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.goto('/?seed=42&generator=1.6.0&difficulty=relaxed&ao=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const canvas = page.locator('#game');
  const toggle = page.getByLabel('Ambient occlusion');
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'on');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'off');
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('ambient-off.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await toggle.check();
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'on');
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('ambient-on.png') });
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'on');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await toggle.uncheck();
  await page.goto('/flight.html');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'off');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(canvas).toHaveAttribute('data-ambient-occlusion', 'on');
  expect(errors).toEqual([]);
});
