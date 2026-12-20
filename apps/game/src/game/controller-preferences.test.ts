import { describe, expect, it } from 'vitest';

import {
  CONTROLLER_PREFERENCES_STORAGE_KEY,
  readControllerDeadzonePreferences,
  writeControllerDeadzonePreferences,
} from './controller-preferences';

class MemoryStorage {
  readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

describe('controller deadzone preferences', () => {
  it('uses the existing 18% calibration when nothing has been stored', () => {
    expect(readControllerDeadzonePreferences(new MemoryStorage())).toEqual({
      movePercent: 18,
      aimPercent: 18,
    });
  });

  it('persists movement and aim settings independently', () => {
    const storage = new MemoryStorage();

    writeControllerDeadzonePreferences(storage, { movePercent: 12, aimPercent: 31 });

    expect(readControllerDeadzonePreferences(storage)).toEqual({ movePercent: 12, aimPercent: 31 });
  });

  it('falls back per field for malformed, fractional, and out-of-range data', () => {
    const storage = new MemoryStorage();
    storage.values.set(
      CONTROLLER_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ movePercent: 4, aimPercent: 22 }),
    );
    expect(readControllerDeadzonePreferences(storage)).toEqual({ movePercent: 18, aimPercent: 22 });

    storage.values.set(
      CONTROLLER_PREFERENCES_STORAGE_KEY,
      JSON.stringify({ movePercent: 20.5, aimPercent: 41 }),
    );
    expect(readControllerDeadzonePreferences(storage)).toEqual({ movePercent: 18, aimPercent: 18 });

    storage.values.set(CONTROLLER_PREFERENCES_STORAGE_KEY, '{bad json');
    expect(readControllerDeadzonePreferences(storage)).toEqual({ movePercent: 18, aimPercent: 18 });
  });
});
