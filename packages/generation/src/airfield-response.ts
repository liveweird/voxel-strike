import type { StableId, WorldVector3 } from '@voxel-strike/contracts';
import type { AirfieldResponseDefinition, RoadConvoyRouteDefinition } from '@voxel-strike/simulation';

import { coordinateNoise } from './random.js';
import type { GeneratedInstallation, GeneratedSortie } from './types.js';

const AIRCRAFT_ID = 'helicopter-patrol';
const LAUNCH_PAD_RADIUS = 3;
const PARKED_CENTER_OFFSET = 1.1;
const LAUNCH_DELAY_TICKS = 360;
const CRUISE_CLEARANCE = 7;
const AIRCRAFT_COLLISION_HALF_WIDTH = 1.8;
const PATROL_OFFSET = 10;
const CANDIDATE_SALT = 0xa1f1_e1d5;
const PAVED_MATERIALS = new Set([20, 21, 24]);
const MAXIMUM_EXPLOSIVE_BLAST_RADIUS = 6.5;

interface Point2 {
  readonly x: number;
  readonly z: number;
}

interface Candidate {
  readonly position: Readonly<WorldVector3>;
  readonly waypoints: readonly Point2[];
  readonly rank: number;
}

interface ReservedCircle {
  readonly position: Readonly<Point2>;
  readonly radius: number;
}

/**
 * Parks the existing optional helicopter at its airfield when a complete safe launch setup exists.
 * Failure is deliberately atomic: the wrapped sortie, including its ordinary aircraft patrol, is returned.
 */
export function addAirfieldResponse(sortie: GeneratedSortie): GeneratedSortie {
  const airfield = sortie.installations?.find(({ kind }) => kind === 'airfield');
  const aircraft = sortie.combat.threats?.find(({ id }) => id === AIRCRAFT_ID);
  const destroy = sortie.mission.objectives.find(
    ({ id, type }) => id === 'neutralize-airfield-defenses' && type === 'destroy',
  );
  if (!airfield || !aircraft?.aerial || !destroy || destroy.type !== 'destroy') return sortie;
  if (destroy.targetIds.length !== 3 || destroy.requiredCount !== 3) return sortie;

  const candidate = collectCandidates(sortie, airfield, aircraft.id).at(0);
  if (!candidate) return sortie;

  const parkedAircraft = {
    ...aircraft,
    position: {
      x: candidate.position.x,
      y: candidate.position.y + PARKED_CENTER_OFFSET,
      z: candidate.position.z,
    },
    aerial: { ...aircraft.aerial, waypoints: candidate.waypoints },
  };
  const response: AirfieldResponseDefinition = {
    aircraftId: aircraft.id,
    installationId: airfield.id,
    triggerTargetIds: [...destroy.targetIds],
    launchPad: { position: candidate.position, radius: LAUNCH_PAD_RADIUS },
    launchDelayTicks: LAUNCH_DELAY_TICKS,
  };

  return {
    ...sortie,
    combat: {
      ...sortie.combat,
      threats: sortie.combat.threats?.map((threat) => (threat.id === aircraft.id ? parkedAircraft : threat)),
      airfieldResponse: response,
    },
    landmarks: sortie.landmarks.map((landmark) =>
      landmark.id === aircraft.id ? { ...landmark, position: parkedAircraft.position } : landmark,
    ),
  };
}

function collectCandidates(
  sortie: GeneratedSortie,
  airfield: GeneratedInstallation,
  aircraftId: StableId,
): readonly Candidate[] {
  const reserved = actorReservations(sortie, aircraftId);
  const candidates: Candidate[] = [];
  const minimumX = Math.ceil(airfield.bounds.minX + LAUNCH_PAD_RADIUS - 0.5);
  const maximumX = Math.floor(airfield.bounds.maxX - LAUNCH_PAD_RADIUS - 0.5);
  const minimumZ = Math.ceil(airfield.bounds.minZ + LAUNCH_PAD_RADIUS - 0.5);
  const maximumZ = Math.floor(airfield.bounds.maxZ - LAUNCH_PAD_RADIUS - 0.5);
  for (let z = minimumZ; z <= maximumZ; z += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const position = { x: x + 0.5, y: airfield.position.y, z: z + 0.5 };
      const waypoints = patrolWaypoints(position, airfield);
      if (
        !waypoints ||
        !hasExactPavedSupport(sortie, position) ||
        !isAirfieldPatrolRouteClear(sortie, airfield, waypoints) ||
        !isClearOfCircles(position, LAUNCH_PAD_RADIUS, reserved) ||
        !isClearOfConvoy(position, LAUNCH_PAD_RADIUS, sortie.combat.roadRoutes ?? [])
      ) {
        continue;
      }
      candidates.push({
        position,
        waypoints,
        rank: coordinateNoise(sortie.mission.seed ^ CANDIDATE_SALT, x, z),
      });
    }
  }
  return candidates.sort(
    (left, right) =>
      left.rank - right.rank || left.position.z - right.position.z || left.position.x - right.position.x,
  );
}

