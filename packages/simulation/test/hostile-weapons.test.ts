import { describe, expect, it } from 'vitest';
import {
  validateContract,
  type FlightInput,
  type GuidedMissileMode,
  type HostileWeaponKind,
  type SortieCommand,
  type VehicleHitBoxes,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import { DEFAULT_FLIGHT_CONFIG } from '../src/config.js';
import { AERIAL_THREAT_CONFIG, DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  DestructionCommit,
  HostileProjectileTrajectory,
  HostileWeaponConfig,
  ThreatDefinition,
} from '../src/combat/types.js';
import { modelPointToWorld } from '../src/combat/vehicle-hits.js';

const MODEL_POSE: VehicleHitBoxes = {
  height: 0,
  yaw: 0,
  pitch: 0,
  swivelYaw: 0,
  pivot: { x: 0, y: 0, z: 0 },
  boxes: [{ center: { x: 0, y: 0, z: 0 }, halfExtents: { x: 0.5, y: 0.5, z: 0.5 } }],
};

const WEAPONS: readonly HostileWeaponKind[] = [
  'machine-gun',
  'autocannon',
  'tank-shell',
  'manpad',
  'sam',
  'air-to-air-missile',
  'mortar',
];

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
  flightSpawn: { playerId: 'player-one', position: { x: 48, y: 3, z: 48 } },
  resources: { armor: 200, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 200, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
};

function command(tick: number, flight: Partial<FlightInput> = {}): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: { flight: { ...IDLE, ...flight }, aimPoint: null },
  };
}

class WeaponEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 96, minZ: 0, maxZ: 96 };
  revision = 0;
  surface = 0;
  cover = false;

  surfaceHeight(): number {
    return this.surface;
  }

  sweepTerrain(): undefined {
    return undefined;
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    if (this.cover) {
      return hitAt(start, end, 0.5, { x: -1, y: 0, z: 0 });
    }
    if (start.y > this.surface && end.y <= this.surface) {
      const fraction = (start.y - this.surface) / (start.y - end.y);
      return hitAt(start, end, fraction, { x: 0, y: 1, z: 0 });
    }
    return undefined;
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return this.commit(explosion.center);
  }

  continueDestruction(): undefined {
    return undefined;
  }

  private commit(center: Readonly<WorldVector3>): DestructionCommit {
    return {
      center: { ...center },
      revision: ++this.revision,
      dirtyChunks: [],
      removedVoxels: [],
      fragments: [],
      pendingStructureIds: [],
    };
  }
}

function hitAt(
  start: Readonly<WorldVector3>,
  end: Readonly<WorldVector3>,
  fraction: number,
  normal: Readonly<WorldVector3>,
): VoxelHit {
  const point = {
    x: start.x + (end.x - start.x) * fraction,
    y: start.y + (end.y - start.y) * fraction,
    z: start.z + (end.z - start.z) * fraction,
  };
  return {
    voxel: { x: Math.floor(point.x), y: Math.floor(point.y), z: Math.floor(point.z) },
    materialId: 1,
    point,
    normal: { ...normal },
    fraction,
    distance: Math.hypot(point.x - start.x, point.y - start.y, point.z - start.z),
    startsInside: false,
  };
}

function weaponTuning(
  trajectory: HostileProjectileTrajectory,
  damage: number,
  overrides: Partial<HostileWeaponConfig> = {},
): HostileWeaponConfig {
  return {
    detectionRange: 80,
    windupTicks: 1,
    cooldownTicks: 30,
    projectileSpeedPerTick: 2,
    projectileLifetimeTicks: 100,
    projectileDamage: damage,
    trajectory,
    burstCount: 1,
    burstIntervalTicks: 0,
    turnRateRadiansPerTick: trajectory === 'guided' ? 0.05 : 0,
    gravityPerTick: trajectory === 'ballistic' ? 0.08 : 0,
    blastRadius: trajectory === 'ballistic' ? 6 : 0,
    ...overrides,
  };
}

function modernConfig(
  overrides: Partial<Record<HostileWeaponKind, Partial<HostileWeaponConfig>>> = {},
  activeProjectileLimit = 64,
): CombatConfig {
  const profiles: Record<HostileWeaponKind, HostileWeaponConfig> = {
    'machine-gun': weaponTuning('straight', 3, { burstCount: 3, burstIntervalTicks: 2 }),
    autocannon: weaponTuning('straight', 6, { burstCount: 2, burstIntervalTicks: 3 }),
    'tank-shell': weaponTuning('straight', 14),
    manpad: weaponTuning('guided', 18),
    sam: weaponTuning('guided', 22),
    'air-to-air-missile': weaponTuning('guided', 16),
    mortar: weaponTuning('ballistic', 20),
  };
  for (const weapon of WEAPONS) profiles[weapon] = { ...profiles[weapon], ...overrides[weapon] };
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: DEFAULT_FLIGHT_CONFIG,
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon },
    rocket: { ...DEFAULT_COMBAT_CONFIG.rocket },
    threat: { ...DEFAULT_COMBAT_CONFIG.threat, activeProjectileLimit },
    hostileWeapons: profiles,
  };
}

