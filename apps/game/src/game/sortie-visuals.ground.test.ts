import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type SortieEvent } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';
import { createCombatEffects } from './combat-effects';
import { createSortieRuntimeFromDescriptor } from './sortie-replay';
import { latestSortieDescriptor } from './sortie-rules';
import { createSortieVisuals } from './sortie-visuals';

describe('authored ground equipment in sortie visuals', () => {
  it('uses the seed-authored infantry model and muzzle-aligned missile presentation without changing the authoritative event', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(0, 'relaxed', '1.10.0'));
    const state = structuredClone(runtime.snapshot);
    const id = 'turret-south';
    expect(runtime.generated.equipment?.[id]).toBe('igla');
    const soldier = state.combat.threats.find(({ id: actorId }) => actorId === id)!;
    const visuals = createSortieVisuals(scene, shadows, runtime.generated);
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
      const restored = createSortieVisuals(scene, shadows, runtime.generated);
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
  });
});