function patrolWaypoints(
  launch: Readonly<WorldVector3>,
  airfield: GeneratedInstallation,
): readonly Point2[] | undefined {
  const minX = airfield.bounds.minX + LAUNCH_PAD_RADIUS;
  const maxX = airfield.bounds.maxX - LAUNCH_PAD_RADIUS;
  const minZ = airfield.bounds.minZ + LAUNCH_PAD_RADIUS;
  const maxZ = airfield.bounds.maxZ - LAUNCH_PAD_RADIUS;
  const directionX = launch.x + PATROL_OFFSET <= maxX ? 1 : launch.x - PATROL_OFFSET >= minX ? -1 : 0;
  const directionZ = launch.z + PATROL_OFFSET <= maxZ ? 1 : launch.z - PATROL_OFFSET >= minZ ? -1 : 0;
  if (directionX === 0 || directionZ === 0) return undefined;
  return Object.freeze([
    Object.freeze({ x: launch.x, z: launch.z }),
    Object.freeze({ x: launch.x + directionX * PATROL_OFFSET, z: launch.z }),
    Object.freeze({
      x: launch.x + directionX * PATROL_OFFSET,
      z: launch.z + directionZ * PATROL_OFFSET,
    }),
    Object.freeze({ x: launch.x, z: launch.z + directionZ * PATROL_OFFSET }),
  ]);
}

function hasExactPavedSupport(sortie: GeneratedSortie, position: Readonly<WorldVector3>): boolean {
  const scale = 1 / sortie.world.voxelSize;
  const groundCellY = position.y * scale;
  const minX = Math.floor((position.x - LAUNCH_PAD_RADIUS) * scale);
  const maxX = Math.ceil((position.x + LAUNCH_PAD_RADIUS) * scale);
  const minZ = Math.floor((position.z - LAUNCH_PAD_RADIUS) * scale);
  const maxZ = Math.ceil((position.z + LAUNCH_PAD_RADIUS) * scale);
  let sampled = false;
  for (let z = minZ; z < maxZ; z += 1) {
    for (let x = minX; x < maxX; x += 1) {
      const sampleX = (x + 0.5) / scale;
      const sampleZ = (z + 0.5) / scale;
      if (Math.hypot(sampleX - position.x, sampleZ - position.z) > LAUNCH_PAD_RADIUS) continue;
      sampled = true;
      if (sortie.world.getColumnSurfaceHeight(x, z) !== groundCellY) return false;
      if (!PAVED_MATERIALS.has(sortie.world.getVoxel(x, groundCellY - 1, z))) return false;
      if (waterAt(sortie, sampleX, sampleZ, position.y)) return false;
    }
  }
  return sampled;
}

export function isAirfieldPatrolRouteClear(
  sortie: GeneratedSortie,
  airfield: GeneratedInstallation,
  waypoints: readonly Point2[],
): boolean {
  for (let index = 0; index < waypoints.length; index += 1) {
    const start = waypoints[index]!;
    const end = waypoints[(index + 1) % waypoints.length]!;
    if (
      !isInset(start, airfield, AIRCRAFT_COLLISION_HALF_WIDTH) ||
      !isInset(end, airfield, AIRCRAFT_COLLISION_HALF_WIDTH) ||
      !hasSweptHullClearance(sortie, start, end, airfield.position.y)
    )
      return false;
    const distance = Math.hypot(end.x - start.x, end.z - start.z);
    const steps = Math.max(1, Math.ceil(distance / sortie.world.voxelSize));
    for (let step = 0; step <= steps; step += 1) {
      const ratio = step / steps;
      const point = { x: start.x + (end.x - start.x) * ratio, z: start.z + (end.z - start.z) * ratio };
      if (!isClearOfConvoy(point, AIRCRAFT_COLLISION_HALF_WIDTH, sortie.combat.roadRoutes ?? []))
        return false;
    }
  }
  return true;
}

