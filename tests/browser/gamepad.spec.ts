import { expect, test } from '@playwright/test';

import { installMockGamepad, setGamepad, type MockGamepadPatch } from './gamepad-fixture';

function parsePosition(value: string | null): number[] {
  if (!value) throw new Error('Flight position is unavailable.');
  return value.split(',').map(Number);
}

test('standard gamepad pauses safely and resumes flight without firing held weapons', async ({ page }) => {
  test.setTimeout(90_000);
  await installMockGamepad(page);

  await page.goto('/?seed=2468');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '480');
  await page.mouse.move(605, 500);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  const pauseButtonBounds = await page.locator('#pause-button').boundingBox();
  if (!pauseButtonBounds) throw new Error('Pause button bounds are unavailable.');
  await page.mouse.move(
    pauseButtonBounds.x + pauseButtonBounds.width / 2,
    pauseButtonBounds.y + pauseButtonBounds.height / 2,
  );
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await page.mouse.move(610, 505);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  await setGamepad(page, { axes: [0, 0, 1, 0] });
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  await setGamepad(page, { axes: [0, 0, 0, 0] });
  await expect(page.locator('#aim-reticle')).toBeVisible();

  await page.locator('#game').evaluate((canvas) => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad({ buttons: [9] });
    canvas.dispatchEvent(new Event('blur'));
  });
  await page.waitForTimeout(250);
  await expect(page.locator('#pause-dialog')).toBeHidden();

  await setGamepad(page, { buttons: [], focused: false });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [9] });
  await page.waitForTimeout(200);
  await setGamepad(page, { focused: true });
  await page.waitForTimeout(200);
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad({ buttons: [9] });
    window.dispatchEvent(new Event('gamepaddisconnected'));
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  await page.waitForTimeout(250);
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0, 9] });
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '480');

  await setGamepad(page, { buttons: [0] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0, 9] });
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await page.waitForTimeout(350);
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '480');

  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0] });
  await expect
    .poll(() => page.locator('#cannon-ammo').getAttribute('data-resource-cannon').then(Number), {
      timeout: 10_000,
    })
    .toBeLessThan(480);
  await setGamepad(page, { buttons: [] });

  const start = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  await setGamepad(page, { axes: [1, 0, 0, 0] });
  await expect
    .poll(async () => {
      const current = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      return Math.hypot(current[0]! - start[0]!, current[2]! - start[2]!);
    })
    .toBeGreaterThan(1);
  await setGamepad(page, { axes: [0, 0, 0, 0] });

  const ammoBeforeLoss = Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'));
  await setGamepad(page, { buttons: [0] });
  await expect
    .poll(() => page.locator('#cannon-ammo').getAttribute('data-resource-cannon').then(Number), {
      timeout: 10_000,
    })
    .toBeLessThan(ammoBeforeLoss);
  await setGamepad(page, { connected: false });
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#controller-status')).toHaveText('Controller disconnected. Flight paused.');
  const ammoAfterLoss = await page.locator('#cannon-ammo').getAttribute('data-resource-cannon');

  await setGamepad(page, { connected: true });
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', ammoAfterLoss!);

  await page.locator('#resume-button').click();
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await page.waitForTimeout(350);
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', ammoAfterLoss!);
  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0] });
  await expect
    .poll(() => page.locator('#cannon-ammo').getAttribute('data-resource-cannon').then(Number), {
      timeout: 10_000,
    })
    .toBeLessThan(Number(ammoAfterLoss));
  await setGamepad(page, { buttons: [] });
});

test('controller deadzones default independently and persist valid adjustments', async ({ page }) => {
  test.setTimeout(90_000);
  await installMockGamepad(page);
  await page.goto('/?seed=1357');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await setGamepad(page, { connected: false });
  await page.waitForTimeout(250);
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await setGamepad(page, { connected: true });

  const moveDeadzone = page.locator('#controller-move-deadzone');
  const aimDeadzone = page.locator('#controller-aim-deadzone');
  await expect(moveDeadzone).toHaveValue('18');
  await expect(aimDeadzone).toHaveValue('18');
  await moveDeadzone.evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = '40';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await aimDeadzone.evaluate((element) => {
    const input = element as HTMLInputElement;
    input.value = '27';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(page.locator('#controller-move-reading')).toContainText('40%');
  await expect(page.locator('#controller-aim-reading')).toContainText('27%');

  await page.reload();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await expect(moveDeadzone).toHaveValue('40');
  await expect(aimDeadzone).toHaveValue('27');

  await page.mouse.move(605, 500);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  const start = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  await setGamepad(page, { axes: [0.3, 0, 0.2, 0] });
  await expect(page.locator('#controller-move-reading')).toContainText('stick 30%');
  await expect(page.locator('#controller-aim-reading')).toContainText('stick 20%');
  await page.waitForTimeout(400);
  const after = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  expect(Math.hypot(after[0]! - start[0]!, after[2]! - start[2]!)).toBeLessThan(0.1);
  await expect(page.locator('#aim-reticle')).toBeVisible();

  await setGamepad(page, { axes: [0, 0, 0.5, 0] });
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await setGamepad(page, { axes: [0, 0, 0, 0] });
});
