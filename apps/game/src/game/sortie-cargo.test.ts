import { CONTRACT_FORMAT_VERSION, validateContract, type SortieCommand } from '@voxel-strike/contracts';
import { CARGO_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';
import { engageCargoCarrier, approachCargoCache, destroyCargoSupport } from './cargo-recovery-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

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

const CARGO_ID = 'supply-convoy-cargo';
const CARRIER_ID = 'road-convoy-leader';
const cargo = (runtime: SortieRuntime) => runtime.snapshot.combat.supplies.find(({ id }) => id === CARGO_ID);
const carrier = (runtime: SortieRuntime) =>
  runtime.snapshot.combat.threats.find(({ id }) => id === CARRIER_ID)!;

function restoreExactly(runtime: SortieRuntime) {
  const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
  expect(restored.snapshot).toEqual(runtime.snapshot);
  expect(restored.removedVoxels).toBe(runtime.removedVoxels);
  return restored;
}

describe('versioned generated convoy cargo recovery', () => {
  it('recovers a dry-road cargo cache with normal cannon and hover inputs and restores each lifecycle state', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(0, 'relaxed', CARGO_DESERT_FINE_GENERATOR_VERSION),
    );
    expect(runtime.descriptor.rulesVersion).toBe('1.16.0');
    expect(runtime.generated.combat.cargoDrops).toHaveLength(1);
    expect(cargo(runtime)).toBeUndefined();
    engageCargoCarrier(runtime, 30);
    expect(carrier(runtime).armor).toBeGreaterThan(0);
    const pending = restoreExactly(runtime);
    engageCargoCarrier(runtime, 600);
    engageCargoCarrier(pending, 600);
    expect(carrier(runtime).armor).toBe(0);
    expect(cargo(runtime)).toBeDefined();
    expect(cargo(runtime)?.collected).toBe(false);
    expect(pending.snapshot).toEqual(runtime.snapshot);
    const available = restoreExactly(runtime);
    expect(validateContract('SortieSnapshot', available.snapshot)).toBe(true);
    for (let tick = 0; tick < 600 && cargo(runtime)!.interactionTicks < 10; tick += 1)
      approachCargoCache(runtime, 1);
    expect(cargo(runtime)?.interactionTicks).toBeGreaterThanOrEqual(10);
    expect(cargo(runtime)?.collected).toBe(false);
    const interacting = restoreExactly(runtime);
    const before = runtime.snapshot.combat.resources;
    approachCargoCache(runtime, 100);
    approachCargoCache(interacting, 100);
    expect(cargo(runtime)?.collected).toBe(true);
    expect(interacting.snapshot).toEqual(runtime.snapshot);
    expect(runtime.snapshot.combat.resources.cannonAmmo).toBeGreaterThanOrEqual(before.cannonAmmo);
    expect(runtime.snapshot.combat.resources.fuelTicks).toBeGreaterThan(before.fuelTicks);
    const collected = restoreExactly(runtime);
    for (let tick = 0; tick < 60; tick += 1) step(collected);
    expect(collected.snapshot.combat.supplies.filter(({ id }) => id === CARGO_ID)).toHaveLength(1);
    expect(cargo(collected)?.collected).toBe(true);
  }, 240_000);

  it('loses an uncollected cache when an ordinary rocket destroys its support and restores that loss', () => {
    const runtime = createSortieRuntimeFromDescriptor(
      latestSortieDescriptor(0, 'relaxed', CARGO_DESERT_FINE_GENERATOR_VERSION),
    );
    engageCargoCarrier(runtime, 600);
    expect(carrier(runtime).armor).toBe(0);
    const before = runtime.removedVoxels;
    destroyCargoSupport(runtime);
    expect(runtime.removedVoxels).toBeGreaterThan(before);
    expect(cargo(runtime)).toBeUndefined();
    const restored = restoreExactly(runtime);
    for (let tick = 0; tick < 60; tick += 1) {
      step(runtime);
      step(restored);
    }
    expect(runtime.snapshot).toEqual(restored.snapshot);
    expect(cargo(restored)).toBeUndefined();
  }, 120_000);
});
