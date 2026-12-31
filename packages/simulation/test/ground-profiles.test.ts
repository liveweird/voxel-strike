import {
  CONTRACT_FORMAT_VERSION,
  validateContract,
  type FlightInput,
  type SortieCommand,
  type WorldVector3,
} from '@voxel-strike/contracts';
import type { VoxelHit } from '@voxel-strike/voxels';
import { describe, expect, it } from 'vitest';

import {
  AERIAL_THREAT_CONFIG,
  DEFAULT_COMBAT_CONFIG,
  createCombatSession,
  type CombatConfig,
  type CombatDefinition,
  type CombatEnvironment,
  type DestructionCommit,
  type ThreatAttackConfig,
} from '../src/index.js';

const PLAYER = 'player-one';
const IDLE: FlightInput = {
  move: { x: 0, z: 0 },
  aim: { x: 0, z: 0 },
  hover: false,
  firePrimary: false,
  fireSecondary: false,
  interact: false,
};
const BASE: CombatDefinition = {
  playerId: PLAYER,
  flightSpawn: { playerId: PLAYER, position: { x: 10, y: 10, z: 10 } },
  resources: { armor: 100, fuelTicks: 2_000, cannonAmmo: 100, rockets: 10 },
  resourceCapacities: { armor: 100, fuelTicks: 2_000, cannonAmmo: 100, rockets: 10 },
};
const ARMORED_PROFILE: ThreatAttackConfig = {
  detectionRange: 80,
  windupTicks: 1,
  cooldownTicks: 20,
  projectileSpeedPerTick: 4,
  projectileLifetimeTicks: 30,
  projectileDamage: 23,
};

class GroundEnvironment implements CombatEnvironment {
  readonly bounds = { minX: 0, maxX: 64, minZ: 0, maxZ: 64 };
  readonly terrainCellSize = 1 as const;
  readonly surfaces = new Map<string, number | undefined>();
  blocked = false;

  surfaceHeight(x: number, z: number): number | undefined {
    const key = `${Math.floor(x)},${Math.floor(z)}`;
    return this.surfaces.has(key) ? this.surfaces.get(key) : 0;
  }

  sweepTerrain() {
    return undefined;
  }

  traceTerrain(start: Readonly<WorldVector3>, end: Readonly<WorldVector3>): VoxelHit | undefined {
    if (!this.blocked) return undefined;
    return {
      voxel: { x: 15, y: 1, z: 10 },
      materialId: 1,
      point: {
        x: (start.x + end.x) / 2,
        y: (start.y + end.y) / 2,
        z: (start.z + end.z) / 2,
      },
      normal: { x: 1, y: 0, z: 0 },
      fraction: 0.5,
      distance: 1,
      startsInside: false,
    };
  }

  destroyTerrain(explosion: { center: Readonly<WorldVector3> }): DestructionCommit {
    return emptyCommit(explosion.center);
  }

  continueDestruction(): DestructionCommit | undefined {
    return undefined;
  }

  setSurface(x: number, z: number, value: number | undefined): void {
    this.surfaces.set(`${Math.floor(x)},${Math.floor(z)}`, value);
  }
}

