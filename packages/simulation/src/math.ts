const FULL_TURN = Math.PI * 2;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function normalizeAngle(angle: number): number {
  return ((((angle + Math.PI) % FULL_TURN) + FULL_TURN) % FULL_TURN) - Math.PI;
}

export function moveToward(current: number, target: number, maximumDelta: number): number {
  const delta = target - current;
  if (Math.abs(delta) <= maximumDelta) return target;
  return current + Math.sign(delta) * maximumDelta;
}

export function moveAngleToward(current: number, target: number, maximumDelta: number): number {
  const delta = normalizeAngle(target - current);
  if (Math.abs(delta) <= maximumDelta) return normalizeAngle(target);
  return normalizeAngle(current + Math.sign(delta) * maximumDelta);
}
