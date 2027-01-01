import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';
import { installMockGamepad, setGamepad } from './gamepad-fixture';

interface EngagementEvidence {
  readonly cannonClear: boolean;
  readonly hostileCue: boolean;
  readonly photographed: boolean;
}

test('tracks a moving Tunguska, destroys it with ordinary controls and restores the wreck', async ({
  page,
}, testInfo) => {
  test.setTimeout(210_000);
  const errors = collectBrowserErrors(page);
  await page.clock.install();
  await page.goto('/?seed=3&difficulty=relaxed&generator=1.10.0&rules=1.6.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.10.0');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.6.0');
  await expect(page.locator('#scout-key')).toHaveText('Patrol');
  await expect(page.locator('#air-key')).toHaveText('Air');
  await expect(page.locator('#objective-list')).toContainText('Disable defenses');

  const tunguska = page.locator('.target-indicator[data-threat-id="patrol-scout"]');
  await expect(tunguska).toHaveAttribute('data-threat-kind', 'patrol');
  await expect(tunguska).toHaveAttribute('data-equipment', '2k22-tunguska-m');
  await expect(tunguska).toHaveAttribute('title', 'Tunguska-M');
  await expect(tunguska).toHaveAttribute('data-armor', '60');
  await pauseFlightClock(page);
  await page.locator('#performance-panel summary').click();
  await page.locator('#game').focus();

  const firstPosition = parsePosition(await tunguska.getAttribute('data-world-position'));
  for (let frame = 0; frame < 8; frame += 1) await page.clock.fastForward(140);
  const movedPosition = parsePosition(await tunguska.getAttribute('data-world-position'));
  expect(Math.hypot(movedPosition.x - firstPosition.x, movedPosition.z - firstPosition.z)).toBeGreaterThan(
    0.1,
  );

  const evidence = await engageWithPointer(page, tunguska, testInfo, 'tunguska');
  expect(evidence).toEqual({ cannonClear: true, hostileCue: true, photographed: true });
  await expect(tunguska).toHaveAttribute('data-armor', '0');
  await expect(tunguska).toBeHidden();
  const destroyedPosition = await tunguska.getAttribute('data-world-position');
  await page.screenshot({ path: testInfo.outputPath('tunguska-wreck.png') });

  await page.clock.resume();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const effects = await readPausedEffects(page);
  expect(effects.activeWrecks).toBeGreaterThan(0);
  expect(effects.particleSystems).toBeGreaterThan(0);
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  await page.reload();
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(tunguska).toHaveAttribute('data-armor', '0');
  await expect(tunguska).toHaveAttribute('data-world-position', destroyedPosition!);
  await expect(tunguska).toBeHidden();
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.10.0');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', '1.6.0');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect((await readPausedEffects(page)).activeWrecks).toBe(0);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('distinguishes and disables infantry and armored defenses through the normal HUD', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors = collectBrowserErrors(page);
  await installMockGamepad(page);
  await page.clock.install();
  await page.goto('/?seed=0&difficulty=relaxed&generator=1.11.0&rules=1.6.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.11.0');
  const initialCannon = await page.locator('#cannon-ammo').getAttribute('data-resource-cannon');

  const igla = page.locator('.target-indicator[data-threat-id="turret-south"]');
  const bmp = page.locator('.target-indicator[data-threat-id="turret-watch"]');
  const bmpHealth = bmp.getByRole('progressbar', { name: 'BMP-2 armor' });
  await expectGroundIdentity(igla, 'igla', 'Igla infantry', 36);
  await expectGroundIdentity(bmp, 'bmp-2', 'BMP-2', 72);
  await expect(bmpHealth).toBeHidden();
  await pauseFlightClock(page);
  await page.locator('#game').focus();

  const gamepadArmor = await hitGroundTargetWithGamepad(page, bmp);
  expect(gamepadArmor).toBeLessThan(72);
  expect(gamepadArmor).toBeGreaterThan(0);
  await expect(bmpHealth).toBeVisible();
  await expect(bmpHealth).toHaveAttribute('aria-valuemax', '72');
  await expect(bmpHealth).toHaveAttribute('aria-valuenow', String(gamepadArmor));
  await expect(bmpHealth).toHaveAttribute('aria-valuetext', `${gamepadArmor} of 72 armor`);

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const pausedOpacity = await bmpHealth.evaluate((element) => element.style.opacity);
  await page.clock.fastForward(6_000);
  await expect(bmpHealth).toBeVisible();
  expect(await bmpHealth.evaluate((element) => element.style.opacity)).toBe(pausedOpacity);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await expect(bmp).not.toHaveAttribute('data-air-lock');
  const bmpEvidence = await engageWithPointer(page, bmp, testInfo, 'bmp-2');
  expect(bmpEvidence.cannonClear).toBe(true);
  expect(bmpEvidence.photographed).toBe(true);
  await expect(bmp).toHaveAttribute('data-armor', '0');
  await expect(bmp).toBeHidden();

  const iglaEvidence = await engageWithPointer(page, igla, testInfo, 'igla');
  expect(iglaEvidence.cannonClear).toBe(true);
  expect(iglaEvidence.photographed).toBe(true);
  await expect(igla).toHaveAttribute('data-armor', '0');
  await expect(igla).toBeHidden();
  expect(Number(await page.locator('#armor').getAttribute('data-resource-armor'))).toBeLessThan(100);
  await expect(page.locator('#cannon-ammo')).not.toHaveAttribute('data-resource-cannon', initialCannon!);
  await setGamepad(page, { axes: [0, 0, 0, 0], buttons: [] });
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await page.clock.fastForward(17);
  await expect(bmp).toHaveAttribute('data-armor', '72');
  await expect(bmpHealth).toBeHidden();
  await page.clock.resume();
  expect(errors, errors.join('\n')).toEqual([]);
});

