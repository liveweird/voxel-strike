import type { Page } from '@playwright/test';

/** Pause the virtual flight clock without racing a software-rendered frame. */
export async function pauseFlightClock(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.clock.pauseAt(await page.evaluate(() => Date.now() + 5_000));
      return;
    } catch (error) {
      if (
        attempt === 2 ||
        !(error instanceof Error) ||
        !error.message.includes('Cannot fast-forward to the past')
      ) {
        throw error;
      }
    }
  }
}

export interface Position {
  x: number;
  y: number;
  z: number;
}

export interface ThreatMarker {
  readonly id: string;
  readonly armor: number;
  readonly position: Position;
  readonly box?: { x: number; y: number; width: number; height: number };
}

export function parsePosition(value: string | null): Position {
  const [x, y, z] = (value ?? '').split(',').map(Number);
  if (![x, y, z].every(Number.isFinite)) throw new Error(`Missing visible coordinates: ${value}`);
  return { x: x!, y: y!, z: z! };
}

export function movementKeys(from: Position, to: Position): string[] {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const right = -dx - dz;
  const forward = -dx + dz;
  const keys: string[] = [];
  if (Math.abs(right) > Math.abs(forward) * 0.414) keys.push(right > 0 ? 'd' : 'a');
  if (Math.abs(forward) > Math.abs(right) * 0.414) keys.push(forward > 0 ? 'w' : 's');
  return keys;
}

export async function updateKeys(page: Page, held: Set<string>, desired: readonly string[]): Promise<void> {
  for (const key of [...held]) {
    if (!desired.includes(key)) {
      await page.keyboard.up(key);
      held.delete(key);
    }
  }
  for (const key of desired) {
    if (!held.has(key)) {
      await page.keyboard.down(key);
      held.add(key);
    }
  }
}

/** Reads only the threat state and screen projection exposed by the ordinary HUD. */
export async function readThreatMarkers(page: Page): Promise<ThreatMarker[]> {
  return page.locator('.target-indicator[data-threat-id]').evaluateAll((elements) =>
    elements.map((element) => {
      const marker = element as HTMLElement;
      const [x, y, z] = (marker.dataset.worldPosition ?? '').split(',').map(Number);
      const bounds = marker.getBoundingClientRect();
      const box = marker.hidden
        ? undefined
        : { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
      return {
        id: marker.dataset.threatId ?? '',
        armor: Number(marker.dataset.armor),
        position: { x: x!, y: y!, z: z! },
        box,
      };
    }),
  );
}

/** Pointer input reaches the flight canvas only where an interactive HUD control does not cover it. */
export async function isCanvasPoint(page: Page, point: { x: number; y: number }): Promise<boolean> {
  return page
    .locator('#game')
    .evaluate((canvas, candidate) => document.elementFromPoint(candidate.x, candidate.y) === canvas, point);
}
