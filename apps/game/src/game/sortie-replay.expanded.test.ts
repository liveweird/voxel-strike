import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import {
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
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

describe.each([
  EXPANDED_DESERT_FINE_GENERATOR_VERSION,
  EXPANDED_FOREST_EXTRA_FINE_GENERATOR_VERSION,
] as const)('expanded sortie %s', (generatorVersion) => {
  it('flies to the perimeter, damages an owned fence and replays its changed geometry', () => {
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(8, 'relaxed', generatorVersion));
    const { world, structures, landmarks } = runtime.generated;
    expect(runtime.generated.mission.worldSize).toEqual({ x: 256, y: 32, z: 256 });
    expect(world.occupiedHeightUpperBound).toBeGreaterThan(0);
    expect(world.occupiedHeightUpperBound).toBeLessThanOrEqual(32);
    const warehouse = landmarks.find(({ id }) => id === 'warehouse-hammer')!.position;
    const start = runtime.snapshot.combat.flight.position;
    const fences = structures.filter(({ id }) => id.startsWith('perimeter-fence-'));
    expect(fences.length).toBeGreaterThan(0);
    let shot = visibleFenceShot(runtime);
    for (let tick = 0; tick < 1_200 && !shot && runtime.snapshot.status === 'active'; tick += 1) {
      step(runtime, {
        ...IDLE,
        flight: { ...IDLE.flight, move: direction(runtime.snapshot.combat.flight.position, warehouse) },
      });
      if (tick % 10 === 0) shot = visibleFenceShot(runtime);
    }
    if (!shot) throw new Error('Flight did not reach a visible warehouse perimeter panel.');
    const atShot = runtime.snapshot.combat.flight.position;
    expect(Math.hypot(atShot.x - start.x, atShot.z - start.z)).toBeGreaterThan(20);
    const { voxel } = shot.hit;
    const chunk = `${Math.floor(voxel.x / world.chunkSize)},${Math.floor(voxel.y / world.chunkSize)},${Math.floor(voxel.z / world.chunkSize)}`;
    const priorMesh = runtime.terrain.meshChunk(chunk);
    const priorCollider = runtime.terrain.meshCollisionChunk(chunk);
    const removedBefore = runtime.removedVoxels;
    const dirty = new Set(
      step(runtime, {
        ...IDLE,
        flight: { ...IDLE.flight, aim: direction(atShot, shot.aimPoint), fireSecondary: true },
        aimPoint: shot.aimPoint,
      }).dirtyChunks,
    );
    for (let tick = 0; tick < 120 && world.getVoxel(voxel.x, voxel.y, voxel.z) !== 0; tick += 1) {
      for (const key of step(runtime, IDLE).dirtyChunks) dirty.add(key);
    }
    expect(world.getVoxel(voxel.x, voxel.y, voxel.z)).toBe(0);
    expect(runtime.removedVoxels).toBeGreaterThan(removedBefore);
    expect(dirty.has(chunk)).toBe(true);
    expect(runtime.terrain.meshChunk(chunk).positions).not.toEqual(priorMesh.positions);
    expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(priorCollider.positions);

    const save = runtime.getSave('2026-12-20T20:00:00Z');
    const restored = restoreSortie(save);
    expect(restored.getSave(save.savedAt)).toEqual(save);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.generated.world.getStats()).toEqual(world.getStats());
    expect(restored.generated.world.occupiedHeightUpperBound).toBe(world.occupiedHeightUpperBound);
    expect(restored.terrain.meshChunk(chunk)).toEqual(runtime.terrain.meshChunk(chunk));
    expect(restored.terrain.meshCollisionChunk(chunk)).toEqual(runtime.terrain.meshCollisionChunk(chunk));
    for (let tick = 0; tick < 30; tick += 1) {
      step(runtime, IDLE);
      step(restored, IDLE);
    }
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
  }, 120_000);
});

function visibleFenceShot(runtime: SortieRuntime) {
  const { world, structures } = runtime.generated;
  const position = runtime.snapshot.combat.flight.position;
  const origin = { ...position, y: position.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY };
  for (const fence of structures.filter(({ id }) => id.startsWith('perimeter-fence-'))) {
    const members = new Set(fence.cells.map(key));
    const target = fence.cells[Math.floor(fence.cells.length / 2)];
    if (!target) continue;
    const aimPoint = {
      x: (target.x + 0.5) * world.voxelSize,
      y: (target.y + 0.5) * world.voxelSize,
      z: (target.z + 0.5) * world.voxelSize,
    };
    const distance = Math.hypot(aimPoint.x - origin.x, aimPoint.y - origin.y, aimPoint.z - origin.z);
    if (distance < 12 || distance > 45) continue;
    const hit = runtime.terrain.traceTerrain(origin, aimPoint);
    const impact = findWeaponImpact(runtime.terrain, origin, aimPoint, runtime.snapshot.combat.threats);
    if (hit && impact?.kind === 'terrain' && members.has(key(hit.voxel))) return { aimPoint, hit };
  }
  return undefined;
}

function direction(from: WorldVector3, to: WorldVector3) {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const length = Math.hypot(x, z);
  return length === 0 ? { x: 0, z: 0 } : { x: x / length, z: z / length };
}

function key({ x, y, z }: WorldVector3): string {
  return `${x},${y},${z}`;
}

function step(runtime: SortieRuntime, input: SortieCommand['input']) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}
