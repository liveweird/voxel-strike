import { CONTRACT_FORMAT_VERSION, type SortieCommand } from '@voxel-strike/contracts';
import { ARCTIC_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { findWeaponImpact } from '@voxel-strike/simulation';
import { expect, it } from 'vitest';

import { replaySignature } from './replay-signature.test-helper';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { LATEST_SORTIE_RULES_VERSION, currentSortieDescriptor, resolveSortieRules } from './sortie-rules';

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

it('restores rocket damage to snow and recreates the edited terrain collider', () => {
  const descriptor = currentSortieDescriptor(42, 'standard', ARCTIC_FINE_GENERATOR_VERSION);
  const runtime = createSortieRuntimeFromDescriptor(descriptor);
  const { aimPoint, voxel } = findSnowInRange(runtime);
  const { world } = runtime.generated;
  const chunk = [voxel.x, voxel.y, voxel.z]
    .map((coordinate) => Math.floor(coordinate / world.chunkSize))
    .join(',');
  const initialCollider = runtime.terrain.meshCollisionChunk(chunk);
  const position = runtime.snapshot.combat.flight.position;
  const dx = aimPoint.x - position.x;
  const dz = aimPoint.z - position.z;
  const distance = Math.hypot(dx, dz);

  const fire = step(runtime, {
    aimPoint,
    flight: {
      ...IDLE.flight,
      aim: { x: dx / distance, z: dz / distance },
      fireSecondary: true,
    },
  });
  const dirtyChunks = new Set(fire.dirtyChunks);
  for (let tick = 0; tick < 90 && world.getVoxel(voxel.x, voxel.y, voxel.z) !== 0; tick += 1) {
    for (const key of step(runtime, IDLE).dirtyChunks) dirtyChunks.add(key);
  }

  expect(world.getVoxel(voxel.x, voxel.y, voxel.z)).toBe(0);
  expect(dirtyChunks.has(chunk)).toBe(true);
  expect(runtime.terrain.meshCollisionChunk(chunk).positions).not.toEqual(initialCollider.positions);

  const saved = runtime.getSave('2026-12-30T00:00:00Z');
  expect(saved).toMatchObject({ generatorVersion: '1.73.0', rulesVersion: LATEST_SORTIE_RULES_VERSION });
  const restored = restoreSortie(saved);
  expect(restored.generated.mission.biome).toBe('arctic');
  expect(replaySignature(restored)).toEqual(replaySignature(runtime));
  expect(restored.terrain.meshCollisionChunk(chunk)).toEqual(runtime.terrain.meshCollisionChunk(chunk));
});

function findSnowInRange(runtime: SortieRuntime) {
  const { world, materials } = runtime.generated;
  const { threats } = runtime.snapshot.combat;
  const snow = materials.find(({ key }) => key === 'packed-snow');
  if (!snow) throw new Error('Expected the tundra snow material.');
  const origin = { ...runtime.snapshot.combat.flight.position };
  origin.y += resolveSortieRules(runtime.descriptor).combat.muzzleOffsetY;

  for (const dx of [-16, -12, -8, 8, 12, 16]) {
    for (const dz of [-16, -12, -8, 8, 12, 16]) {
      const x = origin.x + dx;
      const z = origin.z + dz;
      const surface = runtime.terrain.surfaceHeight(x, z);
      if (surface === undefined) continue;
      const aimPoint = { x, y: surface - world.voxelSize / 2, z };
      const impact = findWeaponImpact(runtime.terrain, origin, aimPoint, threats);
      const hit = runtime.terrain.traceTerrain(origin, aimPoint);
      if (impact?.kind === 'terrain' && hit?.materialId === snow.id) {
        return { aimPoint, voxel: hit.voxel };
      }
    }
  }
  throw new Error('No visible snow in rocket range of the staging area.');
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
