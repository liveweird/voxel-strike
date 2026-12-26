import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

interface CountermeasureReport {
  readonly combat: {
    readonly countermeasures: {
      readonly charges: number;
      readonly incoming: number;
      readonly readyAtTick: number;
      readonly decoy: {
        readonly position: { x: number; y: number; z: number };
        readonly deployedAtTick: number;
        readonly expiresAtTick: number;
        readonly divertedProjectileIds: readonly string[];
      } | null;
    };
  };
}

test('deploys a decoy with C during a missile warning and restores it from the ordinary save', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&rules=1.28.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const sortie = page.locator('#sortie-status');
  const status = page.locator('#countermeasure-status');
  const warning = page.locator('#missile-warning');
  const shortcutHint = page.locator('.controls-hint [data-countermeasure-hint]');
  await expect(sortie).toHaveAttribute('data-generator-version', '1.67.0');
  await expect(status).toBeVisible();
  await expect(shortcutHint).toBeVisible();
  await expect(status).toHaveAttribute('data-countermeasure-charges', '3');
  await expect(warning).toBeHidden();
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  await pauseFlightClock(page);
  await page.locator('#game').focus();

  const start = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  const launchers = await page
    .locator('.target-indicator:is([data-hostile-weapon="sam"], [data-hostile-weapon="manpad"])')
    .evaluateAll((markers) => markers.map((marker) => marker.getAttribute('data-world-position')));
  const launcher = launchers
    .map(parsePosition)
    .sort((left, right) => distance(left, start) - distance(right, start))[0];
  if (!launcher) throw new Error('Expected a guided launcher in the Expanded operation.');

  const held = new Set<string>();
  const incoming = async () => Number(await status.getAttribute('data-countermeasure-incoming'));
  try {
    for (let frame = 0; frame < 220 && (await incoming()) === 0; frame += 1) {
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      await updateKeys(page, held, distance(pilot, launcher) > 29 ? movementKeys(pilot, launcher) : []);
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
  }
  expect(await incoming()).toBeGreaterThan(0);
  await expect(warning).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('incoming-missile.png') });
  await page.keyboard.press('Control+c');
  await page.clock.fastForward(40);
  await expect(status).toHaveAttribute('data-countermeasure-charges', '3');
  await page.keyboard.press('c');
  await page.clock.fastForward(120);
  await expect(status).toHaveAttribute('data-countermeasure-charges', '2');
  await expect(status).toHaveAttribute('data-countermeasure-decoy-active', 'true');
  await page.screenshot({ path: testInfo.outputPath('countermeasure-in-flight.png') });

  const deployed = (await pauseAndCapture(page)).combat.countermeasures;
  expect(deployed.charges).toBe(2);
  expect(deployed.decoy?.divertedProjectileIds.length).toBeGreaterThan(0);
  await writeFile(testInfo.outputPath('countermeasure-deployed.json'), JSON.stringify(deployed, null, 2));
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');

  await page.clock.resume();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await pauseFlightClock(page);
  const restored = (await pauseAndCapture(page)).combat.countermeasures;
  expect(restored.charges).toBe(deployed.charges);
  expect(restored.readyAtTick).toBe(deployed.readyAtTick);
  expect(restored.decoy).toMatchObject({
    position: deployed.decoy?.position,
    deployedAtTick: deployed.decoy?.deployedAtTick,
    expiresAtTick: deployed.decoy?.expiresAtTick,
  });

  await page.clock.resume();
  await page.goto('/?seed=42&difficulty=relaxed&rules=1.26.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(sortie).toHaveAttribute('data-generator-version', '1.65.0');
  await expect(status).toBeHidden();
  await expect(shortcutHint).toBeHidden();
  expect(errors, errors.join('\n')).toEqual([]);
});

function distance(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

async function pauseAndCapture(page: Page): Promise<CountermeasureReport> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as CountermeasureReport;
}
