import { describe, expect, it } from 'vitest';
import {
  validateContract,
  type CombatSnapshot,
  type CountermeasureSnapshot,
  type FlightInput,
  type HostileWeaponKind,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';

import { DEFAULT_FLIGHT_CONFIG } from '../src/config.js';
import { DEFAULT_COMBAT_CONFIG } from '../src/combat/config.js';
import { createCombatSession } from '../src/combat/session.js';
import type {
  CombatConfig,
  CombatDefinition,
  CombatEnvironment,
  CountermeasureConfig,
  DestructionCommit,
  HostileProjectileTrajectory,
  HostileWeaponConfig,
} from '../src/combat/types.js';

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
  flightSpawn: { playerId: 'player-one', position: { x: 48, y: 8, z: 48 } },
  resources: { armor: 200, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 200, fuelTicks: 1_000, cannonAmmo: 100, rockets: 10 },
};

class CountermeasureEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 96, minZ: 0, maxZ: 96 };

  surfaceHeight(): number {
    return 0;
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    void start;
    void end;
    return undefined;
  }

  destroyTerrain({ center }: { center: Readonly<WorldVector3> }): DestructionCommit {
    return {
      center: { ...center },
      revision: 1,
      dirtyChunks: [],
      removedVoxels: [],
      fragments: [],
      pendingStructureIds: [],
    };
  }

  continueDestruction(): undefined {
    return undefined;
  }
}

class CountermeasureTerrainEnvironment extends CountermeasureEnvironment {
  terrainFraction: number | null = null;

  override traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    const fraction = this.terrainFraction;
    if (fraction === null) return undefined;
    const point = {
      x: start.x + (end.x - start.x) * fraction,
      y: start.y + (end.y - start.y) * fraction,
      z: start.z + (end.z - start.z) * fraction,
    };
    return {
      voxel: { x: Math.floor(point.x), y: Math.floor(point.y), z: Math.floor(point.z) },
      materialId: 1,
      point,
      normal: { x: 0, y: 1, z: 0 },
      fraction,
      distance: Math.hypot(point.x - start.x, point.y - start.y, point.z - start.z),
      startsInside: false,
    };
  }
}

function command(
  tick: number,
  options: { deploy?: true; flight?: Partial<FlightInput> } = {},
): SortieCommand {
  return {
    formatVersion: '1.0.0',
    type: 'sortie-input',
    tick,
    playerId: 'player-one',
    input: {
      flight: { ...IDLE, ...options.flight },
      aimPoint: null,
      ...(options.deploy ? { deployCountermeasure: true as const } : {}),
    },
  };
}

function weapon(
  trajectory: HostileProjectileTrajectory,
  overrides: Partial<HostileWeaponConfig> = {},
): HostileWeaponConfig {
  return {
    detectionRange: 80,
    windupTicks: 1,
    cooldownTicks: 30,
    projectileSpeedPerTick: 1,
    projectileLifetimeTicks: 100,
    projectileDamage: 20,
    trajectory,
    burstCount: 1,
    burstIntervalTicks: 0,
    turnRateRadiansPerTick: trajectory === 'guided' ? Math.PI : 0,
    gravityPerTick: trajectory === 'ballistic' ? 0.01 : 0,
    blastRadius: trajectory === 'ballistic' ? 4 : 0,
    ...overrides,
  };
}

function combatConfig(
  countermeasures: CountermeasureConfig,
  weaponOverrides: Partial<Record<HostileWeaponKind, Partial<HostileWeaponConfig>>> = {},
): CombatConfig {
  const hostileWeapons: Record<HostileWeaponKind, HostileWeaponConfig> = {
    'machine-gun': weapon('straight'),
    autocannon: weapon('straight'),
    'tank-shell': weapon('straight'),
    manpad: weapon('guided'),
    sam: weapon('guided'),
    'air-to-air-missile': weapon('guided'),
    mortar: weapon('ballistic'),
  };
  for (const [kind, tuning] of Object.entries(weaponOverrides)) {
    hostileWeapons[kind as HostileWeaponKind] = {
      ...hostileWeapons[kind as HostileWeaponKind],
      ...tuning,
    };
  }
  return {
    ...DEFAULT_COMBAT_CONFIG,
    flight: DEFAULT_FLIGHT_CONFIG,
    cannon: { ...DEFAULT_COMBAT_CONFIG.cannon },
    rocket: { ...DEFAULT_COMBAT_CONFIG.rocket },
    threat: { ...DEFAULT_COMBAT_CONFIG.threat, activeProjectileLimit: 64 },
    supplyMaximumSpeed: 100,
    supplyMaximumClearance: 20,
    hostileWeapons,
    countermeasures,
  };
}

