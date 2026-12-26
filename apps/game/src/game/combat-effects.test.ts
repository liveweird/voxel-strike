import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import {
  CONTRACT_FORMAT_VERSION,
  EXPLOSIVE_COMBAT_FORMAT_VERSION,
  type ExplosiveSnapshot,
  type CountermeasureSnapshot,
  type SceneryFireSnapshot,
  type SortieSnapshotV3,
  type HostileProjectileSnapshot,
  type HostileWeaponKind,
  type SortieEvent,
  type SortieSnapshot,
  type SortieSnapshotV1,
  type WeaponKind,
} from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { createCombatEffects } from './combat-effects.js';

const eventBase = {
  formatVersion: CONTRACT_FORMAT_VERSION,
  tick: 4,
  sequence: 0,
};

function snapshot(overrides: Partial<SortieSnapshotV1['combat']> = {}): SortieSnapshotV1 {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    missionId: 'combat-effects-test',
    combat: {
      formatVersion: CONTRACT_FORMAT_VERSION,
      tick: 4,
      flight: {
        formatVersion: CONTRACT_FORMAT_VERSION,
        tick: 4,
        playerId: 'pilot-one',
        position: { x: 2, y: 7, z: 3 },
        velocity: { x: 0, y: 0, z: 0 },
        yawRadians: 0,
        aimRadians: 0,
        hoverActive: false,
      },
      resources: { armor: 100, fuelTicks: 1_000, cannonAmmo: 80, rockets: 6 },
      threats: [
        {
          id: 'turret-one',
          position: { x: 12, y: 2, z: 14 },
          radius: 1,
          armor: 0,
          aimingAt: null,
          windupTicksRemaining: 0,
        },
      ],
      projectiles: [],
      supplies: [],
      status: 'active',
      failureReason: null,
      ...overrides,
    },
    objectives: [],
    status: 'active',
    extractionTicks: 0,
    requiredExtractionTicks: 90,
  };
}

function impact(weapon: WeaponKind, sequence = 0): Extract<SortieEvent, { type: 'impact' }> {
  return {
    ...eventBase,
    sequence,
    eventId: `impact-${weapon}-${sequence}`,
    type: 'impact',
    weapon,
    position: { x: 5, y: 1, z: 0 },
    normal: { x: 1, y: 0, z: 0 },
    targetId: null,
  };
}

function cannonFired(): Extract<SortieEvent, { type: 'weapon-fired' }> {
  return {
    ...eventBase,
    eventId: 'cannon-fired',
    type: 'weapon-fired',
    shooterId: 'pilot-one',
    weapon: 'cannon',
    origin: { x: 0, y: 1, z: 0 },
    direction: { x: 1, y: 0, z: 0 },
    projectileId: null,
  };
}

function enemyRoundFired(): Extract<SortieEvent, { type: 'weapon-fired' }> {
  return {
    ...eventBase,
    eventId: 'enemy-round-fired',
    type: 'weapon-fired',
    shooterId: 'turret-one',
    weapon: 'enemy-round',
    origin: { x: 0, y: 1, z: 0 },
    direction: { x: 0, y: 0, z: 1 },
    projectileId: 'enemy-round-new',
  };
}

function typedFired(weapon: HostileWeaponKind, sequence: number): SortieEvent {
  return {
    formatVersion: '2.0.0',
    tick: 4,
    sequence,
    eventId: `typed-fired-${weapon}`,
    type: 'weapon-fired',
    shooterId: 'turret-one',
    weapon,
    origin: { x: sequence * 10, y: 1, z: 0 },
    direction: { x: 0, y: 0, z: 1 },
    projectileId: `typed-projectile-${sequence}`,
  };
}

function typedImpact(weapon: HostileWeaponKind, sequence: number): SortieEvent {
  return {
    formatVersion: '2.0.0',
    tick: 4,
    sequence,
    eventId: `typed-impact-${weapon}`,
    type: 'impact',
    shooterId: 'turret-one',
    projectileId: `typed-projectile-${sequence}`,
    weapon,
    position: { x: sequence * 10, y: 0, z: 8 },
    normal: { x: 0, y: 1, z: 0 },
    targetId: null,
  };
}

function typedSnapshot(projectiles: readonly HostileProjectileSnapshot[]): SortieSnapshot {
  const legacy = snapshot();
  return {
    ...legacy,
    formatVersion: '2.0.0',
    combat: { ...legacy.combat, formatVersion: '2.0.0', projectiles: [...projectiles] },
  };
}

