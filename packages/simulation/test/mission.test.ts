import {
  validateContract,
  type CombatEvent,
  type CombatSnapshot,
  type FlightInput,
  type MissionDefinition,
  type SortieCommand,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { createCombatSession } from '../src/combat/session.js';
import type { CombatEnvironment, CombatFrame, CombatSession } from '../src/combat/types.js';
import type { FlightEnvironment } from '../src/types.js';
import { createSortieSession, isObjectiveAvailable } from '../src/mission/session.js';
import type { MissionConfig } from '../src/mission/types.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

const FLAT_ENVIRONMENT: FlightEnvironment = {
  bounds: { minX: 0, maxX: 96, minZ: 0, maxZ: 96 },
  surfaceHeight: () => 0,
};

const BASE_COMBAT: CombatSnapshot = {
  formatVersion: '1.0.0',
  tick: 0,
  flight: {
    formatVersion: '1.0.0',
    tick: 0,
    playerId: 'player-one',
    position: { x: 10, y: 3, z: 10 },
    velocity: { x: 0, y: 0, z: 0 },
    yawRadians: 0,
    aimRadians: 0,
    hoverActive: false,
  },
  resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  threats: [
    {
      id: 'target-one',
      position: { x: 20, y: 1, z: 20 },
      radius: 1,
      armor: 10,
      aimingAt: null,
      windupTicksRemaining: 0,
    },
  ],
  projectiles: [],
  supplies: [],
  status: 'active',
  failureReason: null,
};

const BASE_MISSION: MissionDefinition = {
  formatVersion: '1.0.0',
  id: 'test-sortie',
  source: { type: 'authored', contentId: 'test-sortie-content', contentVersion: '1.0.0' },
  seed: 1,
  biome: 'desert',
  worldSize: { x: 96, y: 32, z: 96 },
  spawnPosition: { x: 10, y: 3, z: 10 },
  extractionPosition: { x: 10, y: 0, z: 10 },
  objectives: [
    {
      id: 'destroy-target',
      type: 'destroy',
      targetIds: ['target-one'],
      requiredCount: 1,
    },
  ],
};

const FAST_CONFIG: MissionConfig = {
  objectiveInteractionTicks: 2,
  extractionInteractionTicks: 2,
  interactionRadius: 5,
  maximumHorizontalSpeed: 1.6,
  maximumVerticalSpeed: 1,
  maximumClearance: 4.5,
};

class FakeCombatSession implements CombatSession {
  getAirfieldResponse(): undefined {
    return undefined;
  }

  #snapshot: CombatSnapshot;
  readonly #onStep: (snapshot: CombatSnapshot, command: SortieCommand) => readonly CombatEvent[];
  steps = 0;

  constructor(
    snapshot: CombatSnapshot = BASE_COMBAT,
    onStep: (snapshot: CombatSnapshot, command: SortieCommand) => readonly CombatEvent[] = () => [],
  ) {
    this.#snapshot = structuredClone(snapshot);
    this.#onStep = onStep;
  }

  getSnapshot(): CombatSnapshot {
    return structuredClone(this.#snapshot);
  }

  getClearance(): number {
    return this.#snapshot.flight.position.y;
  }

  step(command: SortieCommand): CombatFrame {
    if (command.tick !== this.#snapshot.tick + 1) {
      throw new RangeError('Combat command must immediately follow the current tick.');
    }
    this.steps += 1;
    this.#snapshot.tick = command.tick;
    this.#snapshot.flight.tick = command.tick;
    this.#snapshot.flight.hoverActive = command.input.flight.hover;
    const events = this.#onStep(this.#snapshot, command);
    return {
      snapshot: structuredClone(this.#snapshot),
      events: events.map((event) => structuredClone(event)),
      dirtyChunks: [],
      destructionCommits: [],
    };
  }
}

describe('mission objective progression', () => {
  it('evaluates deeply readonly objective prerequisites from authoritative progress', () => {
    const objectives = [
      {
        id: 'rescue-aircrew',
        type: 'rescue',
        personId: 'aircrew-one',
        pickupPosition: { x: 10, y: 0, z: 10 },
        prerequisiteIds: ['secure-airfield'],
      },
      {
        id: 'retrieve-intel',
        type: 'retrieve',
        itemId: 'intel-case',
        pickupPosition: { x: 10, y: 0, z: 10 },
        prerequisiteIds: ['secure-base'],
      },
    ] as const;
    const progress = [
      { id: 'secure-airfield', status: 'complete' },
      { id: 'secure-base', status: 'pending' },
    ] as const;

    expect(isObjectiveAvailable(objectives[0], progress)).toBe(true);
    expect(isObjectiveAvailable(objectives[1], progress)).toBe(false);
    expect(isObjectiveAvailable({ ...objectives[0], prerequisiteIds: undefined }, progress)).toBe(true);
  });

  it('derives structure destruction from live voxels, gates extraction, and completes once', () => {
    let remainingVoxels = 100;
    const environment = {
      ...FLAT_ENVIRONMENT,
      structureVoxelCount: (id: string) => (id === 'river-bridge' ? remainingVoxels : undefined),
    };
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'demolish-bridge',
          type: 'destroy-structure',
          label: 'Demolish the bridge',
          structureId: 'river-bridge',
          targetKind: 'bridge',
          targetPosition: { x: 20, y: 1, z: 20 },
          initialVoxelCount: 100,
          requiredRemovedVoxels: 60,
        },
      ],
    };
    const session = createSortieSession(mission, new FakeCombatSession(), environment, FAST_CONFIG);

    remainingVoxels = 70;
    const partial = session.step(command(1, { hover: true, interact: true }));
    expect(partial.snapshot.objectives[0]).toMatchObject({
      status: 'pending',
      completedCount: 30,
      requiredCount: 60,
      interactionTicks: 0,
      requiredInteractionTicks: 0,
    });
    expect(partial.snapshot.extractionTicks).toBe(0);
    expect(partial.events).toEqual([]);

    remainingVoxels = 20;
    const completed = session.step(command(2, { hover: true, interact: true }));
    expect(completed.snapshot.objectives[0]).toMatchObject({ status: 'complete', completedCount: 60 });
    expect(completed.snapshot.extractionTicks).toBe(1);
    expect(completed.events.map(({ type }) => type)).toEqual(['objective-completed']);

    remainingVoxels = 0;
    const extracted = session.step(command(3, { hover: true, interact: true }));
    expect(extracted.snapshot.status).toBe('succeeded');
    expect(extracted.snapshot.objectives[0]?.completedCount).toBe(60);
    expect(extracted.events.map(({ type }) => type)).toEqual(['sortie-completed']);
    expect(validateContract('SortieSnapshot', extracted.snapshot)).toBe(true);
  });

  it('rejects missing, invalid, or mismatched authoritative structure ownership', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'demolish-bridge',
          type: 'destroy-structure',
          label: 'Demolish the bridge',
          structureId: 'river-bridge',
          targetKind: 'bridge',
          targetPosition: { x: 20, y: 1, z: 20 },
          initialVoxelCount: 100,
          requiredRemovedVoxels: 60,
        },
      ],
    };

    expect(() => createSortieSession(mission, new FakeCombatSession(), FLAT_ENVIRONMENT)).toThrow(
      /unknown structure river-bridge/,
    );
    expect(() =>
      createSortieSession(mission, new FakeCombatSession(), {
        ...FLAT_ENVIRONMENT,
        structureVoxelCount: () => 0,
      }),
    ).toThrow(/positive safe authoritative voxel count/);
    expect(() =>
      createSortieSession(mission, new FakeCombatSession(), {
        ...FLAT_ENVIRONMENT,
        structureVoxelCount: () => 99,
      }),
    ).toThrow(/declares 100 initial voxels.*has 99/);
  });

  it('captures only one stable, framed and unobstructed observation at a time', () => {
    let blocked = true;
    let sightlineQueries = 0;
    let flightPosition = { x: 10, y: 3, z: 10 };
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'observe-near',
          type: 'scan',
          label: 'Observe the near point',
          targetPosition: { x: 20, y: 3, z: 10 },
          requiredScanTicks: 2,
          maximumRange: 15,
          framingRadius: 2,
        },
        {
          id: 'observe-far',
          type: 'scan',
          label: 'Observe the far point',
          targetPosition: { x: 24, y: 3, z: 10 },
          requiredScanTicks: 2,
          maximumRange: 15,
          framingRadius: 2,
        },
      ],
    };
    const environment = {
      ...FLAT_ENVIRONMENT,
      traceTerrain: () => {
        sightlineQueries += 1;
        return blocked
          ? {
              voxel: { x: 15, y: 3, z: 10 },
              materialId: 1 as const,
              point: { x: 15, y: 3, z: 10 },
              normal: { x: -1, y: 0, z: 0 },
              fraction: 0.5,
              distance: 5,
              startsInside: false,
            }
          : undefined;
      },
    };
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot) => {
      snapshot.flight.position = flightPosition;
      return [];
    });
    const session = createSortieSession(mission, combat, environment, FAST_CONFIG);

    expect(session.step(command(1, { interact: true, aim: { x: 1, z: 0 } })).snapshot.objectives).toEqual([
      expect.objectContaining({ scanState: 'obstructed', interactionTicks: 0 }),
      expect.objectContaining({ scanState: 'obstructed', interactionTicks: 0 }),
    ]);
    expect(sightlineQueries).toBe(2);
    blocked = false;
    const first = session.step(command(2, { interact: true, aim: { x: 1, z: 0 } }));
    expect(first.snapshot.objectives).toEqual([
      expect.objectContaining({ scanState: 'scanning', interactionTicks: 1 }),
      expect.objectContaining({ scanState: 'unframed', interactionTicks: 0 }),
    ]);
    expect(sightlineQueries).toBe(4);
    blocked = true;
    expect(
      session.step(command(3, { interact: true, aim: { x: 1, z: 0 } })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'obstructed', interactionTicks: 1 });
    expect(sightlineQueries).toBe(6);
    blocked = false;
    flightPosition = { x: 0, y: 3, z: 10 };
    expect(
      session.step(command(4, { interact: true, aim: { x: 1, z: 0 } })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'out-of-range', interactionTicks: 1 });
    flightPosition = { x: 10, y: 3, z: 10 };
    expect(session.step(command(5)).snapshot.objectives[0]).toMatchObject({
      scanState: 'unframed',
      interactionTicks: 1,
    });
    const captured = session.step(command(6, { interact: true, aim: { x: 1, z: 0 } }));
    expect(captured.snapshot.objectives[0]).toMatchObject({
      status: 'complete',
      scanState: 'captured',
      interactionTicks: 2,
    });
    expect(captured.events.map(({ type }) => type)).toEqual(['objective-completed']);
    expect(sightlineQueries).toBe(8);
    expect(session.step(command(7)).events).toEqual([]);
    expect(validateContract('SortieSnapshot', captured.snapshot)).toBe(true);
  });

  it('reports range, framing and stability acquisition failures', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'observe-ridge',
          type: 'scan',
          label: 'Observe the ridge',
          targetPosition: { x: 20, y: 3, z: 10 },
          requiredScanTicks: 2,
          maximumRange: 15,
          framingRadius: 2,
        },
      ],
    };
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot, command) => {
      snapshot.flight.position = command.tick === 1 ? { x: 0, y: 3, z: 10 } : { x: 10, y: 3, z: 10 };
      snapshot.flight.velocity = command.tick === 3 ? { x: 2, y: 0, z: 0 } : { x: 0, y: 0, z: 0 };
      return [];
    });
    const session = createSortieSession(
      mission,
      combat,
      { ...FLAT_ENVIRONMENT, traceTerrain: () => undefined },
      FAST_CONFIG,
    );

    expect(session.getSnapshot().objectives[0]).toMatchObject({ scanState: 'unframed' });
    const scanObjective = mission.objectives[0]!;
    if (scanObjective.type !== 'scan') throw new Error('Expected scan objective.');
    const distantMission: MissionDefinition = {
      ...mission,
      objectives: [{ ...scanObjective, targetPosition: { x: 30, y: 3, z: 10 } }],
    };
    expect(
      createSortieSession(
        distantMission,
        new FakeCombatSession(),
        { ...FLAT_ENVIRONMENT, traceTerrain: () => undefined },
        FAST_CONFIG,
      ).getSnapshot().objectives[0],
    ).toMatchObject({ scanState: 'out-of-range' });

    expect(
      session.step(command(1, { interact: true }, { x: 20, y: 3, z: 10 })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'out-of-range', interactionTicks: 0 });
    expect(
      session.step(command(2, { interact: true }, { x: 17, y: 3, z: 10 })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'unframed', interactionTicks: 0 });
    expect(
      session.step(command(3, { interact: true }, { x: 20, y: 3, z: 10 })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'unstable', interactionTicks: 0 });
    expect(session.step(command(4, {}, { x: 20, y: 3, z: 10 })).snapshot.objectives[0]).toMatchObject({
      scanState: 'ready',
      interactionTicks: 0,
    });
  });

  it('retains interrupted acquisition and fails when a photo subject is lost before capture', () => {
    let remainingVoxels = 1;
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'photograph-radar',
          type: 'scan',
          label: 'Photograph the radar',
          targetPosition: { x: 20, y: 3, z: 10 },
          subjectStructureId: 'radar-one',
          requiredScanTicks: 2,
          maximumRange: 15,
          framingRadius: 2,
        },
      ],
    };
    const environment = {
      ...FLAT_ENVIRONMENT,
      structureVoxelCount: () => remainingVoxels,
      structureContainsVoxel: () => true,
      traceTerrain: () => ({
        voxel: { x: 20, y: 3, z: 10 },
        materialId: 1 as const,
        point: { x: 20, y: 3, z: 10 },
        normal: { x: -1, y: 0, z: 0 },
        fraction: 1,
        distance: 10,
        startsInside: false,
      }),
    };
    const session = createSortieSession(mission, new FakeCombatSession(), environment, FAST_CONFIG);
    expect(
      session.step(command(1, { interact: true }, { x: 20, y: 3, z: 10 })).snapshot.objectives[0],
    ).toMatchObject({ scanState: 'scanning', interactionTicks: 1 });
    expect(session.step(command(2, {}, { x: 20, y: 3, z: 10 })).snapshot.objectives[0]).toMatchObject({
      scanState: 'ready',
      interactionTicks: 1,
    });
    remainingVoxels = 0;
    const failed = session.step(command(3, { interact: true }, { x: 20, y: 3, z: 10 }));
    expect(failed.snapshot).toMatchObject({ status: 'failed', combat: { status: 'active' } });
    expect(failed.snapshot.objectives[0]).toMatchObject({
      status: 'pending',
      scanState: 'lost',
      interactionTicks: 0,
      completedCount: 0,
    });
    expect(failed.events).toMatchObject([
      { type: 'objective-failed', objectiveId: 'photograph-radar', reason: 'subject-lost' },
    ]);
    expect(validateContract('SortieSnapshot', failed.snapshot)).toBe(true);
  });

  it('rejects scans without authoritative sightline and subject ownership', () => {
    const scan = {
      id: 'photograph-radar',
      type: 'scan' as const,
      label: 'Photograph the radar',
      targetPosition: { x: 20, y: 3, z: 10 },
      subjectStructureId: 'radar-one',
      requiredScanTicks: 2,
      maximumRange: 15,
      framingRadius: 2,
    };
    const mission: MissionDefinition = { ...BASE_MISSION, objectives: [scan] };
    expect(() => createSortieSession(mission, new FakeCombatSession(), FLAT_ENVIRONMENT)).toThrow(
      /requires authoritative terrain sightlines/,
    );
    expect(() =>
      createSortieSession(mission, new FakeCombatSession(), {
        ...FLAT_ENVIRONMENT,
        traceTerrain: () => undefined,
        structureVoxelCount: () => undefined,
      }),
    ).toThrow(/unknown or empty structure radar-one/);
  });

  it('unlocks a gated interaction on the tick after its destroy objective completes', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'rescue-aircrew',
          type: 'rescue',
          personId: 'aircrew-one',
          pickupPosition: { x: 10, y: 0, z: 10 },
          prerequisiteIds: ['secure-airfield'],
        },
        {
          id: 'secure-airfield',
          type: 'destroy',
          targetIds: ['target-one'],
          requiredCount: 1,
        },
      ],
    };
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot) => {
      snapshot.threats[0]!.armor = 0;
      return [];
    });
    const session = createSortieSession(mission, combat, FLAT_ENVIRONMENT, {
      ...FAST_CONFIG,
      objectiveInteractionTicks: 1,
      extractionInteractionTicks: 1,
    });

    const defenseCleared = session.step(command(1, { hover: true, interact: true }));
    expect(defenseCleared.snapshot.objectives).toEqual([
      expect.objectContaining({ id: 'rescue-aircrew', status: 'pending', interactionTicks: 0 }),
      expect.objectContaining({ id: 'secure-airfield', status: 'complete' }),
    ]);
    expect(
      defenseCleared.events
        .filter((event) => event.type === 'objective-completed')
        .map(({ objectiveId }) => objectiveId),
    ).toEqual(['secure-airfield']);

    const rescueCompleted = session.step(command(2, { hover: true, interact: true }));
    expect(rescueCompleted.snapshot.objectives[0]).toMatchObject({
      id: 'rescue-aircrew',
      status: 'complete',
      interactionTicks: 1,
    });
    expect(rescueCompleted.events.map(({ type }) => type)).toEqual([
      'objective-completed',
      'sortie-completed',
    ]);
  });

  it('unlocks each site interaction only from its own defense objective', () => {
    const combatState = structuredClone(BASE_COMBAT);
    combatState.threats.push({
      ...combatState.threats[0]!,
      id: 'target-two',
      position: { x: 70, y: 1, z: 70 },
    });
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      extractionPosition: { x: 80, y: 0, z: 80 },
      objectives: [
        {
          id: 'rescue-aircrew',
          type: 'rescue',
          personId: 'aircrew-one',
          pickupPosition: { x: 10, y: 0, z: 10 },
          prerequisiteIds: ['secure-airfield'],
        },
        {
          id: 'retrieve-intel',
          type: 'retrieve',
          itemId: 'intel-case',
          pickupPosition: { x: 10, y: 0, z: 10 },
          prerequisiteIds: ['secure-base'],
        },
        {
          id: 'secure-airfield',
          type: 'destroy',
          targetIds: ['target-one'],
          requiredCount: 1,
        },
        {
          id: 'secure-base',
          type: 'destroy',
          targetIds: ['target-two'],
          requiredCount: 1,
        },
      ],
    };
    const combat = new FakeCombatSession(combatState, (snapshot) => {
      snapshot.threats[0]!.armor = 0;
      return [];
    });
    const session = createSortieSession(mission, combat, FLAT_ENVIRONMENT, {
      ...FAST_CONFIG,
      objectiveInteractionTicks: 1,
    });

    session.step(command(1, { hover: true, interact: true }));
    const frame = session.step(command(2, { hover: true, interact: true }));
    expect(frame.snapshot.objectives).toEqual([
      expect.objectContaining({ id: 'rescue-aircrew', status: 'complete' }),
      expect.objectContaining({ id: 'retrieve-intel', status: 'pending', interactionTicks: 0 }),
      expect.objectContaining({ id: 'secure-airfield', status: 'complete' }),
      expect.objectContaining({ id: 'secure-base', status: 'pending' }),
    ]);
  });

  it('completes a destroy objective once and does not emit it again', () => {
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot, command) => {
      if (command.tick === 1) snapshot.threats[0]!.armor = 0;
      return [];
    });
    const session = createSortieSession(
      { ...BASE_MISSION, extractionPosition: { x: 80, y: 0, z: 80 } },
      combat,
      FLAT_ENVIRONMENT,
      FAST_CONFIG,
    );

    const first = session.step(command(1));
    expect(first.snapshot.objectives[0]).toMatchObject({
      status: 'complete',
      completedCount: 1,
    });
    expect(first.events).toContainEqual(
      expect.objectContaining({ type: 'objective-completed', objectiveId: 'destroy-target' }),
    );
    const second = session.step(command(2));
    expect(second.events.filter(({ type }) => type === 'objective-completed')).toEqual([]);
    expect(second.snapshot.extractionTicks).toBe(0);
  });

  it('requires uninterrupted stable hover interaction for rescue and resets on a break', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'rescue-scout',
          type: 'rescue',
          personId: 'scout-one',
          pickupPosition: { x: 10, y: 0, z: 10 },
        },
      ],
      extractionPosition: { x: 80, y: 0, z: 80 },
    };
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot, nextCommand) => {
      snapshot.flight.velocity.x = nextCommand.tick === 2 ? 2 : 0;
      return [];
    });
    const session = createSortieSession(mission, combat, FLAT_ENVIRONMENT, FAST_CONFIG);

    expect(
      session.step(command(1, { hover: true, interact: true })).snapshot.objectives[0]?.interactionTicks,
    ).toBe(1);
    expect(
      session.step(command(2, { hover: true, interact: true })).snapshot.objectives[0]?.interactionTicks,
    ).toBe(0);
    session.step(command(3, { hover: true, interact: true }));
    const completed = session.step(command(4, { hover: true, interact: true }));
    expect(completed.snapshot.objectives[0]).toMatchObject({
      status: 'complete',
      completedCount: 1,
      interactionTicks: 2,
    });
    expect(completed.events).toContainEqual(
      expect.objectContaining({ type: 'objective-completed', objectiveId: 'rescue-scout' }),
    );
  });

  it('requires dry support for helicopter pickup interactions', () => {
    let water: number | undefined;
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        { id: 'rescue-scout', type: 'rescue', personId: 'scout-one', pickupPosition: { x: 10, y: 0, z: 10 } },
      ],
      extractionPosition: { x: 80, y: 0, z: 80 },
    };
    const session = createSortieSession(
      mission,
      new FakeCombatSession(),
      {
        ...FLAT_ENVIRONMENT,
        waterLevel: () => water,
      },
      FAST_CONFIG,
    );
    water = 2;
    expect(() =>
      createSortieSession(
        mission,
        new FakeCombatSession(),
        { ...FLAT_ENVIRONMENT, waterLevel: () => water },
        FAST_CONFIG,
      ),
    ).toThrow('dry ground');
    expect(
      session.step(command(1, { hover: true, interact: true })).snapshot.objectives[0]?.interactionTicks,
    ).toBe(0);
    water = undefined;
    expect(
      session.step(command(2, { hover: true, interact: true })).snapshot.objectives[0]?.interactionTicks,
    ).toBe(1);
  });

  it('does not progress extraction before every objective is complete', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'retrieve-case',
          type: 'retrieve',
          itemId: 'field-case',
          pickupPosition: { x: 70, y: 0, z: 70 },
        },
      ],
    };
    const session = createSortieSession(mission, new FakeCombatSession(), FLAT_ENVIRONMENT, FAST_CONFIG);

    const frame = session.step(command(1, { hover: true, interact: true }));
    expect(frame.snapshot.objectives[0]?.interactionTicks).toBe(0);
    expect(frame.snapshot.extractionTicks).toBe(0);
    expect(frame.snapshot.status).toBe('active');
  });

  it('orders same-tick objective events after combat and emits terminal success once', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        BASE_MISSION.objectives[0],
        {
          id: 'rescue-scout',
          type: 'rescue',
          personId: 'scout-one',
          pickupPosition: { x: 10, y: 0, z: 10 },
        },
      ],
    };
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot, command) => {
      snapshot.threats[0]!.armor = 0;
      return [actorDestroyed(command.tick, 0)];
    });
    const session = createSortieSession(mission, combat, FLAT_ENVIRONMENT, {
      ...FAST_CONFIG,
      objectiveInteractionTicks: 1,
      extractionInteractionTicks: 1,
    });

    const frame = session.step(command(1, { hover: true, interact: true }));
    expect(frame.events.map(({ type }) => type)).toEqual([
      'actor-destroyed',
      'objective-completed',
      'objective-completed',
      'sortie-completed',
    ]);
    expect(frame.events.map(({ sequence }) => sequence)).toEqual([0, 1, 2, 3]);
    expect(
      frame.events
        .filter((event) => event.type === 'objective-completed')
        .map(({ objectiveId }) => objectiveId),
    ).toEqual(['destroy-target', 'rescue-scout']);
    expect(frame.snapshot.status).toBe('succeeded');
    expect(validateContract('SortieSnapshot', frame.snapshot)).toBe(true);
    expect(() => session.step(command(2))).toThrow(/terminal succeeded/);
    expect(combat.steps).toBe(1);
  });
});