function hasSweptHullClearance(
  sortie: GeneratedSortie,
  start: Readonly<Point2>,
  end: Readonly<Point2>,
  groundY: number,
): boolean {
  const scale = 1 / sortie.world.voxelSize;
  const minX = Math.floor((Math.min(start.x, end.x) - AIRCRAFT_COLLISION_HALF_WIDTH) * scale);
  const maxX = Math.ceil((Math.max(start.x, end.x) + AIRCRAFT_COLLISION_HALF_WIDTH) * scale);
  const minZ = Math.floor((Math.min(start.z, end.z) - AIRCRAFT_COLLISION_HALF_WIDTH) * scale);
  const maxZ = Math.ceil((Math.max(start.z, end.z) + AIRCRAFT_COLLISION_HALF_WIDTH) * scale);
  const topY = Math.ceil((groundY + CRUISE_CLEARANCE + 1) * scale);
  for (let z = minZ; z < maxZ; z += 1) {
    for (let x = minX; x < maxX; x += 1) {
      if (!segmentIntersectsExpandedVoxel(start, end, x, z, sortie.world.voxelSize)) continue;
      const surface = sortie.world.getColumnSurfaceHeight(x, z);
      if (surface === undefined || surface > groundY * scale) return false;
      for (let y = groundY * scale; y < topY; y += 1) {
        if (sortie.world.getVoxel(x, y, z) !== 0) return false;
      }
    }
  }
  return true;
}

function segmentIntersectsExpandedVoxel(
  start: Readonly<Point2>,
  end: Readonly<Point2>,
  voxelX: number,
  voxelZ: number,
  voxelSize: number,
): boolean {
  const bounds = {
    minX: voxelX * voxelSize - AIRCRAFT_COLLISION_HALF_WIDTH,
    maxX: (voxelX + 1) * voxelSize + AIRCRAFT_COLLISION_HALF_WIDTH,
    minZ: voxelZ * voxelSize - AIRCRAFT_COLLISION_HALF_WIDTH,
    maxZ: (voxelZ + 1) * voxelSize + AIRCRAFT_COLLISION_HALF_WIDTH,
  };
  let minimum = 0;
  let maximum = 1;
  for (const [origin, delta, min, max] of [
    [start.x, end.x - start.x, bounds.minX, bounds.maxX],
    [start.z, end.z - start.z, bounds.minZ, bounds.maxZ],
  ] as const) {
    if (delta === 0) {
      if (origin < min || origin > max) return false;
      continue;
    }
    const first = (min - origin) / delta;
    const second = (max - origin) / delta;
    minimum = Math.max(minimum, Math.min(first, second));
    maximum = Math.min(maximum, Math.max(first, second));
    if (minimum > maximum) return false;
  }
  return true;
}

function actorReservations(sortie: GeneratedSortie, aircraftId: StableId): readonly ReservedCircle[] {
  const objectivePads = sortie.landmarks
    .filter(({ kind }) => kind === 'objective')
    .map(({ position, radius }) => ({ position, radius }));
  const actors = [
    ...(sortie.combat.threats ?? [])
      .filter(({ id }) => id !== aircraftId)
      .map(({ position, radius, groundFootprintRadius }) => ({
        position,
        radius: groundFootprintRadius ?? radius,
      })),
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
  ];
  const explosives = (sortie.combat.explosives ?? []).map(({ position }) => ({
    position,
    radius: MAXIMUM_EXPLOSIVE_BLAST_RADIUS,
  }));
  return [...objectivePads, ...actors, ...explosives];
}

function isClearOfCircles(
  position: Readonly<Point2>,
  radius: number,
  reservations: readonly ReservedCircle[],
): boolean {
  return reservations.every(
    (reserved) =>
      Math.hypot(position.x - reserved.position.x, position.z - reserved.position.z) >=
      radius + reserved.radius + 1,
  );
}

function isClearOfConvoy(
  position: Readonly<Point2>,
  radius: number,
  routes: readonly RoadConvoyRouteDefinition[],
): boolean {
  return routes.every((route) =>
    route.waypoints.slice(1).every((end, index) => {
      const start = route.waypoints[index]!;
      return distanceToSegment(position, start, end) >= radius + route.footprintRadius + 1;
    }),
  );
}

function distanceToSegment(point: Readonly<Point2>, start: Readonly<Point2>, end: Readonly<Point2>): number {
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const squared = dx * dx + dz * dz;
  const ratio =
    squared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / squared));
  return Math.hypot(point.x - start.x - dx * ratio, point.z - start.z - dz * ratio);
}

function isInset(point: Readonly<Point2>, installation: GeneratedInstallation, margin: number): boolean {
  return (
    point.x - margin >= installation.bounds.minX &&
    point.x + margin <= installation.bounds.maxX &&
    point.z - margin >= installation.bounds.minZ &&
    point.z + margin <= installation.bounds.maxZ
  );
}

function waterAt(sortie: GeneratedSortie, x: number, z: number, surface: number): boolean {
  return (sortie.waterBodies ?? []).some(
    (body) =>
      body.level > surface &&
      body.spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
  );
}
