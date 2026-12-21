import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import { WATER_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { findWeaponImpact } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor, resolveSortieRules } from './sortie-rules';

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

function step(runtime: SortieRuntime, input: SortieCommand['input'] = IDLE) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function direction(from: WorldVector3, to: WorldVector3) {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const length = Math.hypot(x, z);
  return length > 0 ? { x: x / length, z: z / length } : { x: 0, z: 0 };
}

describe('versioned water sortie replay', () => {
  it('reveals water after ordinary-command bridge damage and reconstructs it from the saved seed', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(8, 'relaxed', WATER_DESERT_FINE_GENERATOR_VERSION),
    );
    const { waterBodies, structures, world } = runtime.generated;
    expect(waterBodies).toHaveLength(2);
    expect(Object.isFrozen(waterBodies)).toBe(true);
    const waterHeight = runtime.terrain.waterSurfaceHeight!;
    const isInWater = ({ x, z }: WorldVector3) =>
      waterBodies!.some((body) =>
        body.spans.some((span) => z >= span.z && z < span.z + 1 && x >= span.minX && x < span.maxX),
      );
    const bridge = structures.find(({ id }) => id.startsWith('water-bridge-'))!;
    expect(bridge).toBeDefined();
    const topCells = bridge.cells
      .map((cell) => ({
        x: (cell.x + 0.5) * world.voxelSize,
        y: (cell.y + 0.5) * world.voxelSize,
        z: (cell.z + 0.5) * world.voxelSize,
      }))
      .filter(
        (point) =>
          isInWater(point) &&
          waterHeight(point.x, point.z) === undefined &&
          runtime.terrain.surfaceHeight(point.x, point.z) === point.y + world.voxelSize / 2,
      );
    expect(topCells.length).toBeGreaterThan(0);
    const target = topCells[Math.floor(topCells.length / 2)]!;
    let shot: WorldVector3 | undefined;
    for (let tick = 0; tick < 1_200 && !shot && runtime.snapshot.status === 'active'; tick += 1) {
      const position = runtime.snapshot.combat.flight.position;
      if (tick % 10 === 0) {
        const origin = {
          ...position,
          y: position.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY,
        };
        for (const point of topCells.filter((_, index) => index % 8 === 0)) {
          const distance = Math.hypot(point.x - origin.x, point.y - origin.y, point.z - origin.z);
          if (distance < 10 || distance > 42) continue;
          const hit = findWeaponImpact(runtime.terrain, origin, point, runtime.snapshot.combat.threats);
          if (
            hit?.kind === 'terrain' &&
            Math.hypot(hit.point.x - point.x, hit.point.y - point.y, hit.point.z - point.z) < 1
          ) {
            shot = point;
            break;
          }
        }
      }
      if (!shot) step(runtime, { ...IDLE, flight: { ...IDLE.flight, move: direction(position, target) } });
    }
    expect(shot).toBeDefined();
    const initial = runtime.removedVoxels;
    step(runtime, {
      ...IDLE,
      flight: {
        ...IDLE.flight,
        aim: direction(runtime.snapshot.combat.flight.position, shot!),
        fireSecondary: true,
      },
      aimPoint: shot!,
    });
    for (
      let tick = 0;
      tick < 120 && !topCells.some((point) => waterHeight(point.x, point.z) !== undefined);
      tick += 1
    )
      step(runtime);
    const revealed = topCells.find((point) => waterHeight(point.x, point.z) !== undefined);
    expect(revealed).toBeDefined();
    expect(runtime.removedVoxels).toBeGreaterThan(initial);
    const save = runtime.getSave('2026-12-21T20:00:00Z');
    const restored = restoreSortie(save);
    expect(restored.generated.waterBodies).toEqual(waterBodies);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.terrain.waterSurfaceHeight?.(revealed!.x, revealed!.z)).toBe(
      waterHeight(revealed!.x, revealed!.z),
    );
    for (let tick = 0; tick < 30; tick += 1) {
      step(runtime);
      step(restored);
    }
    expect(restored.snapshot).toEqual(runtime.snapshot);
  }, 120_000);
});
