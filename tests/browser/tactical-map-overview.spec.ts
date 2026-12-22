import { expect, test, type Page } from '@playwright/test';
import { pauseFlightClock, parsePosition } from './flight-driver';

async function flightState(page: Page) {
  const fields = [
    ['#sortie-status', 'data-tick'],
    ['#fuel', 'data-resource-fuel'],
    ['#cannon-ammo', 'data-resource-cannon'],
    ['#rockets', 'data-resource-rockets'],
    ['#position', 'data-flight-position'],
  ] as const;
  return Promise.all(fields.map(([selector, attribute]) => page.locator(selector).getAttribute(attribute)));
}

async function expectOverviewFits(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Tactical map' });
  await expect
    .poll(
      () =>
        dialog.evaluate((element) => {
          const box = (selector: string) => {
            const target = element.querySelector<HTMLElement>(selector);
            if (!target) throw new Error(`Missing tactical overview element: ${selector}`);
            const rect = target.getBoundingClientRect();
            return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
          };
          const canvas = box('#map');
          const legend = box('.map-legend');
          const resume = box('#resume-button');
          const card = box('.pause-card');
          const contained = (rect: ReturnType<typeof box>) =>
            rect.x >= 0 &&
            rect.y >= 0 &&
            rect.x + rect.width <= window.innerWidth + 1 &&
            rect.y + rect.height <= window.innerHeight + 1;
          return {
            square: Math.abs(canvas.width - canvas.height) <= 1,
            expanded: canvas.width > 192,
            contained: contained(canvas) && contained(legend) && contained(resume),
            measurements: { viewport: [window.innerWidth, window.innerHeight], card, canvas, legend, resume },
          };
        }),
      { timeout: 2_000, intervals: [50, 100, 150, 200] },
    )
    .toMatchObject({ square: true, expanded: true, contained: true });
  await expect(dialog.locator('#overview-waypoint-name')).toHaveText(
    await page.locator('#waypoint-name').innerText(),
  );
  await expect(dialog.locator('#overview-waypoint-distance')).toHaveText(
    await page.locator('#waypoint-distance').innerText(),
  );
}

async function expectMapDrawn(page: Page) {
  const map = page.locator('#map');
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const alpha = await map.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext('2d');
      return (
        context?.getImageData(Math.floor(element.width / 2), Math.floor(element.height / 2), 1, 1).data[3] ??
        0
      );
    });
    if (alpha > 0) return;
    await page.clock.fastForward(140);
  }
  throw new Error('The tactical overview canvas was cleared without a subsequent draw.');
}

const profiles = [
  { name: 'Compact', generator: '1.20.0', rules: '1.10.0', width: '128' },
  { name: 'Expanded', generator: '1.53.0', rules: '1.17.0', width: '256' },
  { name: 'Large', generator: '1.58.0', rules: '1.19.0', width: '512' },
] as const;

for (const profile of profiles) {
  test(`opens a paused tactical overview on ${profile.name} and restores the original map and flight input`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`page: ${error.message}`));
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.clock.install();
    await page.goto(`/?seed=42&difficulty=relaxed&generator=${profile.generator}&rules=${profile.rules}`);
    await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
    const status = page.locator('#sortie-status');
    await expect(status).toHaveAttribute('data-generator-version', profile.generator);
    await expect(status).toHaveAttribute('data-world-width', profile.width);
    const canvas = page.locator('#game');
    const dialog = page.getByRole('dialog', { name: 'Tactical map' });
    const map = page.locator('#map');
    const mapButton = page.getByRole('button', { name: 'Map', exact: true });
    const resume = dialog.getByRole('button', { name: 'Resume flight' });
    await expect(mapButton).toBeVisible();
    await pauseFlightClock(page);

    if (profile.name === 'Compact') {
      await page.locator('#seed-input').focus();
      await page.keyboard.press('m');
      await expect(dialog).toBeHidden();
      await canvas.focus();
      await page.keyboard.press('Control+m');
      await expect(dialog).toBeHidden();
      await page.getByRole('button', { name: 'Pause', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
      await page.keyboard.press('m');
      await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
      await page.getByRole('button', { name: 'Resume flight' }).click();
      await expect(canvas).toBeFocused();
    }

    await canvas.focus();
    await page.keyboard.down('w');
    await page.mouse.move(640, 360);
    await page.mouse.down({ button: 'left' });
    await page.keyboard.down('m');
    await expect(dialog).toBeVisible();
    await expect(status).toHaveAttribute('data-sortie-status', 'paused');
    await expect(resume).toBeFocused();
    await page.keyboard.down('m'); // repeated keydown cannot toggle the overview
    await expect(dialog).toBeVisible();
    await page.keyboard.up('m');
    await page.keyboard.up('w');
    await page.mouse.up({ button: 'left' });
    const frozen = await flightState(page);
    await page.clock.fastForward(2500);
    expect(await flightState(page)).toEqual(frozen);
    await expectOverviewFits(page);
    await expectMapDrawn(page);
    await page.screenshot({ path: testInfo.outputPath(`${profile.name.toLowerCase()}-overview-1280.png`) });
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.clock.fastForward(200);
    await expectOverviewFits(page);
    await expectMapDrawn(page);
    await page.screenshot({ path: testInfo.outputPath(`${profile.name.toLowerCase()}-overview-1024.png`) });
    await page.keyboard.press('m');
    await expect(dialog).toBeHidden();
    await expect(status).toHaveAttribute('data-sortie-status', 'active');
    await expect(canvas).toBeFocused();
    await expect(page.locator('.tactical-map')).toBeVisible();
    await expect(map).toBeVisible();
    expect(await page.locator('#pause-dialog #map').count()).toBe(0);
    const minimap = await page.locator('.tactical-map').boundingBox();
    const mapCanvas = await map.boundingBox();
    const missionPanel = await page.locator('.mission-panel').boundingBox();
    if (!minimap || !mapCanvas || !missionPanel)
      throw new Error('Expected restored responsive HUD geometry.');
    expect(mapCanvas.x).toBeGreaterThanOrEqual(minimap.x);
    expect(mapCanvas.x + mapCanvas.width).toBeLessThanOrEqual(minimap.x + minimap.width + 1);
    expect(mapCanvas.y + mapCanvas.height).toBeLessThanOrEqual(minimap.y + minimap.height + 1);
    expect(missionPanel.y + missionPanel.height).toBeLessThanOrEqual(minimap.y + 1);
    await page.clock.fastForward(500);
    const after = await flightState(page);
    expect(Number(after[0])).toBeGreaterThan(Number(frozen[0]));
    expect(after[2]).toBe(frozen[2]);
    expect(after[3]).toBe(frozen[3]);
    const from = parsePosition(frozen[4]);
    const to = parsePosition(after[4]);
    expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThan(0.5);

    await mapButton.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(canvas).toBeFocused();
    await mapButton.click();
    await expect(dialog).toBeVisible();
    await resume.click();
    await expect(dialog).toBeHidden();
    await expect(canvas).toBeFocused();
    await page.clock.resume();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 300_000 });
    await expect(status).toHaveAttribute('data-generator-version', profile.generator);
    await expect(status).toHaveAttribute('data-world-width', profile.width);
    await expect(dialog).toBeHidden();
    expect(await page.locator('#pause-dialog #map').count()).toBe(0);
    expect(errors, errors.join('\n')).toEqual([]);
  });
}
