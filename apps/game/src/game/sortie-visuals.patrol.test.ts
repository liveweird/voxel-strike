import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import {
  CONTRACT_FORMAT_VERSION,
  type SortieEvent,
  type SortieSnapshot,
  type WorldVector3,
} from '@voxel-strike/contracts';
import { generateSortie } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createTestSortieVisuals } from './sortie-model-test-helpers';

describe('mobile scout presentation', () => {
  it.each([
    {
      seed: 42,
      expectedMesh: 'scout-cupola-patrol-scout',
      absentMesh: 'scout-spare-patrol-scout',
      wheels: 8,
    },
    {
      seed: 99,
      expectedMesh: 'scout-spare-patrol-scout',
      absentMesh: 'scout-cupola-patrol-scout',
      wheels: 4,
    },
  ])(
    'uses the seed-selected miniature for $seed without changing scout lifecycle behavior',
    async ({ seed, expectedMesh, absentMesh, wheels }) => {
      const engine = new NullEngine();
      const scene = new Scene(engine);
      const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
      const shadows = new ShadowGenerator(32, light);
      const generated = generateSortie(seed, '1.2.0');
      const scoutDefinition = generated.combat.threats?.find(({ patrol }) => patrol?.kind === 'scout-loop');
      if (!scoutDefinition) throw new Error('Generator 1.2 did not create its mobile scout');
      expect(scoutDefinition).toMatchObject({ id: 'patrol-scout', radius: 1.25, armor: 45 });
      const visuals = await createTestSortieVisuals(scene, shadows, generated);

      try {
        const movedPosition = {
          ...scoutDefinition.position,
          x: scoutDefinition.position.x + scoutDefinition.patrol!.speedPerTick,
        };
        const snapshot = createSnapshot(generated, movedPosition, scoutDefinition.armor);
        visuals.update(snapshot, 1 / 60, 1);

        const root = scene.getTransformNodeByName('scout-patrol-scout');
        const hull = scene.getMeshByName('scout-hull-patrol-scout');
        expect(root?.position.x).toBeCloseTo(movedPosition.x);
        expect(root?.position.z).toBeCloseTo(movedPosition.z);
        expect(root?.rotation.y).toBeCloseTo(Math.PI / 2);
        expect(root?.getChildMeshes().filter(({ name }) => name.startsWith('scout-wheel-'))).toHaveLength(
          wheels,
        );
        const signatureMesh = scene.getMeshByName(expectedMesh);
        expect(signatureMesh).not.toBeNull();
        expect(scene.getMeshByName(absentMesh)).toBeNull();
        expect(shadows.getShadowMap()?.renderList).toContain(signatureMesh);
        expect(hull?.material).toBeInstanceOf(PBRMaterial);

        const target = generated.combat.flightSpawn.position;
        visuals.update(createSnapshot(generated, movedPosition, scoutDefinition.armor, target, 8), 0, 1);
        const anchor = scene.getTransformNodeByName('scout-weapon-anchor-patrol-scout')!;
        anchor.computeWorldMatrix(true);
        const muzzle = anchor.getAbsolutePosition().clone();
        const beam = scene.getMeshByName('scout-aim-patrol-scout')!;
        const beamStart = Vector3.TransformCoordinates(
          new Vector3(0, 0, -0.5),
          beam.computeWorldMatrix(true),
        );
        expect(Vector3.Distance(beamStart, muzzle)).toBeLessThan(0.0001);
        const direction = new Vector3(
          target.x - movedPosition.x,
          target.y - movedPosition.y,
          target.z - movedPosition.z,
        ).normalize();
        const fired: SortieEvent = {
          formatVersion: CONTRACT_FORMAT_VERSION,
          tick: 1,
          sequence: 0,
          eventId: 'scout-shot',
          type: 'weapon-fired',
          weapon: 'enemy-round',
          shooterId: scoutDefinition.id,
          origin: { ...movedPosition },
          direction,
          projectileId: 'scout-round',
        };
        const [shot] = visuals.consumeEvents([fired]);
        if (shot?.type !== 'weapon-fired') throw new Error('Missing scout fire presentation');
        expect(
          Vector3.Distance(muzzle, new Vector3(shot.origin.x, shot.origin.y, shot.origin.z)),
        ).toBeLessThan(0.0001);
        expect(fired.origin).toEqual(movedPosition);

        const position = new Vector3(movedPosition.x, movedPosition.y, movedPosition.z);
        const velocity = direction.scale(0.65);
        snapshot.combat.projectiles.push({
          id: 'scout-round',
          ownerId: scoutDefinition.id,
          kind: 'enemy-round',
          position,
          velocity,
          ticksRemaining: 120,
        });
        visuals.update(snapshot, 1 / 120, 1);
        const round = scene.getTransformNodeByName('projectile-scout-round')!;
        expect(Vector3.Distance(round.position, muzzle)).toBeLessThan(0.0001);
        // A second frame in the same tick must not pull the round back into the gun.
        visuals.update(snapshot, 1 / 120, 1.01);
        expect(Vector3.Distance(round.position, muzzle)).toBeLessThan(0.0001);
        position.addInPlace(velocity.scale(3));
        visuals.update(snapshot, 1 / 60, 1.05);
        expect(Vector3.Dot(round.position.subtract(muzzle), direction)).toBeGreaterThan(0);

        visuals.update(createSnapshot(generated, movedPosition, 0), 1 / 60, 2);
        expect(hull?.material?.name).toBe('sortie-burned');
        expect(signatureMesh?.material?.name).toBe('sortie-burned');
        expect(root?.rotation.z).toBeCloseTo(0.16);

        visuals.dispose();
        expect(root?.isDisposed()).toBe(true);
        expect(hull?.isDisposed()).toBe(true);
        expect(scene.getMeshByName('scout-aim-patrol-scout')).toBeNull();
      } finally {
        visuals.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it('shares windup, damage feedback, destruction and disposal across turret and scout views', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const generated = generateSortie(42, '1.2.0');
    const scout = generated.combat.threats?.find(({ patrol }) => patrol?.kind === 'scout-loop');
    const turret = generated.combat.threats?.find(({ patrol }) => patrol === undefined);
    if (!scout || !turret) throw new Error('Generator 1.2 did not create both hostile models');
    const visuals = await createTestSortieVisuals(scene, shadows, generated);
    const target = generated.combat.flightSpawn.position;

    try {
      visuals.update(createSnapshot(generated, scout.position, scout.armor, target, 8), 1 / 60, 1);
      for (const [prefix, id] of [
        ['turret', turret.id],
        ['scout', scout.id],
      ] as const) {
        expect(scene.getMeshByName(`${prefix}-aim-${id}`)?.isEnabled()).toBe(true);
        expect(scene.getMeshByName(`${prefix}-windup-${id}`)?.isEnabled()).toBe(true);
      }
      const turretRoot = scene.getTransformNodeByName(`turret-${turret.id}`)!;
      const turretSwivel = scene.getTransformNodeByName(`turret-swivel-${turret.id}`)!;
      const turretBeam = scene.getMeshByName(`turret-aim-${turret.id}`)!;
      const scoutRoot = scene.getTransformNodeByName(`scout-${scout.id}`)!;
      const scoutSwivel = scene.getTransformNodeByName(`scout-swivel-${scout.id}`)!;
      const scoutBeam = scene.getMeshByName(`scout-aim-${scout.id}`)!;
      const scoutCoil = scene.getMeshByName(`scout-windup-${scout.id}`)!;
      expect(turretSwivel.rotation.y).toBeCloseTo(
        Math.atan2(target.x - turret.position.x, target.z - turret.position.z),
      );
      expect(scoutSwivel.rotation.y).toBeCloseTo(
        Math.atan2(target.x - scout.position.x, target.z - scout.position.z) - scoutRoot.rotation.y,
      );
      expect(turretBeam.position.y).toBeCloseTo((turretRoot.position.y + 1.05 + target.y) / 2);
      expect(scoutBeam.position.y).toBeCloseTo((scoutRoot.position.y + 1.13 + target.y) / 2);
      expect(scoutCoil.position.y).toBeCloseTo(0.22);
      expect(scoutCoil.position.z).toBeCloseTo(0.39);

      const common = { formatVersion: CONTRACT_FORMAT_VERSION, tick: 1, sequence: 0 } as const;
      const damageEvents: SortieEvent[] = [turret.id, scout.id].map((targetId, index) => ({
        ...common,
        eventId: `damage-${targetId}`,
        sequence: index,
        type: 'damage-applied',
        targetId,
        amount: 1,
        armorRemaining: 1,
      }));
      visuals.consumeEvents(damageEvents);
      visuals.update(createSnapshot(generated, scout.position, scout.armor, target, 8), 0, 1);
      expect(scene.getMeshByName(`turret-windup-${turret.id}`)?.material?.name).toBe('sortie-impact');
      expect(scene.getMeshByName(`scout-windup-${scout.id}`)?.material?.name).toBe('sortie-impact');
      expect(scene.getMeshByName(`turret-windup-${turret.id}`)?.scaling.x).toBeCloseTo(1.35);
      expect(scene.getMeshByName(`scout-windup-${scout.id}`)?.scaling.x).toBeCloseTo(1.35);

      const destroyedEvents: SortieEvent[] = [turret.id, scout.id].map((targetId, index) => ({
        ...common,
        eventId: `destroyed-${targetId}`,
        sequence: index,
        type: 'actor-destroyed',
        targetId,
      }));
      visuals.consumeEvents(destroyedEvents);
      expect(scene.getMeshByName(`turret-aim-${turret.id}`)?.isEnabled()).toBe(false);
      expect(scene.getMeshByName(`scout-aim-${scout.id}`)?.isEnabled()).toBe(false);
      expect(scene.getMeshByName(`turret-housing-${turret.id}`)?.material?.name).toBe('sortie-burned');
      expect(scene.getMeshByName(`scout-hull-${scout.id}`)?.material?.name).toBe('sortie-burned');
      expect(turretSwivel.rotation.z).toBeCloseTo(0.3);
      expect(turretSwivel.position.y).toBeCloseTo(0.48);
      expect(scoutRoot.rotation.z).toBeCloseTo(0.16);
      expect(scoutSwivel.rotation.z).toBeCloseTo(0.28);

      visuals.dispose();
      expect(scene.getTransformNodeByName(`turret-${turret.id}`)).toBeNull();
      expect(scene.getTransformNodeByName(`scout-${scout.id}`)).toBeNull();
      expect(scene.getMeshByName(`turret-aim-${turret.id}`)).toBeNull();
      expect(scene.getMeshByName(`scout-aim-${scout.id}`)).toBeNull();
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
  it('exposes the rendered rocket position for trail alignment and removes it on impact', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const generated = generateSortie(42, '1.2.0');
    const visuals = await createTestSortieVisuals(scene, shadows, generated);
    const snapshot = createSnapshot(generated, { x: 30, y: 8, z: 30 }, 45);
    const rocket = {
      id: 'rocket-one',
      ownerId: snapshot.combat.flight.playerId,
      kind: 'rocket' as const,
      position: { x: 15, y: 14, z: 24 },
      velocity: { x: 1.2, y: 0, z: 0 },
      ticksRemaining: 30,
    };
    try {
      const cannonMuzzle = { x: 14, y: 13.5, z: 24 };
      const missileRail = { x: 14, y: 14, z: 24.5 };
      const launch = {
        formatVersion: CONTRACT_FORMAT_VERSION,
        type: 'weapon-fired',
        eventId: 'player-launch',
        tick: 1,
        sequence: 0,
        shooterId: rocket.ownerId,
        weapon: 'rocket',
        origin: { ...rocket.position },
        direction: { x: 1, y: 0, z: 0 },
        projectileId: rocket.id,
      } as const;
      const cannon = { ...launch, eventId: 'player-cannon', weapon: 'cannon', projectileId: null } as const;
      const [renderedLaunch, renderedCannon] = visuals.consumeEvents([launch, cannon], (weapon) =>
        weapon === 'cannon' ? cannonMuzzle : missileRail,
      );
      expect(renderedLaunch).toEqual({ ...launch, origin: missileRail });
      expect(renderedCannon).toEqual({ ...cannon, origin: cannonMuzzle });
      expect(launch.origin).toEqual(rocket.position);
      snapshot.combat.projectiles = [rocket, { ...rocket, id: 'enemy-round-one', kind: 'enemy-round' }];
      visuals.update(snapshot, 1 / 60, 1);
      const rendered = visuals.rocketPositions.get(rocket.id);
      const root = scene.getTransformNodeByName(`projectile-${rocket.id}`)!;
      expect(visuals.rocketPositions.size).toBe(1);
      expect(rendered).toBe(root.position);
      expect(root.position.asArray()).toEqual([missileRail.x, missileRail.y, missileRail.z]);

      rocket.position.x = 16.2;
      visuals.update(snapshot, 1 / 60, 1.1);
      expect(visuals.rocketPositions.get(rocket.id)).toBe(rendered);
      expect(rendered?.x).toBeGreaterThan(missileRail.x);
      expect(rendered?.x).toBeLessThan(rocket.position.x);

      snapshot.combat.projectiles = [];
      visuals.update(snapshot, 1 / 60, 1.2);
      expect(visuals.rocketPositions.size).toBe(0);
      expect(root.isDisposed()).toBe(true);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('creates, removes and restores a dynamic cargo cache from authoritative supply snapshots', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const base = generateSortie(0, '1.44.0');
    const leader = base.combat.threats?.find(({ id }) => id === 'road-convoy-leader');
    if (!leader) throw new Error('Generator 1.44 did not create its convoy leader');
    const generated = {
      ...base,
      combat: {
        ...base.combat,
        cargoDrops: [
          {
            carrierId: leader.id,
            supplyId: 'supply-convoy-cargo',
            radius: 5,
            interactionTicks: 60,
            resources: { fuelTicks: 1_800, cannonAmmo: 30, rockets: 1 },
            excludedAreas: [],
          },
        ],
      },
    };
    const visuals = await createTestSortieVisuals(scene, shadows, generated);
    const snapshot = createSnapshot(generated, leader.position, leader.armor);
    const cargo = {
      id: 'supply-convoy-cargo',
      position: { x: 90, y: 7, z: 92 },
      radius: 5,
      collected: false,
      interactionTicks: 0,
    };

    try {
      visuals.update(snapshot, 1 / 60, 1);
      expect(scene.getTransformNodeByName('supply-supply-convoy-cargo')).toBeNull();

      snapshot.combat.supplies.push(cargo);
      visuals.update(snapshot, 1 / 60, 2);
      const root = scene.getTransformNodeByName('supply-supply-convoy-cargo');
      const box = scene.getMeshByName('supply-box-supply-convoy-cargo');
      expect(root?.position.x).toBe(cargo.position.x);
      expect(root?.position.z).toBe(cargo.position.z);
      expect(shadows.getShadowMap()?.renderList).toContain(box);

      snapshot.combat.supplies = [];
      visuals.update(snapshot, 1 / 60, 3);
      expect(root?.isDisposed()).toBe(true);
      expect(shadows.getShadowMap()?.renderList).not.toContain(box);

      snapshot.combat.supplies = [{ ...cargo, collected: true }];
      visuals.update(snapshot, 1 / 60, 4);
      const restored = scene.getTransformNodeByName('supply-supply-convoy-cargo');
      expect(restored).not.toBeNull();
      expect(scene.getTransformNodeByName('supply-crate-supply-convoy-cargo')?.isEnabled()).toBe(false);
      visuals.update(snapshot, 1 / 60, 5);
      expect(scene.getTransformNodeByName('supply-supply-convoy-cargo')).toBe(restored);
    } finally {
      visuals.dispose();
      scene.dispose();
      engine.dispose();
    }
  }, 60_000);
});

function createSnapshot(
  generated: ReturnType<typeof generateSortie>,
  scoutPosition: { x: number; y: number; z: number },
  scoutArmor: number,
  aimingAt: WorldVector3 | null = null,
  windupTicksRemaining = 0,
): SortieSnapshot {
  const flightSpawn = generated.combat.flightSpawn;
  return {
    formatVersion: CONTRACT_FORMAT_VERSION,
    missionId: generated.mission.id,
    combat: {
      formatVersion: CONTRACT_FORMAT_VERSION,
      tick: 1,
      flight: {
        formatVersion: CONTRACT_FORMAT_VERSION,
        tick: 1,
        playerId: flightSpawn.playerId,
        position: { ...flightSpawn.position },
        velocity: { x: 0, y: 0, z: 0 },
        yawRadians: flightSpawn.yawRadians ?? 0,
        aimRadians: flightSpawn.aimRadians ?? 0,
        hoverActive: false,
      },
      resources: { ...generated.combat.resources },
      threats: (generated.combat.threats ?? []).map((threat) => ({
        id: threat.id,
        position: threat.id === 'patrol-scout' ? { ...scoutPosition } : { ...threat.position },
        radius: threat.radius,
        armor: threat.id === 'patrol-scout' ? scoutArmor : threat.armor,
        aimingAt,
        windupTicksRemaining,
      })),
      projectiles: [],
      supplies: (generated.combat.supplies ?? []).map((supply) => ({
        id: supply.id,
        position: { ...supply.position },
        radius: supply.radius,
        collected: false,
        interactionTicks: 0,
      })),
      status: 'active',
      failureReason: null,
    },
    objectives: generated.mission.objectives.map((objective) => ({
      id: objective.id,
      type: objective.type,
      status: 'pending',
      completedCount: 0,
      requiredCount: objective.type === 'destroy' ? objective.requiredCount : 1,
      interactionTicks: 0,
      requiredInteractionTicks: objective.type === 'destroy' ? 0 : 90,
    })),
    status: 'active',
    extractionTicks: 0,
    requiredExtractionTicks: 90,
  };
}
