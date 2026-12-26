import { expect, test, type Page } from '@playwright/test';

import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  readThreatMarkers,
  updateKeys,
  type Position,
} from './flight-driver';

const fieldList = (page: Page) => page.locator('#objective-list');
const map = (page: Page) => page.locator('#map');
const distance = (from: Position, to: Position) => Math.hypot(to.x - from.x, to.z - from.z);

async function deploy(page: Page, seed: number) {
  await page.goto(`/?seed=${seed}&difficulty=relaxed&rules=1.29.0`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.68.0');
}

async function fieldRow(page: Page) {
  const id = await fieldList(page).getAttribute('data-field-objective-id');
  if (!id) throw new Error('Expected the seeded field assignment in the briefing.');
  return fieldList(page).locator(`li[data-objective-id="${id}"]`);
}

test('briefs named aircraft, ground and sector assignments with matching map and roster counts', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const [seed, kind, count, briefing, waypointName] of [
    [8, 'aircraft', 1, 'Destroy hostile helicopter', 'Hostile Ka-50'],
    [4, 'aircraft', 2, 'Destroy hostile helicopter squadron', 'Hostile Mi-28 Havoc'],
    [5, 'ground', 1, 'Destroy ZSU-23-4 Shilka', 'ZSU-23-4 Shilka'],
    [11, 'sector', 3, 'Clear field command sector', undefined],
  ] as const) {
    await deploy(page, seed);
    await expect(fieldList(page)).toHaveAttribute('data-field-objective-kind', kind);
    await expect(map(page)).toHaveAttribute('data-field-objective-kind', kind);
    await expect(map(page)).toHaveAttribute('data-field-objective-live-targets', String(count));
    const row = await fieldRow(page);
    await expect(row.getByText(briefing, { exact: true })).toBeVisible();
    await expect(row.locator('.objective-progress')).toHaveText(`0/${count}`);
    await expect(row).toHaveAttribute('data-objective-status', 'pending');
    if (waypointName) await expect(page.locator('#waypoint-name')).toHaveText(waypointName);
    if (kind === 'sector') await page.screenshot({ path: testInfo.outputPath('marked-sector.png') });
  }
});

test('tracks a moving convoy and restores its partial completion, remaining targets, and live guidance', async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await deploy(page, 42);
  await expect(fieldList(page)).toHaveAttribute('data-field-objective-kind', 'convoy');
  const row = await fieldRow(page);
  await expect(row.getByText('Destroy road convoy', { exact: true })).toBeVisible();
  const total = Number(await fieldList(page).getAttribute('data-field-objective-live-targets'));
  expect(total).toBeGreaterThanOrEqual(2);
  await expect(row.locator('.objective-progress')).toHaveText(`0/${total}`);
  const waypoint = page.locator('#waypoint-name');
  await pauseFlightClock(page);
  const original = parsePosition(await waypoint.getAttribute('data-waypoint-position'));
  for (let frame = 0; frame < 20; frame += 1) await page.clock.fastForward(140);
  const moved = parsePosition(await waypoint.getAttribute('data-waypoint-position'));
  expect(distance(original, moved)).toBeGreaterThan(1);
  await expect(map(page)).toHaveAttribute('data-field-objective-live-targets', String(total));

  const held = new Set<string>();
  const liveTargets = async () =>
    Number(await fieldList(page).getAttribute('data-field-objective-live-targets'));
  let firing = false;
  await page.locator('#game').focus();
  try {
    for (let frame = 0; frame < 280 && (await liveTargets()) === total; frame += 1) {
      const current = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await waypoint.getAttribute('data-waypoint-position'));
      const id = await waypoint.getAttribute('data-waypoint-id');
      const separation = distance(current, target);
      const desired =
        separation > 30
          ? movementKeys(current, target)
          : separation < 16
            ? movementKeys(target, current)
            : [];
      await updateKeys(page, held, desired);
      const marker = (await readThreatMarkers(page)).find((candidate) => candidate.id === id);
      let aimed = false;
      if (marker?.box && separation < 46) {
        const point = {
          x: marker.box.x + marker.box.width / 2,
          y: marker.box.y + marker.box.height / 2,
        };
        if (await isCanvasPoint(page, point)) {
          await page.mouse.move(point.x, point.y);
          await page.clock.fastForward(20);
          aimed = (await page.locator('#aim-reticle').getAttribute('data-aim-target')) === 'hostile';
        }
      }
      if (aimed !== firing) {
        if (aimed) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        firing = aimed;
      }
      await page.clock.fastForward(120);
    }
  } finally {
    await updateKeys(page, held, []);
    if (firing) await page.mouse.up({ button: 'left' });
  }

  const remaining = await liveTargets();
  expect(remaining).toBeGreaterThan(0);
  expect(remaining).toBeLessThan(total);
  await expect(map(page)).toHaveAttribute('data-field-objective-live-targets', String(remaining));
  await expect(row.locator('.objective-progress')).toHaveText(`${total - remaining}/${total}`);
  await page.screenshot({ path: testInfo.outputPath('convoy-intercept.png') });

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.clock.resume();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(map(page)).toHaveAttribute('data-field-objective-live-targets', String(remaining));
  await expect(row.locator('.objective-progress')).toHaveText(`${total - remaining}/${total}`);
  await expect(row).toHaveAttribute('data-objective-status', 'pending');
  expect(errors, errors.join('\n')).toEqual([]);
});
