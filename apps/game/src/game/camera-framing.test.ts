import { describe, expect, it, vi } from 'vitest';

import {
  cameraViewHeight,
  connectCameraFramingControl,
  isCameraFraming,
  readCameraFramingPreference,
  writeCameraFramingPreference,
} from './camera-framing';

describe('camera framing preferences', () => {
  it.each([
    ['close', 0.8],
    ['standard', 1],
    ['wide', 1.25],
  ] as const)('maps %s framing to its bounded view-height multiplier', (framing, multiplier) => {
    expect(cameraViewHeight(38, framing)).toBeCloseTo(38 * multiplier);
    expect(cameraViewHeight(44, framing)).toBeCloseTo(44 * multiplier);
  });

  it('accepts only the three supported framings', () => {
    expect(isCameraFraming('close')).toBe(true);
    expect(isCameraFraming('standard')).toBe(true);
    expect(isCameraFraming('wide')).toBe(true);
    expect(isCameraFraming('default')).toBe(false);
    expect(isCameraFraming(1)).toBe(false);
  });

  it('persists and restores a preference shared by both game entries', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    writeCameraFramingPreference('wide', storage);
    expect(readCameraFramingPreference(storage)).toBe('wide');
  });

  it('applies the newly selected framing before a resize callback', () => {
    const values = new Map<string, string>([['voxel-strike-camera-framing-v1', 'close']]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    const select = Object.assign(new EventTarget(), { value: '' }) as unknown as HTMLSelectElement;
    const applied = vi.fn();
    const abort = new AbortController();
    expect(connectCameraFramingControl(select, applied, abort.signal, storage)).toBe('close');
    expect(select.value).toBe('close');

    select.value = 'wide';
    select.dispatchEvent(new Event('change'));
    expect(applied).toHaveBeenLastCalledWith('wide');
    expect(readCameraFramingPreference(storage)).toBe('wide');
  });

  it('falls back to standard framing for malformed or unavailable storage', () => {
    expect(readCameraFramingPreference({ getItem: () => 'zoomed', setItem: vi.fn() })).toBe('standard');
    expect(readCameraFramingPreference(undefined)).toBe('standard');
    expect(
      readCameraFramingPreference({
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: vi.fn(),
      }),
    ).toBe('standard');
    expect(() =>
      writeCameraFramingPreference('close', {
        getItem: () => null,
        setItem: () => {
          throw new Error('quota');
        },
      }),
    ).not.toThrow();
  });
});
