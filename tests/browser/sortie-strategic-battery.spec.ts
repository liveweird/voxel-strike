import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  updateKeys,
  type Position,
} from './flight-driver';

const SAM_ID = 'large-missile-site-sam';
const LAUNCHER_ID = 'large-missile-site-launcher';
const SITE_CENTER = { x: 155.5, z: 301.75 };

const distance = (from: Pick<Position, 'x' | 'z'>, to: Pick<Position, 'x' | 'z'>): number =>
  Math.hypot(to.x - from.x, to.z - from.z);

test('maps, neutralizes and restores the seeded Large strategic battery', async ({ page }, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.60.0&rules=1.21.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });

  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-sortie-status', 'active');
  await expect(status).toHaveAttribute('data-generator-version', '1.60.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.21.0');
  await expect(status).toHaveAttribute('data-world-width', '512');
  const objective = page.locator('#objective-list li').filter({ hasText: 'Neutralize missile site' });
  await expect(objective).toHaveAttribute('data-objective-status', 'pending');
  await expect(objective.locator('.objective-progress')).toHaveText('0/2');
  await expectCompactMissionLayout(page, testInfo);

  const sam = threatMarker(page, SAM_ID);
  const launcher = threatMarker(page, LAUNCHER_ID);
  await expect(sam).toHaveAttribute('data-equipment', 's-300ps');
  await expect(launcher).toHaveAttribute('data-equipment', 'scud-b');
  await expect(sam).toHaveAttribute('data-armor', '75');
  await expect(launcher).toHaveAttribute('data-armor', '80');
  const samPosition = parsePosition(await sam.getAttribute('data-world-position'));
  const launcherPosition = parsePosition(await launcher.getAttribute('data-world-position'));
  expect(distance(samPosition, SITE_CENTER)).toBeLessThan(12);
  expect(distance(launcherPosition, SITE_CENTER)).toBeLessThan(12);

  await pauseFlightClock(page);
  const game = page.locator('#game');
  await game.focus();
  await page.keyboard.press('m');
  const mapDialog = page.getByRole('dialog', { name: 'Tactical map' });
  await expect(mapDialog).toBeVisible();
  await expect(status).toHaveAttribute('data-sortie-status', 'paused');
  await expect(mapDialog.locator('#tactical-map-overview')).toBeVisible();
  await expect(mapDialog.locator('#map')).toBeVisible();
  await expect(mapDialog.locator('#overview-waypoint-name')).toHaveText(
    await page.locator('#waypoint-name').innerText(),
  );
  await expectMapDrawn(page);
  await expectMissileSiteCueDrawn(page);
  await page.screenshot({ path: testInfo.outputPath('strategic-battery-missile-site-map.png') });
  await page.keyboard.press('m');
  await expect(mapDialog).toBeHidden();
  await expect(status).toHaveAttribute('data-sortie-status', 'active');
  await expect(game).toBeFocused();

  await engageBatteryTarget(page, sam, testInfo, 'strategic-battery-sam');
  await expect(sam).toHaveAttribute('data-armor', '0');
  await expect(objective.locator('.objective-progress')).toHaveText('1/2');
  await engageBatteryTarget(page, launcher, testInfo, 'strategic-battery-launcher');
  await expect(launcher).toHaveAttribute('data-armor', '0');
  await expect(objective).toHaveAttribute('data-objective-status', 'complete');
  await expect(objective.locator('.objective-progress')).toHaveText('2/2');
  await page.screenshot({ path: testInfo.outputPath('strategic-battery-neutralized.png') });

  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const savedTick = await page.locator('#save-state').getAttribute('data-saved-tick');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  await expect(status).toHaveAttribute('data-generator-version', '1.60.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.21.0');
  await expect(sam).toHaveAttribute('data-armor', '0');
  await expect(launcher).toHaveAttribute('data-armor', '0');
  await expect(objective).toHaveAttribute('data-objective-status', 'complete');
  await expect(objective.locator('.objective-progress')).toHaveText('2/2');
  await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', savedTick!);
  expect(errors, errors.join('\n')).toEqual([]);
});

function threatMarker(page: Page, id: string): Locator {
  return page.locator(`.target-indicator[data-threat-id="${id}"]`);
}

