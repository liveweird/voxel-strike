import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type ExplosiveSnapshot,
  type FlightInput,
  type SortieCommand,
  type SortieInput,
} from '@voxel-strike/contracts';
import { EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { igniteNearestExplosive } from './explosive-chain-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function command(runtime: SortieRuntime, input: SortieInput): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.generated.combat.playerId,
    input,
  };
}

function explosives(runtime: SortieRuntime): readonly ExplosiveSnapshot[] {
  const combat = runtime.snapshot.combat;
  expect(combat.formatVersion).toBe(EXPLOSIVE_COMBAT_FORMAT_VERSION);
  if (!('explosives' in combat)) throw new Error('Expected an explosive combat snapshot.');
  return combat.explosives;
}

function worldHash(runtime: SortieRuntime): number {
  const { world } = runtime.generated;
  let hash = 0x811c9dc5;
  for (let z = 0; z < world.dimensions.z; z += 1)
    for (let y = 0; y < world.dimensions.y; y += 1)
      for (let x = 0; x < world.dimensions.x; x += 1) {
        hash ^= world.getVoxel(x, y, z);
        hash = Math.imul(hash, 0x01000193);
      }
  return hash >>> 0;
}

describe('explosive infrastructure replay', () => {
  it('saves while a generated prop burns, then restores the exact eventual chain reaction', () => {
    const original = createLatestSortieRuntime(42, 'relaxed', EXPLOSIVE_DESERT_FINE_GENERATOR_VERSION);
    const ignition = igniteNearestExplosive(original);
    const target = original.generated.combat.explosives?.find(({ id }) => id === ignition.ignitedId);
    const partner = original.generated.combat.explosives?.find(({ id }) => id === ignition.partnerId);
    expect(partner).toBeDefined();
    expect(
      Math.hypot(partner!.position.x - target!.position.x, partner!.position.z - target!.position.z),
    ).toBeLessThanOrEqual(6.5);

    expect(explosives(original).some(({ status }) => status === 'burning')).toBe(true);
    const burningWorldHash = worldHash(original);
    const restored = restoreSortie(original.getSave('2026-12-22T00:00:00Z'));
    expect(restored.snapshot).toEqual(original.snapshot);
    expect(worldHash(restored)).toBe(burningWorldHash);

    let pairedPropsDetonated = false;
    for (let tick = 0; tick < 180 && original.snapshot.status === 'active'; tick += 1) {
      const input = { flight: IDLE, aimPoint: null } as const;
      const originalFrame = original.step(command(original, input));
      const restoredFrame = restored.step(command(restored, input));
      expect(restoredFrame).toEqual(originalFrame);
      const states = explosives(original);
      pairedPropsDetonated = [target!.id, partner!.id].every(
        (id) => states.find((explosive) => explosive.id === id)?.status === 'detonated',
      );
      if (pairedPropsDetonated) break;
    }

    expect(pairedPropsDetonated).toBe(true);
    expect(restored.snapshot).toEqual(original.snapshot);
    expect(worldHash(restored)).toBe(worldHash(original));
  }, 120_000);
});
