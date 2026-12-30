import type { WorldVector3 } from '@voxel-strike/contracts';
import {
  evaluateRoadConvoySupport,
  prepareRoadConvoyRoute,
  type FlightEnvironment,
  type RoadConvoyRouteDefinition,
  type ThreatDefinition,
} from '@voxel-strike/simulation';
import { surfaceHeight } from '@voxel-strike/voxels';

import { expandedRoadRoutes, type InfrastructurePoint } from './battlefield-infrastructure.js';
import { SeededRandom, coordinateNoise } from './random.js';
import type { GeneratedSortie, GroundEquipmentId, WaterBody, WaterSpan } from './types.js';

export type CapturedRoadNetwork = readonly (readonly InfrastructurePoint[])[];

const ROUTE_ID = 'road-convoy-route';
const CONVOY_SALT = 0xc04f_0a42;
// Keep emitted paths safely above the public minimum after floating-point interpolation.
const MINIMUM_AUTHORED_ROUTE_LENGTH = 48.01;
const MAXIMUM_ROUTE_LENGTH = 160;
const SAMPLE_SPACING = 4;
const WINDOW_STEP = 8;
const CONVOY_SPACING = 7;
const MAXIMUM_FOOTPRINT = 1.6;

interface ConvoyVariant {
  readonly equipment: Extract<GroundEquipmentId, 'uaz-469' | 'btr-80' | 'bmp-2'>;
  readonly armor: number;
  readonly radius: number;
  readonly footprintRadius: number;
  readonly protectionClass: 'unarmored' | 'light';
  readonly attackProfile?: 'armored';
  readonly hostileWeapon: 'machine-gun' | 'autocannon';
}

interface RouteCandidate {
  readonly route: RoadConvoyRouteDefinition;
  readonly length: number;
  readonly crossesRiver: boolean;
  readonly tieBreak: number;
}

type WaterLookup = (x: number, z: number) => WaterBody | undefined;

interface ReservationIndex {
  readonly actors: readonly Readonly<{ position: Readonly<WorldVector3>; radius: number }>[];
  readonly occupiedColumns: ReadonlySet<string>;
}

const CONVOY_VARIANTS: readonly ConvoyVariant[] = Object.freeze([
  Object.freeze({
    equipment: 'uaz-469',
    armor: 45,
    radius: 1,
    footprintRadius: 1.25,
    protectionClass: 'unarmored',
    hostileWeapon: 'machine-gun',
  }),
  Object.freeze({
    equipment: 'btr-80',
    armor: 45,
    radius: 1.15,
    footprintRadius: 1.25,
    protectionClass: 'light',
    hostileWeapon: 'machine-gun',
  }),
  Object.freeze({
    equipment: 'bmp-2',
    armor: 72,
    radius: 1.4,
    footprintRadius: 1.6,
    protectionClass: 'light',
    attackProfile: 'armored',
    hostileWeapon: 'autocannon',
  }),
]);

/**
 * Captures the roads from the base sortie while its original objective landmark is
 * still available. Historical placement centers are half a unit above their road
 * anchors; installation access roads already contain exact column centers.
 */
export function captureRoadNetwork(sortie: GeneratedSortie): CapturedRoadNetwork {
  const anchor = (point: Readonly<{ x: number; z: number }> | undefined): InfrastructurePoint | undefined =>
    point === undefined ? undefined : { x: point.x - 0.5, z: point.z - 0.5 };
  const find = (id: string) => anchor(sortie.landmarks.find((landmark) => landmark.id === id)?.position);
  const supplies = sortie.landmarks
    .filter(({ kind }) => kind === 'supply')
    .map(({ position }) => anchor(position));
  const objective = anchor(sortie.landmarks.find(({ kind }) => kind === 'objective')?.position);
  const patrol = sortie.combat.threats?.find(
    ({ patrol: candidate }) => candidate?.kind === 'scout-loop',
  )?.patrol;
  const restoredLoop =
    patrol?.waypoints.map(({ x, z }, _, points) => ({
      x: x === Math.min(...points.map((point) => point.x)) ? x - 0.5 : x + 0.5,
      z: z === Math.min(...points.map((point) => point.z)) ? z - 0.5 : z + 0.5,
    })) ?? [];
  const patrolAccess = restoredLoop.length
    ? {
        x: Math.min(...restoredLoop.map(({ x }) => x)),
        z: Math.min(...restoredLoop.map(({ z }) => z)),
      }
    : undefined;
  const connected = expandedRoadRoutes({
    spawn: find('pilot-spawn'),
    service: find('service-shelter'),
    forwardSupply: supplies[0],
    wall: find('checkpoint-wall'),
    bunker: find('bunker-redoubt'),
    deepSupply: supplies[1],
    warehouse: find('warehouse-hammer'),
    objective,
    tower: find('watchtower-kite'),
    extraction: find('sortie-extraction'),
    patrolAccess,
  });
  const loop = restoredLoop.length ? [...restoredLoop, restoredLoop[0]!] : [];
  const access = (sortie.installations ?? []).map(({ accessRoad }) =>
    accessRoad.map(({ x, z }) => ({ x, z })),
  );
  return Object.freeze([...connected, ...(loop.length ? [loop] : []), ...access]);
}

