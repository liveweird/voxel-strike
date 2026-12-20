import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

import {
  isCanvasPoint,
  movementKeys,
  parsePosition,
  pauseFlightClock,
  readThreatMarkers,
  updateKeys,
  type Position,
} from './flight-driver';

interface StrategicActor {
  readonly id: string;
  readonly equipment: string;
  readonly title: string;
  readonly armor: number;
}

const OSA: StrategicActor = {
  id: 'turret-north',
  equipment: '9k33-osa',
  title: '9K33 Osa',
  armor: 64,
};
const SCUD: StrategicActor = {
  id: 'turret-watch',
  equipment: 'scud-b',
  title: 'Scud-B',
  armor: 80,
};
const S300: StrategicActor = {
  id: 'turret-watch',
  equipment: 's-300ps',
  title: 'S-300PS',
  armor: 75,
};
const GRAD: StrategicActor = {
  id: 'turret-south',
  equipment: 'bm-21-grad',
  title: 'BM-21 Grad',
  armor: 65,
};

test('disables the required Osa and passive Scud pair and restores objective progress', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors = collectBrowserErrors(page);
  await page.clock.install();
  await page.goto('/?seed=67&difficulty=relaxed&generator=1.12.0&rules=1.7.0');
  await expectStrategicSortie(page, '1.12.0');
  const osa = await expectStrategicActor(page, OSA);
  const scud = await expectStrategicActor(page, SCUD);
  const destroyObjective = page
    .locator('#objective-list li')
    .filter({ hasText: 'Disable defense and launcher' });
  await expect(destroyObjective).toContainText('0/2');
  await expect(page.locator('#waypoint-name')).toHaveText('Scud-B');
  await pauseFlightClock(page);
  await page.locator('#game').focus();

  await engageWithPointer(page, scud, testInfo, 'scud-b');
  await expect(scud).toHaveAttribute('data-armor', '0');
  await expect(scud).toBeHidden();
  await expect(destroyObjective).toContainText('1/2');
  await expect(page.locator('#waypoint-name')).toHaveText('9K33 Osa');

  expect(await captureDefensePressure(page, osa, testInfo)).toBe(true);
  await engageWithPointer(page, osa, testInfo, 'osa');
  await expect(osa).toHaveAttribute('data-armor', '0');
  await expect(osa).toBeHidden();
  await expect(destroyObjective).toHaveAttribute('data-objective-status', 'complete');
  await expect(destroyObjective).toContainText('2/2');

  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const savedTick = await page.locator('#save-state').getAttribute('data-saved-tick');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(scud).toHaveAttribute('data-armor', '0');
  await expect(osa).toHaveAttribute('data-armor', '0');
  await expect(destroyObjective).toHaveAttribute('data-objective-status', 'complete');
  await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', savedTick!);
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.12.0');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.7.0');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('completes and restores an extra-fine S-300PS and Grad strategic sortie', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const errors = collectBrowserErrors(page);
  await page.clock.install();
  await page.goto('/?seed=10&difficulty=relaxed&generator=1.13.0&rules=1.7.0');
  await expectStrategicSortie(page, '1.13.0');
  const s300 = await expectStrategicActor(page, S300);
  const grad = await expectStrategicActor(page, GRAD);
  await expect(page.locator('#waypoint-name')).toHaveText('S-300PS');
  await pauseFlightClock(page);

  expect(await completeSortie(page, testInfo)).toBe(true);
  await page.clock.resume();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'succeeded');
  await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
  await expect(page.locator('#debrief-threats')).toHaveText('5/5');
  await expect(s300).toHaveAttribute('data-armor', '0');
  await expect(grad).toHaveAttribute('data-armor', '0');
  await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(3);
  await page.screenshot({ path: testInfo.outputPath('strategic-sortie-complete.png') });
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const terminalTick = await page.locator('#save-state').getAttribute('data-saved-tick');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
  await expect(s300).toHaveAttribute('data-armor', '0');
  await expect(grad).toHaveAttribute('data-armor', '0');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.13.0');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.7.0');
  await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', terminalTick!);
  expect(errors, errors.join('\n')).toEqual([]);
});

async function expectStrategicSortie(page: Page, generator: string): Promise<void> {
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.7.0');
  await expect(page.locator('#objective-list')).toContainText('Disable defense and launcher');
  await expect(page.locator('#mission-brief')).toContainText('Watch for ground and air patrols.');
  await expect(page.locator('#scout-key')).toHaveText('Patrol');
  await expect(page.locator('#air-key')).toHaveText('Air');
}

async function captureDefensePressure(page: Page, defense: Locator, testInfo: TestInfo): Promise<boolean> {
  const held = new Set<string>();
  try {
    for (let frame = 0; frame < 220; frame += 1) {
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await defense.getAttribute('data-world-position'));
      const targetDistance = distance(pilot, target);
      await updateKeys(
        page,
        held,
        targetDistance > 28
          ? movementKeys(pilot, target)
          : engagementKeys(pilot, target, targetDistance, true),
      );
      await page.clock.fastForward(140);
      if (targetDistance <= 45 && (await defense.isVisible())) {
        await page.screenshot({ path: testInfo.outputPath('strategic-defense-pressure.png') });
        return true;
      }
    }
    return false;
  } finally {
    await updateKeys(page, held, []);
  }
}

