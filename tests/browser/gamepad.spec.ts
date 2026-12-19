import { expect, test, type Page } from '@playwright/test';

interface MockGamepadPatch {
  axes?: number[];
  buttons?: number[];
  connected?: boolean;
  id?: string;
  focused?: boolean;
}

async function setGamepad(page: Page, patch: MockGamepadPatch): Promise<void> {
  await page.evaluate((next) => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad(next);
  }, patch);
}

function parsePosition(value: string | null): number[] {
  if (!value) throw new Error('Flight position is unavailable.');
  return value.split(',').map(Number);
}

test('standard gamepad pauses safely and resumes flight without firing held weapons', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const state = {
      axes: [0, 0, 0, 0],
      buttons: [] as number[],
      connected: true,
      id: 'synthetic-standard-controller',
      focused: true,
    };
    Object.defineProperty(window, 'setMockGamepad', {
      configurable: true,
      value: (patch: Partial<typeof state>) => Object.assign(state, patch),
    });
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => state.focused });
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [
        {
          axes: [...state.axes],
          buttons: Array.from({ length: 18 }, (_, index) => ({
            pressed: state.buttons.includes(index),
            touched: state.buttons.includes(index),
            value: state.buttons.includes(index) ? 1 : 0,
          })),
          connected: state.connected,
          id: state.id,
          index: 0,
          mapping: 'standard',
          timestamp: performance.now(),
          vibrationActuator: null,
        },
      ],
    });
  });

  await page.goto('/?seed=2468');
  await expect(page.locator('#sortie-status')).toHaveAttribute('data-sortie-status', 'active', {
    timeout: 45_000,
  });
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '500');
  await page.mouse.move(605, 500);
  await expect(page.locator('#aim-reticle')).toBeVisible();
  await setGamepad(page, { axes: [0, 0, 1, 0] });
  await expect(page.locator('#aim-reticle')).toBeHidden();
  await expect(page.locator('#aim-reticle')).not.toHaveAttribute('data-cannon-feedback');
  await setGamepad(page, { axes: [0, 0, 0, 0] });
  await expect(page.locator('#aim-reticle')).toBeVisible();

  await page.locator('#game').evaluate((canvas) => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad({ buttons: [9] });
    canvas.dispatchEvent(new Event('blur'));
  });
  await page.waitForTimeout(250);
  await expect(page.locator('#pause-dialog')).toBeHidden();

  await setGamepad(page, { buttons: [], focused: false });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [9] });
  await page.waitForTimeout(200);
  await setGamepad(page, { focused: true });
  await page.waitForTimeout(200);
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad({ buttons: [9] });
    window.dispatchEvent(new Event('gamepaddisconnected'));
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  await page.waitForTimeout(250);
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0, 9] });
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '500');

  await setGamepad(page, { buttons: [0] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0, 9] });
  await expect(page.locator('#pause-dialog')).toBeHidden();
  await page.waitForTimeout(350);
  await expect(page.locator('#cannon-ammo')).toHaveAttribute('data-resource-cannon', '500');

  await setGamepad(page, { buttons: [] });
  await page.waitForTimeout(100);
  await setGamepad(page, { buttons: [0] });
  await expect
    .poll(() => page.locator('#cannon-ammo').getAttribute('data-resource-cannon').then(Number), {
      timeout: 10_000,
    })
    .toBeLessThan(500);
  await setGamepad(page, { buttons: [] });

  const start = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
  await setGamepad(page, { axes: [1, 0, 0, 0] });
  await expect
    .poll(async () => {
      const current = parsePosition(await page.locator('#position').getAttribute('data-flight-position'));
      return Math.hypot(current[0]! - start[0]!, current[2]! - start[2]!);
    })
    .toBeGreaterThan(1);
  await setGamepad(page, { axes: [0, 0, 0, 0] });
});