function tuning(overrides: Partial<CountermeasureConfig> = {}): CountermeasureConfig {
  return {
    initialCharges: 3,
    maxCharges: 3,
    cooldownTicks: 4,
    durationTicks: 3,
    attractionRadius: 42,
    warningRadius: 42,
    supplyCharges: {},
    ...overrides,
  };
}

function countermeasures(snapshot: CombatSnapshot): CountermeasureSnapshot {
  if (!('countermeasures' in snapshot) || !snapshot.countermeasures) {
    throw new Error('Expected a countermeasure snapshot.');
  }
  return snapshot.countermeasures;
}

describe('fictional arcade countermeasures', () => {
  it('rejects deployment under old rules before mutating the session', () => {
    const environment = new CountermeasureEnvironment();
    const session = createCombatSession(BASE_DEFINITION, environment);
    const before = session.getSnapshot();

    expect(() => session.step(command(1, { deploy: true }))).toThrow(/requires countermeasure/);
    expect(session.getSnapshot()).toEqual(before);
  });

  it('tracks warnings, latches only eligible guided missiles, observes cooldown, and expires deterministically', () => {
    const definition: CombatDefinition = {
      ...BASE_DEFINITION,
      threats: [
        {
          id: 'guided-launcher',
          position: { x: 48, y: 1, z: 30 },
          radius: 1,
          armor: 20,
          hostileWeapon: 'manpad',
        },
        { id: 'gunner', position: { x: 42, y: 1, z: 30 }, radius: 1, armor: 20, hostileWeapon: 'tank-shell' },
      ],
    };
    const session = createCombatSession(definition, new CountermeasureEnvironment(), combatConfig(tuning()));

    session.step(command(1));
    const launched = session.step(command(2));
    expect(countermeasures(launched.snapshot).incoming).toBe(1);

    const deployed = session.step(command(3, { deploy: true }));
    expect(countermeasures(deployed.snapshot)).toMatchObject({
      charges: 2,
      readyAtTick: 7,
      incoming: 0,
      decoy: {
        deployedAtTick: 3,
        expiresAtTick: 6,
        divertedProjectileIds: [expect.stringMatching(/^manpad-/)],
      },
    });
    expect(validateContract('CombatSnapshot', deployed.snapshot)).toBe(true);

    const coolingDown = session.step(command(4, { deploy: true }));
    expect(countermeasures(coolingDown.snapshot).charges).toBe(2);
    session.step(command(5));
    const expired = session.step(command(6));
    expect(countermeasures(expired.snapshot).decoy).toBeNull();

    const ready = session.step(command(7, { deploy: true }));
    expect(countermeasures(ready.snapshot).charges).toBe(1);
    expect(countermeasures(ready.snapshot).decoy?.deployedAtTick).toBe(7);
  });

  it('leaves guided missiles launched after deployment on the incoming warning', () => {
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'repeat-launcher',
            position: { x: 48, y: 1, z: 30 },
            radius: 1,
            armor: 20,
            hostileWeapon: 'manpad',
          },
        ],
      },
      new CountermeasureEnvironment(),
      combatConfig(tuning({ cooldownTicks: 8, durationTicks: 8 }), {
        manpad: { cooldownTicks: 2 },
      }),
    );

    session.step(command(1));
    session.step(command(2));
    const deployed = session.step(command(3, { deploy: true }));
    const firstLock = countermeasures(deployed.snapshot).decoy?.divertedProjectileIds[0];
    session.step(command(4));
    const relaunched = session.step(command(5));
    const status = countermeasures(relaunched.snapshot);

    expect(status.incoming).toBe(1);
    expect(status.decoy?.divertedProjectileIds).toEqual([firstLock]);
    expect(relaunched.snapshot.projectiles).toHaveLength(2);
  });

  it('caps the incoming warning at the contract maximum with thirteen live guided missiles', () => {
    const threats = Array.from({ length: 13 }, (_, index) => ({
      id: `launcher-${index.toString().padStart(2, '0')}`,
      position: { x: 40 + (index % 5), y: 1, z: 30 + Math.floor(index / 5) },
      radius: 1,
      armor: 20,
      hostileWeapon: 'manpad' as const,
    }));
    const session = createCombatSession(
      { ...BASE_DEFINITION, threats },
      new CountermeasureEnvironment(),
      combatConfig(tuning()),
    );

    session.step(command(1));
    const launched = session.step(command(2));

    expect(launched.snapshot.projectiles).toHaveLength(13);
    expect(countermeasures(launched.snapshot).incoming).toBe(12);
    expect(validateContract('CombatSnapshot', launched.snapshot)).toBe(true);
  });

  it('uses the nearest swept impact so a decoy can intercept harmlessly without granting player invulnerability', () => {
    const evasive = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'side-launcher',
            position: { x: 48, y: 1, z: 30 },
            radius: 1,
            armor: 20,
            hostileWeapon: 'sam',
          },
        ],
      },
      new CountermeasureEnvironment(),
      combatConfig(tuning({ cooldownTicks: 20, durationTicks: 20 }), {
        sam: { projectileSpeedPerTick: 4, projectileLifetimeTicks: 30 },
      }),
    );
    evasive.step(command(1));
    evasive.step(command(2));
    let harmlessImpact = false;
    for (let tick = 3; tick <= 10; tick += 1) {
      const frame = evasive.step(command(tick, tick === 3 ? { deploy: true } : {}));
      harmlessImpact ||= frame.events.some(
        (event) => event.type === 'impact' && event.weapon === 'sam' && event.targetId === null,
      );
    }
    expect(harmlessImpact).toBe(true);
    expect(evasive.getSnapshot().resources.armor).toBe(200);
    expect(countermeasures(evasive.getSnapshot()).decoy?.divertedProjectileIds).toEqual([]);

    const crossing = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'line-launcher',
            position: { x: 30, y: 1, z: 48 },
            radius: 1,
            armor: 20,
            hostileWeapon: 'sam',
          },
        ],
      },
      new CountermeasureEnvironment(),
      combatConfig(tuning({ cooldownTicks: 20, durationTicks: 20 }), {
        sam: { projectileSpeedPerTick: 4, projectileLifetimeTicks: 30 },
      }),
    );
    crossing.step(command(1));
    crossing.step(command(2));
    for (let tick = 3; tick <= 10; tick += 1) {
      crossing.step(command(tick, tick === 3 ? { deploy: true } : {}));
    }
    expect(crossing.getSnapshot().resources.armor).toBe(180);
  });

  it('lets closer terrain preempt a decoy on the same projectile sweep', () => {
    const environment = new CountermeasureTerrainEnvironment();
    const session = createCombatSession(
      {
        ...BASE_DEFINITION,
        threats: [
          {
            id: 'terrain-launcher',
            position: { x: 48, y: 1, z: 44 },
            radius: 1,
            armor: 20,
            hostileWeapon: 'sam',
          },
        ],
      },
      environment,
      combatConfig(tuning({ cooldownTicks: 20, durationTicks: 20 }), {
        sam: { projectileSpeedPerTick: 10, projectileLifetimeTicks: 10 },
      }),
    );
    session.step(command(1));
    const launched = session.step(command(2));
    const projectileStart = launched.snapshot.projectiles[0]!.position;
    environment.terrainFraction = 0.1;

    const intercepted = session.step(command(3, { deploy: true }));
    const impact = intercepted.events.find((event) => event.type === 'impact' && event.weapon === 'sam');
    expect(impact).toMatchObject({ type: 'impact', targetId: null });
    if (impact?.type !== 'impact') throw new Error('Expected the terrain impact event.');
    expect(
      Math.hypot(
        impact.position.x - projectileStart.x,
        impact.position.y - projectileStart.y,
        impact.position.z - projectileStart.z,
      ),
    ).toBeCloseTo(1);
    expect(intercepted.snapshot.projectiles).toHaveLength(0);
    expect(countermeasures(intercepted.snapshot).decoy?.divertedProjectileIds).toEqual([]);
  });

  it('replenishes designated charges through one-time ground cache collection and caps inventory', () => {
    const supplies = ['supply-forward', 'supply-deep'].map((id) => ({
      id,
      position: { x: 48, y: 8, z: 48 },
      radius: 3,
      interactionTicks: 1,
      resources: {},
    }));
    const session = createCombatSession(
      { ...BASE_DEFINITION, supplies },
      new CountermeasureEnvironment(),
      combatConfig(
        tuning({
          initialCharges: 2,
          supplyCharges: { 'supply-forward': 1, 'supply-deep': 1 },
        }),
      ),
    );

    const collected = session.step(command(1, { deploy: true, flight: { hover: true, interact: true } }));
    expect(collected.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(2);
    expect(countermeasures(collected.snapshot).charges).toBe(3);

    const after = session.step(command(2, { flight: { hover: true, interact: true } }));
    expect(after.events.filter(({ type }) => type === 'supply-collected')).toHaveLength(0);
    expect(countermeasures(after.snapshot).charges).toBe(3);
  });
});
