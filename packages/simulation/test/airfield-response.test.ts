import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type VehicleHitBoxes,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit, VoxelSweepHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  AERIAL_THREAT_CONFIG,
  DEFAULT_COMBAT_CONFIG,
  createCombatSession,
  type CombatConfig,
  type CombatDefinition,
  type CombatEnvironment,
  type DestructionCommit,
} from '../src/index.js';

const PLAYER = 'pilot-one';
const PAD = { x: 20, y: 0, z: 20 } as const;
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

class AirfieldEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 64, minZ: 0, maxZ: 64 };
  readonly terrainCellSize = 1 as const;
  padSupported = true;
  padUneven = false;
  padWet = false;
  launchObstruction: 'none' | 'ceiling' | 'starts-inside' = 'none';
  removePadOnNextTerrainHit = false;

  surfaceHeight(x: number, z: number): number | undefined {
    if (!this.padSupported && Math.hypot(x - PAD.x, z - PAD.z) <= 3) return undefined;
    return this.padUneven && x > PAD.x && Math.hypot(x - PAD.x, z - PAD.z) <= 3 ? 1 : 0;
  }

  waterLevel(x: number, z: number): number | undefined {
    return this.padWet && Math.hypot(x - PAD.x, z - PAD.z) <= 3 ? 1 : undefined;
  }

  sweepTerrain(): Readonly<VoxelSweepHit> | undefined {
    if (this.launchObstruction === 'none') return undefined;
    return {
      voxel: { x: PAD.x, y: this.launchObstruction === 'ceiling' ? 4 : 1, z: PAD.z },
      materialId: 1,
      fraction: this.launchObstruction === 'ceiling' ? 0.5 : 0,
      normal: { x: 0, y: -1, z: 0 },
      startsInside: this.launchObstruction === 'starts-inside',
    };
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): Readonly<VoxelHit> | undefined {
    if (!this.removePadOnNextTerrainHit) return undefined;
    return {
      voxel: { x: 40, y: 0, z: 40 },
      point: {
        x: start.x + (end.x - start.x) * 0.1,
        y: start.y + (end.y - start.y) * 0.1,
        z: start.z + (end.z - start.z) * 0.1,
      },
      normal: { x: 0, y: 1, z: 0 },
      fraction: 0.1,
      distance: 1,
      materialId: 1,
      startsInside: false,
    };
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    this.removePadOnNextTerrainHit = false;
    this.padSupported = false;
    return {
      ...emptyCommit(explosion.center),
      removedVoxels: [{ coordinate: { x: PAD.x, y: 0, z: PAD.z }, materialId: 1 }],
    };
  }

  continueDestruction(): undefined {
    return undefined;
  }
}

