import type { WorldVector3 } from '@voxel-strike/contracts';

const EPSILON = 1e-10;

export interface SphereIntersection {
  readonly fraction: number;
  readonly distance: number;
  readonly point: WorldVector3;
  readonly normal: WorldVector3;
}

/** Returns the first intersection on the closed segment, including a start inside the sphere. */
export function intersectSegmentSphere(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  center: Readonly<WorldVector3>,
  radius: number,
): SphereIntersection | undefined {
  if (
    ![start.x, start.y, start.z, end.x, end.y, end.z, center.x, center.y, center.z, radius].every(
      Number.isFinite,
    ) ||
    radius <= 0
  ) {
    return undefined;
  }
  const delta = subtract(end, start);
  const offset = subtract(start, center);
  const lengthSquared = dot(delta, delta);
  const radiusSquared = radius * radius;
  if (lengthSquared === 0) {
    if (dot(offset, offset) > radiusSquared) return undefined;
    return { fraction: 0, distance: 0, point: { ...start }, normal: normalized(offset) };
  }
  const b = dot(offset, delta);
  const c = dot(offset, offset) - radiusSquared;
  const discriminant = b * b - lengthSquared * c;
  if (discriminant < -EPSILON) return undefined;
  const root = Math.sqrt(Math.max(0, discriminant));
  const first = (-b - root) / lengthSquared;
  const second = (-b + root) / lengthSquared;
  const fraction =
    c <= 0 ? 0 : first >= 0 && first <= 1 ? first : second >= 0 && second <= 1 ? second : undefined;
  if (fraction === undefined) return undefined;
  const point = pointAt(start, delta, fraction);
  return {
    fraction,
    distance: Math.sqrt(lengthSquared) * fraction,
    point,
    normal: normalized(subtract(point, center)),
  };
}

export function addScaled(
  origin: Readonly<WorldVector3>,
  direction: Readonly<WorldVector3>,
  scale: number,
): WorldVector3 {
  return {
    x: origin.x + direction.x * scale,
    y: origin.y + direction.y * scale,
    z: origin.z + direction.z * scale,
  };
}

export function directionBetween(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
): WorldVector3 | undefined {
  const difference = subtract(end, start);
  const length = Math.hypot(difference.x, difference.y, difference.z);
  if (!Number.isFinite(length) || length <= EPSILON) return undefined;
  return { x: difference.x / length, y: difference.y / length, z: difference.z / length };
}

export function distanceBetween(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function subtract(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): WorldVector3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Readonly<WorldVector3>, b: Readonly<WorldVector3>): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function pointAt(
  start: Readonly<WorldVector3>,
  delta: Readonly<WorldVector3>,
  fraction: number,
): WorldVector3 {
  return addScaled(start, delta, fraction);
}

function normalized(vector: Readonly<WorldVector3>): WorldVector3 {
  const length = Math.hypot(vector.x, vector.y, vector.z);
  if (length <= EPSILON) return { x: 0, y: 0, z: 0 };
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
}