describe('ground threat attack profiles', () => {
  it('retains the resolved projectile damage after its profiled shooter is destroyed', () => {
    const environment = new GroundEnvironment();
    const authoredProfile = { ...ARMORED_PROFILE };
    const session = createCombatSession(
      definitionWithThreat({ attackProfile: 'armored', armor: 10 }),
      environment,
      profileConfig(authoredProfile, {
        cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
      }),
    );
    authoredProfile.projectileDamage = 99;

    session.step(command(1));
    const fired = session.step(command(2));
    expect(fired.snapshot.projectiles).toHaveLength(1);
    expect(fired.snapshot.projectiles[0]).not.toHaveProperty('damage');
    expect(validateContract('CombatSnapshot', fired.snapshot)).toBe(true);

    const killed = session.step(command(3, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(killed.snapshot.threats[0]?.armor).toBe(0);

    const laterEvents = [];
    for (let tick = 4; tick <= 8; tick += 1) laterEvents.push(...session.step(command(tick)).events);
    expect(laterEvents).toContainEqual(
      expect.objectContaining({ type: 'damage-applied', targetId: PLAYER, amount: 23 }),
    );
    expect(session.getSnapshot().resources.armor).toBe(77);
  });

  it('rejects missing, invalid and unknown attack profile tuning', () => {
    const definition = definitionWithThreat({ attackProfile: 'armored' });
    expect(() => createCombatSession(definition, new GroundEnvironment())).toThrow(/profile.*missing/);
    expect(() =>
      createCombatSession(
        definition,
        new GroundEnvironment(),
        profileConfig({
          ...ARMORED_PROFILE,
          projectileDamage: 0,
        }),
      ),
    ).toThrow(/profile.*invalid/);
    expect(() =>
      createCombatSession(definition, new GroundEnvironment(), {
        ...profileConfig(ARMORED_PROFILE),
        threatProfiles: {
          armored: ARMORED_PROFILE,
          unknown: ARMORED_PROFILE,
        } as CombatConfig['threatProfiles'],
      }),
    ).toThrow(/unknown.*unsupported/);
  });

  it('keeps passive actors supported and targetable without ever acquiring or firing', () => {
    const session = createCombatSession(
      definitionWithThreat({ attackProfile: 'passive', armor: 10 }),
      new GroundEnvironment(),
      profileConfig(ARMORED_PROFILE, {
        cannon: { ...DEFAULT_COMBAT_CONFIG.cannon, damage: 10 },
      }),
    );
    for (let tick = 1; tick <= 20; tick += 1) {
      const frame = session.step(command(tick));
      expect(frame.snapshot.threats[0]).toMatchObject({ aimingAt: null, windupTicksRemaining: 0 });
      expect(frame.events).not.toContainEqual(
        expect.objectContaining({ type: 'weapon-fired', shooterId: 'ground-one' }),
      );
    }
    const killed = session.step(command(21, { firePrimary: true }, { x: 20, y: 1, z: 10 }));
    expect(killed.snapshot.threats[0]?.armor).toBe(0);
  });

  it('keeps profile actors behind cover and applies the global projectile cap in stable order', () => {
    const environment = new GroundEnvironment();
    environment.blocked = true;
    const definition: CombatDefinition = {
      ...BASE,
      threats: [
        groundThreat('ground-b', 21, { attackProfile: 'armored' }),
        groundThreat('ground-a', 20, { attackProfile: 'armored' }),
      ],
    };
    const session = createCombatSession(
      definition,
      environment,
      profileConfig(ARMORED_PROFILE, {
        threat: { ...DEFAULT_COMBAT_CONFIG.threat, activeProjectileLimit: 1 },
        threatProfiles: {
          armored: { ...ARMORED_PROFILE, projectileSpeedPerTick: 0.1 },
        },
      }),
    );
    session.step(command(1));
    expect(session.step(command(2)).snapshot.projectiles).toHaveLength(0);

    environment.blocked = false;
    session.step(command(3));
    const fired = session.step(command(4));
    expect(fired.snapshot.projectiles).toHaveLength(1);
    expect(fired.snapshot.projectiles[0]?.ownerId).toBe('ground-a');
  });

  it('uses profile cooldown and projectile lifetime independently of global attack tuning', () => {
    const profile = {
      ...ARMORED_PROFILE,
      cooldownTicks: 5,
      projectileSpeedPerTick: 0.1,
      projectileLifetimeTicks: 3,
    };
    const session = createCombatSession(
      definitionWithThreat({ attackProfile: 'armored' }),
      new GroundEnvironment(),
      profileConfig(profile),
    );
    const firingTicks: number[] = [];
    for (let tick = 1; tick <= 8; tick += 1) {
      const frame = session.step(command(tick));
      if (frame.events.some((event) => event.type === 'weapon-fired')) firingTicks.push(tick);
      if (tick === 5) expect(frame.snapshot.projectiles).toHaveLength(0);
    }
    expect(firingTicks).toEqual([2, 8]);
  });

  it('rejects ground-only extensions on aerial threats and invalid footprints', () => {
    const aerial: CombatDefinition = {
      ...BASE,
      threats: [
        {
          ...groundThreat('air-one', 12, { attackProfile: 'armored' }),
          position: { x: 12, y: 9, z: 12 },
          aerial: {
            kind: 'helicopter-patrol',
            waypoints: [
              { x: 12, z: 12 },
              { x: 40, z: 12 },
            ],
          },
        },
      ],
    };
    expect(() =>
      createCombatSession(aerial, new GroundEnvironment(), {
        ...profileConfig(ARMORED_PROFILE),
        aerial: AERIAL_THREAT_CONFIG,
      }),
    ).toThrow(/cannot combine aerial.*ground combat extensions/);
    expect(() =>
      createCombatSession(definitionWithThreat({ groundFootprintRadius: 2.01 }), new GroundEnvironment()),
    ).toThrow(/ground footprint radius/);
  });
});

describe('authored ground support footprints', () => {
  it('uses the deployed weapon sphere for grazing shots without changing ground support', () => {
    for (const radius of [1, 1.5]) {
      const environment = new GroundEnvironment();
      const session = createCombatSession(
        definitionWithThreat({ weaponHitRadius: radius, groundFootprintRadius: 1 }),
        environment,
        quietConfig(),
      );
      const frame = session.step(command(1, { firePrimary: true }, { x: 20, y: 1, z: 11.25 }));
      const target = frame.snapshot.threats[0]!;
      expect(target.radius).toBe(radius);
      expect(target.position.y).toBe(1);
      expect(target.armor < 40).toBe(radius > 1);
      expect(target.armor).toBeGreaterThan(0);
    }
  });

  it.each([0, -1, NaN, Infinity, Number.MAX_VALUE])(
    'rejects invalid weapon hit radius %s',
    (weaponHitRadius) => {
      expect(() =>
        createCombatSession(definitionWithThreat({ weaponHitRadius }), new GroundEnvironment()),
      ).toThrow(/weapon hit radius/);
    },
  );

  it('stops a patrol before raised terrain and destroys it after footprint support loss', () => {
    const environment = new GroundEnvironment();
    const session = createCombatSession(
      definitionWithThreat({
        position: { x: 20.5, y: 0.5, z: 20.5 },
        radius: 0.5,
        groundFootprintRadius: 1.5,
        patrol: {
          kind: 'scout-loop',
          waypoints: [
            { x: 20.5, z: 20.5 },
            { x: 24.5, z: 20.5 },
          ],
          speedPerTick: 0.25,
        },
      }),
      environment,
      quietConfig(),
    );
    environment.setSurface(22.5, 20.5, 1);
    expect(session.step(command(1)).snapshot.threats[0]?.position.x).toBe(20.5);
    environment.setSurface(22.5, 20.5, 0);
    expect(session.step(command(2)).snapshot.threats[0]?.position.x).toBe(20.75);
    environment.setSurface(19.5, 20.5, undefined);
    const unsupported = session.step(command(3));
    expect(unsupported.snapshot.threats[0]?.armor).toBe(0);
    expect(unsupported.events).toContainEqual(
      expect.objectContaining({ type: 'actor-destroyed', targetId: 'ground-one' }),
    );
  });

  it('checks the complete footprint of a stationary actor and its authored bounds', () => {
    const environment = new GroundEnvironment();
    const session = createCombatSession(
      definitionWithThreat({
        position: { x: 30.5, y: 0.5, z: 30.5 },
        radius: 0.5,
        groundFootprintRadius: 1.5,
      }),
      environment,
      quietConfig(),
    );
    environment.setSurface(29.5, 30.5, undefined);
    expect(session.step(command(1)).snapshot.threats[0]?.armor).toBe(0);

    expect(() =>
      createCombatSession(
        definitionWithThreat({
          position: { x: 1.5, y: 0.5, z: 10 },
          radius: 1,
          groundFootprintRadius: 2,
        }),
        new GroundEnvironment(),
      ),
    ).toThrow(/ground footprint.*bounds/);
  });
});

function definitionWithThreat(
  overrides: Partial<NonNullable<CombatDefinition['threats']>[number]> = {},
): CombatDefinition {
  return {
    ...BASE,
    threats: [groundThreat('ground-one', 20, overrides)],
  };
}

function groundThreat(
  id: string,
  x: number,
  overrides: Partial<NonNullable<CombatDefinition['threats']>[number]> = {},
): NonNullable<CombatDefinition['threats']>[number] {
  return {
    id,
    position: { x, y: 1, z: 10 },
    radius: 1,
    armor: 40,
    ...overrides,
  };
}

function profileConfig(profile: ThreatAttackConfig, overrides: Partial<CombatConfig> = {}): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
    threatProfiles: { armored: profile },
    ...overrides,
  };
}

function quietConfig(): CombatConfig {
  return {
    ...DEFAULT_COMBAT_CONFIG,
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
