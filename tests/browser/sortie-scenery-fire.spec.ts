import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

import { pauseFlightClock } from './flight-driver';

// One ordinary cannon command into a visible conifer from the seed-8 staging point.
const burningForestSave = {
  formatVersion: '2.0.0',
  difficulty: 'relaxed',
  generatorId: 'desert-sortie-generator',
  generatorVersion: '1.66.0',
  rulesVersion: '1.27.0',
  seed: 8,
  missionId: 'forest-sortie-v166-00000008',
  playerId: 'pilot-one',
  lastTick: 1,
  commandRuns: [
    {
      count: 1,
      input: {
        flight: {
          move: { x: 0, z: 0 },
          aim: { x: 0.9955424481599433, z: 0.09431454772041568 },
          hover: false,
          firePrimary: true,
          fireSecondary: false,
          interact: false,
        },
        aimPoint: { x: 74.25, y: 5.75, z: 54.75 },
      },
    },
  ],
  savedAt: '2026-12-26T17:00:00Z',
};

interface SceneryPerformance {
  readonly endTick: number;
  readonly combat: {
    readonly sceneryFires: readonly {
      id: string;
      kind: string;
      ignitedAtTick: number;
      expiresAtTick: number;
      position: { x: number; y: number; z: number };
    }[];
  };
  readonly presentation: {
    readonly combatEffects: { activeSceneryFires: number; particleSystems: number };
  };
}

test('restores a woodland fire with its original anchor and expires its visual effects', async ({
  page,
}, testInfo) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.setItem('voxel-strike-camera-framing-v1', 'wide'));
  await page.clock.install();
  await page.goto('/?seed=8&difficulty=relaxed&rules=1.27.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.66.0');
  await expect(page.getByLabel('Biome')).toHaveValue('forest');
  await pauseFlightClock(page);

  await page.locator('#save-file').setInputFiles({
    name: 'burning-forest.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(burningForestSave)),
  });
  await expect
    .poll(() => page.locator('#terrain-edits').getAttribute('data-removed-voxels'), { timeout: 90_000 })
    .not.toBe('0');
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  for (let frame = 0; frame < 30; frame += 1) await page.clock.fastForward(40);
  await page.screenshot({ path: testInfo.outputPath('woodland-fire.png') });

  const burning = await pauseAndCapture(page);
  await writeFile(testInfo.outputPath('woodland-fire.json'), JSON.stringify(burning, null, 2));
  expect(burning.combat.sceneryFires).toEqual([
    expect.objectContaining({
      id: 'forest-tree-01',
      kind: 'vegetation',
      ignitedAtTick: 1,
      expiresAtTick: 601,
    }),
  ]);
  expect(burning.presentation.combatEffects.activeSceneryFires).toBe(1);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');

  await page.clock.resume();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await pauseFlightClock(page);
  const reloaded = await pauseAndCapture(page);
  expect(reloaded.combat.sceneryFires).toEqual(burning.combat.sceneryFires);
  expect(reloaded.presentation.combatEffects.activeSceneryFires).toBe(1);

  await page.getByRole('button', { name: 'Resume flight' }).click();
  for (let frame = 0; frame < 120; frame += 1) await page.clock.fastForward(140);
  const expired = await pauseAndCapture(page);
  await writeFile(testInfo.outputPath('woodland-expired.json'), JSON.stringify(expired, null, 2));
  expect(expired.endTick).toBeGreaterThanOrEqual(601);
  expect(expired.combat.sceneryFires).toEqual([]);
  expect(expired.presentation.combatEffects.activeSceneryFires).toBe(0);
  expect(
    burning.presentation.combatEffects.particleSystems - expired.presentation.combatEffects.particleSystems,
  ).toBe(2);
  expect(errors, errors.join('\n')).toEqual([]);
});

async function pauseAndCapture(page: Page): Promise<SceneryPerformance> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as SceneryPerformance;
}
