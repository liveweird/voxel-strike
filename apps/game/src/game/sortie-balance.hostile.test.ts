import {
  validateContract,
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type WorldVector3,
} from '@voxel-strike/contracts';
import {
  HOSTILE_EXTRA_FINE_GENERATOR_VERSION,
  HOSTILE_FINE_GENERATOR_VERSION,
} from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';

const CASES = [
  [0, 'relaxed', HOSTILE_FINE_GENERATOR_VERSION],
  [1, 'standard', HOSTILE_FINE_GENERATOR_VERSION],
  [2, 'veteran', HOSTILE_FINE_GENERATOR_VERSION],
  [5, 'veteran', HOSTILE_FINE_GENERATOR_VERSION],
  [42, 'standard', HOSTILE_FINE_GENERATOR_VERSION],
  [43, 'standard', HOSTILE_FINE_GENERATOR_VERSION],
  [67, 'standard', HOSTILE_FINE_GENERATOR_VERSION],
  [23, 'veteran', HOSTILE_FINE_GENERATOR_VERSION],
  [42, 'relaxed', HOSTILE_EXTRA_FINE_GENERATOR_VERSION],
  [10, 'relaxed', HOSTILE_EXTRA_FINE_GENERATOR_VERSION],
  [16, 'veteran', HOSTILE_EXTRA_FINE_GENERATOR_VERSION],
] as const;

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

describe('typed hostile weapon sortie balance and replay', () => {
  it.each(CASES)(
    'completes seed %i on %s using generator %s',
    (seed, difficulty, generator) => {
      const created = createLatestSortieRuntime(seed, difficulty, generator);
      const { runtime, metrics } = flyReferenceSortie(created);
      expect(runtime.descriptor.rulesVersion).toBe('1.9.0');
      expect(runtime.snapshot.formatVersion).toBe('2.0.0');
      expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
      expect(runtime.snapshot.combat.threats.every(({ armor }) => armor === 0)).toBe(true);
      expect(metrics.armorRemaining).toBeGreaterThan(0);
      expect(metrics.fuelRemaining).toBeGreaterThan(0);
      expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
    },
    180_000,
  );

  it.each([
    [67, 'sam'],
    [42, 'mortar'],
  ] as const)(
    'restores a deployed %s in-flight %s exactly',
    (seed, weapon) => {
      const original = createLatestSortieRuntime(seed, 'relaxed', HOSTILE_FINE_GENERATOR_VERSION);
      const target = original.generated.combat.threats?.find(({ hostileWeapon }) => hostileWeapon === weapon);
      if (!target) throw new Error(`Missing ${weapon} threat.`);
      for (let tick = 0; tick < 1_200; tick += 1) {
        if (original.snapshot.combat.projectiles.some(({ kind }) => kind === weapon)) break;
        expect(original.snapshot.status).toBe('active');
        step(original, approach(original, target.position));
      }
      expect(original.snapshot.combat.projectiles.some(({ kind }) => kind === weapon)).toBe(true);
      expect(validateContract('SortieSnapshot', original.snapshot)).toBe(true);
      const restored = restoreSortie(original.getSave('2026-12-20T12:00:00Z'));
      expect(restored.snapshot).toEqual(original.snapshot);
      for (let tick = 0; tick < 120 && original.snapshot.status === 'active'; tick += 1) {
        const first = step(original, IDLE);
        const second = step(restored, IDLE);
        expect(second.events).toEqual(first.events);
        expect(second.snapshot).toEqual(first.snapshot);
        for (const event of first.events) expect(validateContract('SortieEvent', event)).toBe(true);
      }
    },
    120_000,
  );
});

function approach(runtime: SortieRuntime, target: Readonly<WorldVector3>): FlightInput {
  const position = runtime.snapshot.combat.flight.position;
  const dx = target.x - position.x;
  const dz = target.z - position.z;
  const distance = Math.hypot(dx, dz);
  return { ...IDLE, move: distance > 25 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 } };
}

function step(runtime: SortieRuntime, flight: FlightInput) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    playerId: runtime.snapshot.combat.flight.playerId,
    tick: runtime.snapshot.combat.tick + 1,
    input: { flight, aimPoint: null },
  });
}
