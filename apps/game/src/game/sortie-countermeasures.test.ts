import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  validateContract,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';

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

function countermeasuresOf(runtime: SortieRuntime) {
  const { combat } = runtime.snapshot;
  if (combat.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION || !combat.countermeasures) {
    throw new Error('Expected the versioned countermeasure state.');
  }
  return combat.countermeasures;
}

function distance(from: WorldVector3, to: WorldVector3): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

function approach(runtime: SortieRuntime, target: WorldVector3, stopAt: number, recover = false) {
  const { position } = runtime.snapshot.combat.flight;
  const remaining = distance(position, target);
  const scale = 1 / Math.max(remaining, 4);
  const move =
    remaining > stopAt
      ? { x: (target.x - position.x) * scale, z: (target.z - position.z) * scale }
      : IDLE.flight.move;
  return {
    ...IDLE,
    flight: {
      ...IDLE.flight,
      move,
      hover: recover && remaining < 15,
      interact: recover,
    },
  };
}

describe('countermeasures in Expanded Desert Fine', () => {
  it('records a live missile deflection, restores exact continuation and restocks at a ground cache', () => {
    const runtime = createLatestSortieRuntime(42, 'relaxed', COUNTERMEASURES_DESERT_FINE_GENERATOR_VERSION);
    const launch = runtime.snapshot.combat.flight.position;
    const launchers = (runtime.generated.combat.threats ?? [])
      .filter(({ hostileWeapon }) => hostileWeapon === 'manpad' || hostileWeapon === 'sam')
      .sort((left, right) => distance(launch, left.position) - distance(launch, right.position));
    const launcher = launchers[0];
    if (!launcher) throw new Error('Expected a guided launcher in the generated operation.');

    expect(countermeasuresOf(runtime).charges).toBe(3);
    for (let tick = 0; tick < 1_800 && countermeasuresOf(runtime).incoming === 0; tick += 1) {
      step(runtime, approach(runtime, launcher.position, 29));
    }
    expect(countermeasuresOf(runtime).incoming, launcher.id).toBeGreaterThan(0);
    step(runtime, { ...IDLE, deployCountermeasure: true });
    const activated = countermeasuresOf(runtime);
    expect(activated.charges).toBe(2);
    const decoy = activated.decoy;
    if (!decoy) throw new Error('Expected a deployed decoy.');
    expect(decoy.divertedProjectileIds.length).toBeGreaterThan(0);
    expect(decoy.expiresAtTick - decoy.deployedAtTick).toBe(144);
    expect(validateContract('SortieSnapshot', runtime.snapshot)).toBe(true);

    const saved = runtime.getSave('2026-12-26T20:00:00Z');
    expect(saved.commandRuns.at(-1)).toMatchObject({ count: 1, input: { deployCountermeasure: true } });
    const restored = restoreSortie(JSON.parse(JSON.stringify(saved)));
    expect(restored.snapshot).toEqual(runtime.snapshot);
    expect(restored.getSave(saved.savedAt)).toEqual(saved);

    const forward = runtime.generated.combat.supplies?.find(({ id }) => id === 'supply-forward');
    if (!forward) throw new Error('Expected the forward ground supply cache.');
    while (runtime.snapshot.combat.tick < activated.readyAtTick) {
      const move = approach(runtime, forward.position, 2, true);
      expect(step(restored, move)).toEqual(step(runtime, move));
    }
    expect(countermeasuresOf(runtime).decoy).toBeNull();

    const recoveryDeadline = runtime.snapshot.combat.tick + 1_500;
    const collected = () => runtime.snapshot.combat.supplies.find(({ id }) => id === forward.id)?.collected;
    while (!collected() && runtime.snapshot.combat.tick < recoveryDeadline) {
      step(runtime, approach(runtime, forward.position, 2, true));
    }
    expect(collected()).toBe(true);
    expect(countermeasuresOf(runtime).charges).toBe(3);
  }, 120_000);
});
