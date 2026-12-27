import { CONTRACT_FORMAT_VERSION, assertContract, type SortieEvent } from '@voxel-strike/contracts';
import { RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';
import { resolveSortieRules } from './sortie-rules.js';

function observations(runtime: SortieRuntime) {
  return runtime.snapshot.objectives.filter(({ type }) => type === 'scan');
}

describe('seeded reconnaissance assignments', () => {
  it.each([
    { seed: 0, assignment: 'photo', capturedBeforeSave: 0, total: 1, difficulty: 'standard' },
    { seed: 32, assignment: 'area', capturedBeforeSave: 1, total: 3, difficulty: 'veteran' },
  ] as const)(
    'restores $assignment acquisition and completes the sortie on $difficulty',
    ({ seed, capturedBeforeSave, total, difficulty }) => {
      const runtime = createLatestSortieRuntime(
        seed,
        difficulty,
        RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION,
      );
      expect(observations(runtime)).toHaveLength(total);
      expect(runtime.snapshot.extractionTicks).toBe(0);

      while (
        runtime.snapshot.status === 'active' &&
        runtime.snapshot.combat.tick < 10_000 &&
        !(
          observations(runtime).filter(({ status }) => status === 'complete').length === capturedBeforeSave &&
          observations(runtime).some(({ scanState }) => scanState === 'scanning')
        )
      ) {
        flyReferenceSortie(runtime, { maximumTicks: runtime.snapshot.combat.tick + 5 });
      }

      const progress = observations(runtime).find(({ scanState }) => scanState === 'scanning');
      expect(progress).toBeDefined();
      expect(progress?.interactionTicks).toBeGreaterThan(0);
      expect(progress?.interactionTicks).toBeLessThan(progress!.requiredInteractionTicks);
      expect(runtime.snapshot.extractionTicks).toBe(0);
      assertContract('SortieSnapshot', runtime.snapshot);

      const savedAt = '2026-12-27T15:00:00Z';
      const restored = restoreSortie(JSON.parse(JSON.stringify(runtime.getSave(savedAt))));
      expect(restored.snapshot).toEqual(runtime.snapshot);
      const originalFlight = flyReferenceSortie(runtime);
      const replayedFlight = flyReferenceSortie(restored);

      expect(replayedFlight.metrics).toEqual(originalFlight.metrics);
      expect(restored.getSave(savedAt)).toEqual(runtime.getSave(savedAt));
      expect(restored.snapshot).toEqual(runtime.snapshot);
      expect(restored.snapshot.status, JSON.stringify(replayedFlight.metrics)).toBe('succeeded');
      expect(observations(restored).every(({ scanState }) => scanState === 'captured')).toBe(true);
      assertContract('SortieSnapshot', restored.snapshot);
    },
    120_000,
  );

  it('fails and restores the sortie after weapons destroy the uncaptured photo subject', () => {
    const runtime = createLatestSortieRuntime(0, 'relaxed', RECON_OBJECTIVES_DESERT_FINE_GENERATOR_VERSION);
    const objective = runtime.generated.mission.objectives.find((candidate) => candidate.type === 'scan');
    const subject = runtime.generated.structures.find(({ id }) => id === objective?.subjectStructureId);
    if (!objective || !subject) throw new Error('Expected a required photo subject.');
    const { world } = runtime.generated;
    const combat = resolveSortieRules(runtime.descriptor).combat;
    const cellKey = ({ x, y, z }: { x: number; y: number; z: number }) => `${x},${y},${z}`;
    const owned = new Set(subject.cells.map(cellKey));
    const cells = [...subject.cells].sort((a, b) => a.y - b.y);
    const failures: SortieEvent[] = [];
    let snapshot = runtime.snapshot;
    while (snapshot.status === 'active' && snapshot.combat.tick < 2_000) {
      const { flight } = snapshot.combat;
      const { position } = flight;
      const dx = objective.targetPosition.x - position.x;
      const dz = objective.targetPosition.z - position.z;
      const distance = Math.hypot(dx, dz);
      const directionScale = distance > 0 ? 1 / distance : 0;
      const direction = { x: dx * directionScale, z: dz * directionScale };
      const muzzle = { ...position, y: position.y + combat.muzzleOffsetY };
      let aimPoint = null;
      if (distance < 34) {
        for (const cell of cells) {
          if (!world.isSolidMaterial(world.getVoxel(cell.x, cell.y, cell.z))) continue;
          const point = {
            x: (cell.x + 0.5) * world.voxelSize,
            y: (cell.y + 0.5) * world.voxelSize,
            z: (cell.z + 0.5) * world.voxelSize,
          };
          const hit = runtime.terrain.traceTerrain(muzzle, point);
          if (hit && owned.has(cellKey(hit.voxel))) {
            aimPoint = point;
            break;
          }
        }
      }
      const frame = runtime.step({
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'sortie-input',
        tick: snapshot.combat.tick + 1,
        playerId: flight.playerId,
        input: {
          aimPoint,
          flight: {
            move: distance > 22 || aimPoint === null ? direction : { x: 0, z: 0 },
            aim: direction,
            hover: false,
            firePrimary: aimPoint !== null,
            fireSecondary: aimPoint !== null && distance > 12,
            interact: false,
          },
        },
      });
      snapshot = frame.snapshot;
      failures.push(...frame.events.filter(({ type }) => type === 'objective-failed'));
    }

    expect(failures).toEqual([
      expect.objectContaining({
        type: 'objective-failed',
        objectiveId: objective.id,
        reason: 'subject-lost',
      }),
    ]);
    expect(snapshot).toMatchObject({ status: 'failed', combat: { status: 'active' }, extractionTicks: 0 });
    expect(observations(runtime)).toEqual([expect.objectContaining({ scanState: 'lost' })]);
    expect(cells.every(({ x, y, z }) => !world.isSolidMaterial(world.getVoxel(x, y, z)))).toBe(true);
    assertContract('SortieSnapshot', snapshot);
    const restored = restoreSortie(runtime.getSave('2026-12-27T15:00:00Z'));
    expect(restored.snapshot).toEqual(snapshot);
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
  }, 120_000);
});
