import {
  assertContract,
  type FlightInput,
  type MissionDefinition,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { createCombatSession } from '../src/combat/session.js';
import type { CombatDefinition, CombatEnvironment, DestructionCommit } from '../src/combat/types.js';
import { createSortieSession } from '../src/mission/session.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

class FlatEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 32, minZ: 0, maxZ: 32 };

  surfaceHeight(): number {
    return 0;
  }

  traceTerrain(): Readonly<VoxelHit> | undefined {
    return undefined;
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(explosion.center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return undefined;
  }
}

describe('allied target defense', () => {
  it('keeps waiting actors hidden and completes only after surviving the exact expiry tick', () => {
    const environment = new FlatEnvironment();
    const combat = createCombatSession(definition(100, 2, 0.1), environment);
    const sortie = createSortieSession(mission(), combat, environment);

    expect(format3(sortie.getSnapshot().combat).defense).toMatchObject({
      phase: 'ready',
      targetHealth: 100,
      ticksRemaining: 2,
      wavesArrived: 0,
      totalWaves: 1,
    });
    expect(sortie.getSnapshot().combat.threats).toEqual([]);
    assertContract('SortieSnapshot', sortie.getSnapshot());

    const activated = sortie.step(command(1));
    expect(format3(activated.snapshot.combat).defense).toMatchObject({
      phase: 'active',
      ticksRemaining: 2,
      nextWaveTicks: null,
      wavesArrived: 1,
    });
    expect(activated.snapshot.objectives[0]).toMatchObject({ status: 'pending', completedCount: 0 });
    expect(activated.snapshot.combat.threats).toHaveLength(1);

    const beforeExpiry = sortie.step(command(2));
    expect(format3(beforeExpiry.snapshot.combat).defense).toMatchObject({
      phase: 'active',
      ticksRemaining: 1,
    });
    expect(beforeExpiry.snapshot.objectives[0]?.status).toBe('pending');

    const expired = sortie.step(command(3));
    expect(format3(expired.snapshot.combat).defense).toMatchObject({
      phase: 'held',
      targetHealth: 100,
      ticksRemaining: 0,
    });
    expect(expired.snapshot.objectives[0]).toMatchObject({ status: 'complete', completedCount: 1 });
    expect(expired.events).toContainEqual(expect.objectContaining({ type: 'objective-completed' }));
    assertContract('SortieSnapshot', expired.snapshot);
    const combatSnapshot = format3(expired.snapshot.combat);
    expect(() =>
      assertContract('CombatSnapshot', {
        ...combatSnapshot,
        defense: { ...combatSnapshot.defense, targetHealth: 0 },
      }),
    ).toThrow(/zero exactly on loss/);
  });

  it('fails when the target is destroyed by a breach on the expiry tick', () => {
    const environment = new FlatEnvironment();
    const combat = createCombatSession(definition(25, 2, 0.21, 1), environment);
    const sortie = createSortieSession(mission(), combat, environment);

    sortie.step(command(1));
    const beforeExpiry = sortie.step(command(2));
    expect(format3(beforeExpiry.snapshot.combat).defense).toMatchObject({
      phase: 'active',
      targetHealth: 25,
      ticksRemaining: 1,
    });

    const expiry = sortie.step(command(3));
    expect(format3(expiry.snapshot.combat).defense).toMatchObject({
      phase: 'lost',
      targetHealth: 0,
      ticksRemaining: 0,
    });
    expect(expiry.snapshot.status).toBe('failed');
    expect(expiry.snapshot.objectives[0]?.status).toBe('pending');
    expect(expiry.events).toContainEqual(
      expect.objectContaining({ type: 'objective-failed', reason: 'target-lost' }),
    );
    assertContract('SortieSnapshot', expiry.snapshot);
  });

  it('enforces bounded, distinct waves and pursuers', () => {
    const environment = new FlatEnvironment();
    const base = definition(100, 10, 0.1);
    expect(() =>
      createCombatSession(
        {
          ...base,
          defense: {
            ...base.defense!,
            waves: [{ offsetTicks: 0, threatIds: ['pursuer-one', 'pursuer-two', 'pursuer-three'] }],
          },
        },
        environment,
      ),
    ).toThrow(/one through 2 pursuers/);
    expect(() =>
      createCombatSession(
        {
          ...base,
          defense: {
            ...base.defense!,
            waves: [
              { offsetTicks: 0, threatIds: ['pursuer-one'] },
              { offsetTicks: 1, threatIds: ['pursuer-one'] },
            ],
          },
        },
        environment,
      ),
    ).toThrow(/assigned more than once/);
  });

  it('counts the allied target as an actor and keeps its identity and position authoritative', () => {
    const environment = new FlatEnvironment();
    const base = definition(100, 10, 0.1);
    expect(() =>
      createCombatSession({ ...base, defense: { ...base.defense!, targetId: 'player-one' } }, environment),
    ).toThrow(/Duplicate combat identity player-one/);

    const fillers = Array.from({ length: 1_023 }, (_, index) => ({
      id: `budget-actor-${index}`,
      position: { x: 20, y: 0.5, z: 20 },
      radius: 0.5,
      armor: 1,
      attackProfile: 'passive' as const,
    }));
    expect(() =>
      createCombatSession({ ...base, threats: [...base.threats!, ...fillers] }, environment),
    ).toThrow(/at most 1024 actors/);

    const combat = createCombatSession(base, environment);
    const mismatched = mission();
    const objective = mismatched.objectives[0]!;
    if (objective.type !== 'defend') throw new Error('Expected defend objective.');
    const duplicate = mission();
    duplicate.objectives.push({ ...objective, id: 'defend-duplicate' });
    expect(() => createSortieSession(duplicate, combat, environment)).toThrow(/exactly one defend objective/);
    mismatched.objectives[0] = { ...objective, targetPosition: { x: 11, y: 0, z: 10 } };
    expect(() => createSortieSession(mismatched, combat, environment)).toThrow(
      /does not match the combat defense target/,
    );
  });
});

