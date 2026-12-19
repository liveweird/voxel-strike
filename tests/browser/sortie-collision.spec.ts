import { expect, test } from '@playwright/test';

import { createWarehouseImpactApproach } from '../../apps/game/src/game/sortie-collision.test-helper';
import { parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('warehouse contact rebounds, damages armor and flashes the damage indicator', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  // Prepare the same ordinary command history pinned by the integration regression.
  const { runtime, wall } = createWarehouseImpactApproach('1.6.0');
  const before = runtime.snapshot.combat;
  expect(before.resources.armor).toBe(52);
  const save = runtime.getSave('2026-12-19T23:00:00.000Z');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.clock.install();
  await page.goto('/?seed=43&difficulty=relaxed');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await pauseFlightClock(page);
  await page.locator('#save-file').setInputFiles({
    name: 'warehouse-approach.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(save)),
  });
  // Replay restoration yields between batches using ordinary browser timers.
  for (let frame = 0; frame < 60; frame += 1) {
    await page.clock.fastForward(1);
    if (!(await page.locator('#loading').isVisible())) break;
  }
  await expect(page.locator('#loading')).toBeHidden();
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '52');
  const held = new Set<string>();
  const position = async () =>
    parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  expect((await position()).z).toBeCloseTo(before.flight.position.z, 1);
  try {
    await updateKeys(page, held, ['s', 'd']);
    let previous = await position();
    let rebounded = false;
    for (let frame = 0; frame < 90; frame += 1) {
      await page.clock.fastForward(17);
      const current = await position();
      expect(current.z).toBeGreaterThanOrEqual(wall.maxZ + 2.59);
      if (
        current.z > previous.z &&
        Number(await page.locator('#armor').getAttribute('data-resource-armor')) === 47
      ) {
        rebounded = true;
        break;
      }
      previous = current;
    }
    expect(rebounded).toBe(true);
    await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '47');
    expect(
      Number(await page.locator('#damage-feedback').evaluate((element) => getComputedStyle(element).opacity)),
    ).toBeGreaterThan(0);
    await page.screenshot({ path: testInfo.outputPath('warehouse-impact.png') });
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  expect(errors).toEqual([]);
});