describe('mission terminal state and validation', () => {
  it('counts actors destroyed by the real combat session without losing their stable IDs', () => {
    const terrain: CombatEnvironment = {
      ...FLAT_ENVIRONMENT,
      traceTerrain: () => undefined,
      destroyTerrain: ({ center }) => ({
        center,
        revision: 0,
        dirtyChunks: [],
        removedVoxels: [],
        fragments: [],
        pendingStructureIds: [],
      }),
      continueDestruction: () => undefined,
    };
    const combat = createCombatSession(
      {
        playerId: 'player-one',
        flightSpawn: { playerId: 'player-one', position: BASE_MISSION.spawnPosition },
        resources: BASE_COMBAT.resources,
        resourceCapacities: BASE_COMBAT.resources,
        threats: BASE_COMBAT.threats,
      },
      terrain,
    );
    const session = createSortieSession(BASE_MISSION, combat, terrain, FAST_CONFIG);
    const next = command(1, { firePrimary: true });
    next.input.aimPoint = { ...BASE_COMBAT.threats[0]!.position };
    const result = session.step(next);
    expect(result.snapshot.combat.threats[0]).toMatchObject({ id: 'target-one', armor: 0 });
    expect(result.snapshot.objectives[0]?.status).toBe('complete');
    expect(result.events.map(({ type }) => type)).toContain('objective-completed');
  });

  it('uses the combat footprint clearance rather than the center column height', () => {
    const mission: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'rescue-scout',
          type: 'rescue',
          personId: 'scout-one',
          pickupPosition: { x: 10, y: 0, z: 10 },
        },
      ],
    };
    const aboveUnevenGround = structuredClone(BASE_COMBAT);
    aboveUnevenGround.flight.position.y = 7;
    const combat = new FakeCombatSession(aboveUnevenGround);
    combat.getClearance = () => 3;
    const session = createSortieSession(mission, combat, FLAT_ENVIRONMENT, {
      ...FAST_CONFIG,
      objectiveInteractionTicks: 1,
    });
    const frame = session.step(command(1, { hover: true, interact: true }));
    expect(frame.snapshot.objectives[0]?.status).toBe('complete');
  });

  it('rejects mismatched world bounds, spawn and elevated ground targets', () => {
    expect(() =>
      createSortieSession(BASE_MISSION, new FakeCombatSession(), {
        ...FLAT_ENVIRONMENT,
        bounds: { minX: 0, maxX: 32, minZ: 0, maxZ: 32 },
      }),
    ).toThrow(/world size/);
    expect(() =>
      createSortieSession(
        { ...BASE_MISSION, spawnPosition: { x: 20, y: 3, z: 20 } },
        new FakeCombatSession(),
        FLAT_ENVIRONMENT,
      ),
    ).toThrow(/spawn/);
    expect(() =>
      createSortieSession(
        { ...BASE_MISSION, extractionPosition: { x: 10, y: 30, z: 10 } },
        new FakeCombatSession(),
        FLAT_ENVIRONMENT,
      ),
    ).toThrow(/ground surface/);
  });

  it('owns its mission definition and interaction tuning after construction', () => {
    const definition = structuredClone(BASE_MISSION);
    const tuning = { ...FAST_CONFIG };
    const session = createSortieSession(definition, new FakeCombatSession(), FLAT_ENVIRONMENT, tuning);
    definition.objectives[0].id = 'changed-objective';
    tuning.extractionInteractionTicks = 99;
    expect(session.getSnapshot().objectives[0]?.id).toBe('destroy-target');
    expect(session.getSnapshot().requiredExtractionTicks).toBe(2);
  });

  it('gives combat failure precedence over objective and extraction completion', () => {
    const combat = new FakeCombatSession(BASE_COMBAT, (snapshot, command) => {
      snapshot.threats[0]!.armor = 0;
      snapshot.resources.armor = 0;
      snapshot.status = 'failed';
      snapshot.failureReason = 'armor-depleted';
      return [sortieFailed(command.tick, 0)];
    });
    const session = createSortieSession(BASE_MISSION, combat, FLAT_ENVIRONMENT, {
      ...FAST_CONFIG,
      extractionInteractionTicks: 1,
    });

    const frame = session.step(command(1, { hover: true, interact: true }));
    expect(frame.snapshot.status).toBe('failed');
    expect(validateContract('SortieSnapshot', frame.snapshot)).toBe(true);
    expect(frame.snapshot.objectives[0]?.status).toBe('pending');
    expect(frame.events.map(({ type }) => type)).toEqual(['sortie-failed']);
    expect(() => session.step(command(2))).toThrow(/terminal failed/);
    expect(combat.steps).toBe(1);
  });

  it('rejects invalid missions and unknown destroy target references at construction', () => {
    const unknownTarget: MissionDefinition = {
      ...BASE_MISSION,
      objectives: [
        {
          id: 'destroy-target',
          type: 'destroy',
          targetIds: ['missing-target'],
          requiredCount: 1,
        },
      ],
    };
    expect(() => createSortieSession(unknownTarget, new FakeCombatSession(), FLAT_ENVIRONMENT)).toThrow(
      /unknown threat missing-target/,
    );

    const duplicateObjectives = {
      ...BASE_MISSION,
      objectives: [BASE_MISSION.objectives[0], BASE_MISSION.objectives[0]],
    } as MissionDefinition;
    expect(() => createSortieSession(duplicateObjectives, new FakeCombatSession(), FLAT_ENVIRONMENT)).toThrow(
      /duplicate objective/,
    );
  });

  it('returns contract-valid isolated snapshots and delegates command rejection', () => {
    const combat = new FakeCombatSession();
    const session = createSortieSession(BASE_MISSION, combat, FLAT_ENVIRONMENT, FAST_CONFIG);
    const initial = session.getSnapshot();
    expect(validateContract('SortieSnapshot', initial)).toBe(true);

    (initial.objectives[0] as { status: string }).status = 'complete';
    expect(session.getSnapshot().objectives[0]?.status).toBe('pending');
    expect(() => session.step(command(2))).toThrow(/immediately follow/);
    expect(session.getSnapshot().combat.tick).toBe(0);
  });
});

function command(
  tick: number,
  flight: Partial<FlightInput> = {},
  aimPoint: SortieCommand['input']['aimPoint'] = null,
): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: { ...IDLE, ...flight }, aimPoint },
  };
}

function actorDestroyed(tick: number, sequence: number): CombatEvent {
  return {
    formatVersion: '1.0.0',
    type: 'actor-destroyed',
    eventId: `actor-destroyed-${tick}-${sequence}`,
    tick,
    sequence,
    targetId: 'target-one',
  };
}

function sortieFailed(tick: number, sequence: number): CombatEvent {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-failed',
    eventId: `sortie-failed-${tick}-${sequence}`,
    tick,
    sequence,
    reason: 'armor-depleted',
  };
}
