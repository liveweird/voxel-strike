import type { Page } from '@playwright/test';

export interface Position {
  x: number;
  y: number;
  z: number;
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
