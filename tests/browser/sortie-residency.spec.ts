import { readFile, writeFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { movementKeys, parsePosition, pauseFlightClock, updateKeys, type Position } from './flight-driver';

interface ResidencyReport {
  readonly terrain: {
    readonly chunkCount: number;
    readonly allocatedVoxelBytes: number;
    readonly streaming?: {
      readonly generationThread: 'worker' | 'main';
      readonly residentChunks: number;
      readonly residentChunkLimit: number;
      readonly prefetchHits: number;
    };
    readonly occupiedVoxels: number;
    readonly renderTriangles: number;
    readonly geometryMode: string;
    readonly structures: readonly { readonly id: string; readonly remainingVoxels: number }[];
  };
  readonly residency: {
    readonly admittedChunks: number;
    readonly residentMeshes: number;
    readonly totalAdmissions: number;
    readonly totalEvictions: number;
    readonly totalDirtyRebuilds: number;
    readonly colliderActivation: 'eager' | 'manual';
    readonly activeColliders: number;
    readonly activeCollisionGeometryBytes: number;
    readonly collisionGeometryBytes: number;
  };
}

test('streams Large Desert with the planner and prefetch workers, then restores a crater', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?seed=8&difficulty=relaxed&generator=1.60.0&rules=1.21.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
  await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
    panel.open = false;
  });
  await page.locator('#game').focus();
  await page.mouse.move(605, 500);
  await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
  await page.mouse.click(605, 500, { button: 'right', delay: 250 });
  await expect.poll(() => removedVoxels(page)).toBeGreaterThan(0);
  const damaged = await capture(page);
  expect(damaged.terrain.streaming?.generationThread).toBe('worker');
  expect(damaged.terrain.streaming?.prefetchHits).toBeGreaterThan(0);
  expect(damaged.terrain.streaming?.residentChunks).toBeLessThanOrEqual(192);
  expect(damaged.terrain.allocatedVoxelBytes).toBeLessThan(16 * 1024 ** 2);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const removed = await removedVoxels(page);
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', String(removed));
  const restored = await capture(page);
  expect(restored.terrain.streaming?.generationThread).toBe('worker');
  expect(restored.terrain.occupiedVoxels).toBe(damaged.terrain.occupiedVoxels);
  expect(errors).toEqual([]);
});

test('loads and evicts woodland chunks during ordinary flight and restores committed damage', async ({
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
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.23.0&rules=1.11.0&perf=1&colliders=manual');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await pauseFlightClock(page);
  const held = new Set<string>();
  try {
    await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
      panel.open = false;
    });
    await page.keyboard.press('p');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    await page.getByLabel('Camera framing').selectOption('close');
    await page.getByRole('button', { name: 'Resume flight' }).click();
    await page.locator('#seed-form').getByRole('button', { name: 'Deploy' }).click();
    await page.clock.fastForward(40);
    await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
      panel.open = false;
    });
    const spawn = await position(page);
    const initial = await capture(page);
    expect(initial.terrain.geometryMode).toBe('paired-greedy');
    expect(initial.residency.admittedChunks).toBeLessThan(initial.terrain.chunkCount);
    expect(initial.residency.residentMeshes).toBeGreaterThan(0);
    expect(initial.residency.colliderActivation).toBe('manual');
    expect(initial.residency.activeColliders).toBe(0);
    expect(initial.residency.activeCollisionGeometryBytes).toBe(0);
    expect(initial.residency.collisionGeometryBytes).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Resume flight' }).click();

    await page.mouse.move(605, 500);
    await page.clock.fastForward(20);
    await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
    await page.mouse.down({ button: 'right' });
    for (let frame = 0; frame < 4; frame += 1) await page.clock.fastForward(140);
    await page.mouse.up({ button: 'right' });
    for (let frame = 0; frame < 18; frame += 1) {
      if ((await removedVoxels(page)) > 0) break;
      await page.clock.fastForward(140);
    }
    expect(await removedVoxels(page)).toBeGreaterThan(0);
    const damaged = await capture(page);
    expect(damaged.terrain.occupiedVoxels).toBeLessThan(initial.terrain.occupiedVoxels);
    expect(damaged.residency.totalDirtyRebuilds).toBeGreaterThan(0);
    expect(damaged.residency.activeColliders).toBeGreaterThan(0);
    expect(damaged.residency.activeCollisionGeometryBytes).toBeGreaterThan(0);
    expect(damaged.residency.activeCollisionGeometryBytes).toBeLessThanOrEqual(
      damaged.residency.collisionGeometryBytes,
    );
    await page.getByRole('button', { name: 'Resume flight' }).click();

    // Fly towards the opposite side of the terrain, then back toward the blast.
    const far = { ...spawn, x: spawn.x < 64 ? 115 : 13, z: spawn.z < 64 ? 115 : 13 };
    await flyTo(page, held, far);
    await page.screenshot({ path: testInfo.outputPath('away.png') });
    const away = await capture(page);
    await writeFile(
      testInfo.outputPath('away-residency.json'),
      JSON.stringify({ initial, damaged, away }, null, 2),
    );
    expect(away.residency.totalAdmissions).toBeGreaterThan(damaged.residency.totalAdmissions);
    expect(away.residency.totalEvictions).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Resume flight' }).click();
    await flyTo(page, held, spawn);
    const returned = await capture(page);
    expect(returned.residency.totalAdmissions).toBeGreaterThan(away.residency.totalAdmissions);
    expect(returned.residency.residentMeshes).toBeLessThanOrEqual(returned.residency.admittedChunks);
    expect(returned.terrain.occupiedVoxels).toBeLessThanOrEqual(damaged.terrain.occupiedVoxels);

    // Widen the paused camera and resize. Required coverage updates without resuming flight.
    await page.getByLabel('Camera framing').selectOption('wide');
    await page.setViewportSize({ width: 1440, height: 720 });
    await page.clock.fastForward(40);
    const wide = await exportReport(page);
    expect(wide.residency.admittedChunks).toBeGreaterThanOrEqual(returned.residency.admittedChunks);
    expect(wide.terrain.occupiedVoxels).toBe(returned.terrain.occupiedVoxels);
    await writeFile(
      testInfo.outputPath('residency.json'),
      JSON.stringify({ initial, damaged, away, returned, wide }, null, 2),
    );
    const removed = await removedVoxels(page);
    await page.clock.resume();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', String(removed));
    await page.getByRole('button', { name: 'Restart', exact: true }).click();
    await expect(page.locator('#terrain-edits')).toHaveAttribute('data-removed-voxels', '0');
    const restarted = await capture(page);
    expect(restarted.terrain.occupiedVoxels).toBe(initial.terrain.occupiedVoxels);
    expect(restarted.residency.totalDirtyRebuilds).toBe(0);
    expect(restarted.residency.totalEvictions).toBe(0);
    expect(restarted.residency.activeColliders).toBe(0);
    expect(errors).toEqual([]);
  } finally {
    await page.mouse.up({ button: 'right' });
    await updateKeys(page, held, []);
  }
});

