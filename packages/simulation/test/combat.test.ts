import { describe, expect, it } from 'vitest';
import {
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  SIMULATION_TICKS_PER_SECOND,
  validateContract,
  type CombatEvent,
  type FlightInput,
  type MissileMode,
  type SortieCommand,
  type VehicleHitBoxes,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import { DEFAULT_FLIGHT_CONFIG } from '../src/config.js';
import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { intersectSegmentSphere } from '../src/combat/intersections.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
  PlayerMuzzles,
} from '../src/combat/types.js';
import { findPlayerOrTerrainImpact, findWeaponImpact } from '../src/combat/weapons.js';

const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};
const BASE_DEFINITION: CombatDefinition = {
  playerId: 'player-one',
  flightSpawn: { playerId: 'player-one', position: { x: 10, y: 10, z: 10 } },
  resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 100, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
};
const PLAYER_BOXES: VehicleHitBoxes = {
  height: 0,
  yaw: 0,
  pitch: 0,
  bank: 0,
  swivelYaw: 0,
  pivot: { x: 0, y: -0.5, z: 1 },
  boxes: [{ center: { x: 0, y: 0, z: 0 }, halfExtents: { x: 0.75, y: 0.75, z: 0.75 } }],
};

function command(
  tick: number,
  flight: Partial<FlightInput> = {},
  aimPoint: WorldVector3 | null = null,
): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: { ...IDLE, ...flight }, aimPoint },
  };
}

class FakeEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 96, minZ: 0, maxZ: 96 };
  readonly commits: DestructionCommit[] = [];
  readonly continuations: DestructionCommit[] = [];
  continueCalls = 0;
  revision = 0;
  surface: number | undefined = 0;
  terrainTrace: (start: Readonly<WorldVector3>, end: Readonly<WorldVector3>) => VoxelHit | undefined = () =>
    undefined;
  surfaceHeight(): number | undefined {
    return this.surface;
  }
  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    return this.terrainTrace(start, end);
  }
  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    const commit = this.commit(explosion.center, []);
    this.commits.push(commit);
    return commit;
  }

  continueDestruction(): DestructionCommit | undefined {
    this.continueCalls += 1;
    return this.continuations.shift();
  }

  commit(center: Readonly<WorldVector3>, pendingStructureIds: readonly string[]): DestructionCommit {
    return {
      center: { ...center },
      revision: ++this.revision,
      dirtyChunks: ['0,0,0'],
      removedVoxels: [],
      fragments: [],
      pendingStructureIds,
    };
  }
}

function config(overrides: Partial<CombatConfig> = {}): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: DEFAULT_FLIGHT_CONFIG,
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon },
    rocket: { ...DEFAULT_COMBAT_CONFIG.rocket },
    ...overrides,
  };
}

