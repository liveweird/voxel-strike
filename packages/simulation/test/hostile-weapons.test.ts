import { describe, expect, it } from 'vitest';
import {
  validateContract,
  type FlightInput,
  type HostileWeaponKind,
  type SortieCommand,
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
