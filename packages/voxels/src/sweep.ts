import type { VoxelCoordinate, WorldVector3 } from '@voxel-strike/contracts';

import type { VoxelReadView, VoxelSweepContactPolicy, VoxelSweepHit } from './types.js';

const AXES = ['x', 'y', 'z'] as const;
const MAXIMUM_CANDIDATE_CELLS = 262_144;
const MAXIMUM_DIMENSIONS = { x: 4_096, y: 512, z: 4_096 } as const;
const EPSILON_SCALE = Number.EPSILON * 32;

type Axis = (typeof AXES)[number];

interface Bounds {
  readonly minimum: Readonly<WorldVector3>;
  readonly maximum: Readonly<WorldVector3>;
}

interface CandidateHit {
  readonly fraction: number;
  readonly normal: Readonly<WorldVector3>;
  readonly startsInside: boolean;
}

/**
 * Sweeps an axis-aligned box through authoritative solid voxel occupancy.
 *
 * The segment describes the box center. Each solid voxel is expanded by the
 * supplied half extents, so `fraction` is also the center's travel fraction.
 * Face/edge contact without inward motion is not a hit, allowing stable sliding
 * and separation. Invalid or excessively broad scans throw `RangeError`, so
 * callers cannot accidentally interpret an unsafe query as clear space.
 */
export function sweepVoxelBox(
  world: VoxelReadView,
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  halfExtents: Readonly<WorldVector3>,
  contactPolicy: VoxelSweepContactPolicy = 'legacy',
): VoxelSweepHit | undefined {
  const voxelSize = readVoxelSize(world);
  if (voxelSize === undefined) throw new RangeError('Voxel sweep requires a supported voxel size.');
  if (!hasValidDimensions(world))
    throw new RangeError('Voxel sweep world dimensions are invalid or oversized.');
  if (!isFiniteVector(start) || !isFiniteVector(end) || !isFiniteVector(halfExtents)) {
    throw new RangeError('Voxel sweep vectors must contain only finite values.');
  }
  if (AXES.some((axis) => halfExtents[axis] < 0)) {
    throw new RangeError('Voxel sweep half extents cannot be negative.');
  }
  if (contactPolicy !== 'legacy' && contactPolicy !== 'stable') {
    throw new RangeError('Voxel sweep contact policy is unsupported.');
  }

  const rawFirst = candidateMinimum(start, end, halfExtents, voxelSize);
  const rawLast = candidateMaximum(start, end, halfExtents, voxelSize);
  const unboundedCandidateCount = candidateCellCount(rawFirst, rawLast);
  if (unboundedCandidateCount === undefined || unboundedCandidateCount > MAXIMUM_CANDIDATE_CELLS) {
    throw new RangeError(`Voxel sweep exceeds the ${MAXIMUM_CANDIDATE_CELLS}-cell query budget.`);
  }
  if (AXES.some((axis) => rawLast[axis] < 0 || rawFirst[axis] >= world.dimensions[axis])) {
    return undefined;
  }

  const first = mapAxes((axis) => clamp(rawFirst[axis], 0, world.dimensions[axis] - 1));
  const last = mapAxes((axis) => clamp(rawLast[axis], 0, world.dimensions[axis] - 1));
  if (AXES.some((axis) => first[axis] > last[axis])) return undefined;

  const delta = subtract(end, start);
  let best: VoxelSweepHit | undefined;

  for (let x = first.x; x <= last.x; x += 1) {
    for (let z = first.z; z <= last.z; z += 1) {
      let columnLastY = last.y;
      if (world.getColumnSurfaceHeight !== undefined) {
        const height = world.getColumnSurfaceHeight(x, z);
        if (height === undefined) continue;
        if (!Number.isSafeInteger(height) || height < 1 || height > world.dimensions.y) {
          throw new RangeError('Voxel sweep received an invalid cached column height.');
        }
        if (height <= first.y) continue;
        columnLastY = Math.min(columnLastY, height - 1);
      }

      for (let y = first.y; y <= columnLastY; y += 1) {
        const materialId = world.getVoxel(x, y, z);
        if (!world.isSolidMaterial(materialId)) continue;

        const voxel = { x, y, z };
        const bounds = expandedVoxelBounds(voxel, voxelSize, halfExtents);
        const candidate = intersectSegmentWithExpandedVoxel(start, delta, bounds, contactPolicy);
        if (candidate === undefined) continue;

        const hit: VoxelSweepHit = {
          voxel,
          materialId,
          fraction: candidate.fraction,
          normal: candidate.normal,
          startsInside: candidate.startsInside,
        };
        if (best === undefined || isEarlierOrStableTie(hit, best)) best = hit;
      }
    }
  }

  return best;
}

