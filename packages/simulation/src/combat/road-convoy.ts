import { validateContract, type WorldVector3 } from '@voxel-strike/contracts';

import type { FlightEnvironment } from '../types.js';
import type {
  PreparedRoadConvoyRoute,
  RoadConvoyRouteDefinition,
  RoadConvoyRouteSegment,
  RoadConvoyRouteSample,
  RoadConvoySupportEvaluation,
} from './types.js';

const MAX_ROUTE_DISTANCE = 256;
const MAX_ROUTE_POINTS = 16;
const MAX_ROUTE_SPEED = 0.25;
const MAX_FOOTPRINT_RADIUS = 2;
const MAX_SPACING = 16;
const MAX_STEP_HEIGHT = 1;
const SUPPORT_EPSILON = 1e-6;

/**
 * Prepares immutable path geometry and the exact intact support baseline used by runtime convoys.
 * Throws when an authored route cannot be traversed on the supplied intact environment.
 */
export function prepareRoadConvoyRoute(
  definition: RoadConvoyRouteDefinition,
  environment: FlightEnvironment,
): PreparedRoadConvoyRoute {
  validateRoadConvoyRouteDefinition(definition);
  const terrainCellSize = environment.terrainCellSize ?? 1;
  if (terrainCellSize !== 1 && terrainCellSize !== 0.5 && terrainCellSize !== 0.25) {
    throw new RangeError(`Road convoy route ${definition.id} requires a supported terrain cell size.`);
  }
  const waypoints = definition.waypoints.map((waypoint) => ({ ...waypoint }));
  const segmentLengths = waypoints.slice(1).map((waypoint, index) => {
    const previous = waypoints[index]!;
    return Math.hypot(waypoint.x - previous.x, waypoint.z - previous.z);
  });
  const totalDistance = segmentLengths.reduce((total, length) => total + length, 0);
  if (!Number.isFinite(totalDistance) || totalDistance > MAX_ROUTE_DISTANCE) {
    throw new RangeError(`Road convoy route ${definition.id} length must not exceed ${MAX_ROUTE_DISTANCE}.`);
  }

  const segments: RoadConvoyRouteSegment[] = [];
  let segmentStartDistance = 0;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index]!;
    segments.push({
      startDistance: segmentStartDistance,
      endDistance: segmentStartDistance + length,
      start: waypoints[index]!,
      end: waypoints[index + 1]!,
    });
    segmentStartDistance += length;
  }

  const sampleSpacing = terrainCellSize / 2;
  const sampleCount = Math.max(1, Math.ceil(totalDistance / sampleSpacing));
  const samples: RoadConvoyRouteSample[] = [];
  for (let index = 0; index <= sampleCount; index += 1) {
    const distance = index === sampleCount ? totalDistance : Math.min(totalDistance, index * sampleSpacing);
    const horizontal = positionAlongRoute(waypoints, segmentLengths, distance);
    const columns = footprintColumns(horizontal, definition.footprintRadius, environment);
    if (columns.length === 0) {
      throw new RangeError(
        `Road convoy route ${definition.id} has unsupported terrain at distance ${distance}.`,
      );
    }
    const supportHeight = columns.reduce((total, column) => total + column.height, 0) / columns.length;
    const previous = samples.at(-1);
    if (previous && Math.abs(supportHeight - previous.position.y) > MAX_STEP_HEIGHT + SUPPORT_EPSILON) {
      throw new RangeError(`Road convoy route ${definition.id} exceeds the one-unit climb limit.`);
    }
    samples.push({
      distance,
      position: { x: horizontal.x, y: supportHeight, z: horizontal.z },
    });
  }
  const baselineByColumn = new Map<string, number>();
  for (const segment of segments) {
    const columns = sweptFootprintColumnCoordinates(
      segment.start,
      segment.end,
      definition.footprintRadius,
      terrainCellSize,
      environment,
    );
    if (columns.length === 0) {
      throw new RangeError(`Road convoy route ${definition.id} leaves the supported world bounds.`);
    }
    for (const column of columns) {
      const height = environment.surfaceHeight(column.x, column.z);
      const water = environment.waterLevel?.(column.x, column.z);
      if (
        height === undefined ||
        !Number.isFinite(height) ||
        (water !== undefined && !Number.isFinite(water)) ||
        height < (water ?? -Infinity)
      ) {
        throw new RangeError(`Road convoy route ${definition.id} has unsupported swept terrain.`);
      }
      baselineByColumn.set(columnKey(column.x, column.z, terrainCellSize), height);
    }
  }
  if (hasExcessiveAdjacentStep(baselineByColumn)) {
    throw new RangeError(
      `Road convoy route ${definition.id} exceeds the one-unit adjacent-column climb limit.`,
    );
  }
  return {
    id: definition.id,
    waypoints,
    speedPerTick: definition.speedPerTick,
    footprintRadius: definition.footprintRadius,
    spacing: definition.spacing,
    totalDistance,
    terrainCellSize,
    segments,
    baselineColumns: [...baselineByColumn].map(([key, height]) => {
      const [x, z] = key.split(':').map(Number);
      return { x: (x! + 0.5) * terrainCellSize, z: (z! + 0.5) * terrainCellSize, height };
    }),
    baselineByColumn,
    samples,
  };
}