function threat(id: string, weapon: HostileWeaponKind, position: Readonly<WorldVector3>): ThreatDefinition {
  return { id, hostileWeapon: weapon, position, radius: 1, armor: 20 };
}

describe('helicopter missile modes', () => {
  const config = { ...modernConfig(), aerial: AERIAL_THREAT_CONFIG, missileTargeting: true };
  const attackHelicopter = {
    id: 'enemy-heli',
    armor: 40,
    radius: 1.8,
    position: { x: 48, y: 7, z: 22 },
    aerial: {
      kind: 'helicopter-patrol',
      waypoints: [
        { x: 48, z: 22 },
        { x: 68, z: 22 },
      ],
    },
  } as const satisfies ThreatDefinition;
  const targeting = (session: ReturnType<typeof createCombatSession>) => {
    const snapshot = session.getSnapshot();
    if (snapshot.formatVersion !== '3.0.0') throw new Error('Expected missile-aware snapshot.');
    return snapshot.missileTargeting;
  };
  const guidedCommand = (
    tick: number,
    mode: GuidedMissileMode,
    aim: WorldVector3 | null,
    fireSecondary = true,
  ): SortieCommand => ({
    ...command(tick),
    input: { ...command(tick, { fireSecondary }).input, missileMode: mode, missileAimPoint: aim },
  });

  it('spends only the launched missile stock and cannot borrow when that stock is empty', () => {
    const stocks = { airToAirMissiles: 1, airToGroundMissiles: 2, rockets: 3 };
    const groundPosition = { x: 70, y: 1, z: 48 };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources: { ...BASE_DEFINITION.resources, ...stocks },
        resourceCapacities: { ...BASE_DEFINITION.resourceCapacities, ...stocks },
        threats: [
          { ...attackHelicopter, armor: 300, hostileWeapon: 'air-to-air-missile' },
          { id: 'armor', armor: 300, position: groundPosition, radius: 1, attackProfile: 'passive' },
        ],
      },
      new WeaponEnvironment(),
      {
        ...config,
        hostileWeapons: modernConfig({ 'air-to-air-missile': { detectionRange: 1 } }).hostileWeapons,
      },
    );
    const airStep = () => {
      const { tick, threats } = session.getSnapshot();
      const target = threats.find(({ id }) => id === attackHelicopter.id)!;
      return session.step(guidedCommand(tick + 1, 'guided-a2a', target.position));
    };
    for (let tick = 1; tick < 60; tick += 1) airStep();
    expect(session.getSnapshot().resources).toMatchObject(stocks);
    const airLaunch = airStep();
    expect(airLaunch.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'air-to-air-missile' }),
    );
    expect(airLaunch.snapshot.resources).toMatchObject({ ...stocks, airToAirMissiles: 0 });

    for (let tick = 1; tick < config.rocket.cooldownTicks; tick += 1) airStep();
    const emptyAttempt = airStep();
    expect(targeting(session)).toMatchObject({ targetId: attackHelicopter.id, acquiredTicks: 60 });
    expect(emptyAttempt.events.some(({ type }) => type === 'weapon-fired')).toBe(false);
    expect(emptyAttempt.snapshot.resources).toMatchObject({ ...stocks, airToAirMissiles: 0 });

    const groundStep = () =>
      session.step(guidedCommand(session.getSnapshot().tick + 1, 'guided-a2g', groundPosition));
    for (let tick = 1; tick < 60; tick += 1) groundStep();
    const groundLaunch = groundStep();
    expect(groundLaunch.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'air-to-ground-missile' }),
    );
    expect(groundLaunch.snapshot.resources).toMatchObject({
      ...stocks,
      airToAirMissiles: 0,
      airToGroundMissiles: 1,
    });

    for (let tick = 1; tick < config.rocket.cooldownTicks; tick += 1) {
      session.step(command(session.getSnapshot().tick + 1));
    }
    const rocketLaunch = session.step(command(session.getSnapshot().tick + 1, { fireSecondary: true }));
    expect(rocketLaunch.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'rocket' }),
    );
    expect(rocketLaunch.snapshot.resources).toMatchObject({
      rockets: 2,
      airToAirMissiles: 0,
      airToGroundMissiles: 1,
    });
    expect(validateContract('CombatSnapshot', rocketLaunch.snapshot)).toBe(true);
  });

  it('clamps each supplied stock and leaves guided ammunition unchanged when a cache does not include it', () => {
    const position = { ...BASE_DEFINITION.flightSpawn.position, y: config.flight.normalClearance };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        resources: { ...BASE_DEFINITION.resources, rockets: 1, airToAirMissiles: 0, airToGroundMissiles: 1 },
        resourceCapacities: {
          ...BASE_DEFINITION.resourceCapacities,
          rockets: 3,
          airToAirMissiles: 2,
          airToGroundMissiles: 4,
        },
        supplies: [
          {
            id: 'rocket-and-air-cache',
            position,
            radius: 3,
            interactionTicks: 1,
            resources: { rockets: 8, airToAirMissiles: 4 },
          },
          {
            id: 'ground-cache',
            position,
            radius: 3,
            interactionTicks: 2,
            resources: { airToGroundMissiles: 8 },
          },
        ],
      },
      new WeaponEnvironment(),
      { ...config, supplyMaximumClearance: 20 },
    );
    const collect = (tick: number) => session.step(command(tick, { hover: true, interact: true }));
    const first = collect(1);
    expect(first.events).toContainEqual(
      expect.objectContaining({ type: 'supply-collected', supplyId: 'rocket-and-air-cache' }),
    );
    expect(first.snapshot.resources).toMatchObject({
      rockets: 3,
      airToAirMissiles: 2,
      airToGroundMissiles: 1,
    });
    const second = collect(2);
    expect(second.events).toContainEqual(
      expect.objectContaining({ type: 'supply-collected', supplyId: 'ground-cache' }),
    );
    expect(second.snapshot.resources).toMatchObject({
      rockets: 3,
      airToAirMissiles: 2,
      airToGroundMissiles: 4,
    });
    expect(collect(3).events.some(({ type }) => type === 'supply-collected')).toBe(false);
  });

  it('rejects split missile stocks with incomplete or invalid capacities', () => {
    const resources = { ...BASE_DEFINITION.resources, airToAirMissiles: 2, airToGroundMissiles: 1 };
    const define = (resourceCapacities: CombatDefinition['resourceCapacities']) =>
      createCombatSession(
        { ...BASE_DEFINITION, resources, resourceCapacities },
        new WeaponEnvironment(),
        config,
      );
    expect(() => define(BASE_DEFINITION.resourceCapacities)).toThrow(/airToAirMissiles.*within capacity/);
    expect(() => define({ ...resources, airToGroundMissiles: 0 })).toThrow(
      /airToGroundMissiles.*within capacity/,
    );
    expect(() => define({ ...resources, airToAirMissiles: 2.5 })).toThrow(
      /airToAirMissiles.*within capacity/,
    );
  });

  it('filters target type, retains near misses, requires a fresh second after losing lock, and guides after release', () => {
    const session = createCombatSession(
      { ...BASE_DEFINITION, threats: [{ ...attackHelicopter, hostileWeapon: 'air-to-air-missile' }] },
      new WeaponEnvironment(),
      {
        ...config,
        hostileWeapons: modernConfig({ 'air-to-air-missile': { detectionRange: 1 } }).hostileWeapons,
      },
    );
    const aim = (offset = 0) => {
      const position = session.getSnapshot().threats[0]!.position;
      return { ...position, z: position.z + offset };
    };
    for (let tick = 1; tick <= 12; tick += 1) session.step(guidedCommand(tick, 'guided-a2g', aim()));
    expect(targeting(session)).toMatchObject({ targetId: null, acquiredTicks: 0 });

    for (let tick = 13; tick <= 22; tick += 1) session.step(guidedCommand(tick, 'guided-a2a', aim()));
    session.step(guidedCommand(23, 'guided-a2a', aim(3)));
    expect(targeting(session)).toMatchObject({ targetId: 'enemy-heli', acquiredTicks: 11 });
    session.step(guidedCommand(24, 'guided-a2a', aim(6)));
    expect(targeting(session)).toMatchObject({ targetId: null, acquiredTicks: 0 });

    for (let tick = 25; tick <= 83; tick += 1) session.step(guidedCommand(tick, 'guided-a2a', aim()));
    expect(targeting(session)).toMatchObject({ targetId: 'enemy-heli', acquiredTicks: 59 });
    expect(session.getSnapshot().resources.rockets).toBe(10);
    const launch = session.step(guidedCommand(84, 'guided-a2a', aim()));
    expect(launch.snapshot.resources.rockets).toBe(9);
    expect(launch.events).toContainEqual(
      expect.objectContaining({
        type: 'weapon-fired',
        weapon: 'air-to-air-missile',
        shooterId: 'player-one',
      }),
    );
    expect(launch.events.every((event) => validateContract('CombatEvent', event))).toBe(true);

    const firstVelocity = launch.snapshot.projectiles[0]!.velocity;
    const released = session.step(guidedCommand(85, 'guided-a2a', null, false));
    expect(targeting(session)).toMatchObject({ targetId: null, acquiredTicks: 0 });
    expect(released.snapshot.projectiles[0]!.velocity).not.toEqual(firstVelocity);
    const events = [];
    for (let tick = 86; tick <= 125; tick += 1) {
      events.push(...session.step(command(tick)).events);
    }
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'impact', weapon: 'air-to-air-missile', targetId: 'enemy-heli' }),
    );
    expect(session.getSnapshot().threats[0]!.armor).toBe(0);
    expect(validateContract('CombatSnapshot', session.getSnapshot())).toBe(true);
  });

  it('loses a ground lock behind cover and stops a guided shot at terrain while unguided fire is immediate', () => {
    const aim = { x: 70, y: 1, z: 48 };
    const environment = new WeaponEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'armored-target', armor: 50, position: aim, radius: 1, attackProfile: 'passive' }],
      },
      environment,
      config,
    );
    for (let tick = 1; tick <= 15; tick += 1) session.step(guidedCommand(tick, 'guided-a2g', aim));
    environment.cover = true;
    session.step(guidedCommand(16, 'guided-a2g', aim));
    expect(targeting(session)).toMatchObject({ targetId: null, acquiredTicks: 0 });
    environment.cover = false;
    for (let tick = 17; tick <= 75; tick += 1) session.step(guidedCommand(tick, 'guided-a2g', aim));
    expect(targeting(session)).toMatchObject({ targetId: 'armored-target', acquiredTicks: 59 });
    const launch = session.step(guidedCommand(76, 'guided-a2g', aim));
    expect(launch.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'air-to-ground-missile' }),
    );
    environment.cover = true;
    const blocked = session.step(guidedCommand(77, 'guided-a2g', aim));
    expect(blocked.events).toContainEqual(
      expect.objectContaining({ type: 'impact', weapon: 'air-to-ground-missile', targetId: null }),
    );
    expect(blocked.snapshot.threats[0]!.armor).toBe(50);
    environment.cover = false;
    for (let tick = 78; tick <= 105; tick += 1) session.step(command(tick));
    const untargeted = session.step(command(106, { fireSecondary: true }));
    expect(untargeted.events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'rocket' }),
    );
    expect(untargeted.snapshot.resources.rockets).toBe(8);
  });

  it('locks and guides to a vehicle hull below its actor position', () => {
    const position = { x: 70, y: 5, z: 48 };
    const hullPoint = { ...position, y: 1 };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'vehicle',
            armor: 50,
            position,
            radius: 5,
            attackProfile: 'passive',
            weaponHitBoxes: {
              height: 5,
              yaw: 0,
              pitch: 0,
              swivelYaw: 0,
              pivot: { x: 0, y: 0, z: 0 },
              boxes: [{ center: { x: 0, y: 1, z: 0 }, halfExtents: { x: 1, y: 0.5, z: 1 } }],
            },
          },
        ],
      },
      new WeaponEnvironment(),
      config,
    );

    session.step(guidedCommand(1, 'guided-a2g', position));
    expect(targeting(session)).toMatchObject({ targetId: null, targetPosition: null });
    for (let tick = 2; tick <= 60; tick += 1) {
      session.step(guidedCommand(tick, 'guided-a2g', hullPoint, false));
    }
    expect(targeting(session)).toMatchObject({
      targetId: 'vehicle',
      targetPosition: hullPoint,
      acquiredTicks: 59,
    });
    expect(session.step(guidedCommand(61, 'guided-a2g', hullPoint)).events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'air-to-ground-missile' }),
    );
    const events = [];
    for (let tick = 62; tick <= 100; tick += 1) {
      events.push(...session.step(command(tick)).events);
    }
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'impact',
        weapon: 'air-to-ground-missile',
        targetId: 'vehicle',
        position: { x: expect.closeTo(69), y: expect.closeTo(1, 0), z: expect.closeTo(48) },
      }),
    );
  });

  it('locks a named structure only when the first voxel belongs to it and clears the lock after destruction', () => {
    class StructureEnvironment extends WeaponEnvironment {
      intact = true;

      structureVoxelCount(id: string): number | undefined {
        return id === 'named-structure' ? Number(this.intact) : undefined;
      }

      structureContainsVoxel(id: string, voxel: VoxelHit['voxel']): boolean {
        return id === 'named-structure' && voxel.x === 70;
      }

      override traceTerrain(
        start: Readonly<WorldVector3>,
        end: Readonly<WorldVector3>,
      ): VoxelHit | undefined {
        if (this.cover || !this.intact || !(start.x < 70 && end.x >= 70)) {
          return super.traceTerrain(start, end);
        }
        return {
          ...hitAt(start, end, (70 - start.x) / (end.x - start.x), { x: -1, y: 0, z: 0 }),
          voxel: { x: 70, y: 2, z: 48 },
        };
      }

      override destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
        if (Math.abs(explosion.center.x - 70) < 0.1) this.intact = false;
        return super.destroyTerrain(explosion);
      }
    }

    const position = { x: 70.5, y: 2.5, z: 48 };
    const environment = new StructureEnvironment();
    const session = createCombatSession(
      { ...BASE_DEFINITION, missileGroundTargets: [{ id: 'named-structure', position }] },
      environment,
      config,
    );
    environment.cover = true;
    session.step(guidedCommand(1, 'guided-a2g', position));
    expect(targeting(session)?.targetId).toBeNull();
    environment.cover = false;
    for (let tick = 2; tick <= 60; tick += 1) session.step(guidedCommand(tick, 'guided-a2g', position));
    expect(targeting(session)).toMatchObject({ targetId: 'named-structure', acquiredTicks: 59 });
    expect(session.step(guidedCommand(61, 'guided-a2g', position)).events).toContainEqual(
      expect.objectContaining({ type: 'weapon-fired', weapon: 'air-to-ground-missile' }),
    );
    for (let tick = 62; tick <= 90; tick += 1) {
      session.step(guidedCommand(tick, 'guided-a2g', position, false));
    }
    expect(environment.structureVoxelCount('named-structure')).toBe(0);
    expect(targeting(session)).toMatchObject({ targetId: null, targetPosition: null, acquiredTicks: 0 });
  });

  it('telegraphs a CPU air lock and restarts the windup after sight is broken', () => {
    const environment = new WeaponEnvironment();
    const session = createCombatSession(
      { ...BASE_DEFINITION, threats: [{ ...attackHelicopter, hostileWeapon: 'air-to-air-missile' }] },
      environment,
      config,
    );
    for (let tick = 1; tick <= 30; tick += 1) session.step(command(tick));
    expect(targeting(session)?.hostileLockCount).toBe(1);
    environment.cover = true;
    session.step(command(31));
    expect(targeting(session)?.hostileLockCount).toBe(0);
    environment.cover = false;
    for (let tick = 32; tick <= 90; tick += 1) {
      expect(session.step(command(tick)).events).toEqual([]);
    }
    const launch = session.step(command(91));
    expect(launch.events).toContainEqual(
      expect.objectContaining({
        type: 'weapon-fired',
        shooterId: 'enemy-heli',
        weapon: 'air-to-air-missile',
      }),
    );
    expect(targeting(session)?.hostileLockCount).toBe(0);
  });

  it.each([false, true])('uses relay strike origins with model markers=%s', (useMarkers) => {
    const relay = { x: 48, y: 0, z: 48 };
    const weaponMuzzles = {
      points: [
        { x: -0.6, y: -0.2, z: 1 },
        { x: 0.6, y: -0.2, z: 1 },
      ],
      rockets: [
        { x: -0.8, y: 0, z: 0.5 },
        { x: 0.8, y: 0, z: 0.5 },
      ],
    };
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            ...attackHelicopter,
            hostileWeapon: 'air-to-air-missile',
            ...(useMarkers ? { weaponHitBoxes: MODEL_POSE, weaponMuzzles } : {}),
          },
          {
            id: 'slow-raider',
            armor: 20,
            radius: 0.5,
            position: { ...relay, x: 53, y: 0.5 },
            attackProfile: 'passive',
            patrol: { kind: 'scout-loop', speedPerTick: 0.01, waypoints: [{ x: 53, z: 48 }, relay] },
          },
        ],
        defense: {
          targetHealth: 80,
          targetId: 'allied-relay',
          position: relay,
          durationTicks: 120,
          activationRadius: 4,
          waves: [{ offsetTicks: 0, threatIds: ['slow-raider'] }],
        },
      },
      new WeaponEnvironment(),
      config,
    );
    const impacts = [];
    const firedWeapons = [];
    for (let tick = 1; tick <= 112; tick += 1) {
      const frame = session.step(command(tick));
      impacts.push(...frame.events.filter(({ type }) => type === 'impact'));
      if (tick < 91) expect(targeting(session)?.hostileLockCount).toBe(0);
      for (const shot of frame.events.filter((event) => event.type === 'weapon-fired')) {
        if (shot.weapon !== 'air-to-ground-missile' && shot.weapon !== 'air-to-ground-rocket') continue;
        firedWeapons.push(shot.weapon);
        const helicopter = frame.snapshot.threats.find(({ id }) => id === attackHelicopter.id)!;
        const marker =
          shot.weapon === 'air-to-ground-missile' ? weaponMuzzles.points[0]! : weaponMuzzles.rockets[0]!;
        const origin = useMarkers
          ? modelPointToWorld(helicopter.position, helicopter.weaponHitBoxes!, marker)
          : helicopter.position;
        expect(shot.origin).toEqual(origin);
        expect(helicopter.nextMuzzleIndex).toBe(useMarkers ? 1 : undefined);
        expect(frame.snapshot.projectiles.find(({ id }) => id === shot.projectileId)).toMatchObject({
          kind: shot.weapon,
          position: origin,
        });
      }
    }
    expect(firedWeapons).toEqual(['air-to-ground-missile', 'air-to-ground-rocket']);
    expect(impacts).toEqual([
      expect.objectContaining({
        weapon: 'air-to-ground-missile',
        shooterId: 'enemy-heli',
        targetId: 'allied-relay',
      }),
      expect.objectContaining({
        weapon: 'air-to-ground-rocket',
        shooterId: 'enemy-heli',
        targetId: 'allied-relay',
      }),
    ]);
    expect(impacts.every((impact) => validateContract('CombatEvent', impact))).toBe(true);
    expect(session.getSnapshot()).toMatchObject({
      defense: { phase: 'active', targetHealth: 60 },
      resources: { armor: 200 },
    });
  });
});

