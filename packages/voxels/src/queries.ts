import type { VoxelHit, VoxelReadView } from './types.js';
import type { VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];

/** Returns the top face of the highest solid cell in a horizontal voxel column. */
export function surfaceHeight(world: VoxelReadView, x: number, z: number): number | undefined {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return undefined;
  const voxelSize = readVoxelSize(world);
  if (voxelSize === undefined) return undefined;

  const voxelX = Math.floor(x / voxelSize);
  const voxelZ = Math.floor(z / voxelSize);
  if (voxelX < 0 || voxelX >= world.dimensions.x || voxelZ < 0 || voxelZ >= world.dimensions.z) {
    return undefined;
  }

  if (world.getColumnSurfaceHeight !== undefined) {
    const height = world.getColumnSurfaceHeight(voxelX, voxelZ);
    return height === undefined ? undefined : height * voxelSize;
  }

  for (let y = world.dimensions.y - 1; y >= 0; y -= 1) {
    if (world.isSolidMaterial(world.getVoxel(voxelX, y, voxelZ))) return (y + 1) * voxelSize;
  }
  return undefined;
}

/**
 * Finds the first solid voxel intersected by a finite segment using 3D DDA.
 * Exact edge/corner crossings advance every tied axis, so cells touched only at
 * that boundary are ignored. The reported normal uses X, then Y, then Z priority.
 */
export function traceSegment(
  world: VoxelReadView,
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
): VoxelHit | undefined {
  const voxelSize = readVoxelSize(world);
  if (
    !isFiniteVector(start) ||
    !isFiniteVector(end) ||
    !hasValidDimensions(world) ||
    voxelSize === undefined
  ) {
    return undefined;
  }

  const physicalDelta = subtract(end, start);
  const segmentLength = Math.hypot(physicalDelta.x, physicalDelta.y, physicalDelta.z);
  if (!Number.isFinite(segmentLength)) return undefined;
  const gridStart = vectorMap(start, (value) => value / voxelSize);
  const gridEnd = vectorMap(end, (value) => value / voxelSize);
  const delta = subtract(gridEnd, gridStart);
  const startInsideWorld = isPointInside(world, gridStart);

  if (startInsideWorld) {
    const startVoxel = floorVector(gridStart);
    const materialId = world.getVoxel(startVoxel.x, startVoxel.y, startVoxel.z);
    if (world.isSolidMaterial(materialId)) {
      return makeHit(startVoxel, materialId, start, zeroVector(), 0, segmentLength, true);
    }
  }

  if (segmentLength === 0) return undefined;

  const clipped = clipSegment(world, gridStart, delta);
  if (!clipped) return undefined;

  const step = vectorMap(delta, (value) => Math.sign(value));
  const entryPoint = pointAt(gridStart, delta, clipped.enter);
  const voxel: VoxelCoordinate = startInsideWorld
    ? floorVector(gridStart)
    : {
        x: entryCell(entryPoint.x, step.x, world.dimensions.x),
        y: entryCell(entryPoint.y, step.y, world.dimensions.y),
        z: entryCell(entryPoint.z, step.z, world.dimensions.z),
      };
  let fraction = clipped.enter;
  let normal = normalForAxes(clipped.entryAxes, step);

  const nextCrossing: Record<Axis, number> = {
    x: crossingFraction(gridStart.x, delta.x, voxel.x, step.x),
    y: crossingFraction(gridStart.y, delta.y, voxel.y, step.y),
    z: crossingFraction(gridStart.z, delta.z, voxel.z, step.z),
  };

  // A segment cannot enter more cells than this in a bounded integer grid.
  const traversalLimit = world.dimensions.x + world.dimensions.y + world.dimensions.z + 3;
  for (let traversed = 0; traversed < traversalLimit && isVoxelInside(world, voxel); traversed += 1) {
    const materialId = world.getVoxel(voxel.x, voxel.y, voxel.z);
    if (world.isSolidMaterial(materialId)) {
      return makeHit(
        voxel,
        materialId,
        pointAt(start, physicalDelta, fraction),
        normal,
        fraction,
        segmentLength,
        false,
      );
    }

    const nextFraction = Math.min(nextCrossing.x, nextCrossing.y, nextCrossing.z);
    if (!Number.isFinite(nextFraction) || greaterThan(nextFraction, clipped.exit)) return undefined;

    const tiedAxes = AXES.filter((axis) => approximatelyEqual(nextCrossing[axis], nextFraction));
    for (const axis of tiedAxes) {
      voxel[axis] += step[axis];
      nextCrossing[axis] = crossingFraction(gridStart[axis], delta[axis], voxel[axis], step[axis]);
    }
    fraction = clampFraction(nextFraction);
    normal = normalForAxes(tiedAxes, step);
  }

  return undefined;
}

