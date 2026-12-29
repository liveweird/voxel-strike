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
  await page.goto('/?seed=18&difficulty=relaxed&generator=1.72.0&rules=1.35.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const mode = page.locator('#missile-mode');
  const missileLock = page.locator('.missile-target-lock');
  const rockets = page.locator('#rockets');
  const airToAir = page.locator('#air-to-air-missiles');
  const airToGround = page.locator('#air-to-ground-missiles');
  const stocks = page.locator('#aircraft-stock');
  const structure = page.locator('.structure-objective-indicator');
  await expect(mode).toHaveText('A2G rockets');
  await expect(stocks).toHaveAttribute('data-selected-missile', 'rocket');
  await expect(page.locator('#cannon-ammo')).toHaveText('640');
  await expect(rockets).toHaveText('32');
  await expect(airToAir).toHaveText('8');
  await expect(airToGround).toHaveText('12');
  await expect(missileLock).toBeHidden();
  await expect(structure).toHaveAttribute('data-structure-kind', 'communications-post');
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  await page.mouse.move(640, 360);
  await page.mouse.down({ button: 'right' });
  try {
    await page.clock.fastForward(140);
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  await expect(rockets).toHaveText('31');
  await expect(airToAir).toHaveText('8');
  await expect(airToGround).toHaveText('12');
  await setGamepad(page, { buttons: [12] });
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2A');
  await expect(stocks).toHaveAttribute('data-selected-missile', 'guided-a2a');
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2A');
  await setGamepad(page, { buttons: [] });
  await page.keyboard.press('v');
  await page.clock.fastForward(140);
  await expect(mode).toHaveText('Guided A2G');
  await expect(stocks).toHaveAttribute('data-selected-missile', 'guided-a2g');

  const target = parsePosition(await structure.getAttribute('data-world-position'));
  const targetId = await structure.getAttribute('data-structure-id');
  const held = new Set<string>();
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
    await expect(airToGround).toHaveText('12');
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
    await expect(airToGround).toHaveText('11');
    await expect(airToAir).toHaveText('8');
    await expect(rockets).toHaveText('31');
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

test('lays out the split stocks in a compact cockpit and shows the shared stock under rules 1.34', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 760, height: 600 });
  await page.goto('/?seed=9&rules=1.35.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  const stocks = page.locator('#aircraft-stock');
  await expect(stocks.locator('#rockets')).toHaveText('28');
  await expect(stocks.locator('#air-to-air-missiles')).toHaveText('7');
  await expect(stocks.locator('#air-to-ground-missiles')).toHaveText('10');
  const rows = await stocks.locator('[data-missile-stock]').evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom, width } = element.getBoundingClientRect();
      return { left, right, top, bottom, width };
    }),
  );
  expect(
    rows.every(
      ({ left, right, top, bottom, width }) =>
        left >= 0 && right <= 760 && top >= 0 && bottom <= 600 && top === rows[0]!.top && width > 0,
    ),
    JSON.stringify(rows),
  ).toBe(true);

  await page.goto('/?seed=8&rules=1.34.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#missile-mode')).toBeVisible();
  await expect(page.locator('#rocket-label')).toHaveText('Missiles');
  await expect(page.locator('#rocket-stock')).toBeVisible();
  await expect(page.locator('#air-to-air-stock')).toBeHidden();
  await expect(page.locator('#air-to-ground-stock')).toBeHidden();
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