describe('one-shot airfield response', () => {
  it('keeps equipped aircraft level from the launch pad through vertical takeoff', () => {
    const aircraftId = 'response-aircraft';
    const authored = definition(aircraftId, 3);
    const weaponHitBoxes: VehicleHitBoxes = {
      height: 0,
      yaw: 0,
      pitch: 0.1,
      bank: 0.15,
      swivelYaw: 0,
      pivot: { x: 0, y: 0, z: 0 },
      boxes: [{ center: { x: 0, y: 0, z: 0 }, halfExtents: { x: 0.8, y: 0.5, z: 1.4 } }],
    };
    const equipped = {
      ...authored,
      threats: authored.threats!.map((threat) =>
        threat.id === aircraftId ? { ...threat, weaponHitBoxes } : threat,
      ),
    };
    const session = createCombatSession(equipped, new AirfieldEnvironment(), quietConfig());
    const initialPose = session.getSnapshot().threats.find(({ id }) => id === aircraftId)?.weaponHitBoxes;
    expect(initialPose).toEqual({ ...weaponHitBoxes, yaw: Math.PI / 2, pitch: 0, bank: 0 });

    session.step(command(1, { firePrimary: true }, defenderPosition('defender-two')));
    expect(session.getAirfieldResponse()?.phase).toBe('warning');
    for (let tick = 2; tick <= 5; tick += 1) {
      const { snapshot } = session.step(command(tick));
      expect(snapshot.threats.find(({ id }) => id === aircraftId)?.weaponHitBoxes).toEqual(initialPose);
    }
    expect(session.getAirfieldResponse()).toMatchObject({ phase: 'takeoff', lifted: true });
  });

  it.each(['aaa-aircraft', 'zzz-aircraft'])(
    'starts one warning after defender damage regardless of lexical actor order (%s)',
    (aircraftId) => {
      const environment = new AirfieldEnvironment();
      const session = createCombatSession(definition(aircraftId, 3), environment, quietConfig());
      const parked = session.getSnapshot().threats.find(({ id }) => id === aircraftId)!.position;
      expect(parked).toEqual({ x: PAD.x, y: PAD.y + 1.1, z: PAD.z });

      const damaged = session.step(command(1, { firePrimary: true }, defenderPosition('defender-two')));
      expect(damaged.events).toContainEqual(
        expect.objectContaining({ type: 'damage-applied', targetId: 'defender-two' }),
      );
      expect(session.getAirfieldResponse()).toEqual({
        formatVersion: '1.0.0',
        aircraftId,
        installationId: 'installation-airfield',
        phase: 'warning',
        launchTicksRemaining: 3,
        lifted: false,
      });

      for (let tick = 2; tick <= 4; tick += 1) {
        const frame = session.step(command(tick));
        expect(frame.snapshot.threats.find(({ id }) => id === aircraftId)!.position).toEqual(parked);
        expect(frame.events).not.toContainEqual(
          expect.objectContaining({ type: 'weapon-fired', shooterId: aircraftId }),
        );
      }
      expect(session.getAirfieldResponse()).toMatchObject({ phase: 'takeoff', launchTicksRemaining: 0 });

      const firstTakeoff = session.step(command(5));
      const airborne = firstTakeoff.snapshot.threats.find(({ id }) => id === aircraftId)!;
      expect(airborne.position.x).toBe(PAD.x);
      expect(airborne.position.z).toBe(PAD.z);
      expect(airborne.position.y).toBeGreaterThan(parked.y);
      expect(session.getAirfieldResponse()?.phase).toBe('takeoff');
      expect(firstTakeoff.events).not.toContainEqual(
        expect.objectContaining({ type: 'weapon-fired', shooterId: aircraftId }),
      );
    },
  );

  it('lets damage to the parked aircraft trigger the warning without changing its authored armor rules', () => {
    const definitionValue = definition('response-aircraft', 3);
    const session = createCombatSession(definitionValue, new AirfieldEnvironment(), {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 5 },
    });
    session.step(command(1, { firePrimary: true }, { x: PAD.x, y: PAD.y + 1.1, z: PAD.z }));
    expect(session.getSnapshot().threats.find(({ id }) => id === 'response-aircraft')?.armor).toBe(55);
    expect(session.getAirfieldResponse()).toMatchObject({ phase: 'warning', launchTicksRemaining: 3 });
  });

  it('gives same-tick aircraft destruction precedence and never retriggers', () => {
    const session = createCombatSession(definition('response-aircraft', 3, 10), new AirfieldEnvironment(), {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
    });
    const frame = session.step(command(1, { firePrimary: true }, { x: PAD.x, y: PAD.y + 1.1, z: PAD.z }));
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'response-aircraft' }),
    );
    expect(session.getAirfieldResponse()).toMatchObject({ phase: 'destroyed', launchTicksRemaining: 0 });
    expect(session.getAirfieldResponse()?.lifted).toBe(false);
    for (let tick = 2; tick <= 6; tick += 1) session.step(command(tick));
    expect(session.getAirfieldResponse()?.phase).toBe('destroyed');
  });

  it('destroys a warned aircraft when nearby destruction removes launch support', () => {
    const environment = new AirfieldEnvironment();
    const session = createCombatSession(definition('response-aircraft', 3), environment, {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, cooldownTicks: 1 },
    });
    session.step(command(1, { firePrimary: true }, defenderPosition('defender-one')));
    session.step(command(2));
    session.step(command(3));
    environment.removePadOnNextTerrainHit = true;
    const frame = session.step(command(4, { firePrimary: true }, { x: 40, y: 0, z: 40 }));
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'response-aircraft' }),
    );
    expect(session.getAirfieldResponse()?.phase).toBe('destroyed');
  });

  it('ignores launch-pad loss after actual lift and activates only after reaching normal clearance', () => {
    const environment = new AirfieldEnvironment();
    const session = createCombatSession(definition('response-aircraft', 1), environment, {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, cooldownTicks: 1 },
    });
    session.step(command(1, { firePrimary: true }, defenderPosition('defender-one')));
    session.step(command(2));
    session.step(command(3));
    expect(session.getAirfieldResponse()?.phase).toBe('takeoff');

    environment.removePadOnNextTerrainHit = true;
    const destruction = session.step(command(4, { firePrimary: true }, { x: 40, y: 0, z: 40 }));
    expect(destruction.events).not.toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'response-aircraft' }),
    );
    let tick = 4;
    while (session.getAirfieldResponse()?.phase !== 'active' && tick < 180) {
      tick += 1;
      session.step(command(tick));
    }
    expect(session.getAirfieldResponse()?.phase).toBe('active');
    expect(session.getSnapshot().threats.find(({ id }) => id === 'response-aircraft')!.armor).toBe(60);
  });

  it('reports destruction after the launched aircraft becomes active', () => {
    const session = createCombatSession(definition('response-aircraft', 1, 10), new AirfieldEnvironment(), {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10, cooldownTicks: 1 },
    });
    session.step(command(1, { firePrimary: true }, defenderPosition('defender-one')));
    let tick = 1;
    while (session.getAirfieldResponse()?.phase !== 'active' && tick < 180) {
      tick += 1;
      session.step(command(tick));
    }
    const aircraft = session.getSnapshot().threats.find(({ id }) => id === 'response-aircraft')!;
    tick += 1;
    session.step(command(tick, { firePrimary: true }, { ...aircraft.position }));
    expect(session.getAirfieldResponse()?.phase).toBe('destroyed');
    expect(session.getAirfieldResponse()?.lifted).toBe(true);
  });

  it('retains authoritative liftoff when the aircraft is destroyed during early takeoff', () => {
    const session = createCombatSession(definition('response-aircraft', 1, 10), new AirfieldEnvironment(), {
      ...quietConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10, cooldownTicks: 1 },
    });
    session.step(command(1, { firePrimary: true }, defenderPosition('defender-one')));
    session.step(command(2));
    const lifted = session.step(command(3));
    const aircraft = lifted.snapshot.threats.find(({ id }) => id === 'response-aircraft')!;
    expect(session.getAirfieldResponse()).toMatchObject({ phase: 'takeoff', lifted: true });

    session.step(command(4, { firePrimary: true }, { ...aircraft.position }));
    expect(session.getAirfieldResponse()).toMatchObject({ phase: 'destroyed', lifted: true });
  });

  it('returns detached snapshots and clones authored response collections and geometry', () => {
    const authored = definition('response-aircraft', 3);
    const response = authored.airfieldResponse!;
    const session = createCombatSession(authored, new AirfieldEnvironment(), quietConfig());
    (response.triggerTargetIds as string[])[0] = 'mutated-trigger';
    (response.launchPad.position as WorldVector3).x = 50;
    const first = session.getAirfieldResponse()!;
    (first as { phase: string }).phase = 'destroyed';
    expect(session.getAirfieldResponse()).toEqual({
      formatVersion: '1.0.0',
      aircraftId: 'response-aircraft',
      installationId: 'installation-airfield',
      phase: 'ready',
      launchTicksRemaining: 0,
      lifted: false,
    });
  });

  it.each([
    [
      'three distinct triggers',
      (value: CombatDefinition) => ({
        ...value,
        airfieldResponse: { ...value.airfieldResponse!, triggerTargetIds: ['defender-one', 'defender-one'] },
      }),
    ],
    [
      'existing aerial aircraft',
      (value: CombatDefinition) => ({
        ...value,
        airfieldResponse: { ...value.airfieldResponse!, aircraftId: 'defender-one' },
      }),
    ],
    [
      'ground trigger actors',
      (value: CombatDefinition) => ({
        ...value,
        airfieldResponse: {
          ...value.airfieldResponse!,
          triggerTargetIds: ['response-aircraft', 'defender-two', 'defender-three'],
        },
      }),
    ],
    [
      'authored parked center',
      (value: CombatDefinition) => ({
        ...value,
        threats: value.threats!.map((threat) =>
          threat.id === 'response-aircraft'
            ? { ...threat, position: { ...threat.position, y: threat.position.y + 1 } }
            : threat,
        ),
      }),
    ],
    [
      'bounded launch delay',
      (value: CombatDefinition) => ({
        ...value,
        airfieldResponse: { ...value.airfieldResponse!, launchDelayTicks: 0 },
      }),
    ],
    [
      'bounded launch pad radius',
      (value: CombatDefinition) => ({
        ...value,
        airfieldResponse: {
          ...value.airfieldResponse!,
          launchPad: { ...value.airfieldResponse!.launchPad, radius: 9 },
        },
      }),
    ],
  ])('validates %s', (_label, mutate) => {
    expect(() =>
      createCombatSession(
        mutate(definition('response-aircraft', 3)),
        new AirfieldEnvironment(),
        quietConfig(),
      ),
    ).toThrow(/Airfield response/);
  });

  it.each(['wet', 'uneven'] as const)('rejects a %s launch pad', (condition) => {
    const environment = new AirfieldEnvironment();
    if (condition === 'wet') environment.padWet = true;
    else environment.padUneven = true;
    expect(() => createCombatSession(definition('response-aircraft', 3), environment, quietConfig())).toThrow(
      /exact dry flat support/,
    );
  });

  it.each(['ceiling', 'starts-inside'] as const)(
    'rejects a launch corridor with a %s collision',
    (obstruction) => {
      const environment = new AirfieldEnvironment();
      environment.launchObstruction = obstruction;
      expect(() =>
        createCombatSession(definition('response-aircraft', 3), environment, quietConfig()),
      ).toThrow(/parked hull and vertical launch corridor/);
    },
  );
});

