import { expect, test } from '@playwright/test';
import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('engages a moving road convoy and restores a destroyed vehicle', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.clock.install();
  await page.goto('/?seed=0&difficulty=relaxed&generator=1.44.0&rules=1.14.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.44.0');
  await expect(page.locator('#scout-key')).toHaveText('Patrol/convoy');
  const members = page.locator('.target-indicator[data-threat-kind="convoy"]');
  expect(await members.count()).toBeGreaterThanOrEqual(2);
  const leader = page.locator('.target-indicator[data-threat-id="road-convoy-leader"]');
  await expect(leader).toHaveAttribute('data-threat-kind', 'convoy');
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const firstPosition = parsePosition(await leader.getAttribute('data-world-position'));
  for (let frame = 0; frame < 20; frame += 1) await page.clock.fastForward(140);
  const moved = parsePosition(await leader.getAttribute('data-world-position'));
  expect(Math.hypot(moved.x - firstPosition.x, moved.z - firstPosition.z)).toBeGreaterThan(1);

  const held = new Set<string>();
  let primary = false;
  let secondary = false;
  let photographed = false;
  try {
    for (let frame = 0; frame < 260; frame += 1) {
      const armor = Number(await leader.getAttribute('data-armor'));
      if (armor === 0) break;
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await leader.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - position.x, target.z - position.z);
      const box = (await leader.isVisible()) ? await leader.boundingBox() : null;
      const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
      const aim = point !== undefined && distance < 40 && (await isCanvasPoint(page, point));
      const keys =
        distance > 29 || (!aim && distance > 14)
          ? movementKeys(position, target)
          : distance < 15
            ? movementKeys(target, position)
            : [];
      await updateKeys(page, held, keys);
      if (aim && point) {
        await page.mouse.move(point.x, point.y);
        if (!photographed) {
          photographed = true;
          await page.screenshot({ path: testInfo.outputPath('road-convoy-engagement.png') });
        }
      }
      const rocket = aim && armor >= 50;
      if (rocket !== secondary) {
        if (rocket) await page.mouse.down({ button: 'right' });
        else await page.mouse.up({ button: 'right' });
        secondary = rocket;
      }
      if (aim !== primary) {
        if (aim) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        primary = aim;
      }
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (primary) await page.mouse.up({ button: 'left' });
    if (secondary) await page.mouse.up({ button: 'right' });
    await page.clock.resume();
  }
  expect(photographed).toBe(true);
  await expect(leader).toHaveAttribute('data-armor', '0');
  await expect(leader).toBeHidden();
  const wreckPosition = await leader.getAttribute('data-world-position');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(leader).toHaveAttribute('data-armor', '0');
  await expect(leader).toHaveAttribute('data-world-position', wreckPosition!);
  await expect(leader).toBeHidden();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.14.0');
  expect(errors, errors.join('\n')).toEqual([]);
});