describe('combat geometry', () => {
  it('rotates a supplemental tail sphere with yaw, keeps broadside misses and resolves the nearest hit', () => {
    const environment = new FakeEnvironment();
    const position = { x: 10, y: 9, z: 10 };
    const config = { playerCollisionRadius: 1.89, playerTail: { behind: 2.6, height: 0.2, radius: 1.29 } };
    const start = { x: 6, y: 9.2, z: 7.4 };
    const end = { x: 14, y: 9.2, z: 7.4 };
    const north = { position, yawRadians: 0 };
    const east = { position, yawRadians: Math.PI / 2 };
    const tailHit = findPlayerOrTerrainImpact(environment, start, end, north, config);
    expect(tailHit?.kind).toBe('player');
    expect(tailHit?.distance).toBeCloseTo(4 - config.playerTail.radius);
    expect(findPlayerOrTerrainImpact(environment, start, end, east, config)).toBeUndefined();
    expect(
      findPlayerOrTerrainImpact(environment, start, end, north, DEFAULT_COMBAT_CONFIG.threat),
    ).toBeUndefined();
    const aft = { x: 10, y: 9.2, z: 4 };
    expect(findPlayerOrTerrainImpact(environment, aft, position, north, config)?.point.z).toBeLessThan(7);
    expect(findPlayerOrTerrainImpact(environment, position, aft, north, config)?.distance).toBe(0);
    environment.terrainTrace = () => ({
      ...tailHit!,
      voxel: { x: 8, y: 9, z: 7 },
      materialId: 1,
      startsInside: false,
      fraction: tailHit!.distance / 8,
    });
    expect(findPlayerOrTerrainImpact(environment, start, end, north, config)?.kind).toBe('terrain');
  });

  it('rejects invalid secondary hit geometry', () => {
    expect(() =>
      createCombatSession(BASE_DEFINITION, new FakeEnvironment(), {
        ...DEFAULT_COMBAT_CONFIG,
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, playerTail: { behind: 2, height: NaN, radius: 1 } },
      }),
    ).toThrow(/player tail sphere/);
  });

  it('finds entry, tangency, start-inside, and misses for a finite segment sphere', () => {
    expect(
      intersectSegmentSphere({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1)?.point.x,
    ).toBeCloseTo(4);
    expect(
      intersectSegmentSphere({ x: 0, y: 1, z: 0 }, { x: 10, y: 1, z: 0 }, { x: 5, y: 0, z: 0 }, 1)?.point.x,
    ).toBeCloseTo(5);
    expect(
      intersectSegmentSphere({ x: 5, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, 1)?.fraction,
    ).toBe(0);
    expect(
      intersectSegmentSphere({ x: 0, y: 2, z: 0 }, { x: 10, y: 2, z: 0 }, { x: 5, y: 0, z: 0 }, 1),
    ).toBeUndefined();
  });

  it('gives terrain priority at an equal distance and actors stable identity priority', () => {
    const environment = new FakeEnvironment();
    environment.terrainTrace = () => ({
      voxel: { x: 4, y: 0, z: 0 },
      materialId: 1,
      point: { x: 4, y: 0, z: 0 },
      normal: { x: -1, y: 0, z: 0 },
      fraction: 0.4,
      distance: 4,
      startsInside: false,
    });
    const threats = [
      { id: 'target-b', position: { x: 5, y: 0, z: 0 }, radius: 1, armor: 10 },
      { id: 'target-a', position: { x: 5, y: 0, z: 0 }, radius: 1, armor: 10 },
    ];
    expect(findWeaponImpact(environment, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, threats)?.kind).toBe(
      'terrain',
    );
    environment.terrainTrace = () => undefined;
    expect(findWeaponImpact(environment, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, threats)).toMatchObject(
      { kind: 'threat', threatId: 'target-a' },
    );
  });
});

describe('combat session', () => {
  const playerMuzzles: PlayerMuzzles = {
    cannon: { x: 0, y: -0.5, z: 3 },
    rockets: [
      { x: -1, y: 0, z: 1 },
      { x: 1, y: 0, z: 1 },
    ],
    missiles: [
      { x: -2, y: 0, z: 2 },
      { x: 2, y: 0, z: 2 },
    ],
  };

  it('rejects a hole in a player launch marker array before combat starts', () => {
    const tuning = config({
      playerMuzzles: { ...playerMuzzles, rockets: new Array<WorldVector3>(1) },
      threat: { ...DEFAULT_COMBAT_CONFIG.threat, playerHitBoxes: PLAYER_BOXES },
    });
    expect(() => createCombatSession(BASE_DEFINITION, new FakeEnvironment(), tuning)).toThrow(
      'Weapon muzzles require 1 to 64 finite points within the model bounds.',
    );
  });

  it('fires the cannon from its swiveling mount and retains the center-offset origin without markers', () => {
    const tuning = config({
      flight: { ...DEFAULT_FLIGHT_CONFIG, normalClearance: 10 },
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, cooldownTicks: 1 },
      threat: { ...DEFAULT_COMBAT_CONFIG.threat, playerHitBoxes: PLAYER_BOXES },
    });
    const mounted = createCombatSession(BASE_DEFINITION, new FakeEnvironment(), { ...tuning, playerMuzzles });
    const legacy = createCombatSession(BASE_DEFINITION, new FakeEnvironment(), tuning);
    const forward = command(1, { firePrimary: true, aim: { x: 0, z: 1 } }, { x: 10, y: 9.5, z: 40 });
    const sideways = command(2, { firePrimary: true, aim: { x: 1, z: 0 } }, { x: 40, y: 9.5, z: 11 });

    expect(mounted.step(forward).events[0]).toMatchObject({
      type: 'weapon-fired',
      weapon: 'cannon',
      origin: { x: 10, y: 9.5, z: 13 },
      direction: { x: 0, y: 0, z: 1 },
    });
    const turned = mounted.step(sideways);
    const { yawRadians } = turned.snapshot.flight;
    expect(turned.events[0]).toMatchObject({
      type: 'weapon-fired',
      weapon: 'cannon',
      origin: { x: 12 + Math.sin(yawRadians), y: 9.5, z: 10 + Math.cos(yawRadians) },
      direction: { x: expect.closeTo(1, 4), y: 0, z: expect.closeTo(0, 3) },
    });
    for (const input of [forward, sideways]) {
      expect(legacy.step(input).events[0]).toMatchObject({
        type: 'weapon-fired',
        weapon: 'cannon',
        origin: { x: 10, y: 9, z: 10 },
      });
    }
  });

  it('advances separate rocket pods and missile rails only after a projectile launches', () => {
    const aimPoint = { x: 10, y: 1, z: 54 };
    const resources = { ...BASE_DEFINITION.resources, airToAirMissiles: 0, airToGroundMissiles: 2 };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources,
        resourceCapacities: resources,
        threats: [{ id: 'target', position: aimPoint, radius: 1, armor: 100, attackProfile: 'passive' }],
      },
      new FakeEnvironment(),
      config({
        flight: { ...DEFAULT_FLIGHT_CONFIG, normalClearance: 10 },
        missileTargeting: true,
        playerMuzzles,
        rocket: { ...DEFAULT_COMBAT_CONFIG.rocket, cooldownTicks: 2 },
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, playerHitBoxes: PLAYER_BOXES },
      }),
    );
    function fire(tick: number, missileMode: MissileMode) {
      const input = command(tick, { fireSecondary: true, aim: { x: 1, z: 0 } }, aimPoint);
      return session.step(
        missileMode === 'rocket' ? input : { ...input, input: { ...input.input, missileMode } },
      );
    }
    function expectLaunch(tick: number, mode: MissileMode, weapon: string, marker: WorldVector3) {
      const frame = fire(tick, mode);
      const shot = frame.events.find((event) => event.type === 'weapon-fired');
      const { yawRadians: yaw } = frame.snapshot.flight;
      const origin = {
        x: expect.closeTo(10 + marker.x * Math.cos(yaw) + marker.z * Math.sin(yaw), 10),
        y: 10,
        z: expect.closeTo(10 + marker.z * Math.cos(yaw) - marker.x * Math.sin(yaw), 10),
      };
      expect(shot).toMatchObject({ weapon, origin, shooterId: 'player-one' });
      expect(frame.snapshot.projectiles.find(({ id }) => id === shot?.projectileId)).toMatchObject({
        kind: weapon,
        position: origin,
      });
    }

    expectLaunch(1, 'rocket', 'rocket', playerMuzzles.rockets[0]!);
    expect(fire(2, 'rocket').events).toEqual([]);
    for (let tick = 3; tick < SIMULATION_TICKS_PER_SECOND + 2; tick += 1) {
      expect(fire(tick, 'guided-a2g').events.some(({ type }) => type === 'weapon-fired')).toBe(false);
    }
    const lockedAt = SIMULATION_TICKS_PER_SECOND + 2;
    expectLaunch(lockedAt, 'guided-a2g', 'air-to-ground-missile', playerMuzzles.missiles[0]!);
    expect(fire(lockedAt + 1, 'guided-a2g').events).toEqual([]);
    expectLaunch(lockedAt + 2, 'guided-a2g', 'air-to-ground-missile', playerMuzzles.missiles[1]!);
    expect(fire(lockedAt + 3, 'rocket').events).toEqual([]);
    expectLaunch(lockedAt + 4, 'rocket', 'rocket', playerMuzzles.rockets[1]!);
    expect(session.getSnapshot().resources).toMatchObject({ rockets: 8, airToGroundMissiles: 0 });
  });

  it('turns the whole soldier to aim and retains that heading after firing', () => {
    const soldier = {
      id: 'soldier',
      position: { x: 20, y: 0.55, z: 10 },
      radius: 0.55,
      armor: 36,
      aimsAtRoot: true,
      weaponHitBoxes: {
        ...PLAYER_BOXES,
        height: 0.55,
        boxes: [
          { center: { x: 0, y: 0.6, z: 0 }, halfExtents: { x: 0.15, y: 0.25, z: 0.1 } },
          { center: { x: 0.15, y: 0.9, z: 0 }, halfExtents: { x: 0.05, y: 0.05, z: 0.5 } },
        ],
      },
    } satisfies NonNullable<CombatDefinition['threats']>[number];
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      { ...BASE_DEFINITION, threats: [soldier] },
      environment,
      config({ threat: { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 1 } }),
    );
    const start = { x: 19.6, y: 0.9, z: 9 };
    const end = { ...start, z: 11 };
    expect(findWeaponImpact(environment, start, end, session.getSnapshot().threats)).toBeUndefined();
    const aimed = session.step(command(1)).snapshot.threats[0]!;
    expect(aimed.weaponHitBoxes).toMatchObject({ yaw: -Math.PI / 2, swivelYaw: 0 });
    expect(findWeaponImpact(environment, start, end, [aimed])).toMatchObject({ threatId: soldier.id });
    const fired = session.step(command(2)).snapshot.threats[0]!;
    expect(fired.aimingAt).toBeNull();
    expect(fired.weaponHitBoxes).toEqual(aimed.weaponHitBoxes);
    expect(soldier.weaponHitBoxes.yaw).toBe(0);
  });

  it('publishes the cloned Apache pose with fixed-tick attitude and independent turret aim', () => {
    const definition = {
      ...BASE_DEFINITION,
      flightSpawn: { ...BASE_DEFINITION.flightSpawn, yawRadians: 0.25, aimRadians: 0.75 },
    };
    const authored = structuredClone(PLAYER_BOXES);
    const session = createCombatSession(
      definition,
      new FakeEnvironment(),
      config({ threat: { ...DEFAULT_COMBAT_CONFIG.threat, playerHitBoxes: authored } }),
    );
    authored.boxes[0].center.x = 9;
    const initial = session.getSnapshot();
    expect(initial.formatVersion).toBe(EXPLOSIVE_COMBAT_FORMAT_VERSION);
    if (initial.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION) throw new Error('Missing format 3.');
    expect(initial.playerHitBoxes).toEqual({ ...PLAYER_BOXES, yaw: 0.25, swivelYaw: 0.5, bank: -0 });
    initial.playerHitBoxes!.pivot.y = 5;

    const { snapshot } = session.step(command(1, { move: { x: 1, z: 0.5 }, aim: { x: 0, z: -1 } }));
    expect(validateContract('CombatSnapshot', snapshot)).toBe(true);
    if (snapshot.formatVersion !== EXPLOSIVE_COMBAT_FORMAT_VERSION) throw new Error('Missing format 3.');
    const pose = snapshot.playerHitBoxes!;
    const { yawRadians, aimRadians, velocity } = snapshot.flight;
    const easing = 1 - Math.exp(-4.5 / SIMULATION_TICKS_PER_SECOND);
    const lateral = velocity.x * Math.cos(yawRadians) - velocity.z * Math.sin(yawRadians);
    const forward = velocity.x * Math.sin(yawRadians) + velocity.z * Math.cos(yawRadians);
    expect(pose.yaw).toBe(yawRadians);
    expect(Math.sin(pose.swivelYaw)).toBeCloseTo(Math.sin(aimRadians - yawRadians), 12);
    expect(pose.bank).toBeCloseTo(-lateral * 0.04 * easing, 12);
    expect(pose.pitch).toBeCloseTo(forward * 0.02 * easing, 12);
    expect(pose.pivot).toEqual(PLAYER_BOXES.pivot);
    expect(pose.boxes).toEqual(PLAYER_BOXES.boxes);
  });

  it('resolves hostile rounds against only the supplied Apache boxes', () => {
    const definition = {
      ...BASE_DEFINITION,
      threats: [{ id: 'turret-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 20 }],
    };
    const tuning = { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 1, projectileSpeedPerTick: 20 };
    const legacy = createCombatSession(definition, new FakeEnvironment(), config({ threat: tuning }));
    const hit = createCombatSession(
      definition,
      new FakeEnvironment(),
      config({ threat: { ...tuning, playerHitBoxes: PLAYER_BOXES } }),
    );
    const offAxis: VehicleHitBoxes = {
      ...PLAYER_BOXES,
      boxes: [{ ...PLAYER_BOXES.boxes[0], center: { x: 0, y: 0, z: 2 } }],
    };
    const miss = createCombatSession(
      definition,
      new FakeEnvironment(),
      config({ threat: { ...tuning, playerHitBoxes: offAxis } }),
    );
    for (const session of [legacy, hit, miss]) {
      session.step(command(1));
      expect(session.step(command(2)).snapshot.projectiles).toHaveLength(1);
    }

    const legacyFrame = legacy.step(command(3));
    const boxFrame = hit.step(command(3));
    const missFrame = miss.step(command(3));
    expect(boxFrame.snapshot.resources.armor).toBe(legacyFrame.snapshot.resources.armor);
    expect(boxFrame.snapshot.resources.armor).toBeLessThan(100);
    expect(boxFrame.events).toContainEqual(
      expect.objectContaining({ type: 'impact', targetId: 'player-one', weapon: 'enemy-round' }),
    );
    expect(missFrame.snapshot.resources.armor).toBe(100);
    expect(missFrame.snapshot.projectiles).toHaveLength(1);
  });

  it('replays an identical command stream to identical snapshots and events', () => {
    const definition: CombatDefinition = {
      ...BASE_DEFINITION,
      threats: [{ id: 'target-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 40 }],
    };
    const first = createCombatSession(definition, new FakeEnvironment());
    const second = createCombatSession(definition, new FakeEnvironment());
    const commands = [
      command(1, { firePrimary: true }, { x: 20, y: 1, z: 10 }),
      command(2, { move: { x: 0.5, z: 0.25 } }, { x: 20, y: 1, z: 10 }),
      command(3, { fireSecondary: true }, { x: 30, y: 9, z: 10 }),
      command(4),
    ];
    for (const next of commands) {
      expect(first.step(next)).toEqual(second.step(next));
    }
    expect(first.getSnapshot()).toEqual(second.getSnapshot());
  });

  it('rejects invalid identity, skipped ticks, and non-finite aim without mutation', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(BASE_DEFINITION, environment);
    const before = session.getSnapshot();
    expect(() => session.step({ ...command(1), playerId: 'intruder' })).toThrow(/does not own/);
    expect(() => session.step(command(2))).toThrow(/immediately follow/);
    expect(() => session.step(command(1, {}, { x: Number.NaN, y: 0, z: 0 }))).toThrow(
      /Invalid SortieCommand/,
    );
    const malformed = {
      ...command(1),
      input: {
        ...command(1).input,
        flight: { ...command(1).input.flight, unexpected: true },
      },
    } as unknown as SortieCommand;
    expect(() => session.step(malformed)).toThrow(/Invalid SortieCommand/);
    expect(session.getSnapshot()).toEqual(before);
    expect(environment.commits).toHaveLength(0);
    expect(environment.continueCalls).toBe(0);
  });

  it('uses the public StableId contract for authored combat identities', () => {
    expect(() =>
      createCombatSession(
        {
          ...BASE_DEFINITION,
          threats: [{ id: 'bad--id', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 1 }],
        },
        new FakeEnvironment(),
      ),
    ).toThrow(/actor id/);
  });

  it('drains one pending destruction continuation before projectiles without a new blast', () => {
    const environment = new FakeEnvironment();
    environment.continuations.push(environment.commit({ x: 15, y: 2, z: 15 }, ['structure-one']));
    const session = createCombatSession(BASE_DEFINITION, environment);

    const frame = session.step(command(1));

    expect(environment.continueCalls).toBe(1);
    expect(environment.commits).toHaveLength(0);
    expect(frame.destructionCommits).toHaveLength(1);
    expect(frame.destructionCommits[0]).toMatchObject({
      center: { x: 15, y: 2, z: 15 },
      pendingStructureIds: ['structure-one'],
    });
    expect(frame.dirtyChunks).toEqual(['0,0,0']);
  });

  it('isolates returned destruction commits from environment reuse and mutation', () => {
    const environment = new FakeEnvironment();
    const reusedCommit: DestructionCommit = {
      center: { x: 15, y: 2, z: 15 },
      revision: 1,
      dirtyChunks: ['0,0,0'],
      removedVoxels: [{ coordinate: { x: 1, y: 2, z: 3 }, materialId: 4 }],
      fragments: [
        {
          id: 'fragment-one',
          sourceStructureId: 'structure-one',
          voxels: [{ coordinate: { x: 5, y: 6, z: 7 }, materialId: 8 }],
          bounds: { min: { x: 5, y: 6, z: 7 }, max: { x: 5, y: 6, z: 7 } },
        },
      ],
      pendingStructureIds: ['structure-two'],
    };
    environment.continueDestruction = () => reusedCommit;
    const session = createCombatSession(BASE_DEFINITION, environment);

    const first = session.step(command(1));
    (reusedCommit.center as { x: number }).x = 99;
    (reusedCommit.removedVoxels[0]!.coordinate as { x: number }).x = 99;

    expect(first.destructionCommits[0]?.center.x).toBe(15);
    expect(first.destructionCommits[0]?.removedVoxels[0]?.coordinate.x).toBe(1);

    (first.destructionCommits[0]!.center as { x: number }).x = -1;
    (first.destructionCommits[0]!.fragments[0]!.voxels[0]!.coordinate as { x: number }).x = -1;

    expect(reusedCommit.center.x).toBe(99);
    expect(reusedCommit.fragments[0]?.voxels[0]?.coordinate.x).toBe(5);
    const second = session.step(command(2));
    expect(second.destructionCommits[0]?.center.x).toBe(99);
    expect(second.destructionCommits[0]?.fragments[0]?.voxels[0]?.coordinate.x).toBe(5);
  });

  it('fires at the nearest threat, orders events, and observes cooldown exactly', () => {
    const environment = new FakeEnvironment();
    const definition: CombatDefinition = {
      ...BASE_DEFINITION,
      threats: [{ id: 'target-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 40 }],
    };
    const tuned = config({ cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, cooldownTicks: 3, damage: 10 } });
    const session = createCombatSession(definition, environment, tuned);
    const first = session.step(command(1, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(first.events.map(({ type }) => type)).toEqual(['weapon-fired', 'impact', 'damage-applied']);
    expect(first.events.map(({ sequence }) => sequence)).toEqual([0, 1, 2]);
    expect(validateContract('CombatSnapshot', first.snapshot)).toBe(true);
    expect(first.events.every((event) => validateContract('CombatEvent', event))).toBe(true);
    expect(first.snapshot.resources.cannonAmmo).toBe(99);
    expect(first.snapshot.threats[0]?.armor).toBe(30);
    session.step(command(2, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    session.step(command(3, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(session.getSnapshot().resources.cannonAmmo).toBe(99);
    session.step(command(4, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(session.getSnapshot().resources.cannonAmmo).toBe(98);
  });

  it('telegraphs a turret shot, launches after the exact windup, and damages the player later', () => {
    const environment = new FakeEnvironment();
    const tuned = config({
      threat: {
        ...DEFAULT_COMBAT_CONFIG.threat,
        windupTicks: 2,
        cooldownTicks: 5,
        projectileSpeedPerTick: 20,
        projectileDamage: 7,
      },
    });
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'turret-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 20 }],
      },
      environment,
      tuned,
    );

    const acquired = session.step(command(1));
    expect(acquired.snapshot.threats[0]).toMatchObject({
      aimingAt: expect.objectContaining({ x: 10, z: 10 }),
      windupTicksRemaining: 2,
    });
    expect(session.step(command(2)).snapshot.threats[0]?.windupTicksRemaining).toBe(1);
    const fired = session.step(command(3));
    expect(fired.events).toContainEqual(
      expect.objectContaining({
        type: 'weapon-fired',
        weapon: 'enemy-round',
        shooterId: 'turret-one',
      }),
    );
    expect(fired.snapshot.projectiles).toHaveLength(1);
    const hit = session.step(command(4));
    expect(hit.events).toContainEqual(
      expect.objectContaining({
        type: 'damage-applied',
        targetId: 'player-one',
        amount: 7,
      }),
    );
    expect(hit.snapshot.resources.armor).toBe(93);
  });

  it('cancels turret windup when cover blocks sight and destroys a turret when support is lost', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'turret-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 20 }],
      },
      environment,
      config({
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 2 },
      }),
    );
    session.step(command(1));
    environment.terrainTrace = () => ({
      voxel: { x: 15, y: 1, z: 10 },
      materialId: 1,
      point: { x: 15, y: 1, z: 10 },
      normal: { x: 1, y: 0, z: 0 },
      fraction: 0.5,
      distance: 2,
      startsInside: false,
    });
    const covered = session.step(command(2));
    expect(covered.snapshot.threats[0]).toMatchObject({ aimingAt: null, windupTicksRemaining: 0 });
    environment.terrainTrace = () => undefined;
    environment.surface = undefined;
    const unsupported = session.step(command(3));
    expect(unsupported.events).toContainEqual(
      expect.objectContaining({
        type: 'actor-destroyed',
        targetId: 'turret-one',
      }),
    );
    expect(unsupported.snapshot.threats).toEqual([
      expect.objectContaining({ id: 'turret-one', armor: 0, aimingAt: null, windupTicksRemaining: 0 }),
    ]);
  });

  it('does not let a turret killed during the player weapon phase fire later that tick', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'turret-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 10 }],
      },
      environment,
      config({
        cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 1 },
      }),
    );
    session.step(command(1));
    const killed = session.step(command(2, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(killed.events).toContainEqual(
      expect.objectContaining({
        type: 'actor-destroyed',
        targetId: 'turret-one',
      }),
    );
    expect(killed.events).not.toContainEqual(
      expect.objectContaining({
        type: 'weapon-fired',
        weapon: 'enemy-round',
      }),
    );
  });

  it('enforces the independent enemy-round active limit in stable threat order', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          { id: 'turret-b', position: { x: 21, y: 1, z: 10 }, radius: 1, armor: 20 },
          { id: 'turret-a', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 20 },
        ],
      },
      environment,
      config({
        threat: {
          ...DEFAULT_COMBAT_CONFIG.threat,
          windupTicks: 1,
          projectileSpeedPerTick: 0.1,
          activeProjectileLimit: 1,
        },
      }),
    );
    session.step(command(1));

    const fired = session.step(command(2));

    expect(fired.snapshot.projectiles).toHaveLength(1);
    expect(fired.snapshot.projectiles[0]?.ownerId).toBe('turret-a');
    expect(
      fired.events.filter((event) => event.type === 'weapon-fired' && event.weapon === 'enemy-round'),
    ).toHaveLength(1);
  });

  it('adjudicates player destruction after a same-tick supply can restore zero armor', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources: { ...BASE_DEFINITION.resources, armor: 7 },
        threats: [{ id: 'turret-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 20 }],
        supplies: [
          {
            id: 'armor-cache',
            position: { x: 10, y: 10, z: 10 },
            radius: 5,
            interactionTicks: 1,
            resources: { armor: 100 },
          },
        ],
      },
      environment,
      config({
        supplyMaximumSpeed: 100,
        supplyMaximumClearance: 20,
        threat: {
          ...DEFAULT_COMBAT_CONFIG.threat,
          windupTicks: 1,
          projectileSpeedPerTick: 20,
          projectileDamage: 7,
        },
      }),
    );
    session.step(command(1));
    session.step(command(2));

    const rescued = session.step(command(3, { hover: true, interact: true }));

    expect(rescued.snapshot.status).toBe('active');
    expect(rescued.snapshot.resources.armor).toBe(100);
    expect(rescued.events).toContainEqual(
      expect.objectContaining({
        type: 'damage-applied',
        armorRemaining: 0,
      }),
    );
    expect(rescued.events).toContainEqual(
      expect.objectContaining({
        type: 'supply-collected',
        supplyId: 'armor-cache',
      }),
    );
    expect(rescued.events.some(({ type }) => type === 'actor-destroyed')).toBe(false);
    expect(rescued.events.some(({ type }) => type === 'sortie-failed')).toBe(false);
  });

  it('launches rockets on one tick and impacts once on a later tick', () => {
    const environment = new FakeEnvironment();
    const tuned = config({
      rocket: { ...DEFAULT_COMBAT_CONFIG.rocket, speedPerTick: 5, cooldownTicks: 1, blastRadius: 10 },
    });
    environment.terrainTrace = (start, end) => {
      if (start.x < 14 && end.x >= 14) {
        const distance = 14 - start.x;
        return {
          voxel: { x: 14, y: 9, z: 10 },
          materialId: 1,
          point: { x: 14, y: start.y, z: start.z },
          normal: { x: -1, y: 0, z: 0 },
          fraction: distance / (end.x - start.x),
          distance,
          startsInside: false,
        };
      }
      return undefined;
    };
    const session = createCombatSession(BASE_DEFINITION, environment, tuned);
    const launch = session.step(command(1, { fireSecondary: true }, { x: 30, y: 9, z: 10 }));
    expect(launch.snapshot.projectiles).toHaveLength(1);
    expect(launch.snapshot.projectiles[0]?.position.x).toBeCloseTo(10);
    const impact = session.step(command(2));
    expect(impact.snapshot.projectiles).toHaveLength(0);
    expect(impact.events.map(({ type }) => type)).toContain('impact');
    expect(impact.destructionCommits).toHaveLength(1);
    expect(impact.snapshot.resources.armor).toBeLessThan(100);
    session.step(command(3));
    expect(environment.commits).toHaveLength(1);
  });

  it('collects a hover supply once and clamps every resource to capacity', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources: { armor: 40, fuelTicks: 10, cannonAmmo: 1, rockets: 0 },
        supplies: [
          {
            id: 'supply-one',
            position: { x: 10, y: 8, z: 10 },
            radius: 3,
            interactionTicks: 2,
            resources: { armor: 100, fuelTicks: 2_000, cannonAmmo: 100, rockets: 100 },
          },
        ],
      },
      environment,
      config({ supplyMaximumClearance: 20 }),
    );
    session.step(command(1, { hover: true, interact: true }));
    const collected = session.step(command(2, { hover: true, interact: true }));
    expect(collected.events.map(({ type }) => type)).toContain('supply-collected');
    expect(collected.snapshot.resources).toEqual(BASE_DEFINITION.resourceCapacities);
    const after = session.step(command(3, { hover: true, interact: true }));
    expect(after.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(0);
  });

  it('prevents resupply above submerged terrain', () => {
    class FloodedEnvironment extends FakeEnvironment {
      waterLevel(): number {
        return 2;
      }
    }
    const environment = new FloodedEnvironment();
    const definition = {
      ...BASE_DEFINITION,
      supplies: [
        {
          id: 'supply-one',
          position: { x: 10, y: 10, z: 10 },
          radius: 5,
          interactionTicks: 1,
          resources: { armor: 1 },
        },
      ],
    };
    const tuning = config({ supplyMaximumSpeed: 100, supplyMaximumClearance: 20 });
    expect(() => createCombatSession(definition, environment, tuning)).toThrow('dry ground');
    environment.surface = 3;
    const session = createCombatSession(definition, environment, tuning);
    environment.surface = 0;
    expect(session.step(command(1, { hover: true, interact: true })).snapshot.supplies[0]?.collected).toBe(
      false,
    );
    environment.surface = 3;
    expect(session.step(command(2, { hover: true, interact: true })).snapshot.supplies[0]?.collected).toBe(
      true,
    );
  });

  it('does not collect supplies during fast vertical descent', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        flightSpawn: { playerId: 'player-one', position: { x: 10, y: 20, z: 10 } },
        supplies: [
          {
            id: 'supply-one',
            position: { x: 10, y: 20, z: 10 },
            radius: 5,
            interactionTicks: 1,
            resources: { armor: 1 },
          },
        ],
      },
      environment,
      config({
        supplyMaximumSpeed: 0.1,
        supplyMaximumClearance: 30,
      }),
    );

    const descending = session.step(command(1, { hover: true, interact: true }));

    expect(Math.abs(descending.snapshot.flight.velocity.y)).toBeGreaterThan(0.1);
    expect(descending.snapshot.supplies[0]).toMatchObject({
      collected: false,
      interactionTicks: 0,
    });
  });

  it('isolates session tuning from caller mutation and rejects impractical configurations', () => {
    const environment = new FakeEnvironment();
    const mutable = config({
      cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
    });
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'target-one', position: { x: 20, y: 1, z: 10 }, radius: 1, armor: 40 }],
      },
      environment,
      mutable,
    );
    (mutable.cannon as { damage: number }).damage = 40;

    const fired = session.step(command(1, { firePrimary: true }, { x: 20, y: 1, z: 10 }));

    expect(fired.snapshot.threats[0]?.armor).toBe(30);
    expect(() =>
      createCombatSession(
        BASE_DEFINITION,
        new FakeEnvironment(),
        config({
          cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, range: 1_000_000 },
        }),
      ),
    ).toThrow(/ranges/);
    expect(() =>
      createCombatSession(
        BASE_DEFINITION,
        new FakeEnvironment(),
        config({
          threat: { ...DEFAULT_COMBAT_CONFIG.threat, activeProjectileLimit: 257 },
        }),
      ),
    ).toThrow(/projectile capacities/);
  });

  it('isolates snapshots and fails when fuel reaches zero', () => {
    const environment = new FakeEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources: { ...BASE_DEFINITION.resources, fuelTicks: 1 },
      },
      environment,
    );
    const leaked = session.getSnapshot();
    (leaked.resources as { armor: number }).armor = 0;
    expect(session.getSnapshot().resources.armor).toBe(100);
    const final = session.step(command(1));
    expect(final.snapshot.status).toBe('failed');
    expect(final.snapshot.failureReason).toBe('fuel-exhausted');
    expect(final.events).toContainEqual(
      expect.objectContaining<Partial<CombatEvent>>({ type: 'sortie-failed', reason: 'fuel-exhausted' }),
    );
    expect(() => session.step(command(2))).toThrow(/terminal/);
  });
});
