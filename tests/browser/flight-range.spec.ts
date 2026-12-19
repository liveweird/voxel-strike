import { expect, test, type Page } from '@playwright/test';

async function position(page: Page): Promise<number[]> {
  const value = await page.locator('#position').getAttribute('data-flight-position');
  if (!value) throw new Error('Flight position is unavailable');
  return value.split(',').map(Number);
}

async function settleAtPickup(page: Page): Promise<void> {
  const speed = () => page.locator('#speed').getAttribute('data-flight-speed').then(Number);
  await expect.poll(speed, { timeout: 15_000 }).toBeLessThan(0.5);
  // The target is slightly off the camera-left diagonal. These values are safely inside
  // its 4.5-voxel ring on that diagonal. Correct any overshoot using normal flight input.
  const min = 69.5;
  const max = 72.5;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const [x] = await position(page);
    if (x! >= min && x! <= max) return;
    const movingLeft = x! < min;
    const key = movingLeft ? 'a' : 'd';
    await page.keyboard.down(key);
    try {
      await expect
        .poll(
          async () => {
            const [current] = await position(page);
            return movingLeft ? current! >= min : current! <= max;
          },
          { timeout: 20_000, intervals: [100] },
        )
        .toBe(true);
    } finally {
      await page.keyboard.up(key);
    }
    await expect.poll(speed, { timeout: 15_000 }).toBeLessThan(0.5);
  }
  const [x] = await position(page);
  expect(x).toBeGreaterThanOrEqual(min);
  expect(x).toBeLessThanOrEqual(max);
}

test('flies, aims independently, pauses, hovers and restarts through the flight entry', async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto('/flight.html');
  await expect(page.locator('#flight-status')).toHaveText('In flight', { timeout: 30_000 });
  await expect.poll(async () => (await position(page))[0]).toBeGreaterThan(10);
  await page.screenshot({ path: testInfo.outputPath('flight-range.png') });
  const initialPosition = await position(page);
  const initialAim = await page.locator('#heading').getAttribute('data-flight-aim');
  await page.mouse.move(700, 420);
  await expect.poll(() => page.locator('#heading').getAttribute('data-flight-aim')).not.toBe(initialAim);
  expect(await position(page)).toEqual(initialPosition);
  await page.keyboard.down('a');
  await expect
    .poll(async () => (await position(page))[0] - initialPosition[0]!, { timeout: 15_000 })
    .toBeGreaterThan(3);
  await page.keyboard.up('a');
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume flight' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('#game')).not.toBeFocused();
  await expect(page.locator('#restart-button')).not.toBeFocused();
  const pausedPosition = await position(page);
  await page.keyboard.press('d');
  await page.waitForTimeout(300);
  expect(await position(page)).toEqual(pausedPosition);
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await expect(page.locator('#pause-overlay')).toBeHidden();
  await page.keyboard.down('Space');
  await expect(page.locator('#hover-state')).toHaveText('Low hover');
  await expect
    .poll(async () => Number(await page.locator('#altitude').getAttribute('data-flight-clearance')), {
      timeout: 15_000,
    })
    .toBeLessThan(5);
  await page.keyboard.up('Space');
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(() => position(page)).toEqual(initialPosition);
  await expect(page.locator('#hover-state')).toHaveText('Cruise');
  await expect(page.locator('#hover-check')).toHaveAttribute('data-hover-test', 'approach');
  await expect(page.getByRole('link', { name: /Performance range/ })).toHaveAttribute(
    'href',
    '/benchmark.html',
  );

  // The beacon is almost directly camera-left from spawn. Brake into hover on approach.
  await page.keyboard.down('a');
  await expect.poll(async () => (await position(page))[0], { timeout: 25_000 }).toBeGreaterThan(55);
  await page.keyboard.down('Space');
  await expect
    .poll(async () => (await position(page))[0], { timeout: 30_000, intervals: [100] })
    .toBeGreaterThan(69.5);
  await page.keyboard.up('a');
  await settleAtPickup(page);
  await expect(page.locator('#hover-check')).toHaveAttribute('data-hover-test', 'complete', {
    timeout: 25_000,
  });
  await page.keyboard.up('Space');
  await expect(page.locator('#success-message')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('pickup-complete.png') });
  expect(errors, errors.join('\n')).toEqual([]);
});
