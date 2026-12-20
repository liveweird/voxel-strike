import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('follows a moving scout, destroys it with ordinary controls and restores the wreck', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.2.0&rules=1.2.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.2.0');
  await expect(page.locator('#scout-key')).toBeVisible();
  const scout = page.locator('.target-indicator[data-threat-id="patrol-scout"]');
  await expect(scout).toHaveAttribute('data-threat-kind', 'scout');
  await expect(scout).toHaveAttribute('data-armor', '45');
  await pauseFlightClock(page);
  await page.locator('#performance-panel summary').click();
  await page.locator('#game').focus();
  const firstPosition = parsePosition(await scout.getAttribute('data-world-position'));
  for (let frame = 0; frame < 8; frame += 1) await page.clock.fastForward(140);
  const moved = parsePosition(await scout.getAttribute('data-world-position'));
  expect(Math.hypot(moved.x - firstPosition.x, moved.z - firstPosition.z)).toBeGreaterThan(0.1);

  const held = new Set<string>();
  let firing = false;
  let photographed = false;
  let hostileCueObserved = false;
  let cannonClearObserved = false;
  try {
    for (let frame = 0; frame < 230; frame += 1) {
      if (Number(await scout.getAttribute('data-armor')) === 0) break;
      expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await scout.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - position.x, target.z - position.z);
      const box = await scout.boundingBox();
      let desired: string[] = [];
      if (distance > 26 || (!box && distance > 12)) desired = movementKeys(position, target);
      else if (distance < 12) desired = movementKeys(target, position);
      const shouldFire = box !== null && distance < 45;
      if (shouldFire && box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        if (!photographed) {
          await page.screenshot({ path: testInfo.outputPath('patrol-scout.png') });
          photographed = true;
        }
      }
      await updateKeys(page, held, desired);
      if (shouldFire !== firing) {
        if (shouldFire) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        firing = shouldFire;
      }
      await page.clock.fastForward(140);
      if (
        !hostileCueObserved &&
        (await page.locator('#aim-reticle').getAttribute('data-aim-target')) === 'hostile'
      ) {
        hostileCueObserved = true;
        await page.screenshot({ path: testInfo.outputPath('patrol-hostile-cue.png') });
      }
      if (
        !cannonClearObserved &&
        (await page.locator('#aim-reticle').getAttribute('data-cannon-feedback')) === 'clear'
      ) {
        cannonClearObserved = true;
        await page.screenshot({ path: testInfo.outputPath('patrol-cannon-clear.png') });
      }
    }
  } finally {
    await updateKeys(page, held, []);
    if (firing) await page.mouse.up({ button: 'left' });
    await page.clock.resume();
  }
  expect(photographed).toBe(true);
  expect(hostileCueObserved).toBe(true);
  expect(cannonClearObserved).toBe(true);
  await expect(scout).toHaveAttribute('data-armor', '0');
  await expect(scout).toBeHidden();
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-aim-target', 'hostile');
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  const destroyedPosition = await scout.getAttribute('data-world-position');
  await page.screenshot({ path: testInfo.outputPath('patrol-wreck-smoke.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const wreckEffects = await readPausedEffects(page);
  expect(wreckEffects.activeWrecks).toBe(1);
  expect(wreckEffects.particleSystems).toBeGreaterThan(0);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await expect(scout).toHaveAttribute('data-armor', '0');
  await expect(scout).toHaveAttribute('data-world-position', destroyedPosition!);
  await expect(scout).toBeHidden();
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.2.0');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect((await readPausedEffects(page)).activeWrecks).toBe(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

async function readPausedEffects(page: Page): Promise<{ activeWrecks: number; particleSystems: number }> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const exported = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    presentation: { combatEffects: { activeWrecks: number; particleSystems: number } };
  };
  return exported.presentation.combatEffects;
}
