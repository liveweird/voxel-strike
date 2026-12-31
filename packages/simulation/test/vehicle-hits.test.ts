import type { VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { findWeaponImpact, intersectVehicle, weaponAimPoint } from '../src/index.js';
import { findPlayerOrTerrainImpact } from '../src/combat/weapons.js';

const ORIGIN = { x: 0, y: 0, z: 0 };
const UNIT_BOX = { center: ORIGIN, halfExtents: { x: 1, y: 1, z: 1 } };
const AXIS_ALIGNED: VehicleHitBoxes = {
  height: 0,
  yaw: 0,
  pitch: 0,
  swivelYaw: 0,
  pivot: ORIGIN,
  boxes: [UNIT_BOX],
};
const CLEAR_TERRAIN = { traceTerrain: () => undefined };

function expectVector(vector: WorldVector3 | undefined, expected: WorldVector3): void {
  expect(vector?.x).toBeCloseTo(expected.x, 10);
  expect(vector?.y).toBeCloseTo(expected.y, 10);
  expect(vector?.z).toBeCloseTo(expected.z, 10);
}

describe('vehicle weapon hit boxes', () => {
  it('uses the earliest contact across boxes even when it is outside the legacy sphere', () => {
    const threat = {
      id: 'vehicle',
      position: ORIGIN,
      radius: 1,
      weaponHitRadius: 2,
      armor: 100,
      weaponHitBoxes: {
        ...AXIS_ALIGNED,
        boxes: [
          { ...UNIT_BOX, center: { x: 7, y: 0, z: 3 } },
          { ...UNIT_BOX, center: { x: 4, y: 0, z: 3 } },
        ],
      } satisfies VehicleHitBoxes,
    };

    expect(findWeaponImpact(CLEAR_TERRAIN, { x: 0, y: 0, z: 3 }, { x: 10, y: 0, z: 3 }, [threat])).toEqual({
      kind: 'threat',
      threatId: 'vehicle',
      distance: 3,
      point: { x: 3, y: 0, z: 3 },
      normal: { x: -1, y: 0, z: 0 },
    });
  });

  it('lets a shot pass through empty space inside the old sphere', () => {
    const start = { x: -5, y: 2, z: 0 };
    const end = { x: 5, y: 2, z: 0 };
    const legacy = { id: 'vehicle', position: ORIGIN, radius: 1, weaponHitRadius: 3, armor: 100 };
    expect(findWeaponImpact(CLEAR_TERRAIN, start, end, [legacy])).toMatchObject({ threatId: 'vehicle' });
    expect(findWeaponImpact(CLEAR_TERRAIN, start, end, [{ ...legacy, weaponHitBoxes: AXIS_ALIGNED }])).toBe(
      undefined,
    );
    expect(weaponAimPoint(legacy)).toEqual(legacy.position);
  });

  it('uses the height offset and applies vehicle pitch before vehicle yaw', () => {
    const position = { x: 10, y: 25, z: 30 };
    const geometry: VehicleHitBoxes = {
      ...AXIS_ALIGNED,
      height: 5,
      yaw: Math.PI / 2,
      pitch: Math.PI / 2,
      boxes: [{ center: { x: 0, y: 1, z: 2 }, halfExtents: { x: 0.5, y: 0.25, z: 0.75 } }],
    };
    const center = { x: 11, y: 18, z: 30 };
    expectVector(weaponAimPoint({ position, weaponHitBoxes: geometry }), center);

    const impact = intersectVehicle({ x: 9, y: 18, z: 30 }, center, position, geometry);
    expect(impact?.distance).toBeCloseTo(1.75, 10);
    expectVector(impact?.point, { x: 10.75, y: 18, z: 30 });
    expectVector(impact?.normal, { x: -1, y: 0, z: 0 });
  });

  it('tracks a swiveling and locally pitched weapon through its windup pose', () => {
    const weapon = {
      center: { x: 1, y: 1, z: 5 },
      halfExtents: { x: 0.125, y: 0.125, z: 2 },
      swivel: true,
      pitch: Math.PI / 4,
    };
    const geometry: VehicleHitBoxes = {
      ...AXIS_ALIGNED,
      swivelYaw: Math.PI / 2,
      pivot: { x: 1, y: 1, z: 2 },
      boxes: [weapon, UNIT_BOX],
    };
    const center = { x: 4, y: 1, z: 2 };
    const slope = Math.SQRT1_2;
    const start = { x: center.x + 3 * slope, y: center.y - 3 * slope, z: center.z };
    const end = { x: center.x + slope, y: center.y - slope, z: center.z };
    const impact = intersectVehicle(start, end, ORIGIN, geometry);

    expectVector(weaponAimPoint({ position: ORIGIN, weaponHitBoxes: geometry }), center);
    expect(impact?.distance).toBeCloseTo(1, 10);
    expectVector(impact?.normal, { x: slope, y: -slope, z: 0 });
    expectVector(impact?.point, { x: center.x + 2 * slope, y: center.y - 2 * slope, z: center.z });
    expect(intersectVehicle(start, end, ORIGIN, { ...geometry, swivelYaw: 0 })).toBeUndefined();
    expect(
      intersectVehicle(start, end, ORIGIN, { ...geometry, boxes: [{ ...weapon, pitch: 0 }, UNIT_BOX] }),
    ).toBeUndefined();
  });

  it('banks a swiveling attachment before applying model pitch and heading', () => {
    const geometry: VehicleHitBoxes = {
      ...AXIS_ALIGNED,
      yaw: Math.PI / 2,
      pitch: Math.PI / 2,
      bank: Math.PI / 2,
      swivelYaw: Math.PI / 2,
      pivot: { x: 1, y: 1, z: 2 },
      boxes: [
        {
          center: { x: 1, y: 1, z: 5 },
          halfExtents: { x: 0.125, y: 0.125, z: 2 },
          swivel: true,
          pitch: Math.PI / 4,
        },
      ],
    };
    const center = { x: 4, y: -2, z: 1 };
    const slope = Math.SQRT1_2;
    const start = { x: center.x + 3 * slope, y: center.y, z: center.z - 3 * slope };
    const impact = intersectVehicle(start, center, ORIGIN, geometry);

    expectVector(weaponAimPoint({ position: ORIGIN, weaponHitBoxes: geometry }), center);
    expect(impact?.distance).toBeCloseTo(1, 10);
    expectVector(impact?.normal, { x: slope, y: 0, z: -slope });
    expectVector(impact?.point, { x: center.x + 2 * slope, y: center.y, z: center.z - 2 * slope });
    expect(intersectVehicle(start, center, ORIGIN, { ...geometry, bank: 0 })).toBeUndefined();
  });

  it('handles a closed endpoint, a parallel miss and a zero-length segment', () => {
    const start = { x: -3, y: 1, z: 1 };
    const end = { x: -1, y: 1, z: 1 };
    const outside = { ...start, y: 1.01 };
    expect(intersectVehicle(start, end, ORIGIN, AXIS_ALIGNED)).toMatchObject({ fraction: 1, point: end });
    expect(intersectVehicle(outside, { ...end, y: 1.01 }, ORIGIN, AXIS_ALIGNED)).toBeUndefined();
    expect(intersectVehicle(outside, outside, ORIGIN, AXIS_ALIGNED)).toBeUndefined();

    const inside = { x: 0, y: -0.75, z: 0 };
    const hit = intersectVehicle(inside, inside, ORIGIN, AXIS_ALIGNED);
    expect(hit).toMatchObject({ fraction: 0, distance: 0, point: inside });
    expectVector(hit?.normal, { x: 0, y: -1, z: 0 });
  });

  it('retains terrain and identity ordering for simultaneous impacts', () => {
    const start = { x: -3, y: 0, z: 0 };
    const end = { x: 3, y: 0, z: 0 };
    const threat = { id: 'b', position: ORIGIN, armor: 100, radius: 1, weaponHitBoxes: AXIS_ALIGNED };
    const threats = [threat, { ...threat, id: 'a' }, { ...threat, id: 'ahead', armor: 0 }];
    const environment = {
      traceTerrain: () => ({
        voxel: { x: -1, y: 0, z: 0 },
        materialId: 1,
        distance: 2,
        fraction: 1 / 3,
        point: { x: -1, y: 0, z: 0 },
        normal: { x: -1, y: 0, z: 0 },
        startsInside: false,
      }),
    };

    expect(findWeaponImpact(environment, start, end, threats)?.kind).toBe('terrain');
    expect(
      findPlayerOrTerrainImpact(
        environment,
        start,
        end,
        { position: ORIGIN, yawRadians: 0 },
        { playerCollisionRadius: 2 },
        AXIS_ALIGNED,
      )?.kind,
    ).toBe('terrain');
    expect(findWeaponImpact(CLEAR_TERRAIN, start, end, threats)).toMatchObject({
      threatId: 'a',
      distance: 2,
    });
  });
});
