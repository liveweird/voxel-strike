import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';
import { installMockGamepad, setGamepad } from './gamepad-fixture';

test('cycles missile modes, breaks a pointer lock and launches guided ordnance after reacquiring', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await installMockGamepad(page);
  await page.clock.install();
  await page.goto('/?seed=18&difficulty=relaxed&generator=1.72.0&rules=1.34.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const mode = page.locator('#missile-mode');
  const missileLock = page.locator('.missile-target-lock');
  const ammo = page.locator('#rockets');
  const structure = page.locator('.structure-objective-indicator');
  await expect(mode).toHaveText('A2G rockets');
  await expect(missileLock).toBeHidden();
  await expect(structure).toHaveAttribute('data-structure-kind', 'communications-post');
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  await setGamepad(page, { buttons: [12] });
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2A');
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2A');
  await setGamepad(page, { buttons: [] });
  await page.keyboard.press('v');
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2G');

  const target = parsePosition(await structure.getAttribute('data-world-position'));
  const targetId = await structure.getAttribute('data-structure-id');
  const held = new Set<string>();
  const stock = await ammo.getAttribute('data-resource-rockets');
  expect(Number(stock)).toBeGreaterThan(0);
  try {
    for (let frame = 0; frame < 180; frame += 1) {
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      if (Math.hypot(position.x - target.x, position.z - target.z) < 21) break;
      await updateKeys(page, held, movementKeys(position, target));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 10; frame += 1) await page.clock.fastForward(100);
    if (!targetId) throw new Error('The sortie did not supply a named target.');
    await trackTarget(page, structure);
    await page.mouse.down({ button: 'right' });
    try {
      await page.clock.fastForward(100);
    } finally {
      await page.mouse.up({ button: 'right' });
    }
    await expect(missileLock).toHaveAttribute('data-target-id', targetId);
    await expect(missileLock).toHaveAttribute('data-lock-state', 'acquiring');
    await expect(ammo).toHaveAttribute('data-resource-rockets', stock!);
    await expect(missileLock).toBeVisible();
    const initialWidth = await missileLock.evaluate((element) => element.getBoundingClientRect().width);
    await buildLock(page, structure, missileLock);
    await expect(missileLock).toHaveAttribute('data-lock-state', 'locked');
    await expect(page.locator('#missile-aim-state')).toHaveText('Locked');
    await expect(missileLock).toBeVisible();
    expect(await missileLock.evaluate((element) => element.getBoundingClientRect().width)).toBeLessThan(
      initialWidth,
    );
    await page.screenshot({ path: testInfo.outputPath('guided-lock.png') });

    const point = await trackTarget(page, structure);
    await page.mouse.move(point.x + 180, point.y + 80);
    await page.clock.fastForward(34);
    await expect(missileLock).toBeHidden();
    await trackTarget(page, structure);
    await page.clock.fastForward(34);
    await expect(missileLock).toHaveAttribute('data-lock-state', 'acquiring');
    await buildLock(page, structure, missileLock);
    await expect(missileLock).toHaveAttribute('data-lock-state', 'locked');
    await trackTarget(page, structure);
    await page.mouse.down({ button: 'right' });
    try {
      await page.clock.fastForward(34);
    } finally {
      await page.mouse.up({ button: 'right' });
    }
    await page.keyboard.press('p');
    await expect(ammo).toHaveAttribute('data-resource-rockets', String(Number(stock) - 1));
  } finally {
    await updateKeys(page, held, []);
  }

  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.clock.resume();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export performance JSON' }).click();
  const report = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    combat: { activeProjectiles: { kind: string; ownerId: string }[] };
  };
  expect(report.combat.activeProjectiles).toContainEqual(
    expect.objectContaining({ kind: 'air-to-ground-missile', ownerId: 'pilot-one' }),
  );
});

async function buildLock(page: Page, target: Locator, lock: Locator): Promise<void> {
  for (let frame = 0; frame < 15; frame += 1) {
    await trackTarget(page, target);
    await page.clock.fastForward(140);
    if (
      (await lock.getAttribute('data-lock-state')) === 'locked' &&
      (await page.locator('#missile-aim-state').textContent()) === 'Locked'
    ) {
      return;
    }
  }
}

async function trackTarget(page: Page, target: Locator): Promise<{ x: number; y: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error('The guided target is outside the visible battlefield.');
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  expect(await isCanvasPoint(page, point)).toBe(true);
  await page.mouse.move(point.x, point.y);
  return point;
}
