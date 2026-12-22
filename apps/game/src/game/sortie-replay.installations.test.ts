import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import { BASE_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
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

describe('versioned installation replay', () => {
  it('reconstructs actual rocket damage to a hangar and the site metadata', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(8, 'relaxed', BASE_DESERT_FINE_GENERATOR_VERSION),
    );
    const { installations, structures, world } = runtime.generated;
    expect(installations).toHaveLength(2);
    expect(Object.isFrozen(installations?.[0]?.accessRoad)).toBe(true);
    const hangar = structures.find(({ id }) => id.startsWith('installation-airfield-hangar-'))!;
    expect(hangar).toBeDefined();
    const roof = hangar.cells
      .map(({ x, y, z }) => ({
        x: (x + 0.5) * world.voxelSize,
        y: (y + 0.5) * world.voxelSize,
        z: (z + 0.5) * world.voxelSize,
      }))
      .filter((point) => runtime.terrain.surfaceHeight(point.x, point.z) === point.y + world.voxelSize / 2);
    const target = roof[Math.floor(roof.length / 2)]!;
    let shot: WorldVector3 | undefined;
    const rules = resolveSortieRules(runtime.descriptor);
    for (let tick = 0; tick < 1_500 && !shot && runtime.snapshot.status === 'active'; tick += 1) {
      const position = runtime.snapshot.combat.flight.position;
      if (tick % 10 === 0) {
        const origin = { ...position, y: position.y + rules.combat.muzzleOffsetY };
        for (const point of roof.filter((_, index) => index % 16 === 0)) {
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
    step(runtime, {
      ...IDLE,
      flight: {
        ...IDLE.flight,
        aim: direction(runtime.snapshot.combat.flight.position, shot!),
        fireSecondary: true,
      },
      aimPoint: shot!,
    });
    const remaining = () => hangar.cells.filter(({ x, y, z }) => world.getVoxel(x, y, z) !== 0).length;
    for (let tick = 0; tick < 120 && remaining() === hangar.cells.length; tick += 1) step(runtime);
    expect(remaining()).toBeLessThan(hangar.cells.length);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00Z'));
    expect(restored.generated.installations).toEqual(installations);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    for (const { x, y, z } of hangar.cells)
      expect(restored.generated.world.getVoxel(x, y, z)).toBe(world.getVoxel(x, y, z));
  }, 120_000);
});