async function expectStrategicActor(page: Page, actor: StrategicActor): Promise<Locator> {
  const marker = page.locator(`.target-indicator[data-threat-id="${actor.id}"]`);
  await expect(marker).toHaveAttribute('data-threat-kind', 'ground');
  await expect(marker).toHaveAttribute('data-equipment', actor.equipment);
  await expect(marker).toHaveAttribute('title', actor.title);
  await expect(marker).toHaveAttribute('data-armor', String(actor.armor));
  return marker;
}

async function engageWithPointer(
  page: Page,
  marker: Locator,
  testInfo: TestInfo,
  evidenceName: string,
): Promise<void> {
  const held = new Set<string>();
  let firing = false;
  let photographed = false;
  try {
    for (let frame = 0; frame < 300; frame += 1) {
      if (Number(await marker.getAttribute('data-armor')) === 0) break;
      expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const targetDistance = distance(pilot, target);
      const box = await marker.boundingBox();
      const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
      const aimable = point && targetDistance < 50 && (await isCanvasPoint(page, point));
      await updateKeys(page, held, engagementKeys(pilot, target, targetDistance, Boolean(point)));
      if (aimable) {
        await page.mouse.move(point.x, point.y);
        await page.clock.fastForward(17);
        if (
          !photographed &&
          (await page.locator('#aim-reticle').getAttribute('data-cannon-feedback')) === 'clear'
        ) {
          await page.screenshot({ path: testInfo.outputPath(`${evidenceName}-targeted.png`) });
          photographed = true;
        }
      }
      if (Boolean(aimable) !== firing) {
        if (aimable) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        firing = Boolean(aimable);
      }
      await page.clock.fastForward(aimable ? 120 : 140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (firing) await page.mouse.up({ button: 'left' });
  }
  expect(photographed).toBe(true);
}

async function completeSortie(page: Page, testInfo: TestInfo): Promise<boolean> {
  const held = new Set<string>();
  let primary = false;
  let secondary = false;
  let strategicPhotographed = false;
  try {
    for (let frame = 0; frame < 600; frame += 1) {
      if ((await page.locator('#sortie-status').getAttribute('data-sortie-status')) !== 'active') break;
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const threats = (await readThreatMarkers(page))
        .filter(({ armor }) => armor > 0)
        .sort((left, right) => distance(pilot, left.position) - distance(pilot, right.position));
      const threat = threats[0];
      let desired: string[] = [];
      let firePrimary = false;
      let fireSecondary = false;
      let aimPoint: { x: number; y: number } | undefined;
      if (threat) {
        const targetDistance = distance(pilot, threat.position);
        desired = engagementKeys(pilot, threat.position, targetDistance, Boolean(threat.box));
        if (threat.box && targetDistance < 60) {
          const candidate = {
            x: threat.box.x + threat.box.width / 2,
            y: threat.box.y + threat.box.height / 2,
          };
          if (await isCanvasPoint(page, candidate)) aimPoint = candidate;
        }
      } else {
        const waypoint = parsePosition(
          await page.locator('#waypoint-name').getAttribute('data-waypoint-position'),
        );
        const waypointDistance = distance(pilot, waypoint);
        if (waypointDistance > 3) desired = movementKeys(pilot, waypoint);
        if (waypointDistance < 14) desired.push('Space', 'e');
      }
      await updateKeys(page, held, desired);
      if (aimPoint) {
        await page.mouse.move(aimPoint.x, aimPoint.y);
        await page.clock.fastForward(20);
        const target = await page.locator('#aim-reticle').getAttribute('data-aim-target');
        firePrimary = target === 'hostile';
        fireSecondary = target === 'terrain' || (target === 'hostile' && (threat?.armor ?? 0) >= 50);
        if (
          !strategicPhotographed &&
          (threat?.id === 'turret-south' || threat?.id === 'turret-watch') &&
          (await page.locator('#aim-reticle').getAttribute('data-cannon-feedback')) === 'clear'
        ) {
          await page.screenshot({ path: testInfo.outputPath('strategic-target-engagement.png') });
          strategicPhotographed = true;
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
      await page.clock.fastForward(aimPoint ? 120 : 140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (primary) await page.mouse.up({ button: 'left' });
    if (secondary) await page.mouse.up({ button: 'right' });
  }
  return strategicPhotographed;
}

function engagementKeys(
  pilot: Position,
  target: Position,
  targetDistance: number,
  visible: boolean,
): string[] {
  if (targetDistance > 34 || !visible) return movementKeys(pilot, target);
  if (targetDistance < 17) return movementKeys(target, pilot);
  const deltaX = target.x - pilot.x;
  const deltaZ = target.z - pilot.z;
  return movementKeys(pilot, { x: pilot.x - deltaZ, y: pilot.y, z: pilot.z + deltaX });
}

function distance(from: Position, to: Position): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}
