import { type SortieCommand, type SortieSave } from '@voxel-strike/contracts';
import { STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import {
  approachCheckpointStructure,
  fireCheckpointRocket,
  stepCheckpoint,
} from './checkpoint-infrastructure-pilot';
import { flyReferenceSortie } from './sortie-balance-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

const OBJECTIVE_ID = 'neutralize-missile-site';
const TARGET_IDS = ['large-missile-site-sam', 'large-missile-site-launcher'];

describe('generated Large strategic battery operation', () => {
  it('neutralizes both launchers through ordinary commands and exactly replays a partially completed battery', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(42, 'standard', STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION),
    );
    expect(runtime.descriptor.rulesVersion).toBe('1.21.0');
    expect(runtime.generated.mission.objectives.find(({ id }) => id === OBJECTIVE_ID)).toMatchObject({
      type: 'destroy',
      targetIds: TARGET_IDS,
      requiredCount: 2,
    });
    expect(runtime.generated.installations?.find(({ label }) => label === 'MISSILE SITE')).toBeDefined();
    let midOperationSave: SortieSave | undefined;
    const continuation: SortieCommand[] = [];
    const trackedRuntime: SortieRuntime = {
      descriptor: runtime.descriptor,
      generated: runtime.generated,
      terrain: runtime.terrain,
      get snapshot() {
        return runtime.snapshot;
      },
      get removedVoxels() {
        return runtime.removedVoxels;
      },
      getClearance: () => runtime.getClearance(),
      getAirfieldResponse: () => runtime.getAirfieldResponse(),
      getSave: (savedAt) => runtime.getSave(savedAt),
      step(command) {
        if (midOperationSave) continuation.push(command);
        const frame = runtime.step(command);
        if (!midOperationSave) {
          const disabled = runtime.snapshot.combat.threats.filter(
            ({ id, armor }) => TARGET_IDS.includes(id) && armor === 0,
          );
          if (disabled.length === 1) {
            expect(runtime.snapshot.objectives.find(({ id }) => id === OBJECTIVE_ID)?.status).not.toBe(
              'complete',
            );
            midOperationSave = runtime.getSave('2026-12-22T00:00:00.000Z');
          }
        }
        return frame;
      },
    };
    const { metrics } = flyReferenceSortie(trackedRuntime);
    expect(runtime.snapshot.status).toBe('succeeded');
    expect(runtime.snapshot.objectives).toHaveLength(5);
    expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
    expect(metrics.disabledTargets).toEqual(expect.arrayContaining(TARGET_IDS));
    if (!midOperationSave) throw new Error('Expected a save after disabling exactly one battery target.');
    expect(continuation.length).toBeGreaterThan(0);
    const restored = restoreSortie(midOperationSave);
    expect(
      restored.snapshot.combat.threats.filter(({ id, armor }) => TARGET_IDS.includes(id) && armor === 0),
    ).toHaveLength(1);
    for (const command of continuation) restored.step(command);
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);

  it('damages the actual battery radar through ordinary rockets and restores paired geometry', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(42, 'relaxed', STRATEGIC_BATTERY_DESERT_FINE_GENERATOR_VERSION),
    );
    const radar = runtime.generated.structures.find(({ id }) => id === 'large-missile-site-radar');
    if (!radar) throw new Error('Expected the generated strategic radar.');
    const shot = approachCheckpointStructure(runtime, radar.id);
    expect(shot.structureId).toBe(radar.id);
    const { x, y, z } = shot.voxel;
    const world = runtime.generated.world;
    const chunk = `${Math.floor(x / world.chunkSize)},${Math.floor(y / world.chunkSize)},${Math.floor(z / world.chunkSize)}`;
    const renderBefore = runtime.terrain.meshChunk(chunk);
    const collisionBefore = runtime.terrain.meshCollisionChunk(chunk);
    expect(world.getVoxel(x, y, z)).not.toBe(0);
    const initialCells = radar.cells.filter((cell) => world.getVoxel(cell.x, cell.y, cell.z) !== 0).length;
    fireCheckpointRocket(runtime, shot);
    for (
      let tick = 0;
      tick < 120 && runtime.snapshot.status === 'active' && world.getVoxel(x, y, z) !== 0;
      tick += 1
    ) {
      stepCheckpoint(runtime);
    }
    expect(world.getVoxel(x, y, z)).toBe(0);
    expect(radar.cells.filter((cell) => world.getVoxel(cell.x, cell.y, cell.z) !== 0).length).toBeLessThan(
      initialCells,
    );
    expect(runtime.terrain.meshChunk(chunk).positions).not.toEqual(renderBefore.positions);
    expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(collisionBefore.positions);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    expect(restored.terrain.meshChunk(chunk)).toEqual(runtime.terrain.meshChunk(chunk));
    expect(restored.terrain.meshCollisionChunk(chunk)).toEqual(runtime.terrain.meshCollisionChunk(chunk));
  }, 240_000);
});
