import {
  CONTRACT_FORMAT_VERSION,
  type FlightInput,
  type SortieCommand,
  type VehicleHitBoxes,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { VoxelWorld, surfaceHeight, sweepVoxelBox, traceSegment, type VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  AERIAL_THREAT_CONFIG,
  DEFAULT_COMBAT_CONFIG,
  createCombatSession,
  type AerialPatrolDefinition,
  type CombatConfig,
  type CombatDefinition,
  type CombatEnvironment,
  type DestructionCommit,
} from '../src/index.js';

const PLAYER = 'pilot-one';
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};

class AirEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 64, minZ: 0, maxZ: 64 };
  readonly terrainCellSize = 0.5 as const;
  surface: (x: number, z: number) => number | undefined = () => 0;
  covered = false;

  surfaceHeight(x: number, z: number): number | undefined {
    return this.surface(x, z);
  }

  sweepTerrain() {
    return undefined;
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): Readonly<VoxelHit> | undefined {
    if (!this.covered) return undefined;
    return {
      voxel: { x: 1, y: 1, z: 1 },
      point: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        z: (start.z + end.z) / 2,
      },
      normal: { x: 1, y: 0, z: 0 },
      fraction: 0.5,
      distance: 1,
      materialId: 1,
      startsInside: false,
    };
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(explosion.center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return undefined;
  }
}