/** Returns the horizontal point on an authored open route, clamped to its endpoints. */
export function roadConvoyPointAtDistance(
  route: Pick<RoadConvoyRouteDefinition, 'waypoints'>,
  distance: number,
): Readonly<{ x: number; z: number }> {
  if (!Number.isFinite(distance)) throw new RangeError('Road convoy distance must be finite.');
  const segmentLengths = route.waypoints.slice(1).map((waypoint, index) => {
    const previous = route.waypoints[index]!;
    return Math.hypot(waypoint.x - previous.x, waypoint.z - previous.z);
  });
  const totalDistance = segmentLengths.reduce((total, length) => total + length, 0);
  return positionAlongRoute(route.waypoints, segmentLengths, Math.min(totalDistance, Math.max(0, distance)));
}

/** Returns the unit horizontal travel direction at a point on an authored open route. */
export function roadConvoyDirectionAtDistance(
  route: Pick<RoadConvoyRouteDefinition, 'waypoints'>,
  distance: number,
): Readonly<{ x: number; z: number }> {
  const origin = roadConvoyPointAtDistance(route, distance);
  const totalDistance = route.waypoints.slice(1).reduce((total, waypoint, index) => {
    const previous = route.waypoints[index]!;
    return total + Math.hypot(waypoint.x - previous.x, waypoint.z - previous.z);
  }, 0);
  const forward = roadConvoyPointAtDistance(route, Math.min(totalDistance, distance + 1e-3));
  const backward = roadConvoyPointAtDistance(route, Math.max(0, distance - 1e-3));
  const dx = forward.x === origin.x && forward.z === origin.z ? origin.x - backward.x : forward.x - origin.x;
  const dz = forward.x === origin.x && forward.z === origin.z ? origin.z - backward.z : forward.z - origin.z;
  const length = Math.hypot(dx, dz);
  return length === 0 ? { x: 0, z: 0 } : { x: dx / length, z: dz / length };
}

/** Evaluates live support against the exact per-column baseline captured during preparation. */
export function evaluateRoadConvoySupport(
  route: PreparedRoadConvoyRoute,
  distance: number,
  environment: FlightEnvironment,
): RoadConvoySupportEvaluation {
  if (!Number.isFinite(distance) || distance < 0 || distance > route.totalDistance) {
    throw new RangeError(`Road convoy distance must be within route ${route.id}.`);
  }
  const { lower, upper, interpolation } = surroundingSamples(route.samples, distance);
  const position: WorldVector3 = {
    x: lower.position.x + (upper.position.x - lower.position.x) * interpolation,
    y: lower.position.y + (upper.position.y - lower.position.y) * interpolation,
    z: lower.position.z + (upper.position.z - lower.position.z) * interpolation,
  };
  const occupiedColumns = footprintColumnCoordinates(
    position,
    route.footprintRadius,
    route.terrainCellSize,
    environment,
  );
  return {
    position,
    supported:
      occupiedColumns.length > 0 &&
      occupiedColumns.every((column) => {
        const baseline = route.baselineByColumn.get(columnKey(column.x, column.z, route.terrainCellSize));
        const current = environment.surfaceHeight(column.x, column.z);
        const water = environment.waterLevel?.(column.x, column.z);
        return (
          baseline !== undefined &&
          current !== undefined &&
          current >= (water ?? -Infinity) &&
          Math.abs(current - baseline) <= SUPPORT_EPSILON
        );
      }),
  };
}

export function roadConvoySweepIsSupported(
  route: PreparedRoadConvoyRoute,
  fromDistance: number,
  toDistance: number,
  environment: FlightEnvironment,
): boolean {
  if (toDistance < fromDistance) throw new RangeError('Road convoy sweep cannot move backward.');
  if (fromDistance < 0 || toDistance > route.totalDistance) {
    throw new RangeError(`Road convoy sweep must remain within route ${route.id}.`);
  }
  for (const segment of route.segments) {
    if (segment.endDistance < fromDistance || segment.startDistance > toDistance) continue;
    const startDistance = Math.max(fromDistance, segment.startDistance);
    const endDistance = Math.min(toDistance, segment.endDistance);
    const start = pointOnPreparedSegment(segment, startDistance);
    const end = pointOnPreparedSegment(segment, endDistance);
    const columns = sweptFootprintColumnCoordinates(
      start,
      end,
      route.footprintRadius,
      route.terrainCellSize,
      environment,
    );
    if (
      columns.length === 0 ||
      columns.some((column) => !liveColumnMatchesBaseline(route, column, environment))
    )
      return false;
  }
  return true;
}

