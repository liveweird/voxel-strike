import { expect, test, type Page } from '@playwright/test';

import { isCanvasPoint, pauseFlightClock } from './flight-driver';

async function ammunition(page: Page, selector: '#cannon-ammo' | '#rockets'): Promise<number> {
  const attribute = selector === '#cannon-ammo' ? 'data-resource-cannon' : 'data-resource-rockets';
  return Number(await page.locator(selector).getAttribute(attribute));
}

async function moveToPauseControl(page: Page): Promise<void> {
  const pause = await page.getByRole('button', { name: 'Pause', exact: true }).boundingBox();
  if (!pause) throw new Error('Pause control is unavailable');
  await page.mouse.move(pause.x + pause.width / 2, pause.y + pause.height / 2);
}

async function advanceFrames(page: Page, count: number): Promise<void> {
  for (let frame = 0; frame < count; frame += 1) await page.clock.fastForward(100);
}

test('fades corner information under live aim while keeping sortie controls clickable', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  await pauseFlightClock(page);
  const reticle = page.locator('#aim-reticle');

  for (const selector of ['.mission-panel', '.resources', '.tactical-map', '#seed-form', '#save-tools']) {
    const panel = page.locator(selector);
    const bounds = await panel.boundingBox();
    if (!bounds) throw new Error(`Missing HUD panel ${selector}`);
    const point = {
      x: bounds.x + bounds.width / 2,
      y: selector.startsWith('#') ? bounds.y + 4 : bounds.y + bounds.height / 2,
    };

    await expect(panel).toHaveCSS('opacity', '1');
    await page.mouse.move(point.x, point.y);
    await advanceFrames(page, 2);
    expect(await isCanvasPoint(page, point), selector).toBe(true);
    await expect(reticle).toBeVisible();
    await expect
      .poll(() => panel.evaluate((element) => Number(getComputedStyle(element).opacity)), {
        message: selector,
      })
      .toBeLessThan(0.5);

    if (selector === '.mission-panel') {
      const before = await ammunition(page, '#cannon-ammo');
      await page.mouse.down({ button: 'left' });
      try {
        await advanceFrames(page, 4);
        expect(await ammunition(page, '#cannon-ammo')).toBeLessThan(before);
      } finally {
        await page.mouse.up({ button: 'left' });
      }
      await page.screenshot({ path: testInfo.outputPath('aim-through-mission-panel.png') });
      await page.keyboard.press('m');
      const dialog = page.getByRole('dialog', { name: 'Tactical map' });
      await expect(dialog.locator('#map')).toBeVisible();
      await expect(panel).toHaveCSS('opacity', '1');
      await expect(reticle).toBeHidden();
      await dialog.getByRole('button', { name: 'Resume flight' }).click();
    }

    await page.mouse.move(640, 380);
    await advanceFrames(page, 2);
    await expect(panel).toHaveCSS('opacity', '1');
  }

  const beforeControls = await ammunition(page, '#cannon-ammo');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
  const seed = page.getByLabel('Sortie seed', { exact: true });
  await page.getByText('Sortie seed', { exact: true }).click();
  await expect(seed).toBeFocused();
  await advanceFrames(page, 2);
  expect(await ammunition(page, '#cannon-ammo')).toBe(beforeControls);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(page.locator('.tactical-map')).toBeHidden();
  const narrowMission = page.locator('.mission-panel');
  const narrowBounds = await narrowMission.boundingBox();
  if (!narrowBounds) throw new Error('Missing narrow mission panel');
  const narrowPoint = { x: narrowBounds.x + narrowBounds.width - 4, y: narrowBounds.y + 4 };
  expect(await isCanvasPoint(page, narrowPoint)).toBe(true);
  await page.mouse.move(narrowPoint.x, narrowPoint.y);
  await advanceFrames(page, 2);
  await expect(reticle).toBeVisible();
  await expect(narrowMission).toHaveCSS('transition-duration', '0s');
  await expect(narrowMission).toHaveCSS('opacity', '0.16');
  await page.clock.resume();
});

for (const weapon of [
  { name: 'cannon', button: 'left', selector: '#cannon-ammo' },
  { name: 'rockets', button: 'right', selector: '#rockets' },
] as const) {
  test(`leaving the battlefield releases held ${weapon.name} until a fresh press`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });

    await page.clock.install();
    await page.goto('/?seed=42&difficulty=relaxed');
    await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
    await pauseFlightClock(page);

    await page.mouse.move(605, 500);
    const before = await ammunition(page, weapon.selector);
    await page.mouse.down({ button: weapon.button });
    await advanceFrames(page, 2);
    expect(await ammunition(page, weapon.selector)).toBeLessThan(before);

    await moveToPauseControl(page);
    await advanceFrames(page, 1);
    const afterLeave = await ammunition(page, weapon.selector);
    await advanceFrames(page, 12);
    expect(await ammunition(page, weapon.selector)).toBe(afterLeave);

    // Re-entering with the physical button still held cannot resume fire.
    await page.mouse.move(605, 500);
    await advanceFrames(page, 12);
    expect(await ammunition(page, weapon.selector)).toBe(afterLeave);
    await page.mouse.up({ button: weapon.button });

    // A new in-bounds press is armed normally.
    await page.mouse.down({ button: weapon.button });
    await advanceFrames(page, 2);
    expect(await ammunition(page, weapon.selector)).toBeLessThan(afterLeave);
    await page.mouse.up({ button: weapon.button });

    await page.clock.resume();
    expect(errors, errors.join('\n')).toEqual([]);
  });
}