for (const fixture of [
  {
    size: 'expanded',
    generator: '1.24.0',
    rules: '1.11.0',
    midpoint: 128,
    highWaypoint: 230,
    lowWaypoint: 26,
  },
  { size: 'large', generator: '1.48.0', rules: '1.15.0', midpoint: 256, highWaypoint: 330, lowWaypoint: 182 },
] as const) {
  test(`crosses the ${fixture.size} battlefield midpoint with bounded residency and restores the sortie`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(fixture.size === 'large' ? 480_000 : 300_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.clock.install();
    const startedAt = Date.now();
    await page.goto(
      `/?seed=42&difficulty=relaxed&generator=${fixture.generator}&rules=${fixture.rules}&perf=1`,
    );
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    const startupMs = Date.now() - startedAt;
    await pauseFlightClock(page);
    const held = new Set<string>();
    try {
      await page.locator('#performance-panel').evaluate((panel: HTMLDetailsElement) => {
        panel.open = false;
      });
      const spawn = await position(page);
      const initial = await capture(page);
      expect(initial.residency.admittedChunks).toBeLessThan(initial.terrain.chunkCount / 2);
      await page.getByRole('button', { name: 'Resume flight' }).click();
      const destination = {
        ...spawn,
        x: spawn.x < fixture.midpoint ? fixture.highWaypoint : fixture.lowWaypoint,
      };
      await flyTo(page, held, destination, fixture.size === 'large' ? 350 : 200);
      // Brake before saving so the restored active sortie cannot coast away while the page loads.
      await page.keyboard.down('Space');
      for (let frame = 0; frame < 12; frame += 1) await page.clock.fastForward(140);
      await page.keyboard.up('Space');
      const reached = await position(page);
      expect((reached.x - fixture.midpoint) * (spawn.x - fixture.midpoint)).toBeLessThan(0);
      await page.screenshot({ path: testInfo.outputPath(`${fixture.size}-away.png`) });
      const away = await capture(page);
      expect(away.residency.totalAdmissions).toBeGreaterThan(initial.residency.totalAdmissions);
      expect(away.residency.totalEvictions).toBeGreaterThan(0);
      expect(away.residency.admittedChunks).toBeLessThan(away.terrain.chunkCount);
      await writeFile(
        testInfo.outputPath(`${fixture.size}-residency.json`),
        JSON.stringify({ startupMs, initial, away }, null, 2),
      );
      await page.clock.resume();
      await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
      await page.reload();
      await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-battlefield-size', fixture.size);
      const restored = await position(page);
      expect(Math.hypot(restored.x - reached.x, restored.z - reached.z)).toBeLessThan(10);
      expect(errors).toEqual([]);
    } finally {
      await updateKeys(page, held, []);
    }
  });
}

async function position(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

async function removedVoxels(page: Page): Promise<number> {
  return Number(await page.locator('#terrain-edits').getAttribute('data-removed-voxels'));
}

async function flyTo(page: Page, held: Set<string>, target: Position, maxFrames = 110): Promise<void> {
  for (let frame = 0; frame < maxFrames; frame += 1) {
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    const current = await position(page);
    if (Math.hypot(current.x - target.x, current.z - target.z) < 8) {
      await updateKeys(page, held, []);
      return;
    }
    await updateKeys(page, held, movementKeys(current, target));
    await page.clock.fastForward(140);
  }
  throw new Error('Flight did not reach the residency test waypoint.');
}

async function capture(page: Page): Promise<ResidencyReport> {
  await page.keyboard.press('p');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  return exportReport(page);
}

async function exportReport(page: Page): Promise<ResidencyReport> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as ResidencyReport;
}
