import { expect, test } from '@playwright/test';
import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  readThreatMarkers,
  updateKeys,
} from './flight-driver';

test('engages a Large roadside garrison and restores the operation with its authored response', async ({
  page,
}, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.57.0&rules=1.18.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-generator-version', '1.57.0');
  await expect(status).toHaveAttribute('data-world-width', '512');
  await expect(page.locator('#airfield-response-status')).toHaveAttribute('data-phase', 'ready');
  const checkpointActors = page.locator('.target-indicator[data-threat-id^="large-checkpoint-"]');
  expect(await checkpointActors.count()).toBeGreaterThanOrEqual(2);
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const spawn = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  const nearest = (await readThreatMarkers(page))
    .filter(({ id }) => id.startsWith('large-checkpoint-'))
    .sort(
      (left, right) =>
        Math.hypot(left.position.x - spawn.x, left.position.z - spawn.z) -
        Math.hypot(right.position.x - spawn.x, right.position.z - spawn.z),
    )[0]!;
  const marker = page.locator(`.target-indicator[data-threat-id="${nearest.id}"]`);
  const held = new Set<string>();
  let firing = false;
  let photographed = false;
  try {
    for (let frame = 0; frame < 500 && (await marker.getAttribute('data-armor')) !== '0'; frame += 1) {
      await expect(status).toHaveAttribute('data-sortie-status', 'active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - position.x, target.z - position.z);
      const box = (await marker.isVisible()) ? await marker.boundingBox() : null;
      const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
      const aim = point !== undefined && distance < 40 && (await isCanvasPoint(page, point));
      await updateKeys(
        page,
        held,
        distance > 25 || (!aim && distance > 14)
          ? movementKeys(position, target)
          : distance < 12
            ? movementKeys(target, position)
            : [],
      );
      if (aim && point) {
        await page.mouse.move(point.x, point.y);
        if (!photographed) {
          photographed = true;
          await page.screenshot({ path: testInfo.outputPath('large-checkpoint-engagement.png') });
        }
      }
      if (aim !== firing) {
        if (aim) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        firing = aim;
      }
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (firing) await page.mouse.up({ button: 'left' });
    await page.clock.resume();
  }
  expect(photographed).toBe(true);
  await expect(marker).toHaveAttribute('data-armor', '0');
  const wreck = await marker.getAttribute('data-world-position');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const phase = await page.locator('#airfield-response-status').getAttribute('data-phase');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  await expect(status).toHaveAttribute('data-generator-version', '1.57.0');
  await expect(marker).toHaveAttribute('data-armor', '0');
  await expect(marker).toHaveAttribute('data-world-position', wreck!);
  await expect(page.locator('#airfield-response-status')).toHaveAttribute('data-phase', phase!);
  expect(errors, errors.join('\n')).toEqual([]);
});