function intersectSegmentWithExpandedVoxel(
  start: Readonly<WorldVector3>,
  delta: Readonly<WorldVector3>,
  bounds: Bounds,
  contactPolicy: VoxelSweepContactPolicy,
): CandidateHit | undefined {
  if (isStrictlyInside(start, bounds)) {
    return { fraction: 0, normal: nearestExitNormal(start, bounds), startsInside: true };
  }

  let enter = Number.NEGATIVE_INFINITY;
  let exit = Number.POSITIVE_INFINITY;
  let entryAxis: Axis | undefined;
  let tiedEntryAxes = 0;

  for (const axis of AXES) {
    const rawOrigin = start[axis];
    const direction = delta[axis];
    const minimum = bounds.minimum[axis];
    const maximum = bounds.maximum[axis];
    const origin = contactPolicy === 'stable' ? normalizeFaceContact(rawOrigin, minimum, maximum) : rawOrigin;

    if (direction === 0) {
      // Resting on a boundary is contact, not positive-volume overlap.
      if (!strictlyBetween(origin, minimum, maximum)) return undefined;
      continue;
    }

    const first = (minimum - origin) / direction;
    const second = (maximum - origin) / direction;
    const near = Math.min(first, second);
    const far = Math.max(first, second);
    if (greaterThan(near, enter)) {
      enter = near;
      entryAxis = axis;
      tiedEntryAxes = 1;
    } else if (approximatelyEqual(near, enter)) {
      tiedEntryAxes += 1;
    }
    exit = Math.min(exit, far);
    if (greaterThan(enter, exit)) return undefined;
  }

  if (entryAxis === undefined || lessThan(enter, 0) || greaterThan(enter, 1) || lessThan(exit, 0)) {
    return undefined;
  }
  // A segment that enters and exits at the same instant only grazes a corner or edge.
  if (!greaterThan(exit, enter)) return undefined;

  const fraction = clampFraction(enter);
  // An endpoint-only corner is nonpenetrating for this finite movement.
  if (approximatelyEqual(fraction, 1) && tiedEntryAxes > 1) return undefined;

  const normal = zeroVector();
  normal[entryAxis] = delta[entryAxis] > 0 ? -1 : 1;
  if (dot(normal, delta) >= 0) return undefined;
  return { fraction, normal, startsInside: false };
}

function expandedVoxelBounds(
  voxel: Readonly<VoxelCoordinate>,
  voxelSize: number,
  halfExtents: Readonly<WorldVector3>,
): Bounds {
  return {
    minimum: {
      x: voxel.x * voxelSize - halfExtents.x,
      y: voxel.y * voxelSize - halfExtents.y,
      z: voxel.z * voxelSize - halfExtents.z,
    },
    maximum: {
      x: (voxel.x + 1) * voxelSize + halfExtents.x,
      y: (voxel.y + 1) * voxelSize + halfExtents.y,
      z: (voxel.z + 1) * voxelSize + halfExtents.z,
    },
  };
}

function candidateMinimum(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  halfExtents: Readonly<WorldVector3>,
  voxelSize: number,
): VoxelCoordinate {
  return mapAxes((axis) => {
    const worldMinimum = Math.min(start[axis], end[axis]) - halfExtents[axis];
    return Math.ceil(worldMinimum / voxelSize) - 1;
  });
}

function candidateMaximum(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  halfExtents: Readonly<WorldVector3>,
  voxelSize: number,
): VoxelCoordinate {
  return mapAxes((axis) => {
    const worldMaximum = Math.max(start[axis], end[axis]) + halfExtents[axis];
    return Math.floor(worldMaximum / voxelSize);
  });
}

