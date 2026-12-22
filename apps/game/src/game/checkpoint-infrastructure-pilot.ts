import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import { findWeaponImpact } from '@voxel-strike/simulation';
import type { SortieRuntime } from './sortie-replay.js';
import { resolveSortieRules } from './sortie-rules.js';

const IDLE: SortieCommand['input'] = {
  flight: {
    move: { x: 0, z: 0 },
    aim: { x: 0, z: 0 },
    hover: false,
    firePrimary: false,
    fireSecondary: false,
    interact: false,
  },
  aimPoint: null,
};

export interface CheckpointStructureShot {
  readonly structureId: string;
  readonly aimPoint: WorldVector3;
  readonly voxel: { readonly x: number; readonly y: number; readonly z: number };
}

/** Finds a reachable owned roadside structure cell using only ordinary movement and weapon queries. */
export function approachCheckpointStructure(
  runtime: SortieRuntime,
  targetStructureId?: string,
): CheckpointStructureShot {
  const { world, structures } = runtime.generated;
  const spawn = runtime.snapshot.combat.flight.position;
  const candidates = structures
    .filter(
      ({ id }) =>
        id.startsWith('large-checkpoint-') && (targetStructureId === undefined || id === targetStructureId),
    )
    .map(({ id, cells }) => {
      const points = cells.map(({ x, y, z }) => ({
        x: (x + 0.5) * world.voxelSize,
        y: (y + 0.5) * world.voxelSize,
        z: (z + 0.5) * world.voxelSize,
      }));
      const center = points.reduce(
        (sum, point) => ({
          x: sum.x + point.x / points.length,
          y: sum.y + point.y / points.length,
          z: sum.z + point.z / points.length,
        }),
        { x: 0, y: 0, z: 0 },
      );
      return { id, cells, points, center };
    })
    .sort((left, right) => distance(spawn, left.center) - distance(spawn, right.center));
  const target = candidates[0];
  if (!target) throw new Error('Expected generated roadside checkpoint infrastructure.');
  const owned = new Set(target.cells.map(({ x, y, z }) => `${x},${y},${z}`));
  const muzzleOffset = resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY;
  for (let tick = 0; tick < 2400 && runtime.snapshot.status === 'active'; tick += 1) {
    const position = runtime.snapshot.combat.flight.position;
    if (tick % 10 === 0) {
      const origin = { ...position, y: position.y + muzzleOffset };
      for (const point of target.points) {
        const range = Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z);
        if (range < 12 || range > 42) continue;
        const trace = runtime.terrain.traceTerrain(origin, point);
        const impact = findWeaponImpact(runtime.terrain, origin, point, runtime.snapshot.combat.threats);
        if (
          trace &&
          impact?.kind === 'terrain' &&
          owned.has(`${trace.voxel.x},${trace.voxel.y},${trace.voxel.z}`)
        ) {
          return { structureId: target.id, aimPoint: point, voxel: trace.voxel };
        }
      }
    }
    const separation = distance(position, target.center);
    stepCheckpoint(runtime, {
      ...IDLE,
      flight: {
        ...IDLE.flight,
        move: separation < 12 ? direction(target.center, position) : direction(position, target.center),
      },
    });
  }
  throw new Error('No visible roadside checkpoint structure reached using ordinary flight.');
}

export function fireCheckpointRocket(runtime: SortieRuntime, shot: CheckpointStructureShot) {
  const position = runtime.snapshot.combat.flight.position;
  return stepCheckpoint(runtime, {
    ...IDLE,
    flight: { ...IDLE.flight, aim: direction(position, shot.aimPoint), fireSecondary: true },
    aimPoint: shot.aimPoint,
  });
}

export function stepCheckpoint(runtime: SortieRuntime, input: SortieCommand['input'] = IDLE) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function distance(left: WorldVector3, right: WorldVector3) {
  return Math.hypot(left.x - right.x, left.z - right.z);
}

function direction(from: WorldVector3, to: WorldVector3) {
  const length = distance(from, to);
  return length > 0 ? { x: (to.x - from.x) / length, z: (to.z - from.z) / length } : { x: 0, z: 0 };
}
