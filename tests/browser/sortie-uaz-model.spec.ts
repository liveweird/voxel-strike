import { expect, test } from '@playwright/test';

import { movementKeys, parsePosition, pauseFlightClock, updateKeys } from './flight-driver';

test('loads the UAZ GLB and renders the scout in an ordinary sortie', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const warnings: string[] = [];
  page.on('console', (entry) => {
    if (entry.type() === 'warning' && entry.text().includes('procedural UAZ')) warnings.push(entry.text());
  });
  const modelResponse = page.waitForResponse((response) =>
    /\/uaz-469(?:-[^/]+)?\.glb$/.test(new URL(response.url()).pathname),
  );
  await page.clock.install();
  // The legacy patrol's odd seed selects a UAZ.
  await page.goto('/?seed=43&difficulty=relaxed&generator=1.2.0&rules=1.2.0');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 45_000 });
  const response = await modelResponse;
  expect(response.ok()).toBe(true);
  expect((await response.body()).toString('ascii', 0, 4)).toBe('glTF');
  if (process.env.VOXEL_STRIKE_TEST_URL) {
    expect(response.headers()['cache-control']).toContain('immutable');
  }
  expect(warnings).toEqual([]);
  await pauseFlightClock(page);
  await page.locator('#game').focus();

  const scout = page.locator('.target-indicator[data-threat-id="patrol-scout"]');
  const held = new Set<string>();
  const approach = async () => {
    const from = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
    const to = parsePosition(await scout.getAttribute('data-world-position'));
    return { from, to, distance: Math.hypot(to.x - from.x, to.z - from.z) };
  };
  try {
    for (let frame = 0; frame < 160; frame += 1) {
      const { from, to, distance } = await approach();
      if (distance < 18 && (await scout.isVisible())) break;
      await updateKeys(page, held, movementKeys(from, to));
      await page.clock.fastForward(140);
    }
  } finally {
    await updateKeys(page, held, []);
  }
  expect((await approach()).distance).toBeLessThan(18);
  await expect(scout).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('uaz-glb-in-sortie.png') });
});

test('loads the Osa GLB for its seeded sortie and reuses the template on restart', async ({ page }) => {
  test.setTimeout(90_000);
  const isOsa = (url: string) => /\/9k33-osa(?:-[^/]+)?\.glb$/.test(new URL(url).pathname);
  let requests = 0;
  page.on('request', (request) => {
    if (isOsa(request.url())) requests += 1;
  });
  const modelResponse = page.waitForResponse((response) => isOsa(response.url()));
  await page.goto('/?seed=67&difficulty=relaxed&generator=1.12.0');
  await expect(page.locator('html')).toHaveAttribute('data-startup', 'ready', { timeout: 60_000 });
  const response = await modelResponse;
  expect(response.ok()).toBe(true);
  expect((await response.body()).toString('ascii', 0, 4)).toBe('glTF');
  const marker = page.locator('.target-indicator[data-equipment="9k33-osa"]');
  await expect(marker).toHaveCount(1);
  const deployedMarker = await marker.elementHandle();

  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect.poll(() => deployedMarker.evaluate((element) => element.isConnected)).toBe(false);
  await expect(marker).toHaveCount(1);
  expect(requests).toBe(1);
});
