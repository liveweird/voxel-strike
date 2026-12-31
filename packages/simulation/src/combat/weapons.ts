import type { FlightSnapshot, VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';

import { addScaled, directionBetween, intersectSegmentSphere } from './intersections.js';
import type { CombatEnvironment, MutableThreat, ThreatConfig } from './types.js';
import { intersectVehicle } from './vehicle-hits.js';

const DISTANCE_EPSILON = 1e-8;

export type WeaponImpact =
  | {
      readonly kind: 'terrain';
      readonly distance: number;
      readonly point: WorldVector3;
      readonly normal: WorldVector3;
    }
  | {
      readonly kind: 'threat';
      readonly distance: number;
      readonly point: WorldVector3;
      readonly normal: WorldVector3;
      readonly threatId: string;
    };

export type PlayerOrTerrainImpact =
  | Extract<WeaponImpact, { kind: 'terrain' }>
  | {
      readonly kind: 'player';
      readonly distance: number;
      readonly point: WorldVector3;
      readonly normal: WorldVector3;
    };

type TargetableThreat = Pick<
  MutableThreat,
  'id' | 'position' | 'radius' | 'weaponHitRadius' | 'weaponHitBoxes' | 'armor'
>;

export function weaponMuzzlePosition(
  flightPosition: Readonly<WorldVector3>,
  muzzleOffsetY: number,
): WorldVector3 {
  return { ...flightPosition, y: flightPosition.y + muzzleOffsetY };
}

export function findPlayerOrTerrainImpact(
  environment: Pick<CombatEnvironment, 'traceTerrain'>,
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  flight: Pick<FlightSnapshot, 'position' | 'yawRadians'>,
  config: Pick<ThreatConfig, 'playerCollisionRadius' | 'playerTail'>,
  playerHitBoxes?: Readonly<VehicleHitBoxes>,
): PlayerOrTerrainImpact | undefined {
  const terrain = environment.traceTerrain(start, end);
  const { position, yawRadians } = flight;
  let player = playerHitBoxes
    ? intersectVehicle(start, end, position, playerHitBoxes)
    : intersectSegmentSphere(start, end, position, config.playerCollisionRadius);
  const tail = config.playerTail;
  if (!playerHitBoxes && tail) {
    const center = {
      x: position.x - tail.behind * Math.sin(yawRadians),
      y: position.y + tail.height,
      z: position.z - tail.behind * Math.cos(yawRadians),
    };
    const rear = intersectSegmentSphere(start, end, center, tail.radius);
    if (rear && (!player || rear.distance < player.distance)) player = rear;
  }
  if (terrain && (!player || terrain.distance <= player.distance + DISTANCE_EPSILON)) {
    return {
      kind: 'terrain',
      distance: terrain.distance,
      point: { ...terrain.point },
      normal: { ...terrain.normal },
    };
  }
  return player ? { kind: 'player', ...player } : undefined;
}

/** Terrain wins exact ties. Equal-distance actors use stable identity order. */
export function findWeaponImpact(
  environment: Pick<CombatEnvironment, 'traceTerrain'>,
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  threats: readonly TargetableThreat[],
): WeaponImpact | undefined {
  const terrain = environment.traceTerrain(start, end);
  let closest: WeaponImpact | undefined = terrain
    ? {
        kind: 'terrain',
        distance: terrain.distance,
        point: { ...terrain.point },
        normal: { ...terrain.normal },
      }
    : undefined;

  for (const threat of [...threats]
    .filter(({ armor }) => armor > 0)
    .sort((a, b) => a.id.localeCompare(b.id))) {
    const intersection = threat.weaponHitBoxes
      ? intersectVehicle(start, end, threat.position, threat.weaponHitBoxes)
      : intersectSegmentSphere(start, end, threat.position, threat.weaponHitRadius ?? threat.radius);
    if (!intersection) continue;
    if (
      closest === undefined ||
      intersection.distance < closest.distance - DISTANCE_EPSILON ||
      (Math.abs(intersection.distance - closest.distance) <= DISTANCE_EPSILON &&
        closest.kind === 'threat' &&
        threat.id.localeCompare(closest.threatId) < 0)
    ) {
      closest = {
        kind: 'threat',
        distance: intersection.distance,
        point: intersection.point,
        normal: intersection.normal,
        threatId: threat.id,
      };
    }
  }
  return closest;
}

export function resolveAimDirection(
  environment: Pick<CombatEnvironment, 'surfaceHeight'>,
  origin: Readonly<WorldVector3>,
  aimPoint: Readonly<WorldVector3> | null,
  aimRadians: number,
  defaultDistance: number,
): WorldVector3 {
  if (aimPoint) {
    const aimed = directionBetween(origin, aimPoint);
    if (aimed) return aimed;
  }
  const horizontal = { x: Math.sin(aimRadians), y: 0, z: Math.cos(aimRadians) };
  const projected = addScaled(origin, horizontal, defaultDistance);
  const ground = environment.surfaceHeight(projected.x, projected.z);
  const target = { ...projected, y: ground ?? 0 };
  return directionBetween(origin, target) ?? horizontal;
}

export function hasExplosionLineOfSight(
  environment: CombatEnvironment,
  origin: Readonly<WorldVector3>,
  target: Readonly<WorldVector3>,
): boolean {
  const direction = directionBetween(origin, target);
  if (!direction) return true;
  const shiftedOrigin = addScaled(origin, direction, 0.02);
  const hit = environment.traceTerrain(shiftedOrigin, target);
  if (!hit) return true;
  const targetDistance = Math.hypot(
    target.x - shiftedOrigin.x,
    target.y - shiftedOrigin.y,
    target.z - shiftedOrigin.z,
  );
  return hit.distance >= targetDistance - DISTANCE_EPSILON;
}