function validateRoadConvoyRouteDefinition(definition: RoadConvoyRouteDefinition): void {
  if (!validateContract('StableId', definition.id)) throw new RangeError('Road convoy route id is invalid.');
  if (definition.waypoints.length < 2 || definition.waypoints.length > MAX_ROUTE_POINTS) {
    throw new RangeError(
      `Road convoy route ${definition.id} must contain 2 to ${MAX_ROUTE_POINTS} waypoints.`,
    );
  }
  if (definition.waypoints.some(({ x, z }) => !Number.isFinite(x) || !Number.isFinite(z))) {
    throw new RangeError(`Road convoy route ${definition.id} waypoints must be finite.`);
  }
  for (let index = 1; index < definition.waypoints.length; index += 1) {
    const previous = definition.waypoints[index - 1]!;
    const current = definition.waypoints[index]!;
    if (previous.x === current.x && previous.z === current.z) {
      throw new RangeError(`Road convoy route ${definition.id} must not repeat consecutive waypoints.`);
    }
  }
  if (
    !Number.isFinite(definition.speedPerTick) ||
    definition.speedPerTick <= 0 ||
    definition.speedPerTick > MAX_ROUTE_SPEED
  ) {
    throw new RangeError(`Road convoy route ${definition.id} speed must be within (0, ${MAX_ROUTE_SPEED}].`);
  }
  if (
    !Number.isFinite(definition.footprintRadius) ||
    definition.footprintRadius <= 0 ||
    definition.footprintRadius > MAX_FOOTPRINT_RADIUS
  ) {
    throw new RangeError(
      `Road convoy route ${definition.id} footprint radius must be within (0, ${MAX_FOOTPRINT_RADIUS}].`,
    );
  }
  if (!Number.isFinite(definition.spacing) || definition.spacing <= 0 || definition.spacing > MAX_SPACING) {
    throw new RangeError(`Road convoy route ${definition.id} spacing must be within (0, ${MAX_SPACING}].`);
  }
}

function positionAlongRoute(
  waypoints: readonly Readonly<{ x: number; z: number }>[],
  segmentLengths: readonly number[],
  distance: number,
): { x: number; z: number } {
  let remaining = distance;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index]!;
    if (remaining <= length || index === segmentLengths.length - 1) {
      const start = waypoints[index]!;
      const end = waypoints[index + 1]!;
      const interpolation = length === 0 ? 0 : Math.min(1, remaining / length);
      return {
        x: start.x + (end.x - start.x) * interpolation,
        z: start.z + (end.z - start.z) * interpolation,
      };
    }
    remaining -= length;
  }
  return { ...waypoints.at(-1)! };
}

function footprintColumns(
  position: Readonly<{ x: number; z: number }>,
  radius: number,
  environment: FlightEnvironment,
): Array<{ x: number; z: number; height: number }> {
  const cellSize = environment.terrainCellSize ?? 1;
  const columns: Array<{ x: number; z: number; height: number }> = [];
  for (const { x, z } of footprintColumnCoordinates(position, radius, cellSize, environment)) {
    const height = environment.surfaceHeight(x, z);
    const water = environment.waterLevel?.(x, z);
    if (
      height === undefined ||
      !Number.isFinite(height) ||
      (water !== undefined && !Number.isFinite(water)) ||
      height < (water ?? -Infinity)
    )
      return [];
    columns.push({ x, z, height });
  }
  return columns;
}

function footprintColumnCoordinates(
  position: Readonly<{ x: number; z: number }>,
  radius: number,
  cellSize: number,
  environment: FlightEnvironment,
): Array<{ x: number; z: number }> {
  const minX = position.x - radius;
  const maxX = position.x + radius;
  const minZ = position.z - radius;
  const maxZ = position.z + radius;
  if (
    minX < environment.bounds.minX ||
    maxX > environment.bounds.maxX ||
    minZ < environment.bounds.minZ ||
    maxZ > environment.bounds.maxZ
  )
    return [];
  const columns: Array<{ x: number; z: number }> = [];
  for (let z = Math.floor(minZ / cellSize); z < Math.ceil(maxZ / cellSize); z += 1) {
    for (let x = Math.floor(minX / cellSize); x < Math.ceil(maxX / cellSize); x += 1) {
      columns.push({ x: (x + 0.5) * cellSize, z: (z + 0.5) * cellSize });
    }
  }
  return columns;
}

