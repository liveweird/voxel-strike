import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { isCanvasPoint, movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';
import { installMockGamepad, setGamepad } from './gamepad-fixture';

const hindGlb = /\/mi-24(?:-[^/]+)?\.glb$/;
const enemyHelicopterGlb = /\/(mi-24|mi-28|ka-50)(?:-[^/]+)?\.glb$/;

test('loads only the deployed aircraft and reuses its template when returning to the variant', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const requests = observeEnemyHelicopterRequests(page);
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.6.0&rules=1.4.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#air-key')).toBeHidden();
  expect(requests).toEqual([]);

  let releaseModel!: () => void;
  const modelReady = new Promise<void>((resolve) => {
    releaseModel = resolve;
  });
  await page.route(hindGlb, async (route) => {
    await modelReady;
    await route.continue();
  });
  try {
    await page.getByRole('button', { name: 'Deploy', exact: true }).click();
    await expect(page.locator('#loading')).toHaveText('Loading sortie models…');
    await expect(page.locator('#seed-form')).toHaveJSProperty('inert', true);
    await expect.poll(() => requests.length).toBe(1);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  } finally {
    releaseModel();
  }
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  const aircraft = page.locator('.target-indicator[title="Mi-24 Hind"]');
  await expect(aircraft).toHaveAttribute('data-threat-kind', 'helicopter');
  await expect(page.locator('#pause-dialog')).toBeVisible();
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.keyboard.press('r');
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await expect(page.locator('#game')).toBeFocused();
  await expect(aircraft).toHaveAttribute('data-threat-kind', 'helicopter');
  expect(requests).toEqual(['mi-24']);

  const seed = page.getByLabel('Sortie seed', { exact: true });
  const deploy = page.getByRole('button', { name: 'Deploy', exact: true });
  await seed.fill('43');
  await deploy.click();
  await expect(page.locator('.target-indicator[title="Mi-28 Havoc"]')).toHaveAttribute(
    'data-threat-kind',
    'helicopter',
  );
  expect(requests).toEqual(['mi-24', 'mi-28']);

  await seed.fill('42');
  await deploy.click();
  await expect(aircraft).toHaveAttribute('data-threat-kind', 'helicopter');
  expect(requests).toEqual(['mi-24', 'mi-28']);
});

test('keeps the active sortie when a required GLB is invalid and retries deployment', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.6.0&rules=1.4.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
  await expect(page.locator('#air-key')).toBeHidden();
  const originalUrl = page.url();
  const deploy = page.getByRole('button', { name: 'Deploy', exact: true });
  const aircraft = page.locator('.target-indicator[title="Mi-24 Hind"]');
  await page.route(hindGlb, (route) => route.fulfill({ contentType: 'model/gltf-binary', body: 'invalid' }));

  await deploy.click();
  await expect(page.locator('#save-error')).toHaveText('The Mi-24 Hind model could not load.');
  await expect(page.locator('#loading')).toBeHidden();
  await expect(aircraft).toHaveCount(0);
  expect(page.url()).toBe(originalUrl);

  await page.unroute(hindGlb);
  await deploy.click();
  await expect(aircraft).toHaveAttribute('data-threat-kind', 'helicopter', { timeout: 60_000 });
  await expect(page.locator('#save-error')).toBeHidden();
});

