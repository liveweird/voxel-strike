import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  validateContract,
  type AmmoDropSnapshot,
  type FlightInput,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { flyReferenceSortie } from './sortie-balance-pilot.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';

const SAVE_TIME = '2026-12-26T12:00:00Z';
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: true,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

function dropOf(runtime: SortieRuntime): AmmoDropSnapshot {
  const { combat } = runtime.snapshot;
  if (combat.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION || !combat.ammoDrop) {
    throw new Error('Expected the versioned ammo drop.');
  }
  return combat.ammoDrop;
}

function step(runtime: SortieRuntime, input: FlightInput = IDLE, aimPoint: WorldVector3 | null = null) {
  return runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.generated.combat.playerId,
    input: { flight: input, aimPoint },
  });
}

function approach(from: WorldVector3, to: WorldVector3): FlightInput {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  const scale = 1 / Math.max(distance, 4);
  return { ...IDLE, move: { x: dx * scale, z: dz * scale }, hover: distance < 15, interact: true };
}

function advanceToPhase(runtime: SortieRuntime, phase: AmmoDropSnapshot['phase']): void {
  const lastTick = runtime.snapshot.combat.tick + 3_000;
  while (dropOf(runtime).phase !== phase && runtime.snapshot.combat.tick < lastTick) step(runtime);
  expect(dropOf(runtime).phase).toBe(phase);
}

function recover(runtime: SortieRuntime, copies: readonly SortieRuntime[]): void {
  const drop = dropOf(runtime);
  const lastTick = runtime.snapshot.combat.tick + 1_200;
  while (
    dropOf(runtime).deliveriesCollected === drop.deliveriesCollected &&
    runtime.snapshot.combat.tick < lastTick
  ) {
    const input = approach(runtime.snapshot.combat.flight.position, drop.position);
    const expected = step(runtime, input);
    for (const copy of copies) expect(step(copy, input)).toEqual(expected);
  }
  expect(dropOf(runtime).deliveriesCollected).toBe(drop.deliveriesCollected + 1);
}

describe('generated parachute ammunition recovery', () => {
  it('resumes a descent and a second delivery exactly, then completes the Standard operation', () => {
    const runtime = createLatestSortieRuntime(42, 'standard', '1.65.0');
    const initialAmmo = runtime.snapshot.combat.resources;
    expect(dropOf(runtime).deliveriesTotal).toBe(3);
    advanceToPhase(runtime, 'descending');
    for (let tick = 0; tick < 30; tick += 1) step(runtime);
    const duringDescent = restoreSortie(runtime.getSave(SAVE_TIME));
    expect(duringDescent.snapshot).toEqual(runtime.snapshot);
    while (dropOf(runtime).phase === 'descending') {
      expect(step(duringDescent)).toEqual(step(runtime));
    }
    expect(dropOf(runtime).phase).toBe('ready');
    recover(runtime, [duringDescent]);
    expect(runtime.snapshot.combat.resources.cannonAmmo).toBeGreaterThan(initialAmmo.cannonAmmo);
    expect(runtime.snapshot.combat.resources.rockets).toBeGreaterThan(initialAmmo.rockets);

    const duringCooldown = restoreSortie(runtime.getSave(SAVE_TIME));
    const { x, y, z } = runtime.snapshot.combat.flight.position;
    const aimPoint = { x: x + 24, y: y + 40, z };
    const firing = { ...IDLE, firePrimary: true, fireSecondary: true };
    for (let tick = 0; tick < 1_200; tick += 1) {
      expect(step(duringCooldown, firing, aimPoint)).toEqual(step(runtime, firing, aimPoint));
    }
    const spent = runtime.snapshot.combat.resources;
    expect(spent.cannonAmmo).toBe(0);
    expect(spent.rockets).toBe(0);
    advanceToPhase(runtime, 'ready');
    advanceToPhase(duringCooldown, 'ready');
    expect(duringCooldown.snapshot).toEqual(runtime.snapshot);
    recover(runtime, [duringCooldown]);
    expect(runtime.snapshot.combat.resources.cannonAmmo).toBe(100);
    expect(runtime.snapshot.combat.resources.rockets).toBe(3);
    expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);

    const { metrics } = flyReferenceSortie(runtime);
    expect(runtime.snapshot.status, JSON.stringify(metrics)).toBe('succeeded');
    expect(runtime.snapshot.objectives.every(({ status }) => status === 'complete')).toBe(true);
  }, 120_000);
});
