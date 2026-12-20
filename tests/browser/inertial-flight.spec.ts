import { expect, test, type Page } from '@playwright/test';

import { parsePosition, pauseFlightClock, type Position } from './flight-driver';

async function advanceFlight(page: Page, intervals: number): Promise<void> {
  for (let step = 0; step < intervals; step += 1) await page.clock.fastForward(100);
}

async function speed(page: Page): Promise<number> {
  return Number(await page.locator('#speed').getAttribute('data-flight-speed'));
}

async function position(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

async function accelerate(page: Page, key: string): Promise<void> {
  await page.keyboard.down(key);
  try {
    for (let step = 0; step < 25 && (await speed(page)) < 12; step += 1) {
      await advanceFlight(page, 1);
    }
    const reached = await speed(page);
    expect(reached).toBeGreaterThanOrEqual(12);
    expect(reached).toBeLessThan(14.5);
  } finally {
    await page.keyboard.up(key);
  }
}

function distance(from: Position, to: Position): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

test('training coasts, carries momentum through a turn and brakes into low hover', async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  await page.clock.install();
  await page.goto('/flight.html');
  await expect(page.locator('#flight-status')).toHaveText('In flight');
  await pauseFlightClock(page);

  await accelerate(page, 's');
  const release = await position(page);
  await advanceFlight(page, 7);
  const coast = await position(page);
  expect(await speed(page)).toBeGreaterThan(7);
  expect(distance(release, coast)).toBeGreaterThan(5);
  await page.screenshot({ path: testInfo.outputPath('coasting.png') });

  await accelerate(page, 's');
  const turnStart = await position(page);
  await page.keyboard.down('a');
  try {
    await advanceFlight(page, 6);
  } finally {
    await page.keyboard.up('a');
  }
  const turning = await position(page);
  // S and A are perpendicular camera-relative axes. S increases X and decreases Z.
  const forwardCarry = (turning.x - turnStart.x - (turning.z - turnStart.z)) / Math.SQRT2;
  expect(forwardCarry).toBeGreaterThan(3.5);
  await page.screenshot({ path: testInfo.outputPath('turning.png') });

  await page.keyboard.down('Space');
  try {
    await advanceFlight(page, 20);
    expect(await speed(page)).toBeLessThan(0.5);
    await expect(page.locator('#hover-state')).toHaveText('Low hover');
    await page.screenshot({ path: testInfo.outputPath('hover-brake.png') });
  } finally {
    await page.keyboard.up('Space');
  }
  const hoverPosition = await position(page);
  await page.keyboard.down('a');
  try {
    await advanceFlight(page, 4);
  } finally {
    await page.keyboard.up('a');
  }
  expect(await speed(page)).toBeGreaterThan(1);
  expect(distance(hoverPosition, await position(page))).toBeGreaterThan(0.3);
  expect(Number(await page.locator('#altitude').getAttribute('data-flight-clearance'))).toBeLessThan(9);
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  expect(await speed(page)).toBe(0);
});

for (const [generator, rules, steering] of [
  ['1.6.0', '1.2.0', 'Classic steering'],
  ['1.6.0', '1.3.0', 'Inertial steering'],
  ['1.6.0', '1.4.0', 'Inertia + impacts'],
  ['1.20.0', '1.10.0', 'Inertia + impacts'],
  ['1.21.0', '1.10.0', 'Inertia + impacts'],
] as const) {
  test(`sortie ${generator} uses the recorded ${rules} coast-down tuning`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.clock.install();
    await page.goto(`/?seed=42&difficulty=relaxed&generator=${generator}&rules=${rules}`);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', generator);
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-rules-version', rules);
    await expect(page.locator('#mission-mode')).toContainText(steering);
    await pauseFlightClock(page);

    await accelerate(page, 's');
    const release = await position(page);
    await advanceFlight(page, 10);
    const residual = await speed(page);
    const coastDistance = distance(release, await position(page));
    if (rules !== '1.2.0') {
      expect(residual).toBeGreaterThan(5);
      expect(coastDistance).toBeGreaterThan(8);
    } else {
      expect(residual).toBeLessThan(2.5);
      expect(coastDistance).toBeLessThan(8);
    }
  });
}
