import { expect, test } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

for (const scenario of [
  {
    name: 'published relaxed',
    url: '/?seed=2&difficulty=relaxed&generator=1.2.0&rules=1.2.0',
    initialCannon: 500,
    cannonCapacity: 700,
    cannonSupply: 160,
    resuppliedRockets: 20,
    supply: { x: 88.5, y: 7.25, z: 30.5 },
  },
  {
    name: 'current standard',
    url: '/?seed=2&difficulty=standard&generator=1.20.0&rules=1.11.0',
    initialCannon: 120,
    cannonCapacity: 180,
    cannonSupply: 50,
    resuppliedRockets: 8,
    supply: { x: 94.5, y: 12.25, z: 92.5 },
  },
  {
    name: 'forest standard',
    url: '/?seed=2&difficulty=standard&generator=1.22.0&rules=1.11.0',
    initialCannon: 120,
    cannonCapacity: 180,
    cannonSupply: 50,
    resuppliedRockets: 8,
    supply: { x: 94.5, y: 12.25, z: 92.5 },
  },
] as const) {
  test(`collects the ${scenario.name} resupply once and restores its consumed state`, async ({ page }) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
    await page.clock.install();
    await page.goto(scenario.url);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
    const ammo = page.locator('#cannon-ammo');
    const cannonRemaining = async () => Number(await ammo.getAttribute('data-resource-cannon'));
    await expect(ammo).toHaveAttribute('data-resource-cannon', String(scenario.initialCannon));
    await pauseFlightClock(page);
    const held = new Set<string>();
    let clockPaused = true;
    try {
      // Spend ammunition from the spawn pad using ordinary pointer and cannon input.
      await page.mouse.move(640, 490);
      await page.mouse.down({ button: 'left' });
      for (let frame = 0; frame < 5; frame += 1) await page.clock.fastForward(140);
      await page.mouse.up({ button: 'left' });
      const beforeSupply = await cannonRemaining();
      expect(beforeSupply).toBeLessThan(scenario.initialCannon);
      const resuppliedAmmo = Math.min(scenario.cannonCapacity, beforeSupply + scenario.cannonSupply);

      for (let frame = 0; frame < 180; frame += 1) {
        if ((await cannonRemaining()) === resuppliedAmmo) break;
        expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
        const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
        const distance = Math.hypot(scenario.supply.x - position.x, scenario.supply.z - position.z);
        const hover = distance < 15;
        const desired = distance > 2.5 ? movementKeys(position, scenario.supply) : [];
        if (hover) desired.push('Space', 'e');
        await updateKeys(page, held, desired);
        await page.clock.fastForward(140);
      }
      expect(await cannonRemaining()).toBe(resuppliedAmmo);
      await expect(page.locator('#rockets')).toHaveAttribute(
        'data-resource-rockets',
        String(scenario.resuppliedRockets),
      );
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
      await pauseFlightClock(page);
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
}