function surroundingSamples(
  samples: readonly RoadConvoyRouteSample[],
  distance: number,
): { lower: RoadConvoyRouteSample; upper: RoadConvoyRouteSample; interpolation: number } {
  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle]!.distance < distance) low = middle + 1;
    else high = middle;
  }
  const upperIndex = low;
  const lowerIndex = Math.max(0, upperIndex - 1);
  const lower = samples[lowerIndex]!;
  const upper = samples[upperIndex]!;
  const span = upper.distance - lower.distance;
  return { lower, upper, interpolation: span === 0 ? 0 : (distance - lower.distance) / span };
}

function sweptFootprintColumnCoordinates(
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
  radius: number,
  cellSize: number,
  environment: FlightEnvironment,
): Array<{ x: number; z: number }> {
  const minX = Math.min(start.x, end.x) - radius;
  const maxX = Math.max(start.x, end.x) + radius;
  const minZ = Math.min(start.z, end.z) - radius;
  const maxZ = Math.max(start.z, end.z) + radius;
  if (
    minX < environment.bounds.minX ||
    maxX > environment.bounds.maxX ||
    minZ < environment.bounds.minZ ||
    maxZ > environment.bounds.maxZ
  )
    return [];
  const columns: Array<{ x: number; z: number }> = [];
  for (let z = Math.floor(minZ / cellSize); z < Math.ceil(maxZ / cellSize); z += 1) {
    for (let x = Math.floor(minX / cellSize); x < Math.ceil(maxX / cellSize); x += 1) {
      const cellMinX = x * cellSize - radius;
      const cellMaxX = (x + 1) * cellSize + radius;
      const cellMinZ = z * cellSize - radius;
      const cellMaxZ = (z + 1) * cellSize + radius;
      if (segmentIntersectsRectangle(start, end, cellMinX, cellMaxX, cellMinZ, cellMaxZ)) {
        columns.push({ x: (x + 0.5) * cellSize, z: (z + 0.5) * cellSize });
      }
    }
  }
  return columns;
}

function segmentIntersectsRectangle(
  start: Readonly<{ x: number; z: number }>,
  end: Readonly<{ x: number; z: number }>,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): boolean {
  let entry = 0;
  let exit = 1;
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  for (const [origin, delta, minimum, maximum] of [
    [start.x, dx, minX, maxX],
    [start.z, dz, minZ, maxZ],
  ] as const) {
    if (delta === 0) {
      if (origin < minimum || origin > maximum) return false;
      continue;
    }
    const first = (minimum - origin) / delta;
    const second = (maximum - origin) / delta;
    entry = Math.max(entry, Math.min(first, second));
    exit = Math.min(exit, Math.max(first, second));
    if (entry > exit) return false;
  }
  return true;
}

function pointOnPreparedSegment(
  segment: RoadConvoyRouteSegment,
  distance: number,
): Readonly<{ x: number; z: number }> {
  const length = segment.endDistance - segment.startDistance;
  const interpolation = length === 0 ? 0 : (distance - segment.startDistance) / length;
  return {
    x: segment.start.x + (segment.end.x - segment.start.x) * interpolation,
    z: segment.start.z + (segment.end.z - segment.start.z) * interpolation,
  };
}

function hasExcessiveAdjacentStep(baseline: ReadonlyMap<string, number>): boolean {
  for (const [key, height] of baseline) {
    const [x, z] = key.split(':').map(Number);
    for (const adjacent of [`${x! + 1}:${z}`, `${x}:${z! + 1}`]) {
      const adjacentHeight = baseline.get(adjacent);
      if (
        adjacentHeight !== undefined &&
        Math.abs(adjacentHeight - height) > MAX_STEP_HEIGHT + SUPPORT_EPSILON
      )
        return true;
    }
  }
  return false;
}

function liveColumnMatchesBaseline(
  route: PreparedRoadConvoyRoute,
  column: Readonly<{ x: number; z: number }>,
  environment: FlightEnvironment,
): boolean {
  const baseline = route.baselineByColumn.get(columnKey(column.x, column.z, route.terrainCellSize));
  const current = environment.surfaceHeight(column.x, column.z);
  const water = environment.waterLevel?.(column.x, column.z);
  return (
    baseline !== undefined &&
    current !== undefined &&
    current >= (water ?? -Infinity) &&
    Math.abs(current - baseline) <= SUPPORT_EPSILON
  );
}

function columnKey(x: number, z: number, cellSize: number): string {
  return `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
}
