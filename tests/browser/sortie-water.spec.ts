import { expect, test, type Page } from '@playwright/test';
import { movementKeys, parsePosition, pauseFlightClock, updateKeys, type Position } from './flight-driver';

async function position(page: Page): Promise<Position> {
  return parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
}

// Read visible tactical map terrain samples. The same colors identify exposed water to the player.
async function waterSamples(page: Page): Promise<Position[]> {
  return page.locator('#map').evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext('2d')!;
    const pixels = context.getImageData(0, 0, element.width, element.height).data;
    const samples: Array<{ x: number; y: number; z: number }> = [];
    for (let z = 0; z < 64; z += 1) {
      for (let x = 0; x < 64; x += 1) {
        const offset = ((63 - z) * 3 * element.width + x * 3 + element.width + 1) * 4;
        const [r, g, b] = [pixels[offset]!, pixels[offset + 1]!, pixels[offset + 2]!];
        if (r >= 35 && r <= 43 && g >= 100 && g <= 112 && b >= 119 && b <= 128) {
          samples.push({ x: x * 4 + 2, y: 0, z: z * 4 + 2 });
        }
      }
    }
    return samples;
  });
}

/** Count water-colored pixels inside the rendered battlefield, excluding the tactical map and HUD. */
async function renderedWaterPixels(page: Page, screenshot: Buffer): Promise<number> {
  return page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(280, 250, 600, 270).data;
      let count = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        const r = pixels[index]!;
        const g = pixels[index + 1]!;
        const b = pixels[index + 2]!;
        if (g > r + 18 && b > r + 18 && b > 80) count += 1;
      }
      return count;
    },
    `data:image/png;base64,${screenshot.toString('base64')}`,
  );
}

test('expanded water is visible on the tactical map and persists through flight and restoration', async ({
  page,
}, testInfo) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install();
  await page.goto('/?seed=42&difficulty=relaxed&generator=1.28.0&rules=1.11.0&perf=1');
  await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
  await pauseFlightClock(page);
  const held = new Set<string>();
  try {
    const spawn = await position(page);
    const samples = await waterSamples(page);
    expect(samples.length).toBeGreaterThan(30);
    const distance = (point: Position) => Math.hypot(point.x - spawn.x, point.z - spawn.z);
    const nearest = samples
      .filter((point) => point.x > 8 && point.x < 248 && point.z > 8 && point.z < 248)
      .sort((a, b) => distance(a) - distance(b))[0]!;
    expect(nearest).toBeDefined();
    // Travel and brake using ordinary keyboard commands. The map is the route source.
    for (let frame = 0; frame < 110; frame += 1) {
      const current = await position(page);
      if (Math.hypot(current.x - nearest.x, current.z - nearest.z) < 6) break;
      await updateKeys(page, held, movementKeys(current, nearest));
      await page.clock.fastForward(140);
    }
    await updateKeys(page, held, ['Space']);
    for (let frame = 0; frame < 16; frame += 1) await page.clock.fastForward(140);
    const reached = await position(page);
    expect(Math.hypot(reached.x - nearest.x, reached.z - nearest.z)).toBeLessThan(14);
    const screenshot = await page.screenshot({ path: testInfo.outputPath('water-crossing.png') });
    expect(await renderedWaterPixels(page, screenshot)).toBeGreaterThan(1_000);
    await updateKeys(page, held, []);
    await page.clock.resume();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-status', 'saved');
    await page.reload();
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 });
    await expect(page.locator('#sortie-status')).toHaveAttribute('data-generator-version', '1.28.0');
    await expect.poll(async () => (await waterSamples(page)).length).toBeGreaterThan(30);
    expect(errors, errors.join('\n')).toEqual([]);
  } finally {
    await updateKeys(page, held, []);
  }
});