/** Adds an optional encounter which never changes mission targets or player resources. */
export function addRoadConvoy(sortie: GeneratedSortie, roads: CapturedRoadNetwork): GeneratedSortie {
  const waterAt = indexConvoyWater(sortie.waterBodies ?? []);
  const environment = createEnvironment(sortie, waterAt);
  const route = selectRoute(sortie, roads, environment, waterAt);
  if (!route) return sortie;
  const prepared = prepareRoadConvoyRoute(route, environment);
  const random = new SeededRandom((sortie.mission.seed ^ CONVOY_SALT) >>> 0);
  const count = random.boolean() ? 3 : 2;
  const variants = Array.from(
    { length: count },
    () => CONVOY_VARIANTS[random.integer(0, CONVOY_VARIANTS.length - 1)]!,
  );
  const threats: ThreatDefinition[] = variants.map((variant, index) => {
    const id = index === 0 ? 'road-convoy-leader' : `road-convoy-${index + 1}`;
    const initialDistance = (count - index - 1) * CONVOY_SPACING + 2;
    const support = evaluateRoadConvoySupport(prepared, initialDistance, environment);
    if (!support.supported) throw new Error(`Selected road convoy lacks support for ${id}.`);
    return {
      id,
      position: { ...support.position, y: support.position.y + variant.radius },
      radius: variant.radius,
      armor: variant.armor,
      protectionClass: variant.protectionClass,
      groundFootprintRadius: variant.footprintRadius,
      ...(variant.attackProfile === undefined ? {} : { attackProfile: variant.attackProfile }),
      hostileWeapon: variant.hostileWeapon,
      roadTravel: { routeId: ROUTE_ID, initialDistance },
    };
  });
  const equipment = Object.freeze({
    ...sortie.equipment,
    ...Object.fromEntries(threats.map(({ id }, index) => [id, variants[index]!.equipment])),
  });
  return {
    ...sortie,
    combat: {
      ...sortie.combat,
      threats: [...(sortie.combat.threats ?? []), ...threats],
      roadRoutes: [...(sortie.combat.roadRoutes ?? []), route],
    },
    equipment,
    landmarks: [
      ...sortie.landmarks,
      ...threats.map(({ id, position, radius }) => ({ id, kind: 'threat' as const, position, radius })),
    ],
  };
}