describe('typed hostile weapons', () => {
  it('launches every typed weapon with valid v2 events and leak-free v2 snapshots', () => {
    const threats = WEAPONS.map((weapon, index) =>
      threat(`hostile-${index}`, weapon, { x: 28 + index * 2, y: 1, z: 40 }),
    );
    const session = createCombatSession(
      { ...BASE_DEFINITION, threats },
      new WeaponEnvironment(),
      modernConfig(),
    );

    session.step(command(1));
    const fired = session.step(command(2));
    const launches = fired.events.filter((event) => event.type === 'weapon-fired');

    expect(launches.map((event) => event.weapon).sort()).toEqual([...WEAPONS].sort());
    expect(launches.every((event) => event.formatVersion === '2.0.0')).toBe(true);
    expect(launches.every((event) => validateContract('CombatEvent', event))).toBe(true);
    expect(fired.snapshot.formatVersion).toBe('2.0.0');
    expect(validateContract('CombatSnapshot', fired.snapshot)).toBe(true);
    expect(fired.snapshot.projectiles).toHaveLength(WEAPONS.length);
    for (const projectile of fired.snapshot.projectiles) {
      expect(Object.keys(projectile).sort()).toEqual(
        ['id', 'kind', 'ownerId', 'position', 'ticksRemaining', 'velocity'].sort(),
      );
    }
  });

  it('applies frozen per-weapon direct damage and preserves shooter attribution', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          threat('gunner-a', 'tank-shell', { x: 38, y: 1, z: 48 }),
          threat('gunner-b', 'tank-shell', { x: 58, y: 1, z: 48 }),
        ],
      },
      new WeaponEnvironment(),
      modernConfig({ 'tank-shell': { projectileSpeedPerTick: 20, projectileDamage: 14 } }),
    );

    session.step(command(1));
    const launched = session.step(command(2));
    expect(launched.events.filter((event) => event.type === 'weapon-fired')).toHaveLength(2);
    const hit = session.step(command(3));
    const impacts = hit.events.filter((event) => event.type === 'impact' && event.formatVersion === '2.0.0');

    expect(impacts).toHaveLength(2);
    expect(impacts.map((event) => event.shooterId).sort()).toEqual(['gunner-a', 'gunner-b']);
    expect(impacts.every((event) => event.projectileId.startsWith('tank-shell-'))).toBe(true);
    expect(hit.events.filter((event) => event.type === 'damage-applied')).toHaveLength(2);
    expect(hit.snapshot.resources.armor).toBe(172);
  });

  it('paces a three-round machine-gun burst through the shared projectile cap', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [threat('gunner', 'machine-gun', { x: 20, y: 1, z: 48 })],
      },
      new WeaponEnvironment(),
      modernConfig(
        {
          'machine-gun': {
            detectionRange: 35,
            projectileSpeedPerTick: 20,
            projectileLifetimeTicks: 2,
            burstCount: 3,
            burstIntervalTicks: 1,
          },
        },
        1,
      ),
    );

    const frames = [];
    for (let tick = 1; tick <= 6; tick += 1) frames.push(session.step(command(tick)));
    const projectileIds = frames.flatMap(({ events }) =>
      events.flatMap((event) =>
        event.type === 'weapon-fired' && event.formatVersion === '2.0.0' && event.weapon === 'machine-gun'
          ? [event.projectileId]
          : [],
      ),
    );

    expect(projectileIds).toEqual(['machine-gun-1', 'machine-gun-2', 'machine-gun-3']);
    expect(frames.every(({ snapshot }) => snapshot.projectiles.length <= 1)).toBe(true);
  });

  it('keeps individual muzzle cycles across typed bursts deferred by the projectile cap', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            ...threat('gunner-b', 'machine-gun', { x: 76, y: 1, z: 48 }),
            weaponHitBoxes: { ...MODEL_POSE, height: 1 },
            weaponMuzzles: {
              points: [
                { x: -1, y: 1, z: 2 },
                { x: 0, y: 1, z: 2 },
                { x: 1, y: 1, z: 2 },
              ],
            },
          },
          {
            ...threat('gunner-a', 'machine-gun', { x: 20, y: 1, z: 48 }),
            weaponHitBoxes: { ...MODEL_POSE, height: 1 },
            weaponMuzzles: {
              points: [
                { x: -1, y: 1, z: 2 },
                { x: 1, y: 1, z: 2 },
              ],
            },
          },
        ],
      },
      new WeaponEnvironment(),
      modernConfig(
        {
          'machine-gun': {
            detectionRange: 35,
            projectileSpeedPerTick: 20,
            projectileLifetimeTicks: 2,
            burstCount: 3,
            burstIntervalTicks: 1,
          },
        },
        2,
      ),
    );

    for (let tick = 1; tick <= 6; tick += 1) {
      const { events, snapshot } = session.step(command(tick));
      expect(validateContract('CombatSnapshot', snapshot)).toBe(true);
      const shots = events.filter((event) => event.type === 'weapon-fired');
      if (tick % 2 !== 0) {
        expect(shots).toEqual([]);
        continue;
      }

      const burstIndex = tick / 2 - 1;
      const aOrigin = { x: 22, y: 1, z: burstIndex === 1 ? 47 : 49 };
      const bOrigin = { x: 74, y: 1, z: 47 + burstIndex };
      expect(shots).toEqual([
        expect.objectContaining({ shooterId: 'gunner-a', weapon: 'machine-gun', origin: aOrigin }),
        expect.objectContaining({ shooterId: 'gunner-b', weapon: 'machine-gun', origin: bOrigin }),
      ]);
      expect(snapshot.threats.map(({ nextMuzzleIndex }) => nextMuzzleIndex)).toEqual([
        (burstIndex + 1) % 2,
        (burstIndex + 1) % 3,
      ]);
      expect(snapshot.projectiles).toEqual([
        expect.objectContaining({ id: shots[0]!.projectileId, position: aOrigin }),
        expect.objectContaining({ id: shots[1]!.projectileId, position: bOrigin }),
      ]);
    }
  });

  it('lets an aerial threat carry and launch a typed air-to-air weapon', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            ...threat('gunship', 'air-to-air-missile', { x: 38, y: 8, z: 48 }),
            aerial: {
              kind: 'helicopter-patrol',
              waypoints: [
                { x: 38, z: 48 },
                { x: 38, z: 28 },
              ],
            },
          },
        ],
      },
      new WeaponEnvironment(),
      { ...modernConfig(), aerial: AERIAL_THREAT_CONFIG },
    );

    session.step(command(1));
    expect(session.step(command(2)).events).toContainEqual(
      expect.objectContaining({
        formatVersion: '2.0.0',
        type: 'weapon-fired',
        weapon: 'air-to-air-missile',
        shooterId: 'gunship',
      }),
    );
  });

  it('expires a missed straight shot and replays guided pursuit deterministically', () => {
    const expiring = createCombatSession(
      { ...BASE_DEFINITION, threats: [threat('gunner', 'tank-shell', { x: 20, y: 1, z: 48 })] },
      new WeaponEnvironment(),
      modernConfig({
        'tank-shell': {
          detectionRange: 30,
          projectileSpeedPerTick: 1,
          projectileLifetimeTicks: 30,
          cooldownTicks: 100,
        },
      }),
    );
    expiring.step(command(1));
    expiring.step(command(2));
    let expired = expiring.step(command(3, { move: { x: 0, z: 1 } }));
    for (let tick = 4; tick <= 33; tick += 1) {
      expired = expiring.step(command(tick, { move: { x: 0, z: 1 } }));
    }
    expect(expired.snapshot.projectiles).toHaveLength(0);
    expect(expired.snapshot.resources.armor).toBe(200);

    const definition = {
      ...BASE_DEFINITION,
      threats: [threat('launcher', 'manpad', { x: 30, y: 1, z: 48 })],
    };
    const first = createCombatSession(definition, new WeaponEnvironment(), modernConfig());
    const second = createCombatSession(definition, new WeaponEnvironment(), modernConfig());
    for (let tick = 1; tick <= 12; tick += 1) {
      const next = command(tick, { move: { x: 0, z: tick % 2 === 0 ? 1 : -1 } });
      expect(first.step(next)).toEqual(second.step(next));
    }
  });

  it('limits missile turning and permits lateral flight to evade a finite-lifetime MANPAD', () => {
    const turnLimit = 0.025;
    const definition = {
      ...BASE_DEFINITION,
      threats: [threat('launcher', 'manpad', { x: 20, y: 1, z: 48 })],
    };
    const config = modernConfig({
      manpad: {
        detectionRange: 42,
        projectileSpeedPerTick: 0.42,
        projectileLifetimeTicks: 105,
        cooldownTicks: 180,
        turnRateRadiansPerTick: turnLimit,
      },
    });
    const stationary = createCombatSession(definition, new WeaponEnvironment(), config);
    const evading = createCombatSession(definition, new WeaponEnvironment(), config);
    stationary.step(command(1));
    evading.step(command(1));
    stationary.step(command(2));
    let previous = evading.step(command(2)).snapshot.projectiles[0]!.velocity;
    let largestTurn = 0;
    for (let tick = 3; tick <= 110; tick += 1) {
      stationary.step(command(tick));
      const projectile = evading.step(command(tick, { move: { x: 0, z: 1 } })).snapshot.projectiles[0];
      if (!projectile) continue;
      const next = projectile.velocity;
      const dot =
        (previous.x * next.x + previous.y * next.y + previous.z * next.z) /
        (Math.hypot(previous.x, previous.y, previous.z) * Math.hypot(next.x, next.y, next.z));
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      largestTurn = Math.max(largestTurn, angle);
      expect(angle).toBeLessThanOrEqual(turnLimit + 1e-5);
      previous = next;
    }
    expect(largestTurn).toBeGreaterThan(0.001);
    expect(stationary.getSnapshot().resources.armor).toBe(182);
    expect(evading.getSnapshot().resources.armor).toBe(200);
    expect(evading.getSnapshot().projectiles).toHaveLength(0);
  });

  it('keeps a projectile alive after its unsupported shooter is destroyed', () => {
    const environment = new WeaponEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [threat('tank', 'tank-shell', { x: 38, y: 1, z: 48 })],
      },
      environment,
      modernConfig({ 'tank-shell': { projectileSpeedPerTick: 2 } }),
    );

    session.step(command(1));
    session.step(command(2));
    environment.surface = -10;
    const destroyed = session.step(command(3));
    expect(destroyed.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'tank' }),
    );
    expect(destroyed.snapshot.projectiles).toHaveLength(1);

    let impactShooter: string | undefined;
    for (let tick = 4; tick <= 8; tick += 1) {
      const frame = session.step(command(tick));
      const impact = frame.events.find((event) => event.type === 'impact');
      if (impact?.type === 'impact' && impact.formatVersion === '2.0.0') impactShooter = impact.shooterId;
    }
    expect(impactShooter).toBe('tank');
  });

  it('captures mortar ground height, applies 3D radial damage, and respects cover at impact', () => {
    const exposedEnvironment = new WeaponEnvironment();
    const exposed = createCombatSession(
      { ...BASE_DEFINITION, threats: [threat('mortar', 'mortar', { x: 42, y: 1, z: 48 })] },
      exposedEnvironment,
      modernConfig({ mortar: { projectileSpeedPerTick: 1, gravityPerTick: 0.2, blastRadius: 20 } }),
    );
    exposed.step(command(1));
    exposed.step(command(2));

    let exposedImpact: ReturnType<typeof exposed.step> | undefined;
    for (let tick = 3; tick <= 20; tick += 1) {
      const frame = exposed.step(command(tick));
      if (frame.events.some((event) => event.type === 'impact')) {
        exposedImpact = frame;
        break;
      }
    }
    const impact = exposedImpact?.events.find((event) => event.type === 'impact');
    expect(impact).toMatchObject({ type: 'impact', weapon: 'mortar', shooterId: 'mortar' });
    if (impact?.type === 'impact') expect(impact.position.y).toBeCloseTo(0);
    expect(exposedImpact?.snapshot.resources.armor).toBeLessThan(200);

    const coveredEnvironment = new WeaponEnvironment();
    const covered = createCombatSession(
      { ...BASE_DEFINITION, threats: [threat('mortar', 'mortar', { x: 42, y: 1, z: 48 })] },
      coveredEnvironment,
      modernConfig({ mortar: { projectileSpeedPerTick: 1, gravityPerTick: 0.2, blastRadius: 20 } }),
    );
    covered.step(command(1));
    covered.step(command(2));
    coveredEnvironment.cover = true;
    for (let tick = 3; tick <= 20; tick += 1) covered.step(command(tick));
    expect(covered.getSnapshot().resources.armor).toBe(200);
  });

  it('makes a six-unit mortar blast dangerous to low hover while cruise altitude stays outside the blast', () => {
    const outcomes = [true, false].map((hover) => {
      const session = createCombatSession(
        {
          ...BASE_DEFINITION,
          flightSpawn: { ...BASE_DEFINITION.flightSpawn, position: { x: 48, y: hover ? 2.5 : 8, z: 48 } },
          threats: [threat('mortar', 'mortar', { x: 42, y: 1, z: 48 })],
        },
        new WeaponEnvironment(),
        modernConfig({
          mortar: {
            projectileSpeedPerTick: 1,
            gravityPerTick: 0.2,
            blastRadius: 6,
            windupTicks: 120,
            cooldownTicks: 180,
          },
        }),
      );
      const impacts = [];
      for (let tick = 1; tick <= 150; tick += 1) {
        impacts.push(
          ...session.step(command(tick, { hover })).events.filter((event) => event.type === 'impact'),
        );
      }
      expect(impacts).toHaveLength(1);
      return session.getSnapshot().resources.armor;
    });
    expect(outcomes[0]).toBeLessThan(195);
    expect(outcomes[1]).toBe(200);
  });

  it('leaves the legacy enemy-round snapshot and event format unchanged', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [{ id: 'legacy', position: { x: 40, y: 1, z: 48 }, radius: 1, armor: 20 }],
      },
      new WeaponEnvironment(),
      {
        ...DEFAULT_COMBAT_CONFIG,
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, windupTicks: 1 },
      },
    );
    session.step(command(1));
    const fired = session.step(command(2));

    expect(fired.snapshot.formatVersion).toBe('1.0.0');
    expect(fired.events).toContainEqual(
      expect.objectContaining({
        formatVersion: '1.0.0',
        type: 'weapon-fired',
        weapon: 'enemy-round',
        projectileId: 'enemy-round-1',
      }),
    );
  });

  it('keeps explicitly passive modern actors passive and requires loadouts for active actors', () => {
    const passiveDefinition: CombatDefinition = {
      ...BASE_DEFINITION,
      threats: [
        {
          id: 'supply-truck',
          position: { x: 40, y: 1, z: 48 },
          radius: 1,
          armor: 20,
          attackProfile: 'passive',
        },
      ],
    };
    const passive = createCombatSession(passiveDefinition, new WeaponEnvironment(), modernConfig());
    for (let tick = 1; tick <= 5; tick += 1) {
      expect(passive.step(command(tick)).events.some((event) => event.type === 'weapon-fired')).toBe(false);
    }
    expect(passive.getSnapshot().formatVersion).toBe('2.0.0');

    expect(() =>
      createCombatSession(
        {
          ...BASE_DEFINITION,
          threats: [{ id: 'unarmed-active', position: { x: 40, y: 1, z: 48 }, radius: 1, armor: 20 }],
        },
        new WeaponEnvironment(),
        modernConfig(),
      ),
    ).toThrow(/requires a typed hostile weapon/);
  });
});
