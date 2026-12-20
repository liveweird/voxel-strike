import type { Page } from '@playwright/test';

export interface MockGamepadPatch {
  axes?: number[];
  buttons?: number[];
  connected?: boolean;
  id?: string;
  focused?: boolean;
}

export async function setGamepad(page: Page, patch: MockGamepadPatch): Promise<void> {
  await page.evaluate((next) => {
    const controls = window as typeof window & {
      setMockGamepad: (value: MockGamepadPatch) => void;
    };
    controls.setMockGamepad(next);
  }, patch);
}

export async function installMockGamepad(page: Page): Promise<void> {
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
      value: (patch: Partial<typeof state>) => {
        const wasConnected = state.connected;
        Object.assign(state, patch);
        if (state.connected !== wasConnected) {
          window.dispatchEvent(new Event(state.connected ? 'gamepadconnected' : 'gamepaddisconnected'));
        }
      },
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
}
