import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type MissileMode,
  type MissileTargetingSnapshot,
  type SortieSnapshot,
  type TypedProjectileWeaponKind,
  type WorldVector2,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { MISSILE_ACQUIRE_TOLERANCE, MISSILE_RETAIN_TOLERANCE } from '@voxel-strike/simulation';

export const MISSILE_MODE_LABEL: Readonly<Record<MissileMode, string>> = {
  rocket: 'A2G rockets',
  'guided-a2a': 'Guided A2A',
  'guided-a2g': 'Guided A2G',
};

const NEXT_MODE: Readonly<Record<MissileMode, MissileMode>> = {
  rocket: 'guided-a2a',
  'guided-a2a': 'guided-a2g',
  'guided-a2g': 'rocket',
};

export interface MissileAimCandidate {
  readonly id: string;
  readonly position: WorldVector3;
}

export interface MissilePointerRay {
  readonly origin: Readonly<WorldVector3>;
  readonly direction: Readonly<WorldVector3>;
  readonly hitPoint: WorldVector3 | null;
  readonly hitDistance: number;
}

export function missileTargetingOf(
  snapshot: Readonly<SortieSnapshot>,
): Readonly<MissileTargetingSnapshot> | undefined {
  return snapshot.combat.formatVersion === EXPLOSIVE_COMBAT_FORMAT_VERSION
    ? snapshot.combat.missileTargeting
    : undefined;
}

export function cycleMissileMode(mode: MissileMode): MissileMode {
  return NEXT_MODE[mode];
}

export function missileLocked(state: Readonly<MissileTargetingSnapshot> | undefined): boolean {
  return !!state && state.targetId !== null && state.acquiredTicks >= state.requiredTicks;
}

export function isMissileProjectile(
  kind: string,
): kind is Extract<
  TypedProjectileWeaponKind,
  'manpad' | 'sam' | 'air-to-air-missile' | 'air-to-ground-missile' | 'air-to-ground-rocket'
> {
  return (
    kind === 'manpad' ||
    kind === 'sam' ||
    kind === 'air-to-air-missile' ||
    kind === 'air-to-ground-missile' ||
    kind === 'air-to-ground-rocket'
  );
}

export function pointerMissileAimPoint(
  ray: Readonly<MissilePointerRay> | undefined,
  candidates: readonly MissileAimCandidate[],
  retainedId: string | null,
): WorldVector3 | null {
  if (!ray || Math.abs(ray.direction.y) < 1e-6) return null;
  return (
    bestAimPoint(candidates, retainedId, ({ y }) => {
      const depth = (y - ray.origin.y) / ray.direction.y;
      if (depth < 0 || depth > ray.hitDistance + MISSILE_RETAIN_TOLERANCE) return null;
      return {
        x: ray.origin.x + ray.direction.x * depth,
        y,
        z: ray.origin.z + ray.direction.z * depth,
      };
    }) ?? ray.hitPoint
  );
}

export function stickMissileAimPoint(
  origin: Readonly<WorldVector3>,
  aim: Readonly<WorldVector2>,
  candidates: readonly MissileAimCandidate[],
  retainedId: string | null,
  range: number,
): WorldVector3 | null {
  const length = Math.hypot(aim.x, aim.z);
  if (length === 0) return null;
  const x = aim.x / length;
  const z = aim.z / length;
  return bestAimPoint(candidates, retainedId, (target) => {
    const dx = target.x - origin.x;
    const dy = target.y - origin.y;
    const dz = target.z - origin.z;
    if (Math.hypot(dx, dy, dz) > range) return null;
    const depth = dx * x + dz * z;
    if (depth <= 0) return null;
    return { x: origin.x + x * depth, y: target.y, z: origin.z + z * depth };
  });
}

function bestAimPoint(
  candidates: readonly MissileAimCandidate[],
  retainedId: string | null,
  project: (position: WorldVector3) => WorldVector3 | null,
): WorldVector3 | null {
  let best: WorldVector3 | null = null;
  let bestError = MISSILE_ACQUIRE_TOLERANCE;
  for (const { id, position } of candidates) {
    const aim = project(position);
    if (!aim) continue;
    const error = Math.hypot(aim.x - position.x, aim.z - position.z);
    if (id === retainedId && error <= MISSILE_RETAIN_TOLERANCE) return aim;
    if (error > bestError || (error === bestError && best)) continue;
    best = aim;
    bestError = error;
  }
  return best;
}
