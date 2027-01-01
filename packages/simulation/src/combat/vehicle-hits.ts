import type { VehicleHitBoxes, WorldVector3 } from '@voxel-strike/contracts';

import { addScaled, type SphereIntersection } from './intersections.js';

const AXES = ['x', 'y', 'z'] as const;
const PARALLEL_EPSILON = 1e-10;
const FRACTION_EPSILON = 16 * Number.EPSILON;

interface Rotation {
  readonly cos: number;
  readonly sin: number;
}

interface BoxIntersection {
  readonly fraction: number;
  readonly normal: WorldVector3;
}

/** Returns the center of the main hit box in the current pose. */
export function weaponAimPoint(threat: {
  readonly position: Readonly<WorldVector3>;
  readonly weaponHitBoxes?: Readonly<VehicleHitBoxes>;
}): WorldVector3 {
  const { position, weaponHitBoxes: geometry } = threat;
  const first = geometry?.boxes[0];
  if (!geometry || !first) return { ...position };

  return modelPointToWorld(position, geometry, first.center, first.swivel);
}

/** Project a neutral model point using the same pose and rotation order as weapon collision. */
export function modelPointToWorld(
  position: Readonly<WorldVector3>,
  geometry: Readonly<VehicleHitBoxes>,
  point: Readonly<WorldVector3>,
  swivel = false,
): WorldVector3 {
  const center = swivel ? rotateAroundY(point, geometry.pivot, rotation(geometry.swivelYaw)) : point;
  const bank = geometry.bank ? rotation(geometry.bank) : undefined;
  const modelCenter = rotateY(
    rotateX(rotateZ(center, bank), rotation(geometry.pitch)),
    rotation(geometry.yaw),
  );
  return addScaled(modelOrigin(position, geometry.height), modelCenter, 1);
}

/** Returns the first contact with the box union along a closed segment. */
export function intersectVehicle(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  position: Readonly<WorldVector3>,
  geometry: Readonly<VehicleHitBoxes>,
): SphereIntersection | undefined {
  const delta = addScaled(end, start, -1);
  const length = Math.hypot(delta.x, delta.y, delta.z);
  if (!Number.isFinite(length)) return undefined;

  const yaw = rotation(geometry.yaw);
  const pitch = rotation(geometry.pitch);
  const bank = geometry.bank ? rotation(geometry.bank) : undefined;
  const swivel = rotation(geometry.swivelYaw);
  const offset = addScaled(start, modelOrigin(position, geometry.height), -1);
  const modelStart = rotateZ(rotateX(rotateY(offset, yaw, -1), pitch, -1), bank, -1);
  const modelDelta = rotateZ(rotateX(rotateY(delta, yaw, -1), pitch, -1), bank, -1);
  const swivelStart = rotateAroundY(modelStart, geometry.pivot, swivel, -1);
  const swivelDelta = rotateY(modelDelta, swivel, -1);

  let closest: SphereIntersection | undefined;
  for (const box of geometry.boxes) {
    const boxPitch = rotation(box.pitch ?? 0);
    const offsetFromCenter = addScaled(box.swivel ? swivelStart : modelStart, box.center, -1);
    const intersection = intersectBox(
      rotateX(offsetFromCenter, boxPitch, -1),
      rotateX(box.swivel ? swivelDelta : modelDelta, boxPitch, -1),
      box.halfExtents,
    );
    if (!intersection || (closest && intersection.fraction >= closest.fraction)) continue;

    const { fraction } = intersection;
    const boxNormal = rotateX(intersection.normal, boxPitch);
    const modelNormal = box.swivel ? rotateY(boxNormal, swivel) : boxNormal;
    closest = {
      fraction,
      distance: length * fraction,
      point: addScaled(start, delta, fraction),
      normal: rotateY(rotateX(rotateZ(modelNormal, bank), pitch), yaw),
    };
  }
  return closest;
}

function intersectBox(
  start: Readonly<WorldVector3>,
  delta: Readonly<WorldVector3>,
  halfExtents: Readonly<WorldVector3>,
): BoxIntersection | undefined {
  let enter = -Infinity;
  let exit = 1;
  let entryAxis: (typeof AXES)[number] = 'x';
  let entrySign = 1;
  let nearestAxis: (typeof AXES)[number] = 'x';
  let nearestFace = Infinity;

  for (const axis of AXES) {
    const extent = halfExtents[axis];
    const origin = start[axis];
    const direction = delta[axis];
    if (!Number.isFinite(extent) || extent <= 0 || !Number.isFinite(origin) || !Number.isFinite(direction)) {
      return undefined;
    }

    const clearance = extent - Math.abs(origin);
    if (clearance < nearestFace) {
      nearestAxis = axis;
      nearestFace = clearance;
    }
    if (Math.abs(direction) <= PARALLEL_EPSILON) {
      if (clearance < -PARALLEL_EPSILON) return undefined;
      continue;
    }

    const first = (-extent - origin) / direction;
    const second = (extent - origin) / direction;
    const near = Math.min(first, second);
    if (near > enter) {
      enter = near;
      entryAxis = axis;
      entrySign = direction > 0 ? -1 : 1;
    }
    exit = Math.min(exit, Math.max(first, second));
    if (Math.max(enter, 0) > exit + FRACTION_EPSILON) return undefined;
  }

  const normal = { x: 0, y: 0, z: 0 };
  // An inside start reports immediate contact with the normal of the nearest face.
  if (enter < 0) {
    normal[nearestAxis] = start[nearestAxis] < 0 ? -1 : 1;
  } else {
    normal[entryAxis] = entrySign;
  }
  return { fraction: Math.min(1, Math.max(0, enter)), normal };
}

function modelOrigin(position: Readonly<WorldVector3>, height: number): WorldVector3 {
  return { x: position.x, y: position.y - height, z: position.z };
}

function rotation(angle: number): Rotation {
  return { cos: Math.cos(angle), sin: Math.sin(angle) };
}

function rotateX(vector: Readonly<WorldVector3>, { cos, sin }: Rotation, direction = 1): WorldVector3 {
  return {
    x: vector.x,
    y: vector.y * cos - vector.z * sin * direction,
    z: vector.y * sin * direction + vector.z * cos,
  };
}

function rotateY(vector: Readonly<WorldVector3>, { cos, sin }: Rotation, direction = 1): WorldVector3 {
  return {
    x: vector.x * cos + vector.z * sin * direction,
    y: vector.y,
    z: vector.z * cos - vector.x * sin * direction,
  };
}

function rotateZ(
  vector: Readonly<WorldVector3>,
  bank: Rotation | undefined,
  direction = 1,
): Readonly<WorldVector3> {
  if (!bank) return vector;
  const { cos, sin } = bank;
  return {
    x: vector.x * cos - vector.y * sin * direction,
    y: vector.x * sin * direction + vector.y * cos,
    z: vector.z,
  };
}

function rotateAroundY(
  point: Readonly<WorldVector3>,
  pivot: Readonly<WorldVector3>,
  rotation: Rotation,
  direction = 1,
): WorldVector3 {
  return addScaled(pivot, rotateY(addScaled(point, pivot, -1), rotation, direction), 1);
}
