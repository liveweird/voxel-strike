import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';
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

function direction(from: WorldVector3, to: WorldVector3) {
  const x = to.x - from.x,
    z = to.z - from.z,
    distance = Math.hypot(x, z);
  return distance > 0 ? { x: x / distance, z: z / distance } : { x: 0, z: 0 };
}

function aircraft(runtime: SortieRuntime) {
  const id = runtime.generated.combat.airfieldResponse?.aircraftId;
  const actor = runtime.snapshot.combat.threats.find((threat) => threat.id === id);
  if (!actor) throw new Error('Expected the generated response aircraft.');
  return actor;
}

function restoreExactly(runtime: SortieRuntime) {
  const restored = restoreSortie(runtime.getSave('2026-12-22T00:00:00.000Z'));
  expect(restored.snapshot).toEqual(runtime.snapshot);
  expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  expect(restored.removedVoxels).toBe(runtime.removedVoxels);
  return restored;
}

function fireAtAircraft(runtime: SortieRuntime) {
  const player = runtime.snapshot.combat.flight.position;
  const target = aircraft(runtime).position;
  const distance = Math.hypot(target.x - player.x, target.z - player.z);
  return step(runtime, {
    ...IDLE,
    flight: {
      ...IDLE.flight,
      move:
        distance > 24
          ? direction(player, target)
          : distance < 12
            ? direction(target, player)
            : { x: 0, z: 0 },
      aim: direction(player, target),
      firePrimary: distance < 42,
    },
    aimPoint: target,
  });
}

function deploy() {
  return createSortieRuntimeFromDescriptor(
    latestSortieDescriptor(42, 'relaxed', AIRFIELD_RESPONSE_DESERT_FINE_GENERATOR_VERSION),
  );
}

describe('versioned generated airfield scramble', () => {
  it('uses ordinary cannon damage to trigger one warning, then restores exact takeoff and active flight', () => {
    const runtime = deploy();
    expect(runtime.descriptor.rulesVersion).toBe('1.17.0');
    expect(runtime.getAirfieldResponse()?.phase).toBe('ready');
    const parked = aircraft(runtime).position;
    const restoredReady = restoreExactly(runtime);
    for (let tick = 0; tick < 1600 && runtime.getAirfieldResponse()?.phase === 'ready'; tick += 1) {
      firingWithoutResponse(runtime);
      firingWithoutResponse(restoredReady);
    }
    expect(runtime.snapshot).toEqual(restoredReady.snapshot);
    expect(runtime.getAirfieldResponse()).toEqual(restoredReady.getAirfieldResponse());
    expect(runtime.getAirfieldResponse()?.phase).toBe('warning');
    expect(runtime.getAirfieldResponse()?.launchTicksRemaining).toBe(360);
    expect(aircraft(runtime).position).toEqual(parked);
    const restoredWarning = restoreExactly(runtime);
    for (let tick = 0; tick < 360; tick += 1) {
      const frame = step(runtime);
      const restoredFrame = step(restoredWarning);
      expect(frame.events).toEqual(restoredFrame.events);
    }
    expect(runtime.getAirfieldResponse()?.phase).toBe('takeoff');
    expect(aircraft(runtime).position).toEqual(parked);
    expect(restoredWarning.snapshot).toEqual(runtime.snapshot);
    const restoredTakeoff = restoreExactly(runtime);
    for (let tick = 0; tick < 300 && runtime.getAirfieldResponse()?.phase === 'takeoff'; tick += 1) {
      step(runtime);
      step(restoredTakeoff);
    }
    expect(runtime.getAirfieldResponse()?.phase).toBe('active');
    expect(aircraft(runtime).position.y).toBeGreaterThan(parked.y);
    expect(restoredTakeoff.snapshot).toEqual(runtime.snapshot);
    expect(restoredTakeoff.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
    const active = restoreExactly(runtime);
    for (let tick = 0; tick < 60; tick += 1) {
      step(runtime);
      step(active);
    }
    expect(active.snapshot).toEqual(runtime.snapshot);
    expect(active.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
    expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);
  }, 240_000);

  it('preemptively destroys the parked aircraft with ordinary cannon rounds and restores the permanent cancellation', () => {
    const runtime = deploy();
    expect(runtime.getAirfieldResponse()?.phase).toBe('ready');
    const parked = aircraft(runtime).position;
    for (
      let tick = 0;
      tick < 1600 && aircraft(runtime).armor > 0 && runtime.snapshot.status === 'active';
      tick += 1
    )
      fireAtAircraft(runtime);
    expect(aircraft(runtime).armor).toBe(0);
    expect(runtime.getAirfieldResponse()?.phase).toBe('destroyed');
    expect(aircraft(runtime).position).toEqual(parked);
    const restored = restoreExactly(runtime);
    for (let tick = 0; tick < 420 && runtime.snapshot.status === 'active'; tick += 1) {
      step(runtime);
      step(restored);
    }
    expect(runtime.getAirfieldResponse()?.phase).toBe('destroyed');
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getAirfieldResponse()).toEqual(runtime.getAirfieldResponse());
  }, 180_000);
});

function firingWithoutResponse(runtime: SortieRuntime) {
  const frame = fireAtAircraft(runtime);
  const id = aircraft(runtime).id;
  expect(frame.events.some((event) => 'shooterId' in event && event.shooterId === id)).toBe(false);
}
