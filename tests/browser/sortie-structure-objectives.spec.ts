import { expect, test, type Page } from '@playwright/test';

import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

const objectiveList = (page: Page) => page.locator('#objective-list');
const map = (page: Page) => page.locator('#map');
const structureMarker = (page: Page) => page.locator('.structure-objective-indicator');

async function deploy(page: Page, seed: number) {
  await page.goto(`/?seed=${seed}&difficulty=relaxed&rules=1.30.0`);
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.69.0');
}

test('briefs all four named structure assignments with a matching map and cockpit waypoint', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const [seed, kind, label] of [
    [16, 'bridge', 'Breach river bridge'],
    [17, 'fuel-tank', 'Destroy fuel tank'],
    [18, 'communications-post', 'Destroy communications post'],
    [19, 'radar', 'Destroy radar installation'],
  ] as const) {
    await deploy(page, seed);
    await expect(objectiveList(page)).toHaveAttribute('data-structure-kind', kind);
    await expect(map(page)).toHaveAttribute('data-structure-kind', kind);
    const id = await objectiveList(page).getAttribute('data-structure-id');
    expect(id).toBeTruthy();
    await expect(map(page)).toHaveAttribute('data-structure-id', id!);
    await expect(structureMarker(page)).toHaveAttribute('data-structure-id', id!);
    const row = objectiveList(page).locator(`li[data-structure-id="${id}"]`);
    await expect(row.getByText(label, { exact: true })).toBeVisible();
    await expect(row.locator('.objective-progress')).toHaveText('0%');
    await expect(page.locator('#waypoint-name')).toHaveAttribute('data-waypoint-id', id!);
  }
});

test('disables the assigned fuel tank through ordinary aim and restores its completed objective', async ({
  page,
}, testInfo) => {
  test.setTimeout(360_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await deploy(page, 17);
  const marker = structureMarker(page);
  const id = await marker.getAttribute('data-structure-id');
  const target = parsePosition(await marker.getAttribute('data-world-position'));
  const row = objectiveList(page).locator(`li[data-structure-id="${id}"]`);
  const progress = row.locator('.objective-progress');
  const status = () => row.getAttribute('data-structure-status');
  const completed = async () => Number(await row.getAttribute('data-structure-completed-count'));
  const aircraftPosition = async () =>
    parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  await expect(progress).toHaveText('0%');
  await pauseFlightClock(page);

  const held = new Set<string>();
  await page.locator('#game').focus();
  try {
    for (let frame = 0; frame < 220; frame += 1) {
      const current = await aircraftPosition();
      if (Math.hypot(current.x - target.x, current.z - target.z) < 19) break;
      await updateKeys(page, held, movementKeys(current, target));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 10; frame += 1) await page.clock.fastForward(100);
    await expect(marker).toHaveAttribute('data-visible-marker', 'true');
    const box = await marker.boundingBox();
    if (!box) throw new Error('Assigned fuel tank marker is outside the visible battlefield.');
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    expect(await isCanvasPoint(page, point)).toBe(true);
    await page.mouse.move(point.x, point.y);
    await page.clock.fastForward(34);
    await expect(page.locator('#aim-reticle')).toHaveAttribute('data-aim-target', 'terrain');
    await page.mouse.down({ button: 'left' });
    try {
      for (let frame = 0; frame < 12 && (await completed()) === 0; frame += 1) {
        await page.clock.fastForward(50);
      }
    } finally {
      await page.mouse.up({ button: 'left' });
    }
    if ((await completed()) > 0) {
      await expect(row).toHaveAttribute('data-structure-status', 'pending');
      await page.screenshot({ path: testInfo.outputPath('fuel-tank-partial.png') });
    }

    for (let shot = 0; shot < 5 && (await status()) === 'pending'; shot += 1) {
      await page.mouse.down({ button: 'right' });
      try {
        await page.clock.fastForward(34);
      } finally {
        await page.mouse.up({ button: 'right' });
      }
      for (let frame = 0; frame < 45 && (await status()) === 'pending'; frame += 1) {
        await page.clock.fastForward(60);
      }
    }
  } finally {
    await updateKeys(page, held, []);
  }

  await expect(progress).toHaveText('Disabled');
  await expect(map(page)).toHaveAttribute('data-structure-status', 'complete');
  await expect(marker).toBeHidden();
  await expect(objectiveList(page).locator('li[data-objective-id="extraction"]')).toHaveAttribute(
    'data-objective-status',
    'locked',
  );
  await page.screenshot({ path: testInfo.outputPath('fuel-tank-disabled.png') });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.clock.resume();
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(row).toHaveAttribute('data-structure-status', 'complete');
  await expect(progress).toHaveText('Disabled');
  await expect(map(page)).toHaveAttribute('data-structure-status', 'complete');
  await expect(marker).toBeHidden();
});
