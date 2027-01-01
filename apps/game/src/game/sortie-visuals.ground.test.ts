import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type SortieEvent, type SortieSnapshot } from '@voxel-strike/contracts';
import { modelPointToWorld } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { createCombatEffects } from './combat-effects';
import { infantryHitBoxes } from './infantry-hit-boxes';
import { createSortieRuntimeFromDescriptor } from './sortie-replay';
import { currentSortieDescriptor, latestSortieDescriptor } from './sortie-rules';
import { createTestSortieVisuals } from './sortie-model-test-helpers';

describe('authored ground equipment in sortie visuals', () => {
  it('warns from the next Osa tube and renders the committed shot without a second offset', async () => {
    const runtime = createSortieRuntimeFromDescriptor(currentSortieDescriptor(67, 'relaxed'));
    const definition = runtime.generated.combat.threats!.find(
      (t) => runtime.generated.equipment?.[t.id] === '9k33-osa',
    )!;
    const { id } = definition;
    const state = structuredClone(runtime.snapshot);
    const threat = state.combat.threats.find((t) => t.id === id)!;
    if (state.combat.formatVersion !== '3.0.0') throw new Error('Missing current combat state');
    threat.nextMuzzleIndex = 1;
    threat.aimingAt = state.combat.flight.position;
    threat.windupTicksRemaining = 1;
    const pose = threat.weaponHitBoxes!;
    pose.swivelYaw = 1.2;
    const origin = modelPointToWorld(threat.position, pose, definition.weaponMuzzles!.points[1]!, true);
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    try {
      visuals.update(state, 1 / 60, 1);
      const coil = scene.getMeshByName(`ground-windup-${id}`)!;
      coil.computeWorldMatrix(true);
      const point = coil.getAbsolutePosition();
      for (const axis of ['x', 'y', 'z'] as const) expect(point[axis]).toBeCloseTo(origin[axis], 4);
      const fired: SortieEvent = {
        formatVersion: '2.0.0',
        eventId: 'osa-fired',
        sequence: 0,
        tick: 1,
        type: 'weapon-fired',
        shooterId: id,
        weapon: 'sam',
        origin,
        direction: { x: 1, y: 0, z: 0 },
        projectileId: 'osa-round',
      };
      threat.nextMuzzleIndex = 2;
      expect(visuals.consumeEvents([fired], undefined, state.combat.threats)).toEqual([fired]);
      state.combat.projectiles.push({
        id: 'osa-round',
        ownerId: id,
        kind: 'sam',
        position: { ...origin, x: origin.x + 1 },
        velocity: { x: 0.5, y: 0, z: 0 },
        ticksRemaining: 90,
      });
      visuals.update(state, 1 / 60, 1.1);
      expect(visuals.rocketPositions.get('osa-round')).toMatchObject(origin);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('presents every typed hostile projectile distinctly and removes stale views on reset', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(0, 'relaxed', '1.12.0'));
    const base = structuredClone(runtime.snapshot);
    const kinds = [
      'machine-gun',
      'autocannon',
      'tank-shell',
      'manpad',
      'sam',
      'air-to-air-missile',
      'mortar',
    ] as const;
    const state: SortieSnapshot = {
      ...base,
      formatVersion: '2.0.0',
      combat: {
        ...base.combat,
        formatVersion: '2.0.0',
        projectiles: kinds.map((kind, index) => ({
          id: `typed-${kind}`,
          ownerId: 'turret-south',
          kind,
          position: { x: 8 + index * 2, y: 5 + index, z: 12 },
          velocity: { x: 0.1, y: kind === 'mortar' ? -0.3 : 0, z: 0.6 },
          ticksRemaining: 80,
        })),
      },
    };
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    try {
      visuals.update(state, 0, 1);
      expect(scene.getMeshByName('enemy-round-typed-machine-gun')?.material?.name).toBe('sortie-machine-gun');
      expect(scene.getMeshByName('enemy-round-typed-autocannon')?.material?.name).toBe('sortie-autocannon');
      expect(scene.getMeshByName('enemy-round-typed-tank-shell')?.material?.name).toBe('sortie-tank-shell');
      expect(scene.getMeshByName('enemy-missile-body-typed-manpad')).not.toBeNull();
      expect(scene.getMeshByName('enemy-missile-body-typed-sam')).not.toBeNull();
      expect(scene.getMeshByName('enemy-missile-body-typed-air-to-air-missile')).not.toBeNull();
      expect(scene.getMeshByName('enemy-mortar-typed-mortar')?.material?.name).toBe('sortie-mortar-round');
      expect([...visuals.rocketPositions.keys()]).toEqual(
        expect.arrayContaining(['typed-manpad', 'typed-sam', 'typed-air-to-air-missile']),
      );
      expect(visuals.rocketPositions.size).toBe(3);

      const empty: SortieSnapshot = {
        ...state,
        combat: { ...state.combat, projectiles: [] },
      };
      visuals.update(empty, 0, 2);
      expect(scene.getTransformNodeByName('projectile-typed-mortar')).toBeNull();
      expect(visuals.rocketPositions.size).toBe(0);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each([
    [67, '9k33-osa', 'launcher-tip'],
    [16, '9k37-buk', 'launcher-tip'],
    [10, 's-300ps', 'canister-tip--1--1'],
  ] as const)('starts %s %s missile graphics at its model anchor', async (seed, equipment, anchorName) => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(seed, 'relaxed', '1.12.0'));
    const entry = Object.entries(runtime.generated.equipment ?? {}).find(
      ([, variant]) => variant === equipment,
    );
    if (!entry) throw new Error(`Missing strategic defense ${equipment}`);
    const [id] = entry;
    const state = structuredClone(runtime.snapshot);
    const threat = state.combat.threats.find(({ id: actorId }) => actorId === id)!;
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    const effects = createCombatEffects(scene, (x, z) => runtime.terrain.surfaceHeight(x, z));
    try {
      threat.aimingAt = { ...state.combat.flight.position };
      threat.windupTicksRemaining = 6;
      visuals.update(state, 1 / 60, 1);
      const muzzle = scene.getTransformNodeByName(`strategic-${id}-${equipment}-${anchorName}`)!;
      muzzle.computeWorldMatrix(true);
      const origin = { ...threat.position };
      const fired: SortieEvent = {
        formatVersion: '2.0.0',
        eventId: 'strategic-fired',
        sequence: 0,
        tick: 1,
        type: 'weapon-fired',
        shooterId: id,
        weapon: 'sam',
        origin,
        direction: { x: 1, y: 0, z: 0 },
        projectileId: 'strategic-round',
      };
      const [presentation] = visuals.consumeEvents([fired]);
      if (presentation?.type !== 'weapon-fired') throw new Error('Missing presentation fire event');
      const point = muzzle.getAbsolutePosition();
      expect(presentation.origin.x).toBeCloseTo(point.x);
      expect(presentation.origin.y).toBeCloseTo(point.y);
      expect(presentation.origin.z).toBeCloseTo(point.z);
      expect(fired.origin).toEqual(threat.position);
      const typedState: SortieSnapshot = {
        ...state,
        formatVersion: '2.0.0',
        combat: {
          ...state.combat,
          formatVersion: '2.0.0',
          projectiles: [
            {
              id: 'strategic-round',
              ownerId: id,
              kind: 'sam',
              position: { ...origin },
              velocity: { x: 0.52, y: 0, z: 0 },
              ticksRemaining: 100,
            },
          ],
        },
      };
      effects.consumeFrame(typedState, [presentation]);
      visuals.update(typedState, 0, 1.1);
      const round = scene.getTransformNodeByName('projectile-strategic-round')!;
      expect(round.position.x).toBeCloseTo(point.x);
      expect(round.position.y).toBeCloseTo(point.y);
      expect(round.position.z).toBeCloseTo(point.z);
      expect(scene.getMeshByName('enemy-missile-body-strategic-round')).not.toBeNull();
      expect(scene.getMeshByName('combat-muzzle-flash-0')?.position.x).toBeCloseTo(point.x);
    } finally {
      effects.dispose();
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('uses the seed-authored infantry model and muzzle-aligned missile presentation without changing the authoritative event', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(0, 'relaxed', '1.10.0'));
    const state = structuredClone(runtime.snapshot);
    const id = 'turret-south';
    expect(runtime.generated.equipment?.[id]).toBe('igla');
    const soldier = state.combat.threats.find(({ id: actorId }) => actorId === id)!;
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    const effects = createCombatEffects(scene, (x, z) => runtime.terrain.surfaceHeight(x, z));
    try {
      soldier.aimingAt = { ...state.combat.flight.position };
      soldier.windupTicksRemaining = 4;
      visuals.update(state, 1 / 60, 1);
      const modelRoot = scene.getTransformNodeByName(`missile-soldier-${id}`)!;
      const muzzle = scene.getTransformNodeByName(`missile-soldier-weapon-anchor-${id}`)!;
      expect(modelRoot).not.toBeNull();
      expect(scene.getTransformNodeByName(`turret-${id}`)).toBeNull();
      expect(scene.getMeshByName(`ground-windup-${id}`)?.isEnabled()).toBe(true);
      muzzle.computeWorldMatrix(true);
      const origin = { ...soldier.position };
      const roundId = 'enemy-round-test';
      const fired: Extract<SortieEvent, { type: 'weapon-fired' }> = {
        formatVersion: CONTRACT_FORMAT_VERSION,
        eventId: 'ground-fired',
        sequence: 0,
        tick: 1,
        type: 'weapon-fired',
        shooterId: id,
        weapon: 'enemy-round',
        origin: { ...origin },
        direction: { x: 1, y: 0, z: 0 },
        projectileId: roundId,
      };
      const [presentation] = visuals.consumeEvents([fired]);
      expect(presentation?.type).toBe('weapon-fired');
      if (presentation?.type !== 'weapon-fired') throw new Error('Missing presentation fire event');
      const anchor = muzzle.getAbsolutePosition();
      expect(presentation.origin.x).toBeCloseTo(anchor.x);
      expect(presentation.origin.y).toBeCloseTo(anchor.y);
      expect(presentation.origin.z).toBeCloseTo(anchor.z);
      expect(fired.origin).toEqual(origin);
      expect(presentation.origin).not.toEqual(fired.origin);
      const projectile = {
        id: roundId,
        ownerId: id,
        kind: 'enemy-round' as const,
        position: { ...origin },
        velocity: { x: 0.48, y: 0, z: 0 },
        ticksRemaining: 100,
      };
      state.combat.projectiles = [projectile];
      effects.consumeFrame(state, [presentation]);
      visuals.update(state, 0, 1.1);
      const round = scene.getTransformNodeByName(`projectile-${roundId}`)!;
      expect(round.position.x).toBeCloseTo(anchor.x);
      expect(round.position.y).toBeCloseTo(anchor.y);
      expect(round.position.z).toBeCloseTo(anchor.z);
      expect(scene.getMeshByName(`enemy-missile-body-${roundId}`)).not.toBeNull();
      expect(scene.getMeshByName(`enemy-round-${roundId}`)).toBeNull();
      expect(scene.getMeshByName('combat-muzzle-flash-0')?.position.x).toBeCloseTo(anchor.x);
      projectile.position.x += 1;
      visuals.update(state, 1 / 60, 1.2);
      expect(Math.abs(round.position.x - projectile.position.x)).toBeLessThan(
        Math.abs(anchor.x - projectile.position.x),
      );
      // The next shot can arrive before another visual update.
      soldier.weaponHitBoxes = { ...infantryHitBoxes('igla', 0.55), yaw: Math.PI / 2 };
      const [turned] = visuals.consumeEvents([fired], undefined, state.combat.threats);
      if (turned?.type !== 'weapon-fired') throw new Error('Missing turned shot');
      expect(turned.origin.x).toBeCloseTo(origin.x + 0.508);
      expect(turned.origin.z).toBeCloseTo(origin.z - 0.148);
      soldier.armor = 0;
      visuals.consumeEvents([
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          eventId: 'infantry-destroyed',
          sequence: 1,
          tick: 2,
          type: 'actor-destroyed',
          targetId: id,
        },
      ]);
      visuals.update(state, 1 / 60, 1.3);
      expect(scene.getMeshByName(`ground-windup-${id}`)?.isEnabled()).toBe(false);
      expect(scene.getMeshByName(`missile-soldier-torso-${id}`)?.material?.name).toBe('sortie-burned');
      visuals.dispose();
      expect(modelRoot.isDisposed()).toBe(true);
      const restored = await createTestSortieVisuals(scene, shadows, runtime.generated);
      try {
        restored.update(state, 0, 0);
        expect(scene.getTransformNodeByName(`projectile-${roundId}`)?.position.asArray()).toEqual([
          projectile.position.x,
          projectile.position.y,
          projectile.position.z,
        ]);
      } finally {
        restored.dispose();
      }
    } finally {
      effects.dispose();
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  }, 30_000);
});
