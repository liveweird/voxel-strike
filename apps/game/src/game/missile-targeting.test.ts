import { describe, expect, it } from 'vitest';
import { pointerMissileAimPoint, stickMissileAimPoint } from './missile-targeting';

const target = { id: 'target', position: { x: 0, y: 8, z: 20 } };

describe('recorded missile aim', () => {
  it('records the actual ray projection and accommodates drift only for a retained target', () => {
    const ray = {
      origin: { x: 3, y: 20, z: 20 },
      direction: { x: 0, y: -1, z: 0 },
      hitPoint: { x: 3, y: 0, z: 20 },
      hitDistance: 20,
    };
    expect(pointerMissileAimPoint(ray, [target], null)).toEqual(ray.hitPoint);
    expect(pointerMissileAimPoint(ray, [target], target.id)).toEqual({ x: 3, y: 8, z: 20 });
    expect(pointerMissileAimPoint({ ...ray, hitDistance: 4 }, [target], target.id)).toEqual(ray.hitPoint);
  });

  it('never sends a centered or backward stick as a tracked position and clears on release', () => {
    const origin = { x: 0, y: 10, z: 0 };
    const candidates = [target];
    expect(stickMissileAimPoint(origin, { x: 0, z: 0 }, candidates, target.id, 70)).toBeNull();
    expect(stickMissileAimPoint(origin, { x: 0, z: -1 }, candidates, target.id, 70)).toBeNull();
    const aim = { x: 0.15, z: 1 };
    expect(stickMissileAimPoint(origin, aim, candidates, null, 70)).toBeNull();
    expect(stickMissileAimPoint(origin, aim, candidates, target.id, 70)).toMatchObject({
      x: expect.closeTo(2.93, 2),
      y: 8,
      z: expect.closeTo(19.56, 2),
    });
  });
});