async function expectCompactMissionLayout(page: Page, testInfo: TestInfo): Promise<void> {
  await page.setViewportSize({ width: 1024, height: 600 });
  const rows = page.locator('#objective-list li');
  await expect(rows).toHaveCount(6);
  await expect(rows.filter({ hasText: 'Extract safely' })).toHaveCount(1);
  const expectLayout = async (state: string): Promise<void> => {
    const layout = await measureCompactMissionLayout(page);
    expect(layout, `${state}: ${JSON.stringify(layout.measurements)}`).toMatchObject({
      allRowsVisible: true,
      missionAboveMap: true,
      objectiveListUnclipped: true,
    });
  };
  await expectLayout('visible airfield response');
  const airfieldStatus = page.locator('#airfield-response-status');
  await expect(airfieldStatus).toBeVisible();
  await airfieldStatus.evaluate((element) => ((element as HTMLElement).hidden = true));
  await expectLayout('omitted airfield response');
  await airfieldStatus.evaluate((element) => ((element as HTMLElement).hidden = false));
  await page.screenshot({ path: testInfo.outputPath('strategic-battery-six-row-layout-1024.png') });
  await page.setViewportSize({ width: 760, height: 600 });
  await expect(page.locator('.tactical-map')).toBeHidden();
  const narrowLayout = await page.evaluate(() => {
    const mission = document.querySelector<HTMLElement>('.mission-panel');
    const resources = document.querySelector<HTMLElement>('.resources');
    const objectiveList = document.querySelector<HTMLElement>('#objective-list');
    const objectiveRows = [...document.querySelectorAll<HTMLElement>('#objective-list li')];
    if (!mission || !resources || !objectiveList) throw new Error('Missing narrow mission HUD elements.');
    const missionBounds = mission.getBoundingClientRect();
    const resourceBounds = resources.getBoundingClientRect();
    const rowBounds = objectiveRows.map((row) => row.getBoundingClientRect());
    return {
      missionAboveResources: missionBounds.bottom <= resourceBounds.top,
      objectiveListUnclipped: objectiveList.scrollHeight <= objectiveList.clientHeight + 1,
      rowsContained: rowBounds.every(
        (row) => row.top >= missionBounds.top && row.bottom <= missionBounds.bottom + 0.5,
      ),
      measurements: {
        missionBottom: missionBounds.bottom,
        resourceTop: resourceBounds.top,
        rowBounds: rowBounds.map(({ top, bottom, height }) => ({ top, bottom, height })),
      },
    };
  });
  expect(narrowLayout, JSON.stringify(narrowLayout.measurements)).toMatchObject({
    missionAboveResources: true,
    objectiveListUnclipped: true,
    rowsContained: true,
  });
  await page.screenshot({ path: testInfo.outputPath('strategic-battery-six-row-layout-760.png') });
  await page.setViewportSize({ width: 1280, height: 720 });
}

async function measureCompactMissionLayout(page: Page) {
  return page.evaluate(() => {
    const mission = document.querySelector<HTMLElement>('.mission-panel');
    const map = document.querySelector<HTMLElement>('.tactical-map');
    const objectiveList = document.querySelector<HTMLElement>('#objective-list');
    const objectiveRows = [...document.querySelectorAll<HTMLElement>('#objective-list li')];
    if (!mission || !map || !objectiveList) throw new Error('Missing compact mission HUD elements.');
    const missionBounds = mission.getBoundingClientRect();
    const mapBounds = map.getBoundingClientRect();
    const rowBounds = objectiveRows.map((row) => {
      const bounds = row.getBoundingClientRect();
      const style = getComputedStyle(row);
      return {
        bottom: bounds.bottom,
        height: bounds.height,
        top: bounds.top,
        visible:
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          Number.parseFloat(style.opacity || '1') > 0,
        width: bounds.width,
      };
    });
    return {
      allRowsVisible: rowBounds.every(
        (row) =>
          row.visible &&
          row.width > 0 &&
          row.height > 0 &&
          row.top >= missionBounds.top &&
          row.bottom <= missionBounds.bottom + 0.5 &&
          row.top >= 0 &&
          row.bottom <= window.innerHeight,
      ),
      missionAboveMap: missionBounds.bottom <= mapBounds.top,
      objectiveListUnclipped: objectiveList.scrollHeight <= objectiveList.clientHeight + 1,
      measurements: {
        mapTop: mapBounds.top,
        missionBottom: missionBounds.bottom,
        objectiveListClientHeight: objectiveList.clientHeight,
        objectiveListScrollHeight: objectiveList.scrollHeight,
        rowBounds,
      },
    };
  });
}

