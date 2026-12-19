import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type SortieSnapshot } from '@voxel-strike/contracts';
import { generateSortie } from '@voxel-strike/generation';
import { describe, expect, it } from 'vitest';

import { createSortieVisuals } from './sortie-visuals';

describe('mobile scout presentation', () => {
  it('tracks authoritative movement, shows wreck damage and disposes its resources', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const light = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);
    const shadows = new ShadowGenerator(32, light);
    const generated = generateSortie(42, '1.2.0');
    const scoutDefinition = generated.combat.threats?.find(({ patrol }) => patrol?.kind === 'scout-loop');
    if (!scoutDefinition) throw new Error('Generator 1.2 did not create its mobile scout');
    const visuals = createSortieVisuals(scene, shadows, generated);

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
      expect(scene.getMeshByName('scout-wheel-patrol-scout-1-1')).not.toBeNull();
      expect(hull?.material?.name).toBe('sortie-olive');

      visuals.update(createSnapshot(generated, movedPosition, 0), 1 / 60, 2);
      expect(hull?.material?.name).toBe('sortie-burned');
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
  });
});

function createSnapshot(
  generated: ReturnType<typeof generateSortie>,
  scoutPosition: { x: number; y: number; z: number },
  scoutArmor: number,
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
        aimingAt: null,
        windupTicksRemaining: 0,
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