describe('authoritative aerial threats', () => {
  it('uses the waypoint heading for the first shot and banks toward the player during windup', () => {
    const definition = aerialDefinition();
    const weaponHitBoxes: VehicleHitBoxes = {
      height: 0,
      yaw: 0,
      pitch: 0,
      swivelYaw: 0,
      pivot: { x: 0, y: 0, z: 0 },
      boxes: [
        { center: { x: 0, y: 0, z: 0 }, halfExtents: { x: 0.5, y: 0.5, z: 0.5 } },
        { center: { x: 0, y: 0, z: 4 }, halfExtents: { x: 0.6, y: 0.6, z: 0.6 } },
      ],
    };
    const equipped = {
      ...definition,
      threats: [{ ...definition.threats![0]!, weaponHitBoxes }],
    };
    const session = createCombatSession(equipped, new AirEnvironment(), airConfig());
    const legacy = createCombatSession(definition, new AirEnvironment(), airConfig());
    expect(session.getSnapshot().threats[0]?.weaponHitBoxes?.yaw).toBe(Math.PI / 2);
    weaponHitBoxes.boxes[1]!.center.z = -4;
    const shot = command(1, { firePrimary: true }, { x: 16, y: 8, z: 12 });
    const frame = session.step(shot);
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'impact', weapon: 'cannon', targetId: 'hind-one' }),
    );
    expect(legacy.step(shot).events).not.toContainEqual(
      expect.objectContaining({ type: 'impact', weapon: 'cannon', targetId: 'hind-one' }),
    );
    const threat = frame.snapshot.threats[0]!;
    expect(threat.aimingAt).not.toBeNull();
    expect(threat.weaponHitBoxes?.yaw).toBeLessThan(Math.PI / 2);
    expect(threat.weaponHitBoxes?.bank).toBeGreaterThan(0);
    expect(threat.weaponHitBoxes?.pitch).toBeGreaterThan(0);
    expect(threat.weaponHitBoxes?.swivelYaw).toBe(0);
  });

  it('moves deterministically and keeps cloned private flight state out of snapshots', () => {
    const route = [
      { x: 12, z: 12 },
      { x: 36, z: 12 },
    ];
    const definition = aerialDefinition(route);
    const first = createCombatSession(definition, new AirEnvironment(), quietConfig());
    const second = createCombatSession(definition, new AirEnvironment(), quietConfig());
    route[1]!.x = 13;

    for (let tick = 1; tick <= 90; tick += 1) {
      expect(first.step(command(tick)).snapshot.threats).toEqual(second.step(command(tick)).snapshot.threats);
    }
    const threat = first.getSnapshot().threats[0]!;
    expect(threat.position.x).toBeGreaterThan(18);
    expect(threat).not.toHaveProperty('aerial');
    expect(threat).not.toHaveProperty('flight');
  });

  it.each([
    ['one waypoint', [{ x: 12, z: 12 }]],
    [
      'duplicate closure',
      [
        { x: 12, z: 12 },
        { x: 20, z: 12 },
        { x: 12, z: 12 },
      ],
    ],
    [
      'non-finite waypoint',
      [
        { x: 12, z: 12 },
        { x: Number.NaN, z: 12 },
      ],
    ],
  ])('rejects %s', (_label, waypoints) => {
    expect(() => createCombatSession(aerialDefinition(waypoints), new AirEnvironment(), airConfig())).toThrow(
      /aerial patrol/,
    );
  });

  it('rejects an aerial route that does not start at the actor position', () => {
    const definition = aerialDefinition();
    const threat = definition.threats![0]!;
    expect(() =>
      createCombatSession(
        {
          ...definition,
          threats: [{ ...threat, position: { ...threat.position, x: threat.position.x + 1 } }],
        },
        new AirEnvironment(),
        airConfig(),
      ),
    ).toThrow(/aerial patrol/);
  });

  it('rejects waypoints inside the flight footprint and boundary-margin inset', () => {
    expect(() =>
      createCombatSession(
        aerialDefinition([
          { x: 2.5, z: 12 },
          { x: 20, z: 12 },
        ]),
        new AirEnvironment(),
        airConfig(),
      ),
    ).toThrow(/patrol footprint.*flight bounds/);
  });

  it('rejects missing authoritative tuning, sweep queries and invalid tuning', () => {
    const definition = aerialDefinition();
    expect(() => createCombatSession(definition, new AirEnvironment(), DEFAULT_COMBAT_CONFIG)).toThrow(
      /aerial combat tuning/,
    );
    const environment = new AirEnvironment();
    Object.defineProperty(environment, 'sweepTerrain', { value: undefined });
    expect(() => createCombatSession(definition, environment, airConfig())).toThrow(/terrain sweep/);
    expect(() =>
      createCombatSession(definition, new AirEnvironment(), {
        ...airConfig(),
        aerial: { ...AERIAL_THREAT_CONFIG, engagementTicks: 0 },
      }),
    ).toThrow(/Aerial threat tuning/);
  });

  it('does not treat missing ground support as an airborne actor kill', () => {
    const environment = new AirEnvironment();
    environment.surface = () => undefined;
    const session = createCombatSession(aerialDefinition(), environment, quietConfig());
    for (let tick = 1; tick <= 30; tick += 1) session.step(command(tick));
    expect(session.getSnapshot().threats[0]?.armor).toBe(60);
  });

  it('climbs over terrain while maintaining its configured cruise clearance', () => {
    const environment = new AirEnvironment();
    environment.surface = (x) => (x >= 18 ? 8 : 0);
    const session = createCombatSession(aerialDefinition(), environment, quietConfig());
    for (let tick = 1; tick <= 180; tick += 1) session.step(command(tick));
    expect(session.getSnapshot().threats[0]!.position.y).toBeGreaterThan(12);
  });

  it('honors terrain line of sight before engaging and firing', () => {
    const environment = new AirEnvironment();
    environment.covered = true;
    const session = createCombatSession(aerialDefinition(), environment, airConfig());
    const coveredEvents = [];
    for (let tick = 1; tick <= 100; tick += 1) coveredEvents.push(...session.step(command(tick)).events);
    expect(coveredEvents.some((event) => event.type === 'weapon-fired')).toBe(false);

    environment.covered = false;
    const exposedEvents = [];
    for (let tick = 101; tick <= 180; tick += 1) exposedEvents.push(...session.step(command(tick)).events);
    expect(exposedEvents).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', shooterId: 'hind-one', weapon: 'enemy-round' }),
    );
  });

  it('ends a bounded engagement and returns toward its patrol home', () => {
    const tuning = {
      ...AERIAL_THREAT_CONFIG,
      engagementTicks: 5,
      lineOfSightLossTicks: 3,
    };
    const session = createCombatSession(aerialDefinition(), new AirEnvironment(), {
      ...airConfig(),
      aerial: tuning,
    });
    let furthestZ = 0;
    for (let tick = 1; tick <= 150; tick += 1) {
      const z = session.step(command(tick)).snapshot.threats[0]!.position.z;
      furthestZ = Math.max(furthestZ, z);
    }
    const returned = session.getSnapshot().threats[0]!.position;
    expect(furthestZ).toBeGreaterThan(12);
    expect(returned.z).toBeLessThan(furthestZ);
    expect(Math.hypot(returned.x - 12, returned.z - 12)).toBeLessThan(5);
  });

  it('rebounds without penetration and applies repeated wall damage only after grace', () => {
    const { environment, wallX } = wallEnvironment();
    const session = createCombatSession(aerialDefinition(), environment, quietConfig());
    const damageTicks: number[] = [];
    for (let tick = 1; tick <= 600; tick += 1) {
      const frame = session.step(command(tick));
      const damage = frame.events.find(
        (event) => event.type === 'damage-applied' && event.targetId === 'hind-one',
      );
      expect(
        frame.snapshot.threats[0]!.position.x + AERIAL_THREAT_CONFIG.flight.collision!.halfExtents.x,
      ).toBeLessThanOrEqual(wallX + 1e-8);
      if (damage) damageTicks.push(tick);
    }
    expect(damageTicks.length).toBeGreaterThanOrEqual(2);
    for (let index = 1; index < damageTicks.length; index += 1) {
      expect(damageTicks[index]! - damageTicks[index - 1]!).toBeGreaterThanOrEqual(
        AERIAL_THREAT_CONFIG.collisionDamage.graceTicks,
      );
    }
    expect(session.getSnapshot().threats[0]!.armor).toBeLessThan(60);
  });

  it('resolves a lethal player hit before aerial movement or fire', () => {
    const session = createCombatSession(aerialDefinition(undefined, 10), new AirEnvironment(), {
      ...airConfig(),
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
    });
    const initial = session.getSnapshot().threats[0]!.position;
    const frame = session.step(command(1, { firePrimary: true }, initial));
    expect(frame.snapshot.threats[0]).toMatchObject({ position: initial, armor: 0, aimingAt: null });
    expect(frame.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'hind-one' }),
    );
    expect(frame.events).not.toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', shooterId: 'hind-one' }),
    );
  });
});

