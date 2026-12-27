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

interface PickupUnderTest {
  readonly label: string;
  readonly position: Position;
  readonly confirmation?: string;
}

interface HoverProfile {
  readonly name: string;
  readonly generator: string;
  readonly rules: string;
  readonly width: string;
  readonly pickups: readonly PickupUnderTest[];
  readonly seed?: number;
  readonly recovery?: { readonly id: string; readonly label: string; readonly confirmation: string };
}

const PROFILES: readonly HoverProfile[] = [
  {
    name: 'Large',
    generator: '1.59.0',
    rules: '1.20.0',
    width: '512',
    pickups: [
      { label: 'Rescue airfield crew', position: { x: 142.5, y: 7, z: 192.5 } },
      { label: 'Retrieve base intelligence', position: { x: 222.5, y: 5, z: 364.5 } },
    ],
  },
  {
    name: 'Expanded',
    generator: '1.61.0',
    rules: '1.22.0',
    width: '256',
    pickups: [
      { label: 'Rescue airfield crew', position: { x: 40.5, y: 6, z: 88.5 } },
      { label: 'Retrieve base intelligence', position: { x: 232.5, y: 5.5, z: 114.5 } },
    ],
  },
  {
    name: 'Expanded Forest',
    generator: '1.62.0',
    rules: '1.23.0',
    width: '256',
    pickups: [
      { label: 'Rescue airfield crew', position: { x: 40.5, y: 6, z: 88.5 } },
      { label: 'Retrieve base intelligence', position: { x: 220.5, y: 6.5, z: 114.5 } },
    ],
  },
  {
    name: 'Expanded Desert Extra fine',
    generator: '1.63.0',
    rules: '1.24.0',
    width: '256',
    pickups: [
      { label: 'Rescue airfield crew', position: { x: 40.5, y: 6, z: 88.5 } },
      { label: 'Retrieve base intelligence', position: { x: 232.5, y: 5.75, z: 114.5 } },
    ],
  },
  {
    name: 'Expanded Forest Extra fine',
    generator: '1.64.0',
    rules: '1.25.0',
    width: '256',
    pickups: [
      { label: 'Rescue airfield crew', position: { x: 40.5, y: 6, z: 88.5 } },
      { label: 'Retrieve base intelligence', position: { x: 220.5, y: 6.25, z: 114.5 } },
    ],
  },
  {
    name: 'downed-pilot',
    generator: '1.70.0',
    rules: '1.31.0',
    width: '256',
    seed: 1,
    pickups: [],
    recovery: { id: 'rescue-downed-pilot', label: 'Evacuate downed pilot', confirmation: 'Pilot aboard' },
  },
];
const DESIRED_OFFSET = 2.1;

const horizontalDistance = (from: Position, to: Position): number => Math.hypot(to.x - from.x, to.z - from.z);

