import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys, type Position } from './flight-driver';

async function flightPosition(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

interface InstallationReport {
  readonly terrain: {
    readonly installations: readonly {
      readonly kind: 'airfield' | 'base';
      readonly position: Position;
      readonly targetId: string;
      readonly structureIds: readonly string[];
    }[];
  };
}

async function exportInstallations(page: Page): Promise<InstallationReport> {
  await page.keyboard.press('p');
  const dialog = page.getByRole('dialog', { name: 'Paused' });
  await expect(dialog).toBeVisible();
  const pending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Export performance JSON' }).click();
  const report = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as InstallationReport;
  await dialog.getByRole('button', { name: 'Resume flight' }).click();
  return report;
}

test('deploys, approaches and restores the expanded military installations', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.32.0&rules=1.11.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });

  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-generator-version', '1.32.0');
  await expect(status).toHaveAttribute('data-battlefield-size', 'expanded');
  await expect(status).toHaveAttribute('data-world-width', '256');
  await pauseFlightClock(page);
  const report = await exportInstallations(page);
  await page.locator('#performance-panel > summary').click();
  const installations = report.terrain.installations;
  expect(installations.map(({ kind }) => kind)).toEqual(['airfield', 'base']);
  for (const installation of installations) expect(installation.structureIds.length).toBeGreaterThan(7);
  const spawn = await flightPosition(page);
  const destinationSite = [...installations].sort(
    (left, right) =>
      Math.hypot(left.position.x - spawn.x, left.position.z - spawn.z) -
      Math.hypot(right.position.x - spawn.x, right.position.z - spawn.z),
  )[0]!;
  const destination = parsePosition(
    await page
      .locator(`.target-indicator[data-threat-id="${destinationSite.targetId}"]`)
      .getAttribute('data-world-position'),
  );
  expect(destination.x).toBeGreaterThan(8);
  expect(destination.x).toBeLessThan(248);
  expect(destination.z).toBeGreaterThan(8);
  expect(destination.z).toBeLessThan(248);

  const held = new Set<string>();
  try {
    await page.locator('#game').focus();
    for (let frame = 0; frame < 150; frame += 1) {
      const current = await flightPosition(page);
      if (Math.hypot(current.x - destination.x, current.z - destination.z) < 14) break;
      await updateKeys(page, held, movementKeys(current, destination));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 14; frame += 1) await page.clock.fastForward(140);
    await updateKeys(page, held, []);
    const reached = await flightPosition(page);
    expect(Math.hypot(reached.x - destination.x, reached.z - destination.z)).toBeLessThan(22);
    await page.screenshot({ path: testInfo.outputPath('military-installation-approach.png') });

    await page.clock.resume();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
    await expect(status).toHaveAttribute('data-generator-version', '1.32.0');
    const restored = await flightPosition(page);
    expect(Math.hypot(restored.x - reached.x, restored.z - reached.z)).toBeLessThan(10);
    expect(errors, errors.join('\n')).toEqual([]);
  } finally {
    await updateKeys(page, held, []);
  }
});