function candidateCellCount(
  first: Readonly<VoxelCoordinate>,
  last: Readonly<VoxelCoordinate>,
): number | undefined {
  let count = 1;
  for (const axis of AXES) {
    const span = last[axis] - first[axis] + 1;
    if (!Number.isSafeInteger(span) || span <= 0) return undefined;
    count *= span;
    if (!Number.isSafeInteger(count)) return undefined;
  }
  return count;
}

function isEarlierOrStableTie(candidate: VoxelSweepHit, current: VoxelSweepHit): boolean {
  if (lessThan(candidate.fraction, current.fraction)) return true;
  if (!approximatelyEqual(candidate.fraction, current.fraction)) return false;
  for (const axis of AXES) {
    if (candidate.voxel[axis] !== current.voxel[axis]) {
      return candidate.voxel[axis] < current.voxel[axis];
    }
  }
  return false;
}

function nearestExitNormal(point: Readonly<WorldVector3>, bounds: Bounds): WorldVector3 {
  let nearestDistance = Number.POSITIVE_INFINITY;
  const normal = zeroVector();
  for (const axis of AXES) {
    const lowerDistance = point[axis] - bounds.minimum[axis];
    if (lessThan(lowerDistance, nearestDistance)) {
      nearestDistance = lowerDistance;
      setNormal(normal, axis, -1);
    }
    const upperDistance = bounds.maximum[axis] - point[axis];
    if (lessThan(upperDistance, nearestDistance)) {
      nearestDistance = upperDistance;
      setNormal(normal, axis, 1);
    }
  }
  return normal;
}

function setNormal(normal: WorldVector3, axis: Axis, value: number): void {
  normal.x = 0;
  normal.y = 0;
  normal.z = 0;
  normal[axis] = value;
}

function isStrictlyInside(point: Readonly<WorldVector3>, bounds: Bounds): boolean {
  return AXES.every((axis) => strictlyBetween(point[axis], bounds.minimum[axis], bounds.maximum[axis]));
}

function strictlyBetween(value: number, minimum: number, maximum: number): boolean {
  const tolerance = toleranceFor(value, minimum, maximum);
  return value > minimum + tolerance && value < maximum - tolerance;
}

function normalizeFaceContact(value: number, minimum: number, maximum: number): number {
  const tolerance = toleranceFor(value, minimum, maximum);
  if (value >= minimum - tolerance && value <= minimum + tolerance) return minimum;
  if (value >= maximum - tolerance && value <= maximum + tolerance) return maximum;
  return value;
}

function hasValidDimensions(world: VoxelReadView): boolean {
  return AXES.every(
    (axis) =>
      Number.isSafeInteger(world.dimensions[axis]) &&
      world.dimensions[axis] > 0 &&
      world.dimensions[axis] <= MAXIMUM_DIMENSIONS[axis],
  );
}

function readVoxelSize(world: VoxelReadView): 1 | 0.5 | 0.25 | undefined {
  const voxelSize = world.voxelSize ?? 1;
  return voxelSize === 1 || voxelSize === 0.5 || voxelSize === 0.25 ? voxelSize : undefined;
}

function isFiniteVector(vector: Readonly<WorldVector3>): boolean {
  return AXES.every((axis) => Number.isFinite(vector[axis]));
}

function subtract(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): WorldVector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function zeroVector(): WorldVector3 {
  return { x: 0, y: 0, z: 0 };
}

function mapAxes(map: (axis: Axis) => number): VoxelCoordinate {
  return { x: map('x'), y: map('y'), z: map('z') };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function clampFraction(value: number): number {
  return clamp(value, 0, 1);
}

function toleranceFor(...values: readonly number[]): number {
  return Math.max(1, ...values.map(Math.abs)) * EPSILON_SCALE;
}

function approximatelyEqual(a: number, b: number): boolean {
  if (a === b) return true;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return Math.abs(a - b) <= toleranceFor(a, b);
}

function greaterThan(a: number, b: number): boolean {
  return a > b && !approximatelyEqual(a, b);
}

function lessThan(a: number, b: number): boolean {
  return a < b && !approximatelyEqual(a, b);
}
