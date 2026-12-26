import {
  validateContract,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  AmmoDropDefinition,
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
} from '../src/combat/types.js';

const DROP_ID = 'sortie-ammo-drop';
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: true,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

class AmmoDropEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 80, minZ: 0, maxZ: 80 };
  readonly terrainCellSize = 1 as const;
  blockedSite: 0 | 1 | null = null;
  readonly continuations: DestructionCommit[] = [];

  surfaceHeight(x: number): number | undefined {
    if (this.blockedSite === 0 && x < 20) return undefined;
    if (this.blockedSite === 1 && x >= 20) return undefined;
    return 0;
  }

  traceTerrain(): Readonly<VoxelHit> | undefined {
    return undefined;
  }

  destroyTerrain({ center }: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return this.continuations.shift();
  }

  queueSupportEdit(x: number, z: number): void {
    this.continuations.push({
      ...emptyCommit({ x, y: 0, z }),
      removedVoxels: [{ coordinate: { x: Math.floor(x), y: 0, z: Math.floor(z) }, materialId: 1 }],
    });
  }
}

describe('renewable ammunition drop', () => {
  it('replays deterministically and completes two deliveries once while interact remains held', () => {
    const first = createCombatSession(definition(), new AmmoDropEnvironment(), tuning());
    const second = createCombatSession(definition(), new AmmoDropEnvironment(), tuning());
    const frames = [];
    for (let tick = 1; tick <= 7; tick += 1) {
      const input = { ...IDLE, interact: true };
      const left = first.step(command(tick, input));
      const right = second.step(command(tick, input));
      expect(left).toEqual(right);
      expect(validateContract('CombatSnapshot', left.snapshot)).toBe(true);
      frames.push(left);
    }

    expect(frames[0]!.snapshot).toMatchObject({
      ammoDrop: { phase: 'descending', position: { x: 10, y: 0, z: 10 } },
      supplies: [],
    });
    expect(frames[1]!.snapshot).toMatchObject({
      ammoDrop: { phase: 'ready', deliveriesCollected: 0 },
      supplies: [expect.objectContaining({ id: DROP_ID, interactionTicks: 0 })],
    });
    expect(frames[2]!.snapshot).toMatchObject({
      ammoDrop: { phase: 'waiting', deliveriesCollected: 1 },
      resources: { cannonAmmo: 25, rockets: 4 },
      supplies: [],
    });
    expect(frames[5]!.snapshot).toMatchObject({
      ammoDrop: {
        phase: 'exhausted',
        deliveriesCollected: 2,
        deliveriesTotal: 2,
        phaseEndsAtTick: null,
      },
      resources: { cannonAmmo: 40, rockets: 6 },
      supplies: [],
    });
    expect(
      frames.flatMap(({ events }) => events).filter(({ type }) => type === 'supply-collected'),
    ).toHaveLength(2);
    expect(frames[6]!.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(0);
  });

  it('idles at full ammunition, then collects after capacity becomes available', () => {
    const full = definition({ cannonAmmo: 40, rockets: 6 });
    const session = createCombatSession(full, new AmmoDropEnvironment(), tuning());
    session.step(command(1));
    session.step(command(2));
    const idle = session.step(command(3, { ...IDLE, interact: true }));
    expect(idle.snapshot).toMatchObject({
      ammoDrop: { phase: 'ready', deliveriesCollected: 0 },
      supplies: [expect.objectContaining({ id: DROP_ID, interactionTicks: 0, collected: false })],
    });
    expect(idle.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(0);
    const replenished = session.step(command(4, { ...IDLE, interact: true, firePrimary: true }));
    expect(replenished.snapshot).toMatchObject({
      ammoDrop: { phase: 'waiting', deliveriesCollected: 1 },
      resources: { cannonAmmo: 40, rockets: 6 },
      supplies: [],
    });
  });

  it('does not consume a cannon-only delivery for irrelevant rocket capacity', () => {
    const authored = definition({ cannonAmmo: 40, rockets: 1 });
    const session = createCombatSession(
      {
        ...authored,
        ammoDrop: { ...dropDefinition(), resources: { cannonAmmo: 15, rockets: 0 } },
      },
      new AmmoDropEnvironment(),
      tuning(),
    );
    session.step(command(1));
    session.step(command(2));
    expect(session.step(command(3, { ...IDLE, interact: true })).snapshot).toMatchObject({
      ammoDrop: { phase: 'ready', deliveriesCollected: 0 },
      supplies: [expect.objectContaining({ id: DROP_ID, interactionTicks: 0 })],
    });
  });

  it('uses the alternate landing site and restarts descent if it becomes blocked before touchdown', () => {
    const environment = new AmmoDropEnvironment();
    environment.blockedSite = 0;
    const session = createCombatSession(definition(), environment, tuning({ descentTicks: 2 }));

    expect(session.step(command(1)).snapshot).toMatchObject({
      ammoDrop: { phase: 'descending', position: { x: 30, y: 0, z: 10 }, phaseEndsAtTick: 3 },
    });
    environment.blockedSite = 1;
    expect(session.step(command(2)).snapshot).toMatchObject({
      ammoDrop: { phase: 'descending', position: { x: 30, y: 0, z: 10 }, phaseEndsAtTick: 3 },
      supplies: [],
    });
    const redirected = session.step(command(3));
    expect(redirected.snapshot).toMatchObject({
      ammoDrop: {
        phase: 'descending',
        position: { x: 10, y: 0, z: 10 },
        phaseStartedAtTick: 3,
        phaseEndsAtTick: 5,
      },
      supplies: [],
    });
    expect(session.step(command(4)).snapshot).toMatchObject({
      ammoDrop: { phase: 'descending' },
      supplies: [],
    });
    expect(session.step(command(5)).snapshot).toMatchObject({
      ammoDrop: { phase: 'ready', position: { x: 10, y: 0, z: 10 } },
      supplies: [expect.objectContaining({ id: DROP_ID })],
    });
  });

  it('reattempts the same delivery after an authoritative support edit makes a ready site unsafe', () => {
    const environment = new AmmoDropEnvironment();
    const session = createCombatSession(definition(), environment, tuning());
    session.step(command(1));
    expect(session.step(command(2)).snapshot).toMatchObject({ ammoDrop: { phase: 'ready' } });

    environment.blockedSite = 0;
    environment.queueSupportEdit(10, 10);
    expect(session.step(command(3)).snapshot).toMatchObject({
      ammoDrop: {
        phase: 'descending',
        position: { x: 30, y: 0, z: 10 },
        deliveriesCollected: 0,
      },
      supplies: [],
    });
  });

  it('delays while both sites are blocked and rejects invalid definitions and tuning', () => {
    const environment = new AmmoDropEnvironment();
    environment.surfaceHeight = () => undefined;
    const delayed = createCombatSession(definition(), environment, tuning());
    expect(delayed.step(command(1)).snapshot).toMatchObject({
      ammoDrop: { phase: 'delayed', phaseStartedAtTick: 1, phaseEndsAtTick: 2 },
      supplies: [],
    });
    expect(delayed.step(command(2)).snapshot).toMatchObject({
      ammoDrop: { phase: 'delayed', phaseStartedAtTick: 2, phaseEndsAtTick: 3 },
      supplies: [],
    });

    expect(() =>
      createCombatSession({ ...definition(), ammoDrop: undefined }, environment, tuning()),
    ).not.toThrow();
    expect(() =>
      createCombatSession(definition(), environment, { ...tuning(), ammoDrop: undefined }),
    ).toThrow(/require ammo drop tuning/);
    expect(() =>
      createCombatSession(
        { ...definition(), ammoDrop: { ...dropDefinition(), interactionTicks: 0 } },
        environment,
        tuning(),
      ),
    ).toThrow(/interaction ticks/);
    expect(() => createCombatSession(definition(), environment, tuning({ deliveries: 9 }))).toThrow(
      /1 to 8 deliveries/,
    );
    expect(() => createCombatSession(definition(), environment, tuning({ cooldownTicks: 0 }))).toThrow(
      /positive bounded tick counts/,
    );
  });
});

function definition(resources = { cannonAmmo: 10, rockets: 2 }): CombatDefinition {
  return {
    playerId: 'pilot-one',
    flightSpawn: {
      playerId: 'pilot-one',
      position: { x: 10, y: DEFAULT_COMBAT_CONFIG.flight.hoverClearance, z: 10 },
    },
    resources: { armor: 100, fuelTicks: 1_000, ...resources },
    resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 40, rockets: 6 },
    ammoDrop: dropDefinition(),
  };
}

function dropDefinition(): AmmoDropDefinition {
  return {
    id: DROP_ID,
    landingSites: [
      { x: 10, y: 0, z: 10 },
      { x: 30, y: 0, z: 10 },
    ],
    radius: 25,
    interactionTicks: 1,
    resources: { cannonAmmo: 15, rockets: 2 },
  };
}

function tuning(overrides: Partial<NonNullable<CombatConfig['ammoDrop']>> = {}): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: {
      ...DEFAULT_COMBAT_CONFIG.flight,
      normalClearance: DEFAULT_COMBAT_CONFIG.flight.hoverClearance,
    },
    supplyMaximumSpeed: 100,
    supplyMaximumClearance: 20,
    ammoDrop: {
      initialDelayTicks: 1,
      descentTicks: 1,
      cooldownTicks: 1,
      retryTicks: 1,
      deliveries: 2,
      ...overrides,
    },
  };
}

function command(tick: number, flight: FlightInput = IDLE): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'pilot-one',
    input: { flight, aimPoint: null },
  };
}

function emptyCommit(center: Readonly<WorldVector3>): DestructionCommit {
  return {
    center,
    revision: 0,
    dirtyChunks: [],
    removedVoxels: [],
    fragments: [],
    pendingStructureIds: [],
  };
}