for (const [seed, generator, rules, title, asset] of [
  [42, '1.8.0', '1.5.0', 'Mi-24 Hind', 'mi-24'],
  [43, '1.8.0', '1.5.0', 'Mi-28 Havoc', 'mi-28'],
  [8, '1.9.0', '1.5.0', 'Ka-50', 'ka-50'],
  [42, '1.20.0', '1.36.0', 'Mi-24 Hind', 'mi-24'],
  [43, '1.20.0', '1.36.0', 'Mi-28 Havoc', 'mi-28'],
  [44, '1.20.0', '1.39.0', 'Ka-50', 'ka-50'],
] as const) {
  test(`follows and destroys the airborne ${title} with pointer and gamepad aim in ${generator}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    const requests = observeEnemyHelicopterRequests(page);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error' || message.text().includes(`Using the procedural ${title}`)) {
        errors.push(message.text());
      }
    });
    const modelResponse = page.waitForResponse(
      (response) => enemyHelicopterGlb.exec(new URL(response.url()).pathname)?.[1] === asset,
    );
    await installMockGamepad(page);
    await page.clock.install();
    await page.goto(`/?seed=${seed}&difficulty=relaxed&generator=${generator}&rules=${rules}&perf=1`);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 60_000 });
    const response = await modelResponse;
    expect(response.ok()).toBe(true);
    expect((await response.body()).toString('ascii', 0, 4)).toBe('glTF');
    expect(requests).toEqual([asset]);
    await expect(page.locator('#air-key')).toBeVisible();
    const missionPanel = await page.locator('.mission-panel').boundingBox();
    const tacticalMap = await page.locator('.tactical-map').boundingBox();
    expect(missionPanel).not.toBeNull();
    expect(tacticalMap).not.toBeNull();
    expect(missionPanel!.y + missionPanel!.height).toBeLessThan(tacticalMap!.y);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', rules);
    const aircraft = page.locator('.target-indicator[data-threat-id="helicopter-patrol"]');
    await expect(aircraft).toHaveAttribute('data-threat-kind', 'helicopter');
    await expect(aircraft).toHaveAttribute('title', title);
    await expect(aircraft).toHaveAttribute('data-armor', '90');
    const aircraftHealth = aircraft.getByRole('progressbar', { name: `${title} armor` });
    await expect(aircraftHealth).toBeHidden();
    await pauseFlightClock(page);
    await page.locator('#performance-panel summary').click();
    await page.locator('#game').focus();
    const first = parsePosition(await aircraft.getAttribute('data-world-position'));
    for (let frame = 0; frame < 8; frame++) await page.clock.fastForward(140);
    const moved = parsePosition(await aircraft.getAttribute('data-world-position'));
    // The distant patrol should be moving. The nearby helicopter may already be holding its combat standoff.
    if (seed === 42) expect(Math.hypot(moved.x - first.x, moved.z - first.z)).toBeGreaterThan(0.1);

    const held = new Set<string>();
    let pointerHit = false;
    let locked = false;
    try {
      for (let frame = 0; frame < 160; frame++) {
        const armor = Number(await aircraft.getAttribute('data-armor'));
        if (armor === 0) break;
        expect(await page.locator('#sortie-status').getAttribute('data-sortie-status')).toBe('active');
        const pilot = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
        const target = parsePosition(await aircraft.getAttribute('data-world-position'));
        const distance = Math.hypot(target.x - pilot.x, target.z - pilot.z);
        const box = await aircraft.boundingBox();
        const point = box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
        const aimable = point && distance < 30 && (await isCanvasPoint(page, point));
        await updateKeys(
          page,
          held,
          distance > 26 || !point
            ? movementKeys(pilot, target)
            : distance < 9
              ? movementKeys(target, pilot)
              : [],
        );
        if (!pointerHit && aimable) {
          await page.mouse.move(point.x, point.y);
          await page.clock.fastForward(17);
          if ((await page.locator('#aim-reticle').getAttribute('data-cannon-feedback')) === 'clear') {
            await page.screenshot({ path: testInfo.outputPath('pointer-aircraft.png') });
            await page.mouse.down({ button: 'left' });
            await page.clock.fastForward(100);
            await page.mouse.up({ button: 'left' });
            pointerHit = Number(await aircraft.getAttribute('data-armor')) < 90;
            if (pointerHit) {
              await expect(aircraftHealth).toBeVisible();
              await expect(aircraftHealth).toHaveAttribute('aria-valuemax', '90');
              await page.screenshot({ path: testInfo.outputPath('damaged-aircraft.png') });
            }
          }
        } else if (pointerHit) {
          const dx = target.x - pilot.x;
          const dz = target.z - pilot.z;
          if (distance > 0)
            await setGamepad(page, {
              axes: [0, 0, (-dx - dz) / (Math.SQRT2 * distance), (dx - dz) / (Math.SQRT2 * distance)],
              buttons: [],
            });
          await page.clock.fastForward(17);
          const hasLock = (await aircraft.getAttribute('data-air-lock')) !== null;
          if (hasLock && !locked) {
            locked = true;
            await expect(page.locator('#aim-reticle')).toBeHidden();
            await page.screenshot({ path: testInfo.outputPath('gamepad-air-lock.png') });
          }
          if (hasLock) await setGamepad(page, { buttons: [7] });
        }
        await page.clock.fastForward(140);
      }
    } finally {
      await updateKeys(page, held, []);
      await setGamepad(page, { axes: [0, 0, 0, 0], buttons: [] });
    }
    expect(pointerHit).toBe(true);
    expect(locked).toBe(true);
    await expect(aircraft).toHaveAttribute('data-armor', '0');
    const death = await aircraft.getAttribute('data-world-position');
    await expect(aircraft).toBeHidden();
    await page.clock.fastForward(17);
    await page.screenshot({ path: testInfo.outputPath('aircraft-crash.png') });
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    const effects = await readPausedEffects(page);
    expect(effects.activeWrecks).toBeGreaterThan(0);
    await page.clock.resume();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 60000 });
    await expect(aircraft).toHaveAttribute('data-armor', '0');
    await expect(aircraft).toHaveAttribute('data-world-position', death!);
    await expect(aircraft).toBeHidden();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    expect((await readPausedEffects(page)).activeWrecks).toBe(0);
    expect(requests).toEqual([asset, asset]);
    expect(errors).toEqual([]);
  });
}

function observeEnemyHelicopterRequests(page: Page): string[] {
  const requests: string[] = [];
  page.on('request', (request) => {
    const variant = enemyHelicopterGlb.exec(new URL(request.url()).pathname)?.[1];
    if (variant) requests.push(variant);
  });
  return requests;
}

async function readPausedEffects(page: Page): Promise<{ activeWrecks: number }> {
  const pending = page.waitForEvent('download');
  await page
    .getByRole('dialog', { name: 'Paused' })
    .getByRole('button', { name: 'Export performance JSON' })
    .click();
  const data = JSON.parse(await readFile(await (await pending).path(), 'utf8')) as {
    presentation: { combatEffects: { activeWrecks: number } };
  };
  return data.presentation.combatEffects;
}