function definition(aircraftId: string, launchDelayTicks: number, aircraftArmor = 60): CombatDefinition {
  const resources = { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 };
  return {
    playerId: PLAYER,
    flightSpawn: { playerId: PLAYER, position: { x: 20, y: 8, z: 40 } },
    resources,
    resourceCapacities: resources,
    threats: [
      groundThreat('defender-one', 12),
      groundThreat('defender-two', 16),
      groundThreat('defender-three', 24),
      {
        id: aircraftId,
        position: { x: PAD.x, y: PAD.y + 1.1, z: PAD.z },
        radius: 1.8,
        armor: aircraftArmor,
        aerial: {
          kind: 'helicopter-patrol',
          waypoints: [
            { x: PAD.x, z: PAD.z },
            { x: 36, z: PAD.z },
          ],
        },
      },
    ],
    airfieldResponse: {
      aircraftId,
      installationId: 'installation-airfield',
      triggerTargetIds: ['defender-one', 'defender-two', 'defender-three'],
      launchPad: { position: { ...PAD }, radius: 3 },
      launchDelayTicks,
    },
  };
}

function groundThreat(id: string, x: number) {
  return {
    id,
    position: { x, y: 1, z: 26 },
    radius: 1,
    armor: 30,
    attackProfile: 'passive' as const,
  };
}

function defenderPosition(id: string): WorldVector3 {
  return { ...definition('response-aircraft', 3).threats!.find((threat) => threat.id === id)!.position };
}

function quietConfig(): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    aerial: AERIAL_THREAT_CONFIG,
    threat: { ...DEFAULT_COMBAT_CONFIG.threat, detectionRange: 1 },
  };
}

function command(
  tick: number,
  flight: Partial<FlightInput> = {},
  aimPoint: WorldVector3 | null = null,
): SortieCommand {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    type: 'sortie-input',
    playerId: PLAYER,
    tick,
    input: { flight: { ...IDLE, ...flight }, aimPoint },
  };
}

function emptyCommit(center: Readonly<WorldVector3>): DestructionCommit {
  return {
    center: { ...center },
    revision: 1,
    dirtyChunks: [],
    removedVoxels: [],
    fragments: [],
    pendingStructureIds: [],
  };
}