function aerialDefinition(
  waypoints: AerialPatrolDefinition['waypoints'] = [
    { x: 12, z: 12 },
    { x: 36, z: 12 },
  ],
  armor = 60,
): CombatDefinition {
  const resources = { armor: 100, fuelTicks: 2_000, cannonAmmo: 100, rockets: 10 };
  return {
    playerId: PLAYER,
    flightSpawn: { playerId: PLAYER, position: { x: 12, y: 8, z: 44 } },
    resources,
    resourceCapacities: resources,
    threats: [
      {
        id: 'hind-one',
        position: { x: waypoints[0]!.x, y: 8, z: waypoints[0]!.z },
        radius: 1.8,
        armor,
        aerial: { kind: 'helicopter-patrol', waypoints },
      },
    ],
  };
}

function airConfig(): CombatConfig {
  return { ...DEFAULT_COMBAT_CONFIG, aerial: AERIAL_THREAT_CONFIG };
}

function quietConfig(): CombatConfig {
  return {
    ...airConfig(),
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

function wallEnvironment(): { environment: CombatEnvironment; wallX: number } {
  const wallX = 24;
  const world = new VoxelWorld({
    dimensions: { x: 128, y: 64, z: 128 },
    voxelSize: 0.5,
    materials: [
      {
        formatVersion: CONTRACT_FORMAT_VERSION,
        id: 1,
        key: 'wall',
        solid: true,
        blastResistance: 0,
        color: { r: 0.5, g: 0.5, b: 0.5, a: 1 },
      },
    ],
  });
  const edits = [];
  for (let y = 0; y < 40; y += 1) {
    for (let z = 8; z < 40; z += 1) {
      edits.push({ coordinate: { x: wallX / 0.5, y, z }, materialId: 1 });
    }
  }
  world.applyEdits(edits);
  return {
    wallX,
    environment: {
      bounds: { minX: 0, maxX: 64, minZ: 0, maxZ: 64 },
      terrainCellSize: 0.5,
      surfaceHeight: (x, z) => surfaceHeight(world, x, z),
      sweepTerrain: (start, end, halfExtents) => sweepVoxelBox(world, start, end, halfExtents),
      traceTerrain: (start, end) => traceSegment(world, start, end),
      destroyTerrain: (explosion) => emptyCommit(explosion.center),
      continueDestruction: () => undefined,
    },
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
