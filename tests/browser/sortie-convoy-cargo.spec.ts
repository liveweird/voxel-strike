import { expect, test } from '@playwright/test';
import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('intercepts a cargo carrier, restores its cache and recovers it with ordinary hover controls', async ({
  page,
}, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.clock.install();
  await page.goto('/?seed=5&difficulty=relaxed&generator=1.49.0&rules=1.16.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.49.0');
  const marker = page.locator('.target-indicator[data-threat-id="road-convoy-leader"]');
  await expect(marker).toHaveAttribute('data-cargo-status', 'carrying');
  await expect(marker).toHaveAttribute('data-marker-role', 'hostile');
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const held = new Set<string>();
  let firing = false;
  try {
    for (let frame = 0; frame < 250 && Number(await marker.getAttribute('data-armor')) > 0; frame += 1) {
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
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
      if (aim && point) await page.mouse.move(point.x, point.y);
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
  await expect(marker).toHaveAttribute('data-armor', '0');
  await expect(marker).toHaveAttribute('data-cargo-status', 'available');
  await expect(marker).toHaveAttribute('data-marker-role', 'cargo-status');
  const availablePosition = await marker.getAttribute('data-world-position');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(marker).toHaveAttribute('data-cargo-status', 'available');
  await expect(marker).toHaveAttribute('data-world-position', availablePosition!);
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const cannonBefore = Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'));
  try {
    for (
      let frame = 0;
      frame < 260 && (await marker.getAttribute('data-cargo-status')) === 'available';
      frame += 1
    ) {
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - position.x, target.z - position.z);
      const wanted = distance > 1 ? movementKeys(position, target) : [];
      if (distance < 14) wanted.push('Space', 'e');
      await updateKeys(page, held, wanted);
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  await expect(marker).toHaveAttribute('data-cargo-status', 'collected');
  expect(Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'))).toBeGreaterThan(
    cannonBefore,
  );
  await page.screenshot({ path: testInfo.outputPath('cargo-collected.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(marker).toHaveAttribute('data-cargo-status', 'collected');
  await expect(marker).toHaveAttribute('data-marker-role', 'cargo-status');
  expect(errors, errors.join('\n')).toEqual([]);
});
