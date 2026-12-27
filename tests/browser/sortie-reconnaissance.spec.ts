import { expect, test, type Page } from '@playwright/test';

import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

const objectiveList = (page: Page) => page.locator('#objective-list');
const scanMarkers = (page: Page) => page.locator('.scan-objective-indicator');

async function deploy(page: Page, seed: number) {
  await page.goto(`/?seed=${seed}&difficulty=relaxed&rules=1.32.0`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.71.0');
}

test('briefs photo and area reconnaissance with matching map and cockpit markers', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });

  await deploy(page, 0);
  await expect(objectiveList(page)).toHaveAttribute('data-reconnaissance', 'true');
  await expect(objectiveList(page)).toHaveAttribute('data-scan-count', '1');
  await expect(objectiveList(page).getByText('Photograph base radar', { exact: true })).toBeVisible();
  await expect(scanMarkers(page)).toHaveCount(1);

  await deploy(page, 32);
  await expect(objectiveList(page)).toHaveAttribute('data-scan-count', '3');
  for (const label of ['Observe base radar', 'Observe base command post', 'Observe airfield hangar']) {
    await expect(objectiveList(page).getByText(label, { exact: true })).toBeVisible();
  }
  await expect(scanMarkers(page)).toHaveCount(3);
});

test('restores partial photo acquisition and completes it through ordinary aim controls', async ({
  page,
}) => {
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await deploy(page, 0);
  await pauseFlightClock(page);

  const marker = scanMarkers(page).first();
  const objectiveId = await marker.getAttribute('data-scan-objective-id');
  expect(objectiveId).toBeTruthy();
  const target = parsePosition(await marker.getAttribute('data-world-position'));
  const row = objectiveList(page).locator(`li[data-objective-id="${objectiveId}"]`);
  const aircraftPosition = async () =>
    parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  const held = new Set<string>();

  await page.locator('#game').focus();
  try {
    for (let frame = 0; frame < 240; frame += 1) {
      const current = await aircraftPosition();
      if (Math.hypot(current.x - target.x, current.z - target.z) < 24) break;
      await updateKeys(page, held, movementKeys(current, target));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    await page.clock.fastForward(1_200);
    await expect(marker).toHaveAttribute('data-visible-marker', 'true');
    for (let frame = 0; frame < 60; frame += 1) {
      const box = await marker.boundingBox();
      if (!box) throw new Error('Photo reconnaissance marker is outside the visible battlefield.');
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(await isCanvasPoint(page, point)).toBe(true);
      await page.mouse.move(point.x, point.y);
      await page.clock.fastForward(100);
      if ((await row.getAttribute('data-scan-state')) === 'ready') break;
    }
    await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'scan');
    await expect(row).toHaveAttribute('data-scan-state', 'ready');

    await page.keyboard.down('e');
    held.add('e');
    await page.clock.fastForward(500);
    await expect(row).toHaveAttribute('data-scan-state', 'scanning');
    const partialTicks = Number(await row.getAttribute('data-scan-ticks'));
    const requiredTicks = Number(await row.getAttribute('data-scan-required-ticks'));
    expect(partialTicks).toBeGreaterThan(0);
    expect(partialTicks).toBeLessThan(requiredTicks);

    await updateKeys(page, held, []);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.clock.resume();
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(row).toHaveAttribute('data-scan-ticks', String(partialTicks));
    await expect(row.locator('.objective-progress')).toContainText(
      `${Math.floor((100 * partialTicks) / requiredTicks)}%`,
    );

    await pauseFlightClock(page);
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 60; frame += 1) {
      const restoredBox = await marker.boundingBox();
      if (!restoredBox) throw new Error('Restored photo marker is outside the visible battlefield.');
      await page.mouse.move(restoredBox.x + restoredBox.width / 2, restoredBox.y + restoredBox.height / 2);
      await page.clock.fastForward(100);
      if ((await row.getAttribute('data-scan-state')) === 'ready') break;
    }
    await page.keyboard.down('e');
    held.add('e');
    for (let frame = 0; frame < 40; frame += 1) {
      const restoredBox = await marker.boundingBox();
      if (!restoredBox) throw new Error('Restored photo marker is outside the visible battlefield.');
      await page.mouse.move(restoredBox.x + restoredBox.width / 2, restoredBox.y + restoredBox.height / 2);
      await page.clock.fastForward(100);
      if ((await row.getAttribute('data-objective-status')) === 'complete') break;
    }
    await expect(row).toHaveAttribute('data-objective-status', 'complete');
    await expect(row.locator('.objective-progress')).toHaveText('Captured');
  } finally {
    await updateKeys(page, held, []);
  }
});
