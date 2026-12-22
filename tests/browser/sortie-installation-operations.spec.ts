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

const distance = (from: Position, to: Position): number => Math.hypot(to.x - from.x, to.z - from.z);

async function flightPosition(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

function engagementKeys(from: Position, to: Position): string[] {
  const separation = distance(from, to);
  if (separation > 34) return movementKeys(from, to);
  if (separation < 17) return movementKeys(to, from);
  return movementKeys(from, { x: from.x - (to.z - from.z), y: from.y, z: from.z + to.x - from.x });
}

test('clears two installation objectives, secures their pickups and restores the extracted operation', async ({
  page,
}, testInfo) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.40.0&rules=1.13.0');
  const status = page.locator('#sortie-status');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
  await expect(status).toHaveAttribute('data-sortie-status', 'active');
  const rows = page.locator('#objective-list li');
  await expect(rows).toHaveCount(5);
  await expect(rows.filter({ hasText: 'Rescue airfield crew' })).toHaveAttribute(
    'data-objective-status',
    'locked',
  );
  await expect(rows.filter({ hasText: 'Retrieve base intelligence' })).toHaveAttribute(
    'data-objective-status',
    'locked',
  );
  await expect(page.locator('#interaction-hint')).toBeEmpty();
  await pauseFlightClock(page);
  const held = new Set<string>();
  let primary = false;
  let secondary = false;
  let sawUnlockedPickup = false;
  let sawSecuredPickup = false;
  try {
    // The seeded forward cache stays on the installation approach road.
    const supply = { x: 64.5, y: 7.25, z: 169.5 };
    const startingCannon = Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'));
    for (let frame = 0; frame < 220; frame += 1) {
      const currentAmmo = Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'));
      if (currentAmmo > startingCannon) break;
      const current = await flightPosition(page);
      const separation = distance(current, supply);
      const desired = separation > 2.5 ? movementKeys(current, supply) : [];
      if (separation < 14) desired.push('Space', 'e');
      await updateKeys(page, held, desired);
      await page.clock.fastForward(140);
    }
    expect(Number(await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'))).toBeGreaterThan(
      startingCannon,
    );
    await updateKeys(page, held, []);
    for (let frame = 0; frame < 1100; frame += 1) {
      if ((await status.getAttribute('data-sortie-status')) !== 'active') break;
      const current = await flightPosition(page);
      const waypointElement = page.locator('#waypoint-name');
      const waypointId = await waypointElement.getAttribute('data-waypoint-id');
      const waypoint = parsePosition(await waypointElement.getAttribute('data-waypoint-position'));
      const markers = await readThreatMarkers(page);
      const threat = markers.find(({ id, armor }) => id === waypointId && armor > 0);
      let desired: string[];
      let aimPoint: { x: number; y: number } | undefined;
      if (threat) {
        desired = engagementKeys(current, threat.position);
        if (threat.box && distance(current, threat.position) < 60) {
          const candidate = {
            x: threat.box.x + threat.box.width / 2,
            y: threat.box.y + threat.box.height / 2,
          };
          if (await isCanvasPoint(page, candidate)) aimPoint = candidate;
        }
      } else {
        const separation = distance(current, waypoint);
        // The rotor footprint must be centered within the flat pickup pad. Near
        // cliff edges, a low hover can still be too high for the interaction.
        desired = separation > 0.8 ? movementKeys(current, waypoint) : [];
        if (separation < 14) desired.push('Space', 'e');
      }
      await updateKeys(page, held, desired);
      let firePrimary = false;
      let fireSecondary = false;
      if (aimPoint) {
        await page.mouse.move(aimPoint.x, aimPoint.y);
        await page.clock.fastForward(20);
        const aimTarget = await page.locator('#aim-reticle').getAttribute('data-aim-target');
        firePrimary = aimTarget === 'hostile';
        fireSecondary = aimTarget === 'terrain' || (aimTarget === 'hostile' && (threat?.armor ?? 0) >= 70);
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
      await page.clock.fastForward(aimPoint ? 120 : 140);
      const states = await rows.evaluateAll((elements) =>
        elements.map((row) => ({
          status: (row as HTMLElement).dataset.objectiveStatus,
          label: row.textContent,
        })),
      );
      const pickups = states.filter(({ label }) => label?.includes('Rescue') || label?.includes('Retrieve'));
      if (!sawUnlockedPickup && pickups.some(({ status }) => status === 'pending')) {
        sawUnlockedPickup = true;
        await page.screenshot({ path: testInfo.outputPath('installation-pickup-unlocked.png') });
      }
      if (!sawSecuredPickup && pickups.some(({ status }) => status === 'complete')) {
        sawSecuredPickup = true;
        await page.screenshot({ path: testInfo.outputPath('installation-pickup-secured.png') });
      }
    }
  } finally {
    await updateKeys(page, held, []);
    if (primary) await page.mouse.up({ button: 'left' });
    if (secondary) await page.mouse.up({ button: 'right' });
    await page.clock.resume();
  }
  expect(sawUnlockedPickup).toBe(true);
  expect(sawSecuredPickup).toBe(true);
  await expect(status).toHaveAttribute('data-sortie-status', 'succeeded');
  await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(5);
  await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
  await expect(page.locator('#debrief-supplies')).toHaveText('1/2');
  await page.screenshot({ path: testInfo.outputPath('installation-operation-complete.png') });
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
  await expect(status).toHaveAttribute('data-sortie-status', 'succeeded');
  await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(5);
  expect(errors, errors.join('\n')).toEqual([]);
});
