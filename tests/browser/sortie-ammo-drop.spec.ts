import { expect, test, type Page } from '@playwright/test';

import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

async function observeUntil(page: Page, predicate: () => Promise<boolean>, attempts: number): Promise<void> {
  for (let frame = 0; frame < attempts && !(await predicate()); frame += 1) {
    await page.clock.fastForward(140);
  }
  expect(await predicate()).toBe(true);
}

test('collects a parachute ammo drop and a repeat delivery after reloading the sortie', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=standard&generator=1.65.0&rules=1.26.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const sortie = page.locator('#sortie-status');
  await expect(sortie).toHaveAttribute('data-generator-version', '1.65.0');
  const drop = page.locator('#ammo-drop-status');
  const cannon = page.locator('#cannon-ammo');
  const readAmmo = async () => Number(await cannon.getAttribute('data-resource-cannon'));
  const phase = async () => drop.getAttribute('data-ammo-drop-phase');
  const collected = async () => Number(await drop.getAttribute('data-ammo-drop-collected'));
  const held = new Set<string>();
  await expect(drop).toBeVisible();
  await expect(drop).toHaveAttribute('data-ammo-drop-remaining', '3');
  await expect(drop).toHaveAttribute('data-ammo-drop-phase', 'descending', { timeout: 30_000 });
  await page.screenshot({ path: testInfo.outputPath('ammo-parachute.png') });
  await pauseFlightClock(page);
  let clockPaused = true;

  const collect = async (targetCount: number) => {
    const target = parsePosition(await drop.getAttribute('data-ammo-drop-position'));
    await observeUntil(
      page,
      async () => {
        if ((await collected()) === targetCount) return true;
        expect(await sortie.getAttribute('data-sortie-status')).toBe('active');
        const from = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
        const distance = Math.hypot(target.x - from.x, target.z - from.z);
        const keys = distance > 2.5 ? movementKeys(from, target) : [];
        if (distance < 15) keys.push('Space', 'e');
        await updateKeys(page, held, keys);
        return false;
      },
      200,
    );
    await updateKeys(page, held, []);
  };

  try {
    await page.locator('#game').focus();
    const initialAmmo = await readAmmo();
    await observeUntil(page, async () => (await phase()) === 'ready', 160);
    await page.screenshot({ path: testInfo.outputPath('ammo-ready.png') });
    await collect(1);
    const firstRefill = await readAmmo();
    expect(firstRefill).toBeGreaterThan(initialAmmo);
    await expect(drop).toHaveAttribute('data-ammo-drop-phase', 'waiting');
    await expect(drop).toHaveAttribute('data-ammo-drop-remaining', '2');
    await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', '7');

    const aimPoint = { x: 780, y: 240 };
    expect(await isCanvasPoint(page, aimPoint)).toBe(true);
    await page.mouse.move(aimPoint.x, aimPoint.y);
    await page.mouse.down({ button: 'left' });
    await observeUntil(page, async () => (await readAmmo()) < firstRefill, 30);
    await page.mouse.up({ button: 'left' });
    const spentAmmo = await readAmmo();
    expect(spentAmmo).toBeLessThan(firstRefill);

    await page.clock.resume();
    clockPaused = false;
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(drop).toHaveAttribute('data-ammo-drop-collected', '1');
    await expect(drop).toHaveAttribute('data-ammo-drop-phase', 'waiting');
    expect(await readAmmo()).toBe(spentAmmo);

    await pauseFlightClock(page);
    clockPaused = true;
    await page.locator('#game').focus();
    await observeUntil(page, async () => (await phase()) === 'descending', 420);
    await observeUntil(page, async () => (await phase()) === 'ready', 160);
    await collect(2);
    expect(await readAmmo()).toBeGreaterThan(spentAmmo);
    await expect(drop).toHaveAttribute('data-ammo-drop-remaining', '1');
  } finally {
    await page.mouse.up({ button: 'left' });
    await updateKeys(page, held, []);
    if (clockPaused) await page.clock.resume();
  }
  expect(errors, errors.join('\n')).toEqual([]);
});
