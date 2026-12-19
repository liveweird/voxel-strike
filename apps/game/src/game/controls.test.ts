import { describe, expect, it } from 'vitest';
import { applyRadialDeadzone, cameraRelativeVector } from './controls';

describe('cameraRelativeVector', () => {
  it('maps local movement through the camera basis', () => {
    const result = cameraRelativeVector(
      { x: 0.25, z: 0.75 },
      { right: { x: 0, z: -1 }, forward: { x: 1, z: 0 } },
    );

    expect(result.x).toBeCloseTo(0.75);
    expect(result.z).toBeCloseTo(-0.25);
  });

  it('normalizes diagonal input after conversion', () => {
    const result = cameraRelativeVector({ x: 1, z: 1 }, { right: { x: 1, z: 0 }, forward: { x: 0, z: 1 } });

    expect(Math.hypot(result.x, result.z)).toBeCloseTo(1);
    expect(result.x).toBeCloseTo(Math.SQRT1_2);
    expect(result.z).toBeCloseTo(Math.SQRT1_2);
  });
});

describe('applyRadialDeadzone', () => {
  it('removes input at and inside the deadzone', () => {
    expect(applyRadialDeadzone({ x: 0.1, z: 0.1 }, 0.2)).toEqual({ x: 0, z: 0 });
    expect(applyRadialDeadzone({ x: 0.2, z: 0 }, 0.2)).toEqual({ x: 0, z: 0 });
  });

  it('rescales the remaining radial range without changing direction', () => {
    const result = applyRadialDeadzone({ x: 0.6, z: 0.8 }, 0.2);

    expect(result.x).toBeCloseTo(0.6);
    expect(result.z).toBeCloseTo(0.8);
    expect(Math.hypot(result.x, result.z)).toBeCloseTo(1);
  });

  it('smoothly scales partial stick input', () => {
    const result = applyRadialDeadzone({ x: 0.6, z: 0 }, 0.2);

    expect(result.x).toBeCloseTo(0.5);
    expect(result.z).toBe(0);
  });
});
