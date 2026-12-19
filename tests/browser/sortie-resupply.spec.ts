import { expect, test } from '@playwright/test';

import { movementKeys, parsePosition, updateKeys } from './flight-driver';

// Generator 1.2 seed 2 has a forward supply at this position, pinned by the published patrol fixtures.
const FORWARD_SUPPLY = { x: 88.5, y: 7.25, z: 30.5 };

test('collects a resupply once through low hover and restores its consumed state', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.clock.install();
  await page.goto('/?seed=2&difficulty=relaxed&generator=1.2.0&rules=1.2.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  const ammo = page.locator('#cannon-ammo');
  const cannonRemaining = async () => Number(await ammo.getAttribute('data-resource-cannon'));
  await expect(ammo).toHaveAttribute('data-resource-cannon', '500');
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const held = new Set<string>();
  let clockPaused = true;
  try {
    // Spend ammunition from the spawn pad using ordinary pointer and cannon input.
    await page.mouse.move(640, 490);
    await page.mouse.down({ button: 'left' });
    for (let frame = 0; frame < 5; frame += 1) await page.clock.fastForward(140);
    await page.mouse.up({ button: 'left' });
    const beforeSupply = await cannonRemaining();
    expect(beforeSupply).toBeLessThan(500);
    const resuppliedAmmo = Math.min(700, beforeSupply + 160);

    for (let frame = 0; frame < 180; frame += 1) {
      if ((await cannonRemaining()) === resuppliedAmmo) break;
      expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const distance = Math.hypot(FORWARD_SUPPLY.x - position.x, FORWARD_SUPPLY.z - position.z);
      const hover = distance < 15;
      const desired = distance > 2.5 ? movementKeys(position, FORWARD_SUPPLY) : [];
      if (hover) desired.push('Space', 'e');
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
    }
    expect(await cannonRemaining()).toBe(resuppliedAmmo);
    await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '20');
    await expect(page.locator('#flight-mode')).toHaveText('Low hover');

    // Spend ammunition again while holding the same interaction. The used pad grants no second refill.
    await page.mouse.move(690, 480);
    await page.mouse.down({ button: 'left' });
    for (let frame = 0; frame < 5; frame += 1) await page.clock.fastForward(140);
    await page.mouse.up({ button: 'left' });
    const spentAgain = await cannonRemaining();
    expect(spentAgain).toBeLessThan(resuppliedAmmo);
    for (let frame = 0; frame < 12; frame += 1) await page.clock.fastForward(140);
    expect(await cannonRemaining()).toBe(spentAgain);
    await updateKeys(page, held, []);
    await page.clock.resume();
    clockPaused = false;
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
    await expect(ammo).toHaveAttribute('data-resource-cannon', String(spentAgain));
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    clockPaused = true;
    await updateKeys(page, held, ['Space', 'e']);
    for (let frame = 0; frame < 25; frame += 1) await page.clock.fastForward(140);
    await expect(page.locator('#flight-mode')).toHaveText('Low hover');
    expect(await cannonRemaining()).toBe(spentAgain);
  } finally {
    await page.mouse.up({ button: 'left' });
    await updateKeys(page, held, []);
    if (clockPaused) await page.clock.resume();
  }
  expect(errors, errors.join('\n')).toEqual([]);
});
