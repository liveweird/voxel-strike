import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  validateContract,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  FOREST_EXTRA_FINE_GENERATOR_VERSION,
  FOREST_FINE_GENERATOR_VERSION,
  SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { findWeaponImpact } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { normalizedSignature, replaySignature } from './replay-signature.test-helper';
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

describe.each([FOREST_FINE_GENERATOR_VERSION, FOREST_EXTRA_FINE_GENERATOR_VERSION] as const)(
  'forest sortie %s',
  (generatorVersion) => {
    it('replays ordinary rocket damage to a rooted conifer and restores exact terrain and continuation', () => {
      const runtime = createSortieRuntimeFromDescriptor(
        latestSortieDescriptor(8, 'relaxed', generatorVersion),
      );
      expect(runtime.generated.mission.biome).toBe('forest');
      const { world } = runtime.generated;
      const shot = visibleTreeShot(runtime);
      const chunk = `${Math.floor(shot.hit.voxel.x / world.chunkSize)},${Math.floor(shot.hit.voxel.y / world.chunkSize)},${Math.floor(shot.hit.voxel.z / world.chunkSize)}`;
      const priorMesh = runtime.terrain.meshChunk(chunk);
      const priorCollider = runtime.terrain.meshCollisionChunk(chunk);
      expect(shot.hit.materialId).toBeGreaterThan(4);
      const origin = runtime.snapshot.combat.flight.position;
      const dx = shot.aimPoint.x - origin.x;
      const dz = shot.aimPoint.z - origin.z;
      const distance = Math.hypot(dx, dz);
      const fire: SortieCommand['input'] = {
        ...IDLE,
        flight: { ...IDLE.flight, aim: { x: dx / distance, z: dz / distance }, fireSecondary: true },
        aimPoint: shot.aimPoint,
      };

      const dirty = new Set(step(runtime, fire).dirtyChunks);
      for (let tick = 1; tick < 100; tick += 1) {
        for (const key of step(runtime, IDLE).dirtyChunks) dirty.add(key);
        if (world.getVoxel(shot.hit.voxel.x, shot.hit.voxel.y, shot.hit.voxel.z) === 0) break;
      }
      expect(runtime.removedVoxels).toBeGreaterThan(0);
      expect(world.getVoxel(shot.hit.voxel.x, shot.hit.voxel.y, shot.hit.voxel.z)).toBe(0);
      expect(dirty.has(chunk)).toBe(true);
      expect(runtime.terrain.meshChunk(chunk).positions).not.toEqual(priorMesh.positions);
      expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(priorCollider.positions);
      expect(runtime.terrain.traceTerrain(shot.origin, shot.aimPoint)?.voxel).not.toEqual(shot.hit.voxel);

      const saved = runtime.getSave('2026-12-20T20:00:00Z');
      const atSave = normalizedSignature(replaySignature(runtime));
      const restored = restoreSortie(saved);
      expect(saved.generatorVersion).toBe(generatorVersion);
      expect(saved.rulesVersion).toBe('1.11.0');
      expect(restored.generated.mission.biome).toBe('forest');
      expect(normalizedSignature(replaySignature(restored))).toEqual(atSave);
      expect(restored.getSave(saved.savedAt)).toEqual(saved);
      for (let tick = 0; tick < 45; tick += 1) {
        step(runtime, IDLE);
        step(restored, IDLE);
      }
      expect(normalizedSignature(replaySignature(restored))).toEqual(
        normalizedSignature(replaySignature(runtime)),
      );
    }, 120_000);
  },
);

it('reconstructs a fire started by a cannon hit on a generated conifer, then expires it at the same tick', () => {
  const runtime = createSortieRuntimeFromDescriptor(
    latestSortieDescriptor(8, 'relaxed', SCENERY_FIRE_FOREST_FINE_GENERATOR_VERSION),
  );
  const { aimPoint, origin, ownerId } = visibleTreeShot(runtime);
  const distance = Math.hypot(aimPoint.x - origin.x, aimPoint.z - origin.z);
  const fire: SortieCommand['input'] = {
    aimPoint,
    flight: {
      ...IDLE.flight,
      aim: { x: (aimPoint.x - origin.x) / distance, z: (aimPoint.z - origin.z) / distance },
      firePrimary: true,
    },
  };
  step(runtime, fire);
  for (let tick = 0; tick < 100 && !sceneryFires(runtime).length; tick += 1) step(runtime, IDLE);
  const active = sceneryFires(runtime).find(({ id }) => id === ownerId);
  if (!active) throw new Error(`The visible tree ${ownerId} did not ignite.`);
  expect(active.kind).toBe('vegetation');
  expect(active.expiresAtTick - active.ignitedAtTick).toBe(600);
  const saved = runtime.getSave('2026-12-26T17:00:00Z');
  expect(validateContract('SortieSave', saved)).toBe(true);
  expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
  const restored = restoreSortie(saved);
  expect(restored.snapshot).toEqual(runtime.snapshot);
  expect(restored.removedVoxels).toBe(runtime.removedVoxels);

  while (runtime.snapshot.combat.tick < active.expiresAtTick) {
    expect(step(restored, IDLE).snapshot).toEqual(step(runtime, IDLE).snapshot);
  }
  expect(sceneryFires(runtime).some(({ id }) => id === ownerId)).toBe(false);
}, 120_000);

function sceneryFires(runtime: SortieRuntime) {
  const { combat } = runtime.snapshot;
  if (combat.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION || !combat.sceneryFires) {
    throw new Error('Expected the versioned scenery fire state.');
  }
  return combat.sceneryFires;
}

/** Choose an ordinary line of sight from the staging point to a generated tree. */
function visibleTreeShot(runtime: SortieRuntime) {
  const { world } = runtime.generated;
  const spawn = runtime.snapshot.combat.flight.position;
  const origin = {
    ...spawn,
    y: spawn.y + resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY,
  };
  for (const tree of runtime.generated.structures.filter(({ id }) => id.startsWith('forest-tree-'))) {
    const members = new Set(tree.cells.map(ownershipKey));
    const target = tree.cells[Math.floor(tree.cells.length / 2)];
    if (!target) continue;
    const aimPoint = {
      x: (target.x + 0.5) * world.voxelSize,
      y: (target.y + 0.5) * world.voxelSize,
      z: (target.z + 0.5) * world.voxelSize,
    };
    const distance = Math.hypot(aimPoint.x - origin.x, aimPoint.y - origin.y, aimPoint.z - origin.z);
    if (distance < 10 || distance > 65) continue;
    const hit = runtime.terrain.traceTerrain(origin, aimPoint);
    const impact = findWeaponImpact(runtime.terrain, origin, aimPoint, runtime.snapshot.combat.threats);
    if (hit && impact?.kind === 'terrain' && members.has(ownershipKey(hit.voxel))) {
      return { origin, aimPoint, hit, ownerId: tree.id };
    }
  }
  throw new Error('No visible forest tree in rocket range of the staging area.');
}

function ownershipKey({ x, y, z }: WorldVector3): string {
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