async function flightPosition(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

function engagementKeys(from: Position, to: Position): string[] {
  const separation = horizontalDistance(from, to);
  if (separation > 34) return movementKeys(from, to);
  if (separation < 17) return movementKeys(to, from);
  return movementKeys(from, { x: from.x - (to.z - from.z), y: from.y, z: from.z + to.x - from.x });
}

for (const profile of PROFILES) {
  const { pickups, recovery } = profile;
  test(`secures a wide ${profile.name} pickup from an ordinary off-center keyboard hover`, async ({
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
    await page.goto(
      `/?seed=${profile.seed ?? 42}&difficulty=relaxed&generator=${profile.generator}&rules=${profile.rules}`,
    );
    await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
    const status = page.locator('#sortie-status');
    await expect(status).toHaveAttribute('data-sortie-status', 'active');
    await expect(status).toHaveAttribute('data-generator-version', profile.generator);
    await expect(status).toHaveAttribute('data-rules-version', profile.rules);
    await expect(status).toHaveAttribute('data-world-width', profile.width);
    const rows = page.locator('#objective-list li');
    await expect(rows).toHaveCount(recovery ? 6 : 5);
    for (const pickup of pickups) {
      await expect(rows.filter({ hasText: pickup.label })).toHaveAttribute('data-objective-status', 'locked');
    }
    if (recovery) {
      await expect(rows.filter({ hasText: recovery.label })).toHaveAttribute(
        'data-objective-status',
        'locked',
      );
    }

    await pauseFlightClock(page);
    await page.locator('#game').focus();
    const held = new Set<string>();
    let primary = false;
    let secondary = false;
    let completedPickup: PickupUnderTest | undefined;
    const interactionOffsets: number[] = [];
    const interactionClearances: number[] = [];
    try {
      for (let frame = 0; frame < 1_500 && completedPickup === undefined; frame += 1) {
        await expect(status).toHaveAttribute('data-sortie-status', 'active');
        const current = await flightPosition(page);
        const waypointElement = page.locator('#waypoint-name');
        const waypointId = await waypointElement.getAttribute('data-waypoint-id');
        const waypoint = parsePosition(await waypointElement.getAttribute('data-waypoint-position'));
        const markers = await readThreatMarkers(page);
        const threat = markers.find(({ id, armor }) => id === waypointId && armor > 0);
        const pickup =
          recovery && waypointId === recovery.id
            ? { ...recovery, position: waypoint }
            : pickups.find(({ position }) => horizontalDistance(position, waypoint) < 0.5);
        let desired: string[];
        let aimPoint: { x: number; y: number } | undefined;
        let interacting = false;

        if (threat) {
          desired = engagementKeys(current, threat.position);
          if (threat.box && horizontalDistance(current, threat.position) < 60) {
            const candidate = {
              x: threat.box.x + threat.box.width / 2,
              y: threat.box.y + threat.box.height / 2,
            };
            if (await isCanvasPoint(page, candidate)) aimPoint = candidate;
          }
        } else if (pickup) {
          const target = {
            ...pickup.position,
            x: pickup.position.x + DESIRED_OFFSET,
          };
          const targetDistance = horizontalDistance(current, target);
          const actualOffset = horizontalDistance(current, pickup.position);
          desired = targetDistance > 0.45 ? movementKeys(current, target) : [];
          if (horizontalDistance(current, pickup.position) < 14) desired.push('Space');
          if (actualOffset >= 1.7 && actualOffset <= 2.5) {
            desired.push('e');
            interacting = true;
          }
        } else {
          const separation = horizontalDistance(current, waypoint);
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
        if (!pickup || !interacting) continue;
        const row = rows.filter({ hasText: pickup.label });
        const progress = (await row.locator('.objective-progress').textContent()) ?? '';
        if (!progress.includes('%') && progress !== (pickup.confirmation ?? 'Secured')) continue;
        const measured = await flightPosition(page);
        interactionOffsets.push(horizontalDistance(measured, pickup.position));
        interactionClearances.push(Number.parseFloat((await page.locator('#clearance').textContent()) ?? ''));
        await expect(page.locator('#flight-mode')).toHaveText('Low hover');
        if ((await row.getAttribute('data-objective-status')) === 'complete') {
          completedPickup = pickup;
          await page.screenshot({ path: testInfo.outputPath('wide-hover-pad-off-center-secured.png') });
        }
      }
    } finally {
      await updateKeys(page, held, []);
      if (primary) await page.mouse.up({ button: 'left' });
      if (secondary) await page.mouse.up({ button: 'right' });
      await page.clock.resume();
    }

    expect(completedPickup, 'Expected one unlocked pickup to be secured').toBeDefined();
    expect(interactionOffsets.length).toBeGreaterThan(0);
    expect(Math.min(...interactionOffsets)).toBeGreaterThanOrEqual(1.7);
    expect(Math.max(...interactionOffsets)).toBeLessThanOrEqual(2.5);
    expect(Math.max(...interactionClearances)).toBeLessThanOrEqual(4.5);
    const completedRow = rows.filter({ hasText: completedPickup!.label });
    await expect(completedRow).toHaveAttribute('data-objective-status', 'complete');
    await expect(completedRow.locator('.objective-progress')).toHaveText(
      completedPickup!.confirmation ?? 'Secured',
    );
    if (recovery) {
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
      await page.reload();
      await expect(page.locator('#loading')).toBeHidden({ timeout: 120_000 });
      await expect(completedRow.locator('.objective-progress')).toHaveText(recovery.confirmation);
    }
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('briefs the POW, pilot and crash-site recovery variants', async ({ page }) => {
  test.setTimeout(240_000);
  for (const [seed, kind, label] of [
    [42, 'prisoner-of-war', 'Rescue prisoner of war'],
    [16, 'downed-pilot', 'Evacuate downed pilot'],
    [17, 'crash-black-box', 'Recover crash-site black box'],
  ] as const) {
    await page.goto(`/?seed=${seed}&difficulty=relaxed&rules=1.31.0`);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.70.0');
    const row = page.locator(`#objective-list li[data-recovery-kind="${kind}"]`);
    await expect(row.getByText(label, { exact: true })).toBeVisible();
    await expect(row).toHaveAttribute('data-objective-status', 'locked');
  }
});
