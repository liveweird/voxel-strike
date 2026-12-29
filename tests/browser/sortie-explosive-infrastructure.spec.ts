import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  updateKeys,
  type Position,
} from './flight-driver';

interface PropState {
  readonly id: string;
  readonly kind: 'fuel-tank' | 'ammunition-store';
  readonly position: Position;
  readonly initialVoxelCount: number;
  readonly remainingVoxelCount: number;
  readonly status: 'intact' | 'burning' | 'detonated';
  readonly readyAtTick: number | null;
}
interface Report {
  readonly combat: { readonly explosives: readonly PropState[] };
  readonly presentation: {
    readonly combatEffects: { readonly activeInfrastructureFires: number; readonly activeExplosions: number };
  };
}

async function reportWhilePaused(page: Page): Promise<Report> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  return JSON.parse(await readFile(await (await pending).path(), 'utf8')) as Report;
}

async function pauseAndReport(page: Page): Promise<Report> {
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  return reportWhilePaused(page);
}

async function position(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

test('ignites a generated fuel tank, freezes its fuse on pause and restores the spent structure', async ({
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
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.36.0&rules=1.12.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
  await expect(page.locator('#explosive-key')).toBeVisible();
  await pauseFlightClock(page);
  const initial = await pauseAndReport(page);
  expect(initial.combat.explosives).toHaveLength(4);
  expect(initial.combat.explosives.every(({ status }) => status === 'intact')).toBe(true);
  expect(initial.presentation.combatEffects.activeInfrastructureFires).toBe(0);
  const spawn = await position(page);
  const target = initial.combat.explosives
    .filter(({ kind }) => kind === 'fuel-tank')
    .sort(
      (a, b) =>
        Math.hypot(a.position.x - spawn.x, a.position.z - spawn.z) -
        Math.hypot(b.position.x - spawn.x, b.position.z - spawn.z),
    )[0]!;
  const marker = page.locator(`.infrastructure-indicator[data-structure-id="${target.id}"]`);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.locator('#performance-panel summary').click();
  const held = new Set<string>();
  try {
    await page.locator('#game').focus();
    for (let frame = 0; frame < 160; frame += 1) {
      const current = await position(page);
      if (Math.hypot(current.x - target.position.x, current.z - target.position.z) < 15) break;
      await updateKeys(page, held, movementKeys(current, target.position));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 16; frame += 1) await page.clock.fastForward(100);
    await updateKeys(page, held, []);
    await expect(marker).toBeVisible();
    await expect(marker).toHaveAttribute('data-status', 'intact');
    // Aim at the visible roof marker on the ordinary canvas, firing one rocket at a time.
    for (let shot = 0; shot < 6 && (await marker.getAttribute('data-status')) === 'intact'; shot += 1) {
      const box = await marker.boundingBox();
      if (!box) throw new Error('Fuel tank marker is outside the visible battlefield');
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      expect(await isCanvasPoint(page, point)).toBe(true);
      await page.mouse.move(point.x, point.y);
      await page.clock.fastForward(17);
      await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
      await page.mouse.down({ button: 'right' });
      try {
        await page.clock.fastForward(17);
      } finally {
        await page.mouse.up({ button: 'right' });
      }
      for (let frame = 0; frame < 32; frame += 1) {
        if ((await marker.getAttribute('data-status')) !== 'intact') break;
        await page.clock.fastForward(50);
      }
    }
    await expect(marker).toHaveAttribute('data-status', 'burning');
    for (let frame = 0; frame < 6; frame += 1) await page.clock.fastForward(17);
    await expect(marker).toHaveAttribute('data-status', 'burning');
    await page.screenshot({ path: testInfo.outputPath('fuel-tank-burning.png') });
    const burning = await pauseAndReport(page);
    expect(burning.combat.explosives.find(({ id }) => id === target.id)?.status).toBe('burning');
    expect(burning.presentation.combatEffects.activeInfrastructureFires).toBeGreaterThan(0);
    await page.clock.fastForward(1000);
    expect((await reportWhilePaused(page)).combat.explosives).toEqual(burning.combat.explosives);
    await page.getByRole('button', { name: 'Resume flight' }).click();
    for (let frame = 0; frame < 80; frame += 1) {
      if ((await marker.getAttribute('data-status')) === 'detonated') break;
      await page.clock.fastForward(50);
    }
    await expect(marker).toHaveAttribute('data-status', 'detonated');
    for (let frame = 0; frame < 4; frame += 1) await page.clock.fastForward(17);
    await page.screenshot({ path: testInfo.outputPath('fuel-tank-secondary-blast.png') });
    const spent = await pauseAndReport(page);
    expect(spent.combat.explosives.find(({ id }) => id === target.id)).toMatchObject({
      status: 'detonated',
      remainingVoxelCount: 0,
      readyAtTick: null,
    });
    await page.clock.resume();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.36.0');
    await expect(page.locator('#explosive-key')).toBeVisible();
    await expect(marker).toHaveAttribute('data-status', 'detonated');
    expect(errors, errors.join('\n')).toEqual([]);
  } finally {
    await updateKeys(page, held, []);
  }
});
