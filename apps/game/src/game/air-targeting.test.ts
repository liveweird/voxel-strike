import type { ThreatSnapshot, WorldVector3 } from '@voxel-strike/contracts';
import { AERIAL_THREAT_CONFIG, DEFAULT_COMBAT_CONFIG } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { selectAirAimTarget } from './air-targeting';
import { helicopterHitBoxes } from './helicopter-hit-boxes';
import { APACHE_MUZZLES } from './weapon-muzzles';

const config = { ...DEFAULT_COMBAT_CONFIG, aerial: AERIAL_THREAT_CONFIG };
const flight = { position: { x: 0, y: 10, z: 0 }, aimRadians: 0 };
const aim = { x: 0, z: 1 };
const openTerrain = { surfaceHeight: () => 0, traceTerrain: () => undefined };

function threat(id: string, position: WorldVector3, armor = 90): ThreatSnapshot {
  return { id, position, radius: 2, armor, aimingAt: null, windupTicksRemaining: 0 };
}

const centered = threat('centered', { x: 0, y: 14, z: 25 });
const closer = threat('closer', { x: 3, y: 12, z: 16 });
const outsideCone = threat('side', { x: 12, y: 14, z: 20 });
const far = threat('far', { x: 0, y: 14, z: 40 });
const dead = threat('dead', { x: 0, y: 14, z: 12 }, 0);
const ground = threat('ground', { x: 0, y: 1, z: 14 });
const aerialIds = new Set([centered.id, closer.id, outsideCone.id, far.id, dead.id]);

describe('gamepad aerial aim selection', () => {
  it('tests cover from the proposed chin gun bearing without moving the current turret', () => {
    const angle = (17 * Math.PI) / 180;
    const pose = { ...helicopterHitBoxes('apache'), swivelYaw: angle };
    const starts: number[] = [];
    const terrain = {
      ...openTerrain,
      traceTerrain: (origin: WorldVector3) => {
        starts.push(origin.x);
        return undefined;
      },
    };
    expect(
      selectAirAimTarget(
        terrain,
        flight,
        [centered],
        aerialIds,
        { x: Math.sin(angle), z: Math.cos(angle) },
        { ...config, playerMuzzles: APACHE_MUZZLES },
        pose,
      ),
    ).toBe(centered);
    expect(starts).toEqual([0]);
    expect(pose.swivelYaw).toBe(angle);
  });

  it('prefers heading alignment to proximity and excludes ground, far, off-axis and destroyed actors', () => {
    expect(
      selectAirAimTarget(
        openTerrain,
        flight,
        [ground, closer, centered, far, outsideCone, dead],
        aerialIds,
        aim,
        config,
      ),
    ).toBe(centered);
    expect(
      selectAirAimTarget(openTerrain, flight, [ground, far, outsideCone, dead], aerialIds, aim, config),
    ).toBeUndefined();
  });

  it('does not assist through terrain or another live threat', () => {
    const wall = {
      surfaceHeight: () => 0,
      traceTerrain: () => ({
        point: { x: 0, y: 10, z: 4 },
        normal: { x: 0, y: 0, z: -1 },
        voxel: { x: 0, y: 10, z: 4 },
        materialId: 1,
        distance: 4,
        fraction: 0.1,
        startsInside: false,
      }),
    };
    expect(selectAirAimTarget(wall, flight, [centered], aerialIds, aim, config)).toBeUndefined();
    const screening = threat('screening-ground-id', { x: 0, y: 11, z: 10 });
    expect(
      selectAirAimTarget(openTerrain, flight, [centered, screening], aerialIds, aim, config),
    ).toBeUndefined();
  });

  it('only assists active right-stick aim under aerial rules', () => {
    expect(
      selectAirAimTarget(openTerrain, flight, [centered], aerialIds, { x: 0, z: 0 }, config),
    ).toBeUndefined();
    expect(
      selectAirAimTarget(openTerrain, flight, [centered], aerialIds, aim, DEFAULT_COMBAT_CONFIG),
    ).toBeUndefined();
  });
});
