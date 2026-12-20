import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { GROUND_FINE_GENERATOR_VERSION } from '@voxel-strike/generation';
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

describe('ground encounter replay compatibility', () => {
  it('restores profile windup, an active round, moved patrol and post-destruction continuation', () => {
    const original = createLatestSortieRuntime(0, 'relaxed', GROUND_FINE_GENERATOR_VERSION);
    const targetDefinition = original.generated.combat.threats
      ?.filter(({ attackProfile, patrol, aerial }) => attackProfile !== undefined && !patrol && !aerial)
      .sort(
        (first, second) =>
          horizontalDistance(first.position, original.snapshot.combat.flight.position) -
          horizontalDistance(second.position, original.snapshot.combat.flight.position),
      )[0];
    if (!targetDefinition) throw new Error('Ground replay corpus lacks a profiled fixed threat.');
    const patrolInitial = original.snapshot.combat.threats.find(({ id }) => id === 'patrol-scout')?.position;
    if (!patrolInitial) throw new Error('Ground replay corpus lacks its mobile patrol.');

    advanceUntil(
      original,
      2_000,
      () => {
        const target = threat(original, targetDefinition.id);
        return target.windupTicksRemaining > 0;
      },
      () => approachInput(original, targetDefinition.position),
    );
    const windupSave = original.getSave('2026-12-20T01:00:00Z');
    const windupSaveCopy = structuredClone(windupSave);
    const fromWindup = restoreSortie(windupSave);
    expectCheckpointRestored(original, fromWindup);
    expect(threat(fromWindup, targetDefinition.id).windupTicksRemaining).toBeGreaterThan(0);

    advancePairUntil(
      original,
      fromWindup,
      500,
      () =>
        original.snapshot.combat.projectiles.some(
          ({ kind, ownerId }) => kind === 'enemy-round' && ownerId === targetDefinition.id,
        ),
      () => approachInput(original, targetDefinition.position),
    );
    const roundSave = original.getSave('2026-12-20T01:05:00Z');
    const fromRound = restoreSortie(roundSave);
    expectCheckpointRestored(original, fromRound);
    expect(
      fromRound.snapshot.combat.projectiles.some(
        ({ kind, ownerId }) => kind === 'enemy-round' && ownerId === targetDefinition.id,
      ),
    ).toBe(true);

    advancePairUntil(
      original,
      fromRound,
      400,
      () => threat(original, targetDefinition.id).armor === 0,
      () => attackInput(targetDefinition.position),
    );
    expect(threat(original, targetDefinition.id).armor).toBe(0);
    expect(
      original.snapshot.combat.projectiles.some(
        ({ kind, ownerId }) => kind === 'enemy-round' && ownerId === targetDefinition.id,
      ),
    ).toBe(true);
    expect(threat(original, 'patrol-scout').position).not.toEqual(patrolInitial);
    const destroyedSave = original.getSave('2026-12-20T01:10:00Z');
    const fromDestroyed = restoreSortie(destroyedSave);
    expectCheckpointRestored(original, fromDestroyed);

    for (let offset = 0; offset < 30; offset += 1) {
      stepPair(original, fromDestroyed, { flight: IDLE, aimPoint: null });
    }
    expect(replaySignature(fromDestroyed)).toEqual(replaySignature(original));
    expect(fromDestroyed.generated.equipment).toEqual(original.generated.equipment);
    expect(windupSave).toEqual(windupSaveCopy);
    expect(restoreSortie(windupSave).descriptor).toEqual({
      saveFormatVersion: '2.0.0',
      seed: 0,
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.10.0',
      rulesVersion: '1.6.0',
      difficulty: 'relaxed',
    });
  }, 120_000);

  it('retains the published aerial save identity without introducing equipment metadata', () => {
    const original = createLatestSortieRuntime(8, 'standard', '1.8.0');
    for (let tick = 0; tick < 30; tick += 1) step(original, { flight: IDLE, aimPoint: null });
    const save = original.getSave('2026-12-20T01:15:00Z');
    const restored = restoreSortie(save);
    expect(restored.descriptor).toEqual({
      saveFormatVersion: '2.0.0',
      seed: 8,
      generatorId: 'desert-sortie-generator',
      generatorVersion: '1.8.0',
      rulesVersion: '1.5.0',
      difficulty: 'standard',
    });
    expect(restored.generated.equipment).toBeUndefined();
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
): void {
  for (let offset = 0; offset < maximumTicks && !done(); offset += 1) {
    stepPair(first, second, input());
  }
  expect(done()).toBe(true);
}

function stepPair(first: SortieRuntime, second: SortieRuntime, input: SortieCommand['input']): void {
  const firstFrame = step(first, input);
  const secondFrame = step(second, input);
  expect(secondFrame).toEqual(firstFrame);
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
  const position = runtime.snapshot.combat.flight.position;
  const movement = direction(position, target);
  return {
    flight: { ...IDLE, move: movement, aim: movement },
    aimPoint: target,
  };
}

function attackInput(target: Readonly<WorldVector3>): SortieCommand['input'] {
  return {
    flight: { ...IDLE, firePrimary: true, fireSecondary: true },
    aimPoint: target,
  };
}

function threat(runtime: SortieRuntime, id: string) {
  const result = runtime.snapshot.combat.threats.find((candidate) => candidate.id === id);
  if (!result) throw new Error(`Missing replay threat ${id}.`);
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

function horizontalDistance(
  first: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
  second: Readonly<Pick<WorldVector3, 'x' | 'z'>>,
): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}
