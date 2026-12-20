import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { STRATEGIC_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { replaySignature } from './replay-signature.test-helper.js';
import { createLatestSortieRuntime, restoreSortie, type SortieRuntime } from './sortie-replay.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

describe('strategic encounter replay compatibility', () => {
  it('restores an active defense round and passive-launcher destruction exactly', () => {
    const original = createLatestSortieRuntime(67, 'relaxed', STRATEGIC_FINE_GENERATOR_VERSION);
    const defense = original.generated.combat.threats?.find(
      ({ attackProfile }) => attackProfile === 'strategic-defense',
    );
    const launcher = original.generated.combat.threats?.find(
      ({ attackProfile }) => attackProfile === 'passive',
    );
    if (!defense || !launcher) throw new Error('Strategic replay corpus lacks its authored pair.');

    advanceUntil(
      original,
      2_000,
      () =>
        original.snapshot.combat.projectiles.some(
          ({ kind, ownerId }) => kind === 'enemy-round' && ownerId === defense.id,
        ),
      () => approachInput(original, defense.position),
    );
    const activeRoundSave = original.getSave('2026-12-20T03:00:00Z');
    const activeRoundSaveCopy = structuredClone(activeRoundSave);
    const fromRound = restoreSortie(activeRoundSave);
    expectCheckpointRestored(original, fromRound);
    expect(
      fromRound.snapshot.combat.projectiles.some(
        ({ kind, ownerId }) => kind === 'enemy-round' && ownerId === defense.id,
      ),
    ).toBe(true);

    advancePairUntil(
      original,
      fromRound,
      500,
      () => threat(original, defense.id).armor === 0,
      () => attackInput(defense.position),
    );
    expect(threat(original, defense.id).armor).toBe(0);

    let passiveShots = 0;
    advancePairUntil(
      original,
      fromRound,
      2_000,
      () => threat(original, launcher.id).armor === 0,
      () => attackInput(launcher.position, original),
      (frame) => {
        passiveShots += frame.events.filter(
          (event) => event.type === 'weapon-fired' && event.shooterId === launcher.id,
        ).length;
      },
    );
    expect(passiveShots).toBe(0);
    expect(threat(original, launcher.id).armor).toBe(0);
    const destroyDefinition = original.generated.mission.objectives.find(({ type }) => type === 'destroy');
    const destroy = original.snapshot.objectives.find(({ id }) => id === destroyDefinition?.id);
    expect(destroy?.status).toBe('complete');

    const destroyedSave = original.getSave('2026-12-20T03:10:00Z');
    const fromDestroyed = restoreSortie(destroyedSave);
    expectCheckpointRestored(original, fromDestroyed);
    for (let offset = 0; offset < 30; offset += 1) {
      stepPair(original, fromDestroyed, { flight: IDLE, aimPoint: null });
    }
    expect(replaySignature(fromDestroyed)).toEqual(replaySignature(original));
    expect(activeRoundSave).toEqual(activeRoundSaveCopy);
  }, 120_000);

  it('preserves the published v0.23 ground encounter save identity and equipment', () => {
    const original = createLatestSortieRuntime(0, 'standard', '1.10.0');
    for (let offset = 0; offset < 30; offset += 1) {
      step(original, { flight: IDLE, aimPoint: null });
    }
    const save = original.getSave('2026-12-20T03:15:00Z');
    const restored = restoreSortie(save);
    expect(restored.descriptor).toEqual({
      saveFormatVersion: '2.0.0',
      seed: 0,
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.10.0',
      rulesVersion: '1.6.0',
      difficulty: 'standard',
    });
    expect(restored.generated.equipment).toEqual(original.generated.equipment);
    expect(restored.getSave(save.savedAt)).toEqual(save);
    expect(replaySignature(restored)).toEqual(replaySignature(original));
  }, 60_000);
});

function expectCheckpointRestored(original: SortieRuntime, restored: SortieRuntime): void {
  expect(restored.descriptor).toEqual(original.descriptor);
  expect(restored.generated.equipment).toEqual(original.generated.equipment);
  expect(replaySignature(restored)).toEqual(replaySignature(original));
}

function advanceUntil(
  runtime: SortieRuntime,
  maximumTicks: number,
  done: () => boolean,
  input: () => SortieCommand['input'],
): void {
  for (let offset = 0; offset < maximumTicks && !done(); offset += 1) step(runtime, input());
  expect(done()).toBe(true);
}

function advancePairUntil(
  first: SortieRuntime,
  second: SortieRuntime,
  maximumTicks: number,
  done: () => boolean,
  input: () => SortieCommand['input'],
  observe?: (frame: ReturnType<SortieRuntime['step']>) => void,
): void {
  for (let offset = 0; offset < maximumTicks && !done(); offset += 1) {
    const frame = stepPair(first, second, input());
    observe?.(frame);
  }
  expect(done()).toBe(true);
}

function stepPair(
  first: SortieRuntime,
  second: SortieRuntime,
  input: SortieCommand['input'],
): ReturnType<SortieRuntime['step']> {
  const firstFrame = step(first, input);
  const secondFrame = step(second, input);
  expect(secondFrame).toEqual(firstFrame);
  return firstFrame;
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

function approachInput(runtime: SortieRuntime, target: Readonly<WorldVector3>): SortieCommand['input'] {
  const movement = direction(runtime.snapshot.combat.flight.position, target);
  return {
    flight: { ...IDLE, move: movement, aim: movement },
    aimPoint: target,
  };
}

function attackInput(target: Readonly<WorldVector3>, runtime?: SortieRuntime): SortieCommand['input'] {
  const movement = runtime ? direction(runtime.snapshot.combat.flight.position, target) : { x: 0, z: 0 };
  return {
    flight: {
      ...IDLE,
      move: movement,
      aim: movement,
      firePrimary: true,
      fireSecondary: true,
    },
    aimPoint: target,
  };
}

function threat(runtime: SortieRuntime, id: string) {
  const result = runtime.snapshot.combat.threats.find((candidate) => candidate.id === id);
  if (!result) throw new Error(`Missing strategic replay threat ${id}.`);
  return result;
}

function direction(
  from: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  to: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
): { x: number; z: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  return distance > 0 ? { x: dx / distance, z: dz / distance } : { x: 0, z: 0 };
}