for (const [seed, equipment, name, rules] of [
  [0, 'igla', 'Igla infantry', '1.40.0'],
  [1, 'strela', 'Strela infantry', '1.40.0'],
  [42, 'mortar-team', 'Mortar team', '1.42.0'],
] as const) {
  test(`targets and disables ${name} with compound hits`, async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    const errors = collectBrowserErrors(page);
    await page.clock.install();
    await page.goto(`/?seed=${seed}&difficulty=relaxed&generator=1.20.0&rules=${rules}`);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', rules);
    const marker = page.locator('.target-indicator[data-threat-id="turret-south"]');
    await expectGroundIdentity(marker, equipment, name, 36);
    await pauseFlightClock(page);
    await page.locator('#game').focus();
    const evidence = await engageWithPointer(page, marker, testInfo, equipment, 'precision');
    expect(evidence).toEqual({ cannonClear: true, hostileCue: true, photographed: true });
    await expect(marker).toHaveAttribute('data-armor', '0');
    await expect(marker).toBeHidden();
    await page.clock.resume();
    expect(errors, errors.join('\n')).toEqual([]);
  });
}

async function expectGroundIdentity(
  marker: Locator,
  equipment: string,
  title: string,
  armor: number,
): Promise<void> {
  await expect(marker).toHaveAttribute('data-threat-kind', 'ground');
  await expect(marker).toHaveAttribute('data-equipment', equipment);
  await expect(marker).toHaveAttribute('title', title);
  await expect(marker).toHaveAttribute('data-armor', String(armor));
}

async function hitGroundTargetWithGamepad(page: Page, marker: Locator): Promise<number> {
  const held = new Set<string>();
  const startingArmor = Number(await marker.getAttribute('data-armor'));
  try {
    for (let frame = 0; frame < 180; frame += 1) {
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - pilot.x, target.z - pilot.z);
      await updateKeys(
        page,
        held,
        distance > 29 ? movementKeys(pilot, target) : distance < 25 ? movementKeys(target, pilot) : [],
      );
      const axes =
        distance > 0
          ? [
              0,
              0,
              (-target.x + pilot.x - target.z + pilot.z) / (Math.SQRT2 * distance),
              (target.x - pilot.x - target.z + pilot.z) / (Math.SQRT2 * distance),
            ]
          : [0, 0, 0, 0];
      await setGamepad(page, { axes, buttons: distance >= 25 && distance <= 29 ? [7] : [] });
      await page.clock.fastForward(140);
      const armor = Number(await marker.getAttribute('data-armor'));
      if (armor < startingArmor) return armor;
    }
    return startingArmor;
  } finally {
    await updateKeys(page, held, []);
    await setGamepad(page, { axes: [0, 0, 0, 0], buttons: [] });
  }
}

async function engageWithPointer(
  page: Page,
  marker: Locator,
  testInfo: TestInfo,
  evidenceName: string,
  approach: 'orbit' | 'precision' = 'orbit',
): Promise<EngagementEvidence> {
  const held = new Set<string>();
  let firing = false;
  let cannonClear = false;
  let hostileCue = false;
  let photographed = false;
  try {
    for (let frame = 0; frame < 260; frame += 1) {
      if (Number(await marker.getAttribute('data-armor')) === 0) break;
      expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
      const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      const target = parsePosition(await marker.getAttribute('data-world-position'));
      const distance = Math.hypot(target.x - pilot.x, target.z - pilot.z);
      const box = await marker.boundingBox();
      const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
      const aimable = point && distance < 45 && (await isCanvasPoint(page, point));
      // Hover before shooting small targets. Firing on approach can destroy
      // the ground under a soldier before the reticle registers a direct hit.
      const stabilize = approach === 'precision' && aimable && distance < 27;
      await updateKeys(
        page,
        held,
        stabilize
          ? ['Space']
          : distance > 32 || !point || approach === 'precision'
            ? movementKeys(pilot, target)
            : distance < 16
              ? movementKeys(target, pilot)
              : orbitKeys(pilot, target),
      );
      let shoot = Boolean(aimable);
      if (aimable) {
        await page.mouse.move(point.x, point.y);
        await page.clock.fastForward(17);
        const feedback = await page.locator('#aim-reticle').getAttribute('data-cannon-feedback');
        if (approach === 'precision') shoot = Boolean(stabilize) && feedback === 'clear';
        cannonClear ||= feedback === 'clear';
        hostileCue ||= (await page.locator('#aim-reticle').getAttribute('data-aim-target')) === 'hostile';
        if (!photographed && feedback === 'clear') {
          await page.screenshot({ path: testInfo.outputPath(`${evidenceName}-targeted.png`) });
          photographed = true;
        }
      }
      if (shoot !== firing) {
        if (shoot) await page.mouse.down({ button: 'left' });
        else await page.mouse.up({ button: 'left' });
        firing = shoot;
      }
      await page.clock.fastForward(aimable ? 120 : 140);
    }
  } finally {
    await updateKeys(page, held, []);
    if (firing) await page.mouse.up({ button: 'left' });
  }
  return { cannonClear, hostileCue, photographed };
}

function orbitKeys(pilot: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }) {
  const deltaX = target.x - pilot.x;
  const deltaZ = target.z - pilot.z;
  return movementKeys(pilot, { x: pilot.x - deltaZ, y: pilot.y, z: pilot.z + deltaX });
}

function collectBrowserErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function readPausedEffects(page: Page): Promise<{ activeWrecks: number; particleSystems: number }> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const exported = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    presentation: { combatEffects: { activeWrecks: number; particleSystems: number } };
  };
  return exported.presentation.combatEffects;
}
