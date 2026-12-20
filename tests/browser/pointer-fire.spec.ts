import { expect, test, type Page } from '@playwright/test';

import { pauseFlightClock } from './flight-driver';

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
