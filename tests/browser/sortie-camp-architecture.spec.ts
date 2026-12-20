import { readFile } from 'node:fs/promises';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

const SEED = 43;
const RULES = '1.9.0';
// Ridge-outpost keeps this service shelter close enough to spawn for a short,
// repeatable normal-control approach. The point is south of the entrance so the
// gable, framed double door and adjacent camp context remain legible together.
const SERVICE_SHELTER_VIEW = { x: 115.5, z: 70.5 };
// The same layout's warehouse is viewed from beyond its loading side. Normal
// terrain-clearance flight connects both evidence views without test teleportation.
const WAREHOUSE_VIEW = { x: 35, z: 106 };

interface GeneratorPair {
  readonly label: 'fine' | 'extra-fine';
  readonly historical: '1.16.0' | '1.17.0';
  readonly rebuilt: '1.18.0' | '1.19.0';
  readonly voxelSize: '0.5' | '0.25';
}

const GENERATOR_PAIRS: readonly GeneratorPair[] = [
  { label: 'fine', historical: '1.16.0', rebuilt: '1.18.0', voxelSize: '0.5' },
  { label: 'extra-fine', historical: '1.17.0', rebuilt: '1.19.0', voxelSize: '0.25' },
];

for (const pair of GENERATOR_PAIRS) {
  test(`shows the ${pair.label} military installation rebuild at matched gameplay framing`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(pair.voxelSize === '0.25' ? 300_000 : 210_000);
    const errors = collectBrowserErrors(page);
    await page.clock.install();

    await openAndPhotographCamp(page, testInfo, pair.historical, pair);
    await page.clock.resume();
    await openAndPhotographCamp(page, testInfo, pair.rebuilt, pair);

    if (pair.rebuilt === '1.18.0') {
      await destroyAndRestoreWarehouseComponent(page, testInfo, pair);
    } else {
      await page.clock.resume();
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

async function openAndPhotographCamp(
  page: Page,
  testInfo: TestInfo,
  generator: GeneratorPair['historical'] | GeneratorPair['rebuilt'],
  pair: GeneratorPair,
): Promise<void> {
  await page.goto(`/?seed=${SEED}&difficulty=relaxed&generator=${generator}&rules=${RULES}&perf=1`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-sortie-status', 'active');
  await expect(status).toHaveAttribute('data-seed', String(SEED));
  await expect(status).toHaveAttribute('data-generator-version', generator);
  await expect(status).toHaveAttribute('data-rules-version', RULES);
  await expect(status).toHaveAttribute('data-voxel-size', pair.voxelSize);
  await expectCampHudClarity(page);

  await pauseFlightClock(page);
  await page.locator('#game').focus();
  await approachLandmark(page, SERVICE_SHELTER_VIEW, 110);
  await expectCampHudClarity(page);
  await page.screenshot({
    path: testInfo.outputPath(`${pair.label}-${generator}-service-shelter.png`),
  });
  await approachLandmark(page, WAREHOUSE_VIEW, 220);
  await expectCampHudClarity(page);
  await page.screenshot({
    path: testInfo.outputPath(`${pair.label}-${generator}-warehouse.png`),
  });
}

async function approachLandmark(
  page: Page,
  target: Readonly<{ x: number; z: number }>,
  maximumFrames: number,
): Promise<void> {
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < maximumFrames; frame += 1) {
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const distance = Math.hypot(position.x - target.x, position.z - target.z);
      if (distance < 1.8) break;
      const desired = movementKeys(position, { ...target, y: position.y });
      if (distance < 12) desired.push('Space');
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 18; frame += 1) await page.clock.fastForward(140);

    const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
    expect(Math.hypot(position.x - target.x, position.z - target.z)).toBeLessThan(4);
    await expect(page.locator('#flight-mode')).toHaveText('Low hover');
  } finally {
    await updateKeys(page, held, []);
  }
}

async function expectCampHudClarity(page: Page): Promise<void> {
  await expect(page.locator('#objective-list li')).toHaveCount(3);
  await expect(page.locator('#objective-list li')).toContainText([
    /Disable defense/,
    /Rescue|Retrieve/,
    'Extract safely',
  ]);
  await expect(page.locator('#nav-arrow')).toBeVisible();
  await expect(page.locator('#waypoint-name')).not.toHaveText('—');
  await expect(page.locator('#waypoint-name')).toHaveAttribute('data-waypoint-id', /.+/);
  await expect(page.locator('#waypoint-distance')).toHaveText(/^\d+ m$/);
  expect(await page.locator('.target-indicator[data-threat-id]').count()).toBeGreaterThan(0);
}

async function destroyAndRestoreWarehouseComponent(
  page: Page,
  testInfo: TestInfo,
  pair: GeneratorPair,
): Promise<void> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const before = await exportWarehouseCounts(page);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  const canvas = await page.locator('#game').boundingBox();
  if (!canvas) throw new Error('Flight canvas is unavailable');
  // From WAREHOUSE_VIEW, this ordinary pointer position falls on the
  // warehouse loading-side wall/roof rather than on the surrounding apron.
  const impactPoint = {
    x: canvas.x + canvas.width * 0.64,
    y: canvas.y + canvas.height * 0.64,
  };
  const rocketsBefore = Number(await page.locator('#rockets').getAttribute('data-resource-rockets'));
  const removedBefore = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  await page.mouse.move(impactPoint.x, impactPoint.y);
  await page.clock.fastForward(17);
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
  await page.screenshot({ path: testInfo.outputPath('warehouse-rocket-aim.png') });

  await page.mouse.down({ button: 'right' });
  try {
    for (let frame = 0; frame < 20; frame += 1) {
      await page.clock.fastForward(17);
      const rockets = Number(await page.locator('#rockets').getAttribute('data-resource-rockets'));
      if (rockets < rocketsBefore) break;
    }
  } finally {
    await page.mouse.up({ button: 'right' });
  }
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', String(rocketsBefore - 1));
  for (let frame = 0; frame < 60; frame += 1) {
    await page.clock.fastForward(50);
    const removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
    if (removed > removedBefore) break;
  }
  const removed = Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
  expect(removed).toBeGreaterThan(removedBefore);
  await page.screenshot({ path: testInfo.outputPath('warehouse-rocket-damage.png') });

  // The historical comparison has a local record for the same seed. Explicitly
  // save the rebuilt sortie before pausing and verifying its replay.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const after = await exportWarehouseCounts(page);
  expect(
    after.some((entry) => entry.remainingVoxels < before.find(({ id }) => id === entry.id)!.remainingVoxels),
  ).toBe(true);
  await page.clock.resume();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const savedTick = Number(await page.locator('#save-state').getAttribute('data-saved-tick'));
  expect(savedTick).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-sortie-status', 'active');
  await expect(status).toHaveAttribute('data-seed', String(SEED));
  await expect(status).toHaveAttribute('data-generator-version', pair.rebuilt);
  await expect(status).toHaveAttribute('data-rules-version', RULES);
  await expect(status).toHaveAttribute('data-voxel-size', pair.voxelSize);
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', String(removed));
  await expect(page.locator('#rockets')).toHaveAttribute('data-resource-rockets', String(rocketsBefore - 1));
  const restoredUrl = new URL(page.url());
  expect(Object.fromEntries(restoredUrl.searchParams)).toMatchObject({
    seed: String(SEED),
    difficulty: 'relaxed',
    generator: pair.rebuilt,
    rules: RULES,
  });
  await expectCampHudClarity(page);
  await page.screenshot({ path: testInfo.outputPath('warehouse-restored-damage.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(await exportWarehouseCounts(page)).toEqual(after);
}

interface StructureDiagnostic {
  readonly id: string;
  readonly initialVoxels: number;
  readonly remainingVoxels: number;
}

async function exportWarehouseCounts(page: Page): Promise<readonly StructureDiagnostic[]> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const report = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    terrain: { structures: StructureDiagnostic[] };
  };
  const warehouse = report.terrain.structures.filter(({ id }) => id.startsWith('warehouse-'));
  expect(warehouse.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['warehouse-hammer', 'warehouse-cargo-stack', 'warehouse-loading-platform']),
  );
  return warehouse;
}

function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}