function selectRoute(
  sortie: GeneratedSortie,
  roads: CapturedRoadNetwork,
  environment: FlightEnvironment,
  waterAt: WaterLookup,
): RoadConvoyRouteDefinition | undefined {
  const candidates: RouteCandidate[] = [];
  const reservations = createReservationIndex(sortie);
  for (const [roadIndex, road] of roads.entries()) {
    const samples = densify(road, SAMPLE_SPACING);
    let runStart = 0;
    for (let index = 0; index < samples.length - 1; index += 1) {
      if (safeSegment(sortie, samples[index]!, samples[index + 1]!, environment, reservations)) continue;
      collectRunCandidates(
        sortie.mission.seed,
        samples.slice(runStart, index + 1),
        roadIndex,
        candidates,
        waterAt,
      );
      runStart = index + 1;
    }
    collectRunCandidates(sortie.mission.seed, samples.slice(runStart), roadIndex, candidates, waterAt);
  }
  candidates.sort(
    (left, right) =>
      Number(right.crossesRiver) - Number(left.crossesRiver) ||
      right.tieBreak - left.tieBreak ||
      right.length - left.length,
  );
  for (const candidate of candidates) {
    try {
      prepareRoadConvoyRoute(candidate.route, environment);
      return candidate.route;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return undefined;
}

function collectRunCandidates(
  seed: number,
  run: readonly InfrastructurePoint[],
  roadIndex: number,
  candidates: RouteCandidate[],
  waterAt: WaterLookup,
): void {
  const total = pathLength(run);
  if (total < MINIMUM_AUTHORED_ROUTE_LENGTH) return;
  for (let offset = 0; total - offset >= MINIMUM_AUTHORED_ROUTE_LENGTH; offset += WINDOW_STEP) {
    const remaining = total - offset;
    const lengths = new Set([
      Math.min(MAXIMUM_ROUTE_LENGTH, remaining),
      Math.min(96, remaining),
      MINIMUM_AUTHORED_ROUTE_LENGTH,
    ]);
    for (const length of lengths) {
      const waypoints = simplify(extractWindow(run, offset, length));
      if (waypoints.length < 2 || waypoints.length > 16) continue;
      const route: RoadConvoyRouteDefinition = {
        id: ROUTE_ID,
        waypoints,
        speedPerTick: 0.05,
        footprintRadius: MAXIMUM_FOOTPRINT,
        spacing: CONVOY_SPACING,
      };
      candidates.push({
        route,
        length,
        crossesRiver: crossesRiver(waterAt, waypoints),
        tieBreak: coordinateNoise(seed ^ CONVOY_SALT, roadIndex, offset),
      });
    }
  }
}

function safeSegment(
  sortie: GeneratedSortie,
  start: InfrastructurePoint,
  end: InfrastructurePoint,
  environment: FlightEnvironment,
  reservations: ReservationIndex,
): boolean {
  if (!clearOfReservations(sortie, start, end, reservations)) return false;
  for (const point of segmentSamples(start, end, 1)) {
    const water = environment.waterLevel?.(point.x, point.z);
    if (
      water !== undefined &&
      (environment.surfaceHeight(point.x, point.z) ?? Number.NEGATIVE_INFINITY) <= water
    ) {
      return false;
    }
  }
  return true;
}

function clearOfReservations(
  sortie: GeneratedSortie,
  start: InfrastructurePoint,
  end: InfrastructurePoint,
  reservations: ReservationIndex,
): boolean {
  if (
    reservations.actors.some(
      ({ position, radius }) => distanceToSegment(position, start, end) <= radius + MAXIMUM_FOOTPRINT + 1,
    )
  )
    return false;
  if (
    (sortie.installations ?? []).some(({ bounds }) =>
      segmentSamples(start, end, 1).some(
        ({ x, z }) =>
          x >= bounds.minX - MAXIMUM_FOOTPRINT &&
          x <= bounds.maxX + MAXIMUM_FOOTPRINT &&
          z >= bounds.minZ - MAXIMUM_FOOTPRINT &&
          z <= bounds.maxZ + MAXIMUM_FOOTPRINT,
      ),
    )
  )
    return false;
  const radius = Math.ceil(MAXIMUM_FOOTPRINT + 0.5);
  return !segmentSamples(start, end, 1).some(({ x, z }) => {
    for (let dz = -radius; dz <= radius; dz += 1)
      for (let dx = -radius; dx <= radius; dx += 1)
        if (reservations.occupiedColumns.has(`${Math.floor(x) + dx},${Math.floor(z) + dz}`)) return true;
    return false;
  });
}

function createReservationIndex(sortie: GeneratedSortie): ReservationIndex {
  const actors = [
    ...(sortie.combat.threats ?? []).map(({ position, groundFootprintRadius, radius }) => ({
      position,
      radius: groundFootprintRadius ?? radius,
    })),
    ...(sortie.combat.supplies ?? []).map(({ position, radius }) => ({ position, radius })),
    ...sortie.landmarks
      .filter(({ kind }) => kind === 'spawn' || kind === 'extraction' || kind === 'objective')
      .map(({ position, radius }) => ({ position, radius })),
  ];
  const occupiedColumns = new Set<string>();
  for (const structure of sortie.structures) {
    if (structure.id.startsWith('water-bridge-')) continue;
    for (const cell of structure.cells) {
      occupiedColumns.add(
        `${Math.floor(cell.x * sortie.world.voxelSize)},${Math.floor(cell.z * sortie.world.voxelSize)}`,
      );
    }
  }
  return { actors, occupiedColumns };
}

function createEnvironment(sortie: GeneratedSortie, waterAt: WaterLookup): FlightEnvironment {
  return {
    bounds: { minX: 0, maxX: sortie.mission.worldSize.x, minZ: 0, maxZ: sortie.mission.worldSize.z },
    terrainCellSize: sortie.world.voxelSize as 1 | 0.5 | 0.25,
    surfaceHeight: (x, z) => surfaceHeight(sortie.world, x, z),
    waterLevel: (x, z) => waterAt(x, z)?.level,
  };
}

function crossesRiver(waterAt: WaterLookup, waypoints: readonly InfrastructurePoint[]): boolean {
  return waypoints
    .slice(1)
    .some((end, index) =>
      segmentSamples(waypoints[index]!, end, 1).some(({ x, z }) => waterAt(x, z)?.kind === 'river'),
    );
}

/** Index only present water rows and retain the original first-body precedence. */
export function indexConvoyWater(bodies: readonly WaterBody[]): WaterLookup {
  const rows = new Map<number, { readonly body: WaterBody; readonly span: WaterSpan }[]>();
  for (const body of bodies) {
    for (const span of body.spans) {
      const entries = rows.get(span.z);
      if (entries) entries.push({ body, span });
      else rows.set(span.z, [{ body, span }]);
    }
  }
  return (x, z) => {
    const entries = rows.get(Math.floor(z));
    if (!entries) return undefined;
    for (const { body, span } of entries) {
      if (x >= span.minX && x < span.maxX) return body;
    }
    return undefined;
  };
}

function densify(points: readonly InfrastructurePoint[], spacing: number): readonly InfrastructurePoint[] {
  if (points.length < 2) return points;
  const result: InfrastructurePoint[] = [{ ...points[0]! }];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!,
      end = points[index + 1]!;
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const steps = Math.max(1, Math.ceil(length / spacing));
    for (let step = 1; step <= steps; step += 1) {
      const ratio = step / steps;
      result.push({ x: start.x + (end.x - start.x) * ratio, z: start.z + (end.z - start.z) * ratio });
    }
  }
  return result;
}

function extractWindow(
  points: readonly InfrastructurePoint[],
  offset: number,
  length: number,
): readonly InfrastructurePoint[] {
  const result: InfrastructurePoint[] = [];
  let traversed = 0;
  const endDistance = offset + length;
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!,
      end = points[index + 1]!;
    const segmentLength = Math.hypot(end.x - start.x, end.z - start.z);
    const segmentEnd = traversed + segmentLength;
    if (segmentEnd >= offset && traversed <= endDistance) {
      const from = Math.max(0, (offset - traversed) / segmentLength);
      const to = Math.min(1, (endDistance - traversed) / segmentLength);
      const interpolate = (ratio: number) => ({
        x: start.x + (end.x - start.x) * ratio,
        z: start.z + (end.z - start.z) * ratio,
      });
      const first = interpolate(from),
        last = interpolate(to);
      if (!result.length || !samePoint(result[result.length - 1]!, first)) result.push(first);
      if (!samePoint(result[result.length - 1]!, last)) result.push(last);
    }
    traversed = segmentEnd;
    if (traversed >= endDistance) break;
  }
  return result;
}

