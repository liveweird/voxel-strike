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

for (const { seed, generator, biome } of [
  { seed: 42, generator: '1.20.0', biome: 'desert' },
  { seed: 43, generator: '1.20.0', biome: 'desert' },
  { seed: 42, generator: '1.22.0', biome: 'forest' },
] as const) {
  test(`completes ${biome} seed ${seed} through visible controls and restores the success debrief`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });

    // Control browser time so the same input sequence can run on slow software renderers.
    // Every clock advance runs the ordinary render loop and its bounded fixed-tick catch-up.
    await page.clock.install();
    await page.goto(
      biome === 'desert' ? `/?seed=${seed}` : `/?seed=${seed}&generator=${generator}&rules=1.40.0`,
    );
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
      timeout: 45_000,
    });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.40.0');
    const patrolName = await page
      .locator('.target-indicator[data-threat-id="patrol-scout"]')
      .getAttribute('title');
    if (seed === 43) {
      expect(patrolName).toBe('T-72');
      const spawn = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      expect(spawn.x).toBeGreaterThan(90);
      expect(spawn.z).toBeGreaterThan(80);
      await page.screenshot({ path: testInfo.outputPath('ridge-outpost-start.png') });
    }
    await pauseFlightClock(page);

    const held = new Set<string>();
    let primary = false;
    let secondary = false;
    try {
      for (let frame = 0; frame < 520; frame += 1) {
        const status = await page.locator('#sortie-status').getAttribute('data-sortie-status');
        if (status !== 'active') break;
        const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
        const threats = (await readThreatMarkers(page))
          .filter(({ armor }) => armor > 0)
          .sort((left, right) => distance(position, left.position) - distance(position, right.position));
        const threat = threats[0];
        let desired: string[] = [];
        let firePrimary = false;
        let fireSecondary = false;
        let aimPoint: { x: number; y: number } | undefined;
        if (threat) {
          const threatDistance = distance(position, threat.position);
          desired = engagementKeys(position, threat.position, threatDistance);
          if (threat.box && threatDistance < 60) {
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
          const waypointDistance = distance(position, waypoint);
          const hover = waypointDistance < 14;
          if (waypointDistance > 3) desired = movementKeys(position, waypoint);
          if (hover) desired.push('Space', 'e');
        }
        await updateKeys(page, held, desired);
        if (aimPoint) {
          await page.mouse.move(aimPoint.x, aimPoint.y);
          // Let the normal render/simulation boundary consume the pointer before deciding to fire.
          await page.clock.fastForward(20);
          const aimTarget = await page.locator('#aim-reticle').getAttribute('data-aim-target');
          firePrimary = aimTarget === 'hostile';
          fireSecondary = aimTarget === 'terrain' || (aimTarget === 'hostile' && (threat?.armor ?? 0) >= 50);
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
      await page.clock.resume();
    }
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'succeeded');
    await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
    await expect(page.locator('#debrief-summary')).toContainText(`Seed ${seed} · Standard`);
    await expect(page.locator('#debrief-armor')).toHaveText(
      (await page.locator('#armor').getAttribute('data-resource-armor'))!,
    );
    await expect(page.locator('#debrief-cannon')).toHaveText(
      (await page.locator('#cannon-ammo').getAttribute('data-resource-cannon'))!,
    );
    await expect(page.locator('#debrief-terrain')).toHaveText(
      (await page.locator('#terrain-edits').getAttribute('data-removed-voxels'))!,
    );
    await expect(page.locator('#debrief-supplies')).toHaveText('0/2');
    await expect(page.locator('#debrief-scout-row')).toBeVisible();
    await expect(page.locator('#debrief-scout-label')).toHaveText(`${patrolName} patrol`);
    await expect(page.locator('#debrief-threats')).toHaveText('5/5');
    await expect(page.locator('#debrief-scout')).toHaveText('Disabled');
    const debriefScout = await page.locator('#debrief-scout').textContent();
    const debriefSupplies = await page.locator('#debrief-supplies').textContent();
    await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(3);
    await page.screenshot({ path: testInfo.outputPath('sortie-complete.png') });
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    const terminalTick = await page.locator('#save-state').getAttribute('data-saved-tick');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
    await expect(page.getByRole('dialog', { name: 'Operation complete' })).toBeVisible();
    await expect(page.locator('#debrief-scout')).toHaveText(debriefScout!);
    await expect(page.locator('#debrief-scout-label')).toHaveText(`${patrolName} patrol`);
    await expect(page.locator('#debrief-supplies')).toHaveText(debriefSupplies!);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.40.0');
    await expect(page.locator('#objective-list li[data-objective-status="complete"]')).toHaveCount(3);
    await expect(page.locator('#save-state')).toHaveAttribute('data-saved-tick', terminalTick!);
    await page.getByRole('button', { name: 'Restart sortie' }).click();
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-seed', String(seed));
    await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '100');
    await page.getByRole('button', { name: 'Random sortie seed' }).click();
    await expect(page.locator('#sortie-status')).not.toHaveAttribute('data-seed', String(seed));
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

test('retains the published detailed ridge approach through ordinary flight controls', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  await page.clock.install();
  await page.goto('/?seed=43&difficulty=relaxed&generator=1.6.0&rules=1.4.0');
  const status = page.locator('#sortie-status');
  await expect(status).toHaveAttribute('data-sortie-status', 'active', { timeout: 45_000 });
  await expect(status).toHaveAttribute('data-generator-version', '1.6.0');
  await expect(status).toHaveAttribute('data-rules-version', '1.4.0');
  await pauseFlightClock(page);

  const held = new Set<string>();
  const ridgeApproach = { x: 65, y: 12, z: 52 };
  let reachedRidge = false;
  try {
    for (let frame = 0; frame < 160; frame += 1) {
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      if (distance(position, ridgeApproach) < 24) {
        reachedRidge = true;
        break;
      }
      await updateKeys(page, held, movementKeys(position, ridgeApproach));
      await page.clock.fastForward(140);
    }
    expect(reachedRidge).toBe(true);
    await expect(status).toHaveAttribute('data-sortie-status', 'active');
    await page.screenshot({ path: testInfo.outputPath('ridge-outpost-approach.png') });
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  expect(errors, errors.join('\n')).toEqual([]);
});

function distance(from: Position, to: Position): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function engagementKeys(from: Position, target: Position, targetDistance: number): string[] {
  if (targetDistance > 34) return movementKeys(from, target);
  if (targetDistance < 17) return movementKeys(target, from);
  const deltaX = target.x - from.x;
  const deltaZ = target.z - from.z;
  return movementKeys(from, { x: from.x - deltaZ, y: from.y, z: from.z + deltaX });
}

test('enemy fire can end a sortie and the failed debrief offers a fresh attempt', async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 760, height: 600 });
  await page.clock.install();
  await page.goto('/?seed=42');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await pauseFlightClock(page);
  const held = new Set<string>();
  let sawDamageFeedback = false;
  let sawLowResourceAdvisory = false;
  try {
    for (let frame = 0; frame < 360; frame += 1) {
      if ((await page.locator('#sortie-status').getAttribute('data-sortie-status')) !== 'active') break;
      const position = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const waypoint = parsePosition(
        await page.locator('#waypoint-name').getAttribute('data-waypoint-position'),
      );
      const distance = Math.hypot(waypoint.x - position.x, waypoint.z - position.z);
      // Enter the defense perimeter and hold position without firing back.
      await updateKeys(page, held, distance > 12 ? movementKeys(position, waypoint) : []);
      await page.clock.fastForward(140);
      const armor = Number(await page.locator('#armor').getAttribute('data-resource-armor'));
      if (!sawLowResourceAdvisory && armor > 0 && armor <= 30) {
        const advisory = page.locator('#resource-advisory');
        await expect(advisory).toBeVisible();
        await expect(advisory).toHaveAttribute('data-resource', 'armor');
        await expect(advisory).toContainText('Low armor');
        await expect(page.locator('#resource-advisory-live')).toHaveText('Low armor · Supply');
        await expect(advisory).toHaveAttribute('data-supply-id', /supply-/);
        await expect(page.locator('#resource-advisory-arrow')).toHaveAttribute('style', /rotate\(.+rad\)/);
        await expect(page.locator('#resource-advisory-arrow')).toHaveAttribute(
          'aria-label',
          /^Supply direction (forward(-right|-left)?|right|back(-right|-left)?|left)$/,
        );
        await expect(page.locator('#resource-advisory-distance')).toHaveText(/^\d+ m$/);
        const compactLayout = await page.evaluate(() => {
          const resources = document.querySelector('.resources')?.getBoundingClientRect();
          const mission = document.querySelector('.mission-panel')?.getBoundingClientRect();
          if (!resources || !mission) throw new Error('Missing compact HUD panels');
          return {
            resourcesContained:
              resources.left >= 0 &&
              resources.right <= window.innerWidth &&
              resources.top >= 0 &&
              resources.bottom <= window.innerHeight,
            panelsSeparated:
              resources.top >= mission.bottom ||
              resources.left >= mission.right ||
              mission.left >= resources.right,
          };
        });
        expect(compactLayout).toEqual({ resourcesContained: true, panelsSeparated: true });
        await page.screenshot({ path: testInfo.outputPath('sortie-low-armor-advisory.png') });
        sawLowResourceAdvisory = true;
      }
      if (
        !sawDamageFeedback &&
        Number(
          await page.locator('#damage-feedback').evaluate((element: HTMLElement) => element.style.opacity),
        ) > 0
      ) {
        sawDamageFeedback = true;
        await page.screenshot({ path: testInfo.outputPath('sortie-damage-feedback.png') });
      }
    }
  } finally {
    await updateKeys(page, held, []);
    await page.clock.resume();
  }
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'failed');
  await expect(page.getByRole('dialog', { name: 'Aircraft destroyed' })).toBeVisible();
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '0');
  await expect(page.locator('#resource-advisory')).toBeHidden();
  await expect(page.locator('#resource-advisory-live')).toHaveText('');
  await expect(page.locator('#debrief-armor')).toHaveText('0');
  await expect(page.locator('#debrief-supplies')).toHaveText('0/2');
  expect(sawDamageFeedback).toBe(true);
  expect(sawLowResourceAdvisory).toBe(true);
  expect(
    Number(await page.locator('#damage-feedback').evaluate((element: HTMLElement) => element.style.opacity)),
  ).toBe(0);
  await page.getByRole('button', { name: 'Restart sortie' }).click();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active');
  await expect(page.locator('#armor')).toHaveAttribute('data-resource-armor', '100');
  await expect(page.locator('#resource-advisory')).toBeHidden();
  expect(
    Number(await page.locator('#damage-feedback').evaluate((element: HTMLElement) => element.style.opacity)),
  ).toBe(0);
});
