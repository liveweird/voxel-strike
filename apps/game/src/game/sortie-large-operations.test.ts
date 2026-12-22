import { CONTRACT_FORMAT_VERSION, type SortieCommand, type WorldVector3 } from '@voxel-strike/contracts';
import { LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { approachCargoCache, engageCargoCarrier } from './cargo-recovery-pilot';
import { createSortieRuntimeFromDescriptor, restoreSortie, type SortieRuntime } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';

function separation(from: WorldVector3, to: WorldVector3): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function direction(from: WorldVector3, to: WorldVector3) {
  const distance = separation(from, to);
  return distance > 0 ? { x: (to.x - from.x) / distance, z: (to.z - from.z) / distance } : { x: 0, z: 0 };
}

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

function step(runtime: SortieRuntime, input: SortieCommand['input'] = IDLE): void {
  runtime.step({
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    tick: runtime.snapshot.combat.tick + 1,
    playerId: runtime.snapshot.combat.flight.playerId,
    input,
  });
}

function engage(runtime: SortieRuntime, targetId: string): void {
  const target = runtime.snapshot.combat.threats.find(({ id }) => id === targetId);
  if (!target) throw new Error(`Missing generated actor ${targetId}.`);
  const player = runtime.snapshot.combat.flight.position;
  const distance = separation(player, target.position);
  const input: SortieCommand['input'] = {
    flight: {
      move:
        distance > 24
          ? direction(player, target.position)
          : distance < 12
            ? direction(target.position, player)
            : { x: 0, z: 0 },
      aim: direction(player, target.position),
      hover: false,
      firePrimary: distance < 42,
      fireSecondary: false,
      interact: false,
    },
    aimPoint: target.position,
  };
  step(runtime, input);
}

function deploy(seed: number) {
  return createSortieRuntimeFromDescriptor(
    latestSortieDescriptor(seed, 'relaxed', LARGE_OPERATIONS_DESERT_FINE_GENERATOR_VERSION),
  );
}

describe('generated Large operations through ordinary commands', () => {
  it.each([0, 5, 8, 11, 42, 43, 67, 0xffff_ffff])(
    'preserves every initial roadside actor on the authoritative support tick for seed %i',
    (seed) => {
      const runtime = deploy(seed);
      const before = runtime.snapshot.combat.threats.filter(({ id }) => id.startsWith('large-checkpoint-'));
      expect([0, 2, 4]).toContain(before.length);
      step(runtime);
      const after = runtime.snapshot.combat.threats.filter(({ id }) => id.startsWith('large-checkpoint-'));
      const supportState = ({ id, armor, position }: (typeof before)[number]) => ({ id, armor, position });
      expect(after.map(supportState)).toEqual(before.map(supportState));
      for (const actor of after) {
        expect(actor.id.includes('-north-') ? actor.position.z < 256 : actor.position.z >= 256).toBe(true);
      }
    },
    120_000,
  );

  it('engages an optional roadside garrison and restores its exact combat state', () => {
    const runtime = deploy(42);
    expect(runtime.descriptor.rulesVersion).toBe('1.18.0');
    expect(runtime.generated.mission.worldSize).toEqual({ x: 512, y: 32, z: 512 });
    const requiredIds = new Set(
      runtime.generated.mission.objectives.flatMap((objective) =>
        objective.type === 'destroy' ? objective.targetIds : [],
      ),
    );
    const targets = runtime.snapshot.combat.threats
      .filter(({ id }) => id.startsWith('large-checkpoint-') && !requiredIds.has(id))
      .sort(
        (left, right) =>
          separation(runtime.snapshot.combat.flight.position, left.position) -
          separation(runtime.snapshot.combat.flight.position, right.position),
      );
    const target = targets[0];
    if (!target) throw new Error('Expected an optional roadside checkpoint.');
    const remaining = () => runtime.snapshot.combat.threats.find(({ id }) => id === target.id)!.armor;
    for (let tick = 0; tick < 2400 && runtime.snapshot.status === 'active' && remaining() > 0; tick += 1) {
      engage(runtime, target.id);
    }
    expect(remaining()).toBe(0);
    expect(runtime.snapshot.status).toBe('active');
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
    expect(restored.removedVoxels).toBe(runtime.removedVoxels);
    for (let tick = 0; tick < 60 && runtime.snapshot.status === 'active'; tick += 1) {
      step(runtime);
      step(restored);
    }
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);

  it('launches the authored aircraft in a real Large airfield and restores lifted state', () => {
    const runtime = deploy(42);
    expect(runtime.getAirfieldResponse()?.phase).toBe('ready');
    const aircraftId = runtime.generated.combat.airfieldResponse!.aircraftId;
    for (let tick = 0; tick < 2400 && runtime.getAirfieldResponse()?.phase === 'ready'; tick += 1) {
      engage(runtime, aircraftId);
    }
    expect(runtime.getAirfieldResponse()?.phase).toBe('warning');
    expect(runtime.getAirfieldResponse()?.launchTicksRemaining).toBe(360);
    for (let tick = 0; tick < 720 && runtime.getAirfieldResponse()?.phase !== 'active'; tick += 1) {
      step(runtime);
    }
    expect(runtime.getAirfieldResponse()?.phase).toBe('active');
    expect(runtime.getAirfieldResponse()?.lifted).toBe(true);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);

  it('recovers the authored convoy cargo on a dry Large road and restores collection', () => {
    const runtime = deploy(5);
    const definition = runtime.generated.combat.cargoDrops?.[0];
    if (!definition) throw new Error('Expected a generated Large cargo carrier.');
    engageCargoCarrier(runtime, 2400);
    expect(runtime.snapshot.combat.threats.find(({ id }) => id === definition.carrierId)?.armor).toBe(0);
    const cargo = () => runtime.snapshot.combat.supplies.find(({ id }) => id === definition.supplyId);
    expect(cargo()).toBeDefined();
    expect(cargo()?.collected).toBe(false);
    approachCargoCache(runtime, 900);
    expect(cargo()?.collected).toBe(true);
    const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 240_000);
});