function explosiveSnapshot(
  explosives: ExplosiveSnapshot[],
  tick = 4,
  sceneryFires?: readonly SceneryFireSnapshot[],
  countermeasures?: CountermeasureSnapshot,
): SortieSnapshotV3 {
  const legacy = snapshot();
  return {
    ...legacy,
    formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
    combat: {
      ...legacy.combat,
      formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
      tick,
      projectiles: [],
      explosives: explosives as SortieSnapshotV3['combat']['explosives'],
      ...(sceneryFires === undefined
        ? {}
        : { sceneryFires: sceneryFires as SortieSnapshotV3['combat']['sceneryFires'] }),
      ...(countermeasures === undefined ? {} : { countermeasures }),
    },
  };
}

describe('combat effects presentation', () => {
  it('restores, relocates and removes the authoritative countermeasure decoy without events', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);
    const state: CountermeasureSnapshot = {
      charges: 2,
      maxCharges: 3,
      readyAtTick: 244,
      incoming: 1,
      decoy: {
        position: { x: 5, y: 8, z: 7 },
        deployedAtTick: 4,
        expiresAtTick: 148,
        divertedProjectileIds: ['missile-one'],
      },
    };
    try {
      effects.consumeFrame(explosiveSnapshot([], 4, undefined, state), []);
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(1);
      expect(scene.getMeshByName('combat-countermeasure-decoy')?.position).toMatchObject(
        state.decoy?.position ?? {},
      );
      expect(
        scene.meshes.filter(
          (mesh) => mesh.name.startsWith('combat-countermeasure-trail-') && mesh.isEnabled(),
        ),
      ).toHaveLength(4);

      const relocated: CountermeasureSnapshot = {
        ...state,
        decoy: { ...state.decoy!, position: { x: 9, y: 6, z: 2 } },
      };
      effects.consumeFrame(explosiveSnapshot([], 5, undefined, relocated), []);
      expect(scene.getMeshByName('combat-countermeasure-decoy')?.position).toMatchObject(
        relocated.decoy?.position ?? {},
      );
      effects.update(2, 'paused');
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(1);
      effects.update(1 / 60, 'terminal');
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(0);
      effects.update(1 / 60, 'active');
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(1);

      effects.consumeFrame(explosiveSnapshot([], 148, undefined, { ...state, decoy: null }), []);
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(0);
      expect(scene.getMeshByName('combat-countermeasure-decoy')?.isEnabled()).toBe(false);
      effects.consumeFrame(snapshot(), []);
      expect(effects.diagnostics().activeCountermeasureDecoys).toBe(0);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('restores burning infrastructure from snapshots and renders a bounded larger secondary blast', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 4);
    const initial = scene.meshes.length;
    const props: ExplosiveSnapshot[] = Array.from({ length: 6 }, (_, index) => ({
      id: `tank-${index}`,
      kind: 'fuel-tank',
      position: { x: 5 + index * 4, y: 3, z: 8 },
      initialVoxelCount: 100,
      remainingVoxelCount: 70,
      status: 'burning',
      readyAtTick: 64,
    }));
    try {
      effects.consumeFrame(explosiveSnapshot(props), []);
      expect(effects.diagnostics().activeInfrastructureFires).toBe(4);
      expect(scene.meshes.length).toBe(initial + 4);
      const fire = scene.getMeshByName('infrastructure-fire-tank-0')!;
      expect(fire.position.y).toBe(4.25);
      const initialScale = fire.scaling.clone();
      effects.update(0.5, 'paused');
      expect(fire.scaling).toEqual(initialScale);
      effects.consumeFrame(explosiveSnapshot(props, 5), []);
      expect(scene.meshes.length).toBe(initial + 4);
      const first = props[0]!;
      const detonated: ExplosiveSnapshot = {
        ...first,
        status: 'detonated',
        remainingVoxelCount: 0,
        readyAtTick: null,
      };
      effects.consumeFrame(explosiveSnapshot([detonated], 64), [
        {
          formatVersion: EXPLOSIVE_COMBAT_FORMAT_VERSION,
          tick: 64,
          sequence: 0,
          eventId: 'infrastructure-detonated-64-0',
          type: 'infrastructure-detonated',
          structureId: first.id,
          kind: first.kind,
          position: first.position,
          radius: 6,
        },
      ]);
      expect(effects.diagnostics()).toMatchObject({ activeInfrastructureFires: 0, activeExplosions: 1 });
      expect(scene.meshes.length).toBe(initial);
      const core = scene.getMeshByName('combat-explosion-core-0')!;
      expect(core.scaling.x).toBeGreaterThan(1.2);
      effects.update(0.1, 'active');
      expect(core.scaling.x).toBeGreaterThan(1.2);
      effects.dispose();
      expect(scene.meshes).toHaveLength(0);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('restores bounded scenery fires at authoritative anchors and follows snapshot relocation', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    let surfaceQueries = 0;
    const effects = createCombatEffects(scene, () => {
      surfaceQueries += 1;
      return 40;
    });
    const initial = scene.meshes.length;
    const fires: SceneryFireSnapshot[] = Array.from({ length: 14 }, (_, index) => ({
      id: `tree-${index}`,
      kind: index === 0 ? 'timber' : 'vegetation',
      position: { x: 4 + index, y: 2 + index * 0.1, z: 8 },
      ignitedAtTick: 4,
      expiresAtTick: 604,
    }));
    try {
      effects.consumeFrame(explosiveSnapshot([], 4, fires), []);
      expect(effects.diagnostics().activeSceneryFires).toBe(12);
      expect(scene.meshes.length).toBe(initial + 12);
      const timber = scene.getMeshByName('scenery-fire-tree-0')!;
      expect(timber.position).toMatchObject({ x: 4, y: 2, z: 8 });
      expect(surfaceQueries).toBe(0);

      const relocated = [{ ...fires[0]!, position: { x: 7, y: 3.25, z: 9 } }];
      effects.consumeFrame(explosiveSnapshot([], 5, relocated), []);
      expect(effects.diagnostics().activeSceneryFires).toBe(1);
      expect(scene.meshes.length).toBe(initial + 1);
      expect(timber.position).toMatchObject(relocated[0]!.position);
      expect(surfaceQueries).toBe(0);

      effects.update(0.5, 'paused');
      expect(timber.isEnabled()).toBe(true);
      effects.consumeFrame(explosiveSnapshot([], 604, []), []);
      expect(effects.diagnostics().activeSceneryFires).toBe(0);
      expect(scene.meshes.length).toBe(initial);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('routes rocket blasts and normal-directed hit sparks through bounded mesh fallback', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);

    try {
      effects.consumeFrame(snapshot(), [impact('rocket'), impact('enemy-round', 1)]);

      expect(effects.diagnostics()).toMatchObject({
        supported: false,
        activeExplosions: 1,
        activeImpacts: 1,
      });
      expect(scene.getMeshByName('combat-explosion-core-0')?.isEnabled()).toBe(true);
      const sparks = scene.meshes.filter(({ name }) => name.startsWith('combat-hit-spark-0-'));
      expect(sparks).toHaveLength(4);
      expect(sparks.every(({ position }) => position.x > 5)).toBe(true);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('clips a same-tick cannon tracer to its impact and caps saturated pools', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);

    try {
      effects.consumeFrame(snapshot(), [cannonFired(), impact('cannon')]);
      expect(scene.getMeshByName('combat-effect-tracer-0')?.scaling.z).toBeCloseTo(5);
      expect(scene.getMeshByName('combat-muzzle-flash-0')?.isEnabled()).toBe(true);

      effects.consumeFrame(snapshot(), [enemyRoundFired(), impact('enemy-round', 1)]);
      const enemyTracer = scene.getMeshByName('combat-effect-tracer-1');
      expect(enemyTracer?.scaling.z).toBeCloseTo(3.5);
      expect(enemyTracer?.position).toMatchObject({ x: 0, y: 1, z: 1.75 });

      effects.consumeFrame(
        snapshot(),
        Array.from({ length: 40 }, (_, index) => impact(index < 12 ? 'rocket' : 'enemy-round', index)),
      );
      expect(effects.diagnostics()).toMatchObject({
        activeExplosions: 8,
        activeImpacts: 20,
        activeTracers: 2,
      });
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('distinguishes typed hostile tracers and explosive ground impacts', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);
    const projectiles: HostileProjectileSnapshot[] = [
      {
        id: 'manpad-one',
        ownerId: 'turret-one',
        kind: 'manpad',
        position: { x: 2, y: 4, z: 6 },
        velocity: { x: 0, y: 0.1, z: 0.5 },
        ticksRemaining: 80,
      },
      {
        id: 'sam-one',
        ownerId: 'turret-one',
        kind: 'sam',
        position: { x: 4, y: 5, z: 8 },
        velocity: { x: 0, y: 0.2, z: 0.7 },
        ticksRemaining: 80,
      },
    ];
    try {
      effects.consumeFrame(typedSnapshot(projectiles), [
        typedFired('machine-gun', 1),
        typedFired('autocannon', 2),
        typedFired('tank-shell', 3),
        typedFired('manpad', 4),
        typedFired('mortar', 5),
        typedImpact('sam', 6),
        typedImpact('mortar', 7),
      ]);

      const machineGun = scene.getMeshByName('combat-effect-tracer-0')!;
      const autocannon = scene.getMeshByName('combat-effect-tracer-1')!;
      const shell = scene.getMeshByName('combat-effect-tracer-2')!;
      expect(machineGun.material?.name).toBe('combat-effect-machine-gun');
      expect(machineGun.scaling.x).toBeLessThan(autocannon.scaling.x);
      expect(autocannon.material?.name).toBe('combat-effect-autocannon');
      expect(shell.material?.name).toBe('combat-effect-tank-shell');
      expect(effects.diagnostics()).toMatchObject({
        activeExplosions: 2,
        activeImpacts: 2,
        activeTracers: 3,
      });
      effects.update(1 / 60, 'active');
      expect(effects.diagnostics().activeRocketTrails).toBe(0);
      expect(scene.getMeshByName('combat-hit-flash-0')?.material?.name).toBe('combat-effect-missile');
      expect(scene.getMeshByName('combat-hit-flash-1')?.material?.name).toBe('combat-effect-mortar');
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('freezes presentation while paused, then expires it in active presentation time', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);

    try {
      effects.consumeFrame(snapshot(), [impact('rocket')]);
      effects.update(10, 'paused');
      expect(effects.diagnostics().activeExplosions).toBe(1);

      for (let frame = 0; frame < 5; frame += 1) effects.update(0.1, 'active');
      expect(effects.diagnostics().activeExplosions).toBe(0);
      expect(scene.getMeshByName('combat-explosion-core-0')?.isEnabled()).toBe(false);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('bursts at the airborne player death position and releases the terminal flash', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const effects = createCombatEffects(scene, () => 0);
    const state = snapshot();
    try {
      effects.consumeFrame(state, [
        {
          ...eventBase,
          eventId: 'player-destroyed',
          type: 'actor-destroyed',
          targetId: state.combat.flight.playerId,
        },
      ]);
      const flash = scene.getMeshByName('combat-explosion-core-0');
      expect(flash?.position).toMatchObject({ x: 2, y: 7.45, z: 3 });
      expect(effects.diagnostics()).toMatchObject({ activeExplosions: 1, activeWrecks: 0 });
      for (let frame = 0; frame < 5; frame += 1) effects.update(0.1, 'terminal');
      expect(flash?.isEnabled()).toBe(false);
      expect(effects.diagnostics().activeExplosions).toBe(0);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('bursts at an airborne hostile death position while ground wrecks retain their original presentation', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const id = 'helicopter-patrol';
    const effects = createCombatEffects(scene, () => 0, new Set([id]));
    const state = snapshot({
      threats: [
        {
          id,
          position: { x: 8, y: 13, z: 12 },
          radius: 2,
          armor: 0,
          aimingAt: null,
          windupTicksRemaining: 0,
        },
      ],
    });
    try {
      effects.consumeFrame(state, [
        { ...eventBase, eventId: 'aircraft-destroyed', type: 'actor-destroyed', targetId: id },
      ]);
      expect(scene.getMeshByName('combat-explosion-core-0')?.position).toMatchObject({
        x: 8,
        y: 13.45,
        z: 12,
      });
      expect(effects.diagnostics().activeExplosions).toBe(1);
      effects.consumeFrame(snapshot(), [
        { ...eventBase, eventId: 'turret-destroyed', type: 'actor-destroyed', targetId: 'turret-one' },
      ]);
      expect(effects.diagnostics().activeExplosions).toBe(1);
    } finally {
      effects.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('disposes all owned scene resources and remains safe to dispose twice', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const baselineMeshes = scene.meshes.length;
    const baselineMaterials = scene.materials.length;
    const effects = createCombatEffects(scene, () => 0);

    effects.consumeFrame(snapshot(), [impact('rocket'), impact('cannon')]);
    expect(scene.meshes.length).toBeGreaterThan(baselineMeshes);
    effects.dispose();
    effects.dispose();

    expect(scene.meshes).toHaveLength(baselineMeshes);
    expect(scene.materials).toHaveLength(baselineMaterials);
    expect(effects.diagnostics()).toMatchObject({
      activeExplosions: 0,
      activeImpacts: 0,
      activeTracers: 0,
      activeRocketTrails: 0,
      activeWrecks: 0,
      activeParticles: 0,
    });
    scene.dispose();
    engine.dispose();
  });
});
