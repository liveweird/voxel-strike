import { expect, test } from '@playwright/test';

test('deploys a seed, fires both weapons, edits terrain, pauses and restarts', async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/?seed=42');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '42');
  await expect(page.locator('#objective-list li')).toHaveCount(3);
  const start = await page.locator('#position').getAttribute('data-flight-position');
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '16');
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '500');
  await page.screenshot({ path: testInfo.outputPath('sortie-start.png') });
  await page.mouse.move(640, 65);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'empty');
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  await page.screenshot({ path: testInfo.outputPath('sortie-aim-empty.png') });

  // Aim at visible terrain near the aircraft, using real pointer and mouse-button input.
  await page.mouse.move(640, 490);
  await page.mouse.down({ button: 'left' });
  await expect
    .poll(async () => Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon')), {
      timeout: 15_000,
    })
    .toBeLessThan(500);
  await page.mouse.up({ button: 'left' });
  const cannonAfterFirstShot = Number(
    await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'),
  );
  // Passive mission HUD information must not create a dead aiming area.
  const missionPanel = await page.locator('.mission-panel').boundingBox();
  if (!missionPanel) throw new Error('Mission panel is unavailable');
  await page.mouse.move(missionPanel.x + missionPanel.width / 2, missionPanel.y + missionPanel.height / 2);
  await page.mouse.down({ button: 'left' });
  await expect
    .poll(async () => Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon')), {
      timeout: 15_000,
    })
    .toBeLessThan(cannonAfterFirstShot);
  await page.mouse.up({ button: 'left' });
  const removedBeforeRocket = Number(
    await page.locator('#terrain-edits').getAttribute('data-removed-voxels'),
  );
  await page.mouse.move(605, 500);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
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
    .toBeGreaterThan(removedBeforeRocket);
  await page.screenshot({ path: testInfo.outputPath('sortie-destruction.png') });

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'empty');
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  const pausedFuel = await page.locator('#fuel').getAttribute('data-resource-fuel');
  await page.waitForTimeout(300);
  expect(await page.locator('#fuel').getAttribute('data-resource-fuel')).toBe(pausedFuel);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'empty');
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  await expect(page.locator('#position')).toHaveAttribute('data-flight-position', start!);
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '16');
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');

  await page.getByLabel('Sortie seed', { exact: true }).fill('99');
  await page.getByRole('button', { name: 'Deploy', exact: true }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', '99');
  await expect(page).toHaveURL(/seed=99/);
  await expect(page.locator('#objective-list li')).toHaveCount(3);
  await page.keyboard.down('Space');
  try {
    await expect(page.locator('#flight-mode')).toHaveText('Low hover');
    await expect
      .poll(async () => Number.parseFloat((await page.locator('#clearance').textContent()) ?? ''), {
        timeout: 20_000,
      })
      .toBeLessThan(4.5);
    await page.screenshot({ path: testInfo.outputPath('sortie-low-hover.png') });
  } finally {
    await page.keyboard.up('Space');
  }
  expect(errors, errors.join('\n')).toEqual([]);
});