async function engageBatteryTarget(
  page: Page,
  marker: Locator,
  testInfo: TestInfo,
  evidenceName: string,
): Promise<void> {
  const held = new Set<string>();
  let primary = false;
  let secondary = false;
  let photographed = false;
  try {
    for (let frame = 0; frame < 500 && Number(await marker.getAttribute('data-armor')) > 0; frame += 1) {
      await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const targetDistance = distance(pilot, target);
      const box = (await marker.isVisible()) ? await marker.boundingBox() : null;
      const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
      const aimable = point !== undefined && targetDistance < 60 && (await isCanvasPoint(page, point));
      await updateKeys(page, held, engagementKeys(pilot, target, targetDistance, aimable));

      let firePrimary = false;
      let fireSecondary = false;
      if (aimable && point) {
        await page.mouse.move(point.x, point.y);
        await page.clock.fastForward(20);
        const aimTarget = await page.locator('#aim-reticle').getAttribute('data-aim-target');
        firePrimary = aimTarget === 'hostile';
        fireSecondary = aimTarget === 'terrain' || aimTarget === 'hostile';
        if (!photographed && aimTarget === 'hostile') {
          photographed = true;
          await page.screenshot({ path: testInfo.outputPath(`${evidenceName}-targeted.png`) });
        }
      }
      if (firePrimary !== primary) {
        if (firePrimary) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        primary = firePrimary;
      }
      if (fireSecondary !== secondary) {
        if (fireSecondary) await page.mouse.down({ button: 'right' });
        else await page.mouse.up({ button: 'right' });
        secondary = fireSecondary;
      }
      await page.clock.fastForward(aimable ? 120 : 140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (primary) await page.mouse.up({ button: 'left' });
    if (secondary) await page.mouse.up({ button: 'right' });
  }
  expect(photographed, `${evidenceName} never became pointer-aimable`).toBe(true);
}

function engagementKeys(from: Position, to: Position, targetDistance: number, aimable: boolean): string[] {
  if (targetDistance > 30 || (!aimable && targetDistance > 14)) return movementKeys(from, to);
  if (targetDistance < 12) return movementKeys(to, from);
  return movementKeys(from, { x: from.x - (to.z - from.z), y: from.y, z: from.z + to.x - from.x });
}

async function expectMapDrawn(page: Page): Promise<void> {
  const map = page.locator('#map');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alpha = await map.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext('2d');
      return (
        context?.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data[3] ??
        0
      );
    });
    if (alpha > 0) return;
    await page.clock.fastForward(140);
  }
  throw new Error('The tactical overview did not draw the authored missile site.');
}

async function expectMissileSiteCueDrawn(page: Page): Promise<void> {
  const brightPixels = await page.locator('#map').evaluate((element: HTMLCanvasElement, center) => {
    const context = element.getContext('2d');
    if (!context) return 0;
    const centerX = (center.x / 512) * element.width;
    const centerY = element.height - (center.z / 512) * element.height;
    const radius = Math.max(24, Math.round(element.width * 0.055));
    const left = Math.max(0, Math.round(centerX - radius));
    const top = Math.max(0, Math.round(centerY - radius));
    const width = Math.min(element.width - left, radius * 2);
    const height = Math.min(element.height - top, radius * 2);
    const pixels = context.getImageData(left, top, width, height).data;
    let matches = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      if (pixels[index]! > 205 && pixels[index + 1]! > 210 && pixels[index + 2]! > 200) matches += 1;
    }
    return matches;
  }, SITE_CENTER);
  expect(
    brightPixels,
    'Expected the authored MISSILE SITE map label/outline near its world position',
  ).toBeGreaterThan(8);
}
