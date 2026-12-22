import { expect, test, type Page } from '@playwright/test';
import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

const FLIGHT_URL = '/?seed=42&difficulty=relaxed&generator=1.53.0&rules=1.17.0';

async function approachAndFire(page: Page, until: 'warning' | 'destroyed'): Promise<void> {
  const marker = page.locator('.target-indicator[data-threat-id="helicopter-patrol"]');
  const held = new Set<string>();
  let firing = false;
  try {
    for (
      let frame = 0;
      frame < 360 && (await marker.getAttribute('data-airfield-phase')) !== until;
      frame += 1
    ) {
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
  }
}

async function expectPanelsSeparate(page: Page) {
  const mission = await page.locator('.mission-panel').boundingBox();
  const map = await page.locator('.tactical-map').boundingBox();
  if (!mission || !map) throw new Error('Expected visible mission and tactical panels.');
  expect(mission.y + mission.height).toBeLessThanOrEqual(map.y + 1);
}

test('warns, launches and restores the one-shot airfield aircraft through ordinary flight', async ({
  page,
}, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto(FLIGHT_URL);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.53.0');
  const marker = page.locator('.target-indicator[data-threat-id="helicopter-patrol"]');
  const hud = page.locator('#airfield-response-status');
  await expect(hud).toHaveAttribute('data-phase', 'ready');
  await expect(marker).toHaveAttribute('data-airfield-phase', 'ready');
  const parked = parsePosition(await marker.getAttribute('data-world-position'));
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  await approachAndFire(page, 'warning');
  await expect(marker).toHaveAttribute('data-airfield-phase', 'warning');
  expect(Number(await marker.getAttribute('data-armor'))).toBeGreaterThan(0);
  expect(parsePosition(await marker.getAttribute('data-world-position'))).toEqual(parked);
  await page.clock.fastForward(100);
  await expect(hud).toHaveAttribute('data-phase', 'warning');
  await expect(hud).toContainText('Scramble in');
  await expectPanelsSeparate(page);
  await page.screenshot({ path: testInfo.outputPath('airfield-warning-1280.png') });
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.clock.fastForward(100);
  await expect(hud).toHaveAttribute('data-phase', 'warning');
  await expectPanelsSeparate(page);
  await page.screenshot({ path: testInfo.outputPath('airfield-warning-1024.png') });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(hud).toHaveAttribute('data-phase', 'warning');
  await expect(marker).toHaveAttribute('data-airfield-phase', 'warning');
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  let sawTakeoff = false;
  for (
    let frame = 0;
    frame < 160 && (await marker.getAttribute('data-airfield-phase')) !== 'active';
    frame += 1
  ) {
    await page.clock.fastForward(140);
    if ((await marker.getAttribute('data-airfield-phase')) === 'takeoff') sawTakeoff = true;
  }
  expect(sawTakeoff).toBe(true);
  await expect(marker).toHaveAttribute('data-airfield-phase', 'active');
  await expect(hud).toHaveAttribute('data-phase', 'active');
  expect(parsePosition(await marker.getAttribute('data-world-position')).y).toBeGreaterThan(parked.y);
  await page.screenshot({ path: testInfo.outputPath('airfield-airborne.png') });
  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(marker).toHaveAttribute('data-airfield-phase', 'active');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('preemptively disables the grounded scramble aircraft with ordinary cannon controls', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  await page.clock.install();
  await page.goto(FLIGHT_URL);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const marker = page.locator('.target-indicator[data-threat-id="helicopter-patrol"]');
  await expect(marker).toHaveAttribute('data-airfield-phase', 'ready');
  const parked = parsePosition(await marker.getAttribute('data-world-position'));
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  await approachAndFire(page, 'destroyed');
  await expect(marker).toHaveAttribute('data-airfield-phase', 'destroyed');
  await expect(marker).toHaveAttribute('data-armor', '0');
  expect(parsePosition(await marker.getAttribute('data-world-position'))).toEqual(parked);
  await page.clock.fastForward(100);
  await expect(page.locator('#airfield-response-status')).toHaveAttribute('data-phase', 'destroyed');
  await page.screenshot({ path: testInfo.outputPath('airfield-grounded-wreck.png') });
  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(marker).toHaveAttribute('data-airfield-phase', 'destroyed');
});
