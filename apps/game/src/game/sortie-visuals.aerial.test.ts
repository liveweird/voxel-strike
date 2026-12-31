import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type SortieEvent } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';
import { createSortieRuntimeFromDescriptor } from './sortie-replay';
import { currentSortieDescriptor, latestSortieDescriptor } from './sortie-rules';
import { createTestSortieVisuals } from './sortie-model-test-helpers';

const ID = 'helicopter-patrol';

describe('aerial sortie presentation', () => {
  it('shows the committed helicopter pose on the first frame after a restore', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(currentSortieDescriptor(42));
    const snapshot = structuredClone(runtime.snapshot);
    const threat = snapshot.combat.threats.find(({ id }) => id === ID)!;
    Object.assign(threat.weaponHitBoxes!, { yaw: 1.2, pitch: 0.11, bank: -0.28 });
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    try {
      visuals.update(snapshot, 0, 0);
      expect(scene.getTransformNodeByName(`enemy-${ID}-root`)?.rotation.y).toBe(1.2);
      expect(scene.getTransformNodeByName(`enemy-${ID}-body`)?.rotation.asArray()).toEqual([0.11, 0, -0.28]);
    } finally {
      visuals.dispose();
      shadows.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('uses snapshot altitude, follows pose and weapon attachment, then settles the crash independently of the authoritative actor', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(42, 'relaxed', '1.8.0'));
    const snapshot = structuredClone(runtime.snapshot);
    const threat = snapshot.combat.threats.find(({ id }) => id === ID)!;
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);
    try {
      visuals.update(snapshot, 0, 0);
      const root = scene.getTransformNodeByName(`enemy-${ID}-root`)!;
      expect(root.position.asArray()).toEqual([threat.position.x, threat.position.y, threat.position.z]);
      const rotor = scene.getTransformNodeByName(`enemy-${ID}-mi24-main-rotor`)!;
      const rotorBefore = rotor.rotation.y;
      const body = scene.getMeshByName(`enemy-${ID}-mi24-fuselage`)!;
      expect(shadows.getShadowMap()?.renderList).toContain(body);
      const blur = root.getChildMeshes().filter(({ name }) => name.endsWith('-blur'));
      expect(blur.length).toBeGreaterThan(0);
      expect(blur.every((mesh) => !shadows.getShadowMap()?.renderList?.includes(mesh))).toBe(true);
      threat.position.x += 1;
      threat.position.y += 3;
      threat.aimingAt = { ...snapshot.combat.flight.position };
      threat.windupTicksRemaining = 10;
      visuals.update(snapshot, 1 / 60, 1);
      expect(root.position.asArray()).toEqual([threat.position.x, threat.position.y, threat.position.z]);
      expect(rotor.rotation.y).not.toBe(rotorBefore);
      const beam = scene.getMeshByName(`aircraft-aim-${ID}`)!;
      const coil = scene.getMeshByName(`aircraft-windup-${ID}`)!;
      const anchor = scene.getTransformNodeByName(`enemy-${ID}-weapon-anchor`)!;
      expect(beam.isEnabled()).toBe(true);
      expect(coil.isEnabled()).toBe(true);
      expect(beam.position.y).toBeCloseTo((anchor.getAbsolutePosition().y + threat.aimingAt.y) / 2);

      const deathPosition = { ...threat.position };
      threat.armor = 0;
      visuals.consumeEvents([
        {
          formatVersion: CONTRACT_FORMAT_VERSION,
          eventId: 'air-destroyed',
          sequence: 0,
          tick: 1,
          type: 'actor-destroyed',
          targetId: ID,
        },
      ]);
      visuals.update(snapshot, 0, 1, 0);
      expect(beam.isEnabled()).toBe(false);
      expect(coil.isEnabled()).toBe(false);
      expect(blur.every((mesh) => !mesh.isEnabled())).toBe(true);
      expect(body.material?.name).toBe('sortie-burned');
      expect(visuals.aerialWreckPositions.get(ID)).toBe(root.position);
      expect(root.position.y).toBe(deathPosition.y);
      visuals.update(snapshot, 0, 1, 0);
      expect(root.position.y).toBe(deathPosition.y);
      visuals.update(snapshot, 0, 1, 0.1);
      expect(root.position.y).toBeLessThan(deathPosition.y);
      for (let frame = 0; frame < 13; frame += 1) visuals.update(snapshot, 0, 1, 0.1);
      const settledHeight = (runtime.terrain.surfaceHeight(deathPosition.x, deathPosition.z) ?? 0) + 1.1;
      expect(root.position.y).toBeCloseTo(settledHeight);
      expect(threat.position).toEqual(deathPosition);
      visuals.dispose();
      expect(visuals.aerialWreckPositions.size).toBe(0);
      expect(root.isDisposed()).toBe(true);
      expect(shadows.getShadowMap()?.renderList).not.toContain(body);

      const restored = await createTestSortieVisuals(scene, shadows, runtime.generated);
      try {
        restored.update(snapshot, 0, 0);
        expect(restored.aerialWreckPositions.get(ID)?.y).toBeCloseTo(settledHeight);
      } finally {
        restored.dispose();
      }
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  }, 30_000);

  it('aligns aerial fire presentation with the rendered muzzle while preserving authoritative state', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const shadows = new ShadowGenerator(32, new DirectionalLight('sun', new Vector3(0, -1, 0), scene));
    const runtime = createSortieRuntimeFromDescriptor(latestSortieDescriptor(42, 'relaxed', '1.8.0'));
    const snapshot = structuredClone(runtime.snapshot);
    const threat = snapshot.combat.threats.find(({ id }) => id === ID)!;
    const visuals = await createTestSortieVisuals(scene, shadows, runtime.generated);

    try {
      visuals.update(snapshot, 0, 0);
      threat.position.x += 1;
      threat.position.z += 0.5;
      threat.aimingAt = { ...snapshot.combat.flight.position };
      threat.windupTicksRemaining = 10;
      visuals.update(snapshot, 1 / 60, 1);

      const anchor = scene.getTransformNodeByName(`enemy-${ID}-weapon-anchor`)!;
      anchor.computeWorldMatrix(true);
      const expectedMuzzle = anchor.getAbsolutePosition().clone();
      const authoritativeOrigin = { ...threat.position };
      const fired = enemyRoundFired('round-visible', authoritativeOrigin);
      const presentationEvents = visuals.consumeEvents([fired]);
      const presentedFire = presentationEvents[0];
      if (presentedFire?.type !== 'weapon-fired') throw new Error('Expected presentation fire event');

      expect(fired.origin).toEqual(authoritativeOrigin);
      expect(presentedFire).not.toBe(fired);
      expect(presentedFire.origin.x).toBeCloseTo(expectedMuzzle.x);
      expect(presentedFire.origin.y).toBeCloseTo(expectedMuzzle.y);
      expect(presentedFire.origin.z).toBeCloseTo(expectedMuzzle.z);
      const coil = scene.getMeshByName(`aircraft-windup-${ID}`)!;
      coil.computeWorldMatrix(true);
      expect(coil.getAbsolutePosition().x).toBeCloseTo(expectedMuzzle.x);
      expect(coil.getAbsolutePosition().y).toBeCloseTo(expectedMuzzle.y);
      expect(coil.getAbsolutePosition().z).toBeCloseTo(expectedMuzzle.z);

      const authoritativeProjectile = {
        id: 'round-visible',
        ownerId: ID,
        kind: 'enemy-round' as const,
        position: { x: authoritativeOrigin.x, y: authoritativeOrigin.y, z: authoritativeOrigin.z + 2 },
        velocity: { x: 0, y: 0, z: 0.65 },
        ticksRemaining: 120,
      };
      snapshot.combat.projectiles.push(authoritativeProjectile);
      visuals.update(snapshot, 1 / 60, 2);
      const projectile = scene.getTransformNodeByName('projectile-round-visible')!;
      expect(projectile.position.asArray()).toEqual(expectedMuzzle.asArray());
      const initialDistance = Vector3.Distance(
        projectile.position,
        worldVector(authoritativeProjectile.position),
      );

      visuals.update(snapshot, 1 / 60, 3);
      expect(
        Vector3.Distance(projectile.position, worldVector(authoritativeProjectile.position)),
      ).toBeLessThan(initialDistance);

      const staleFire = enemyRoundFired('round-stale', authoritativeOrigin);
      visuals.consumeEvents([staleFire]);
      visuals.update(snapshot, 1 / 60, 4);
      const restoredPosition = {
        x: authoritativeOrigin.x + 3,
        y: authoritativeOrigin.y,
        z: authoritativeOrigin.z,
      };
      snapshot.combat.projectiles.push({
        ...authoritativeProjectile,
        id: 'round-stale',
        position: restoredPosition,
      });
      visuals.update(snapshot, 1 / 60, 5);
      expect(scene.getTransformNodeByName('projectile-round-stale')?.position.asArray()).toEqual([
        restoredPosition.x,
        restoredPosition.y,
        restoredPosition.z,
      ]);

      visuals.consumeEvents([enemyRoundFired('round-after-reset', authoritativeOrigin)]);
      visuals.dispose();
      expect(projectile.isDisposed()).toBe(true);

      const restored = await createTestSortieVisuals(scene, shadows, runtime.generated);
      try {
        restored.update(snapshot, 1 / 60, 0);
        expect(scene.getTransformNodeByName('projectile-round-visible')?.position.asArray()).toEqual([
          authoritativeProjectile.position.x,
          authoritativeProjectile.position.y,
          authoritativeProjectile.position.z,
        ]);
        expect(scene.getTransformNodeByName('projectile-round-stale')?.position.asArray()).toEqual([
          restoredPosition.x,
          restoredPosition.y,
          restoredPosition.z,
        ]);
      } finally {
        restored.dispose();
      }
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});

function enemyRoundFired(
  projectileId: string,
  origin: { x: number; y: number; z: number },
): Extract<SortieEvent, { type: 'weapon-fired' }> {
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    eventId: `fired-${projectileId}`,
    sequence: 0,
    tick: 1,
    type: 'weapon-fired',
    shooterId: ID,
    weapon: 'enemy-round',
    origin,
    direction: { x: 0, y: 0, z: 1 },
    projectileId,
  };
}

function worldVector(value: { x: number; y: number; z: number }): Vector3 {
  return new Vector3(value.x, value.y, value.z);
}
