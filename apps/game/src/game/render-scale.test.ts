import { describe, expect, it, vi } from 'vitest';

import {
  applyRenderScale,
  isRenderScalePercentage,
  pointerCoordinatesForPicking,
  readRenderScalePreference,
  writeRenderScalePreference,
} from './render-scale';

describe('render scale preferences', () => {
  it.each([
    [100, 1],
    [75, 4 / 3],
    [50, 2],
  ] as const)('maps %s%% resolution to Babylon hardware level %s', (percentage, level) => {
    const setHardwareScalingLevel = vi.fn();
    applyRenderScale({ setHardwareScalingLevel }, percentage);
    expect(setHardwareScalingLevel).toHaveBeenCalledWith(level);
  });

  it('accepts only the three supported percentages', () => {
    expect(isRenderScalePercentage(100)).toBe(true);
    expect(isRenderScalePercentage(75)).toBe(true);
    expect(isRenderScalePercentage(50)).toBe(true);
    expect(isRenderScalePercentage(0)).toBe(false);
    expect(isRenderScalePercentage(74)).toBe(false);
    expect(isRenderScalePercentage('75')).toBe(false);
  });

  it('persists and restores a valid preference', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    writeRenderScalePreference(75, storage);
    expect(readRenderScalePreference(storage)).toBe(75);
  });

  it('falls back to full resolution for malformed or unavailable storage', () => {
    expect(readRenderScalePreference({ getItem: () => '67', setItem: vi.fn() })).toBe(100);
    expect(readRenderScalePreference({ getItem: () => 'not-a-number', setItem: vi.fn() })).toBe(100);
    expect(
      readRenderScalePreference({
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: vi.fn(),
      }),
    ).toBe(100);
    expect(() =>
      writeRenderScalePreference(50, {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      }),
    ).not.toThrow();
  });
});

describe('scaled pointer picking', () => {
  it.each([1, 4 / 3, 2])('keeps CSS coordinates for Babylon at hardware level %s', (hardwareLevel) => {
    const pointer = { x: 700, y: 420 };
    const picking = pointerCoordinatesForPicking(pointer);
    expect(picking).toEqual(pointer);
    // Babylon applies 1 / hardwareLevel internally, producing render-buffer coordinates.
    expect(picking.x / hardwareLevel).toBeCloseTo(pointer.x / hardwareLevel);
    expect(picking.y / hardwareLevel).toBeCloseTo(pointer.y / hardwareLevel);
  });
});