type ClippedSegment = {
  enter: number;
  exit: number;
  entryAxes: Axis[];
};

function clipSegment(
  world: VoxelReadView,
  start: Readonly<WorldVector3>,
  delta: Readonly<WorldVector3>,
): ClippedSegment | undefined {
  let enter = 0;
  let exit = 1;
  let entryAxes: Axis[] = [];

  for (const axis of AXES) {
    const direction = delta[axis];
    const origin = start[axis];
    const size = world.dimensions[axis];
    if (direction === 0) {
      if (origin < 0 || origin >= size) return undefined;
      continue;
    }

    const first = (0 - origin) / direction;
    const second = (size - origin) / direction;
    const near = Math.min(first, second);
    const far = Math.max(first, second);

    if (near > enter) {
      enter = near;
      entryAxes = [axis];
    } else if (approximatelyEqual(near, enter) && near >= 0) {
      entryAxes.push(axis);
    }
    exit = Math.min(exit, far);
    if (enter > exit) return undefined;
  }

  if (exit < 0 || enter > 1) return undefined;
  const clippedEnter = clampFraction(enter);
  const clippedExit = clampFraction(exit);
  // A zero-width contact at the upper face is not part of the half-open world.
  // Lower faces are included and remain valid point contacts.
  if (clippedEnter === clippedExit && !isPointInside(world, pointAt(start, delta, clippedEnter))) {
    return undefined;
  }
  return { enter: clippedEnter, exit: clippedExit, entryAxes };
}

function crossingFraction(origin: number, direction: number, voxel: number, step: number): number {
  if (step === 0) return Number.POSITIVE_INFINITY;
  const boundary = step > 0 ? voxel + 1 : voxel;
  return (boundary - origin) / direction;
}

function entryCell(coordinate: number, step: number, size: number): number {
  if (coordinate <= 0) return 0;
  if (coordinate >= size) return size - 1;
  if (step < 0 && Number.isInteger(coordinate)) return coordinate - 1;
  return Math.floor(coordinate);
}

function normalForAxes(axes: readonly Axis[], step: Readonly<WorldVector3>): WorldVector3 {
  const normal = zeroVector();
  const axis = AXES.find((candidate) => axes.includes(candidate));
  if (axis) normal[axis] = -step[axis];
  return normal;
}

function makeHit(
  voxel: Readonly<VoxelCoordinate>,
  materialId: number,
  point: Readonly<WorldVector3>,
  normal: Readonly<WorldVector3>,
  fraction: number,
  segmentLength: number,
  startsInside: boolean,
): VoxelHit {
  return {
    voxel: { ...voxel },
    materialId,
    point: { ...point },
    normal: { ...normal },
    fraction,
    distance: fraction * segmentLength,
    startsInside,
  };
}

function hasValidDimensions(world: VoxelReadView): boolean {
  return AXES.every((axis) => Number.isSafeInteger(world.dimensions[axis]) && world.dimensions[axis] > 0);
}

function readVoxelSize(world: VoxelReadView): 1 | 0.5 | 0.25 | undefined {
  const voxelSize = world.voxelSize ?? 1;
  return voxelSize === 1 || voxelSize === 0.5 || voxelSize === 0.25 ? voxelSize : undefined;
}

function isPointInside(world: VoxelReadView, point: Readonly<WorldVector3>): boolean {
  return AXES.every((axis) => point[axis] >= 0 && point[axis] < world.dimensions[axis]);
}

function isVoxelInside(world: VoxelReadView, voxel: Readonly<VoxelCoordinate>): boolean {
  return AXES.every((axis) => voxel[axis] >= 0 && voxel[axis] < world.dimensions[axis]);
}

function isFiniteVector(vector: Readonly<WorldVector3>): boolean {
  return AXES.every((axis) => Number.isFinite(vector[axis]));
}

function floorVector(vector: Readonly<WorldVector3>): VoxelCoordinate {
  return vectorMap(vector, Math.floor);
}

function subtract(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): WorldVector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function pointAt(
  start: Readonly<WorldVector3>,
  delta: Readonly<WorldVector3>,
  fraction: number,
): WorldVector3 {
  return {
    x: start.x + delta.x * fraction,
    y: start.y + delta.y * fraction,
    z: start.z + delta.z * fraction,
  };
}

function vectorMap(vector: Readonly<WorldVector3>, map: (value: number) => number): WorldVector3 {
  return { x: map(vector.x), y: map(vector.y), z: map(vector.z) };
}

function zeroVector(): WorldVector3 {
  return { x: 0, y: 0, z: 0 };
}

function clampFraction(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function approximatelyEqual(a: number, b: number): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= Number.EPSILON * 8 * scale;
}

function greaterThan(a: number, b: number): boolean {
  return a > b && !approximatelyEqual(a, b);
}
