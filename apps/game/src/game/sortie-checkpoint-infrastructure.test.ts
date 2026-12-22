import { CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import {
  approachCheckpointStructure,
  fireCheckpointRocket,
  stepCheckpoint,
} from './checkpoint-infrastructure-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

describe('generated Large checkpoint structures through ordinary commands', () => {
  it('damages a real guard hut and restores the owned voxel, render and collision results', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(42, 'relaxed', CHECKPOINT_INFRASTRUCTURE_DESERT_FINE_GENERATOR_VERSION),
    );
    expect(runtime.descriptor.rulesVersion).toBe('1.19.0');
    const { world, structures } = runtime.generated;
    const hut = structures.find(({ id }) => id.startsWith('large-checkpoint-') && id.endsWith('-guard-hut'));
    if (!hut) throw new Error('Expected the authored roadside guard hut.');
    const shot = approachCheckpointStructure(runtime, hut.id);
    expect(shot.structureId).toBe(hut.id);
    const { x, y, z } = shot.voxel;
    expect(world.getVoxel(x, y, z)).not.toBe(0);
    const chunk = `${Math.floor(x / world.chunkSize)},${Math.floor(y / world.chunkSize)},${Math.floor(z / world.chunkSize)}`;
    const initialMesh = runtime.terrain.meshChunk(chunk);
    const initialCollision = runtime.terrain.meshCollisionChunk(chunk);
    const initialOwned = hut.cells.filter((cell) => world.getVoxel(cell.x, cell.y, cell.z) !== 0).length;
    const before = runtime.removedVoxels;
    fireCheckpointRocket(runtime, shot);
    for (let tick = 0; tick < 120 && world.getVoxel(x, y, z) !== 0; tick += 1) stepCheckpoint(runtime);
    expect(world.getVoxel(x, y, z)).toBe(0);
    expect(runtime.removedVoxels).toBeGreaterThan(before);
    expect(hut.cells.filter((cell) => world.getVoxel(cell.x, cell.y, cell.z) !== 0).length).toBeLessThan(
      initialOwned,
    );
    expect(runtime.terrain.meshChunk(chunk).positions).not.toEqual(initialMesh.positions);
    expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(initialCollision.positions);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.terrain.meshChunk(chunk)).toEqual(runtime.terrain.meshChunk(chunk));
    expect(restored.terrain.meshCollisionChunk(chunk)).toEqual(runtime.terrain.meshCollisionChunk(chunk));
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
    for (let tick = 0; tick < 30 && runtime.snapshot.status === 'active'; tick += 1) {
      stepCheckpoint(runtime);
      stepCheckpoint(restored);
    }
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);
});
