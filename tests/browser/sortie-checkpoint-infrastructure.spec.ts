import { expect, test } from '@playwright/test';
import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  readThreatMarkers,
  updateKeys,
  type Position,
} from './flight-driver';

// Real 1.58 seed-42 guard hut roof. The generator regression pins its owned structure;
// the ordinary orthographic HUD markers provide a screen-space reference while flying.
const HUT: Position = { x: 192.5, y: 10.5, z: 214.5 };
const VIEW_HEIGHT = 44;
const CAMERA_BETA = Math.PI / 3.25;

function projectRelative(point: Position, anchor: Position, screen: { x: number; y: number }, scale: number) {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const dz = point.z - anchor.z;
  return {
    x: screen.x - ((dx + dz) / Math.SQRT2) * scale,
    y: screen.y + (((dx - dz) / Math.SQRT2) * Math.cos(CAMERA_BETA) - dy * Math.sin(CAMERA_BETA)) * scale,
  };
}

test('approaches and damages a generated roadside hut, then reloads the committed Large sortie', async ({
  page,
}, testInfo) => {
  test.setTimeout(600_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.58.0&rules=1.19.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-generator-version', '1.58.0');
  await expect(status).toHaveAttribute('data-world-width', '512');
  await expect(page.locator('#game')).toHaveAttribute('data-camera-framing', 'standard');
  const terrainEdits = page.locator('#terrain-edits');
  const rockets = page.locator('#rockets');
  const initialRockets = Number(await rockets.getAttribute('data-resource-rockets'));
  expect(Number(await terrainEdits.getAttribute('data-removed-voxels'))).toBe(0);
  await pauseFlightClock(page);
  await page.locator('#game').focus();
  const canvas = await page.locator('#game').boundingBox();
  if (!canvas) throw new Error('Expected the visible flight canvas.');
  const scale = canvas.height / VIEW_HEIGHT;
  const held = new Set<string>();
  let fired = false;
  try {
    for (let frame = 0; frame < 500 && !fired; frame += 1) {
      await expect(status).toHaveAttribute('data-sortie-status', 'active');
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const separation = Math.hypot(HUT.x - position.x, HUT.z - position.z);
      const markers = (await readThreatMarkers(page))
        .filter(({ box, armor }) => box !== undefined && armor > 0)
        .sort(
          (left, right) =>
            Math.hypot(left.position.x - HUT.x, left.position.z - HUT.z) -
            Math.hypot(right.position.x - HUT.x, right.position.z - HUT.z),
        );
      const anchor = markers[0];
      const point = anchor?.box
        ? projectRelative(
            HUT,
            anchor.position,
            { x: anchor.box.x + anchor.box.width / 2, y: anchor.box.y + anchor.box.height / 2 },
            scale,
          )
        : undefined;
      const canAim =
        point !== undefined &&
        separation >= 12 &&
        separation < 25 &&
        point.y > canvas.y + 48 &&
        point.y < canvas.y + canvas.height - 100 &&
        (await isCanvasPoint(page, point));
      if (canAim && point) {
        await updateKeys(page, held, []);
        await page.mouse.move(point.x, point.y);
        await page.screenshot({ path: testInfo.outputPath('large-checkpoint-hut-intact.png') });
        await page.mouse.down({ button: 'right' });
        await page.clock.fastForward(140);
        await page.mouse.up({ button: 'right' });
        fired = true;
      } else {
        await updateKeys(
          page,
          held,
          separation < 12 ? movementKeys(HUT, position) : movementKeys(position, HUT),
        );
        await page.clock.fastForward(140);
      }
    }
  } finally {
    await updateKeys(page, held, []);
  }
  expect(fired).toBe(true);
  expect(Number(await rockets.getAttribute('data-resource-rockets'))).toBe(initialRockets - 1);
  for (
    let frame = 0;
    frame < 180 && Number(await terrainEdits.getAttribute('data-removed-voxels')) === 0;
    frame += 1
  ) {
    await page.clock.fastForward(140);
  }
  const removed = Number(await terrainEdits.getAttribute('data-removed-voxels'));
  expect(removed).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('large-checkpoint-hut-damaged.png') });
  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const savedRemoved = await terrainEdits.getAttribute('data-removed-voxels');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
  await expect(status).toHaveAttribute('data-generator-version', '1.58.0');
  await expect(terrainEdits).toHaveAttribute('data-removed-voxels', savedRemoved!);
  expect(errors, errors.join('\n')).toEqual([]);
});
