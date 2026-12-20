import { expect, test } from '@playwright/test';

for (const entry of [
  {
    path: '/?seed=42',
    status: '#sortie-status',
    statusAttribute: 'data-sortie-status',
    statusValue: 'active',
    weapon: true,
  },
  {
    path: '/flight.html',
    status: '#flight-status',
    statusAttribute: 'data-flight-status',
    statusValue: 'flying',
    weapon: false,
  },
] as const) {
  test(`opens ${entry.weapon ? 'sortie' : 'training'} controls from the keyboard and resumes flight`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.setViewportSize({ width: 760, height: 600 });
    await page.goto(entry.path);
    await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 45_000 });
    await expect(page.locator(entry.status)).toHaveAttribute(entry.statusAttribute, entry.statusValue, {
      timeout: 45_000,
    });

    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Paused' });
    const resume = page.getByRole('button', { name: 'Resume flight' });
    const controls = dialog.locator('details.pause-controls');
    await expect(resume).toBeFocused();
    await expect(controls).not.toHaveAttribute('open');

    await page.keyboard.press('Shift+Tab');
    await expect(controls.locator('summary')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(controls).toHaveAttribute('open', '');
    await expect(controls).toContainText('Keyboard & pointer');
    await expect(controls).toContainText('Standard gamepad');
    await expect(controls).toContainText('Menu / Start');
    await expect(controls).toContainText('Brake / hover');
    if (entry.weapon) {
      await expect(controls).toContainText('Cannon');
      await expect(controls).toContainText('Interact / rescue');
      await expect(controls).toContainText('Space + E');
      await expect(controls).toContainText('LB + west');
    } else {
      await expect(controls).not.toContainText('Cannon');
      await expect(controls).not.toContainText('Interact / rescue');
    }

    const movementDeadzone = page.getByRole('slider', { name: 'Movement deadzone' });
    const aimDeadzone = page.getByRole('slider', { name: 'Aim deadzone' });
    await expect(movementDeadzone).toHaveValue('18');
    await expect(aimDeadzone).toHaveValue('18');
    await page.keyboard.press('Tab');
    await expect(movementDeadzone).toBeFocused();
    await expect(movementDeadzone).toBeInViewport();
    await page.keyboard.press('ArrowRight');
    await expect(movementDeadzone).toHaveValue('19');
    await page.keyboard.press('Tab');
    await expect(aimDeadzone).toBeFocused();
    await expect(aimDeadzone).toBeInViewport();
    await page.keyboard.press('ArrowRight');
    await expect(aimDeadzone).toHaveValue('19');
    await page.screenshot({ path: testInfo.outputPath('pause-controls-expanded.png') });

    await page.keyboard.press('Tab');
    await expect(resume).toBeFocused();
    await expect(resume).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#game')).toBeFocused();
    expect(errors, errors.join('\n')).toEqual([]);
  });
}
