import { expect, test } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('shows relay health and wave time, caps catch-up work, and restores a live wave', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=41&difficulty=relaxed&rules=1.33.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const status = page.locator('#sortie-status');
  const relay = page.locator('#objective-list [data-defense-target-id]');
  const raiders = page.locator('.target-indicator[data-defense-pursuer][data-armor]');
  await expect(status).toHaveAttribute('data-generator-version', '1.72.0');
  await expect(relay).toContainText('Protect Allied Relay Cedar');
  await expect(relay).toContainText('100/100 HP');
  await expect(page.locator('#map')).toHaveAttribute('data-defense-target-id', 'allied-relay-cedar');
  await expect(page.locator('#waypoint-name')).toHaveText('Protect Allied Relay Cedar');
  await pauseFlightClock(page);
  await page.locator('#game').focus();

  const held = new Set<string>();
  const target = parsePosition(await page.locator('#waypoint-name').getAttribute('data-waypoint-position'));
  try {
    for (
      let frame = 0;
      frame < 100 && (await relay.getAttribute('data-defense-phase')) === 'ready';
      frame++
    ) {
      const current = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      await updateKeys(page, held, movementKeys(current, target));
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
  }
  await expect(relay).toHaveAttribute('data-defense-phase', 'active');
  await expect(relay).toContainText('s left');
  await expect(relay).toContainText('Next in');
  await expect(raiders).toHaveCount(2);
  const tick = async () => Number(await status.getAttribute('data-tick'));
  // A single render after a long simulated frame may advance only eight ticks.
  await page.clock.fastForward(1_000);
  const before = await tick();
  await page.clock.fastForward(1_000);
  expect((await tick()) - before).toBe(8);

  const ticksRemaining = await relay.getAttribute('data-defense-ticks');
  const targetHealth = await relay.getAttribute('data-defense-health');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  // Capture the first restored HUD before the live clock can advance another frame.
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector<HTMLElement>('#loading')?.hidden) return;
      const restored = document.querySelector<HTMLElement>('[data-defense-target-id]');
      if (!restored) return;
      const { dataset } = restored;
      document.documentElement.dataset.restoredDefense = [
        dataset.defenseTicks,
        dataset.defenseHealth,
        dataset.defenseWavesArrived,
      ].join(',');
      observer.disconnect();
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });
  });
  await page.clock.resume();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('html')).toHaveAttribute(
    'data-restored-defense',
    `${ticksRemaining},${targetHealth},1`,
  );
  await expect(raiders).toHaveCount(2);

  await pauseFlightClock(page);
  for (let frame = 0; frame < 240 && (await relay.getAttribute('data-defense-phase')) === 'active'; frame++) {
    await page.clock.fastForward(180);
  }
  await expect(relay).toHaveAttribute('data-defense-phase', 'lost');
  await expect(relay).toContainText('0/100 HP');
  await expect(page.getByRole('dialog')).toContainText('Allied relay lost');
  expect(errors).toEqual([]);
});