function definition(
  targetHealth: number,
  durationTicks: number,
  speedPerTick: number,
  offsetTicks = 0,
): CombatDefinition {
  return {
    playerId: 'player-one',
    flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
    resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
    threats: [
      {
        id: 'pursuer-one',
        position: { x: 12.4, y: 0.5, z: 10 },
        radius: 0.5,
        armor: 20,
        attackProfile: 'passive',
        patrol: {
          kind: 'scout-loop',
          waypoints: [
            { x: 12.4, z: 10 },
            { x: 10, z: 10 },
          ],
          speedPerTick,
        },
      },
    ],
    defense: {
      targetId: 'allied-relay-cedar',
      position: { x: 10, y: 0, z: 10 },
      targetHealth,
      durationTicks,
      activationRadius: 4,
      waves: [{ offsetTicks, threatIds: ['pursuer-one'] }],
    },
  };
}

function mission(): MissionDefinition {
  return {
    formatVersion: '1.0.0',
    id: 'defense-sortie',
    source: { type: 'authored', contentId: 'defense-sortie', contentVersion: '1.0.0' },
    seed: 1,
    biome: 'desert',
    worldSize: { x: 32, y: 32, z: 32 },
    spawnPosition: { x: 10, y: 10, z: 10 },
    extractionPosition: { x: 10, y: 0, z: 10 },
    objectives: [
      {
        id: 'hold-allied-relay',
        type: 'defend',
        label: 'Protect Allied Relay Cedar',
        targetId: 'allied-relay-cedar',
        targetPosition: { x: 10, y: 0, z: 10 },
      },
    ],
  };
}

function command(tick: number): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: IDLE, aimPoint: null },
  };
}

function format3(snapshot: ReturnType<ReturnType<typeof createSortieSession>['getSnapshot']>['combat']) {
  if (snapshot.formatVersion !== '3.0.0') throw new Error('Expected format 3 combat snapshot.');
  return snapshot;
}

function emptyCommit(center: Readonly<WorldVector3>): DestructionCommit {
  return {
    center: { ...center },
    revision: 0,
    dirtyChunks: [],
    removedVoxels: [],
    fragments: [],
    pendingStructureIds: [],
  };
}