function simplify(points: readonly InfrastructurePoint[]): readonly InfrastructurePoint[] {
  const result: InfrastructurePoint[] = [];
  for (const point of points) {
    const prior = result[result.length - 1],
      before = result[result.length - 2];
    if (prior && samePoint(prior, point)) continue;
    if (before && prior) {
      const cross = (prior.x - before.x) * (point.z - prior.z) - (prior.z - before.z) * (point.x - prior.x);
      if (Math.abs(cross) < 1e-6) {
        result[result.length - 1] = point;
        continue;
      }
    }
    result.push(point);
  }
  return result;
}

function pathLength(points: readonly InfrastructurePoint[]): number {
  return points
    .slice(1)
    .reduce(
      (sum, point, index) => sum + Math.hypot(point.x - points[index]!.x, point.z - points[index]!.z),
      0,
    );
}

function segmentSamples(
  start: InfrastructurePoint,
  end: InfrastructurePoint,
  spacing: number,
): readonly InfrastructurePoint[] {
  return densify([start, end], spacing);
}

function distanceToSegment(
  point: Readonly<{ x: number; z: number }>,
  start: InfrastructurePoint,
  end: InfrastructurePoint,
): number {
  const dx = end.x - start.x,
    dz = end.z - start.z;
  const squared = dx * dx + dz * dz;
  const ratio =
    squared === 0
      ? 0
      : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / squared));
  return Math.hypot(point.x - start.x - dx * ratio, point.z - start.z - dz * ratio);
}

function samePoint(left: InfrastructurePoint, right: InfrastructurePoint): boolean {
  return Math.abs(left.x - right.x) < 1e-6 && Math.abs(left.z - right.z) < 1e-6;
}
