import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { ThreatSnapshot } from '@voxel-strike/contracts';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';
import { loadTestGroundModel } from './sortie-model-test-helpers';
import { createGroundThreatView } from './ground-threat-view';
import { infantryHitBoxes } from './infantry-hit-boxes';
import { vehicleHitBoxes } from './vehicle-hit-boxes';

function fixture() {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const materials = {
    olive: new StandardMaterial('olive', scene),
    sand: new StandardMaterial('sand', scene),
    dark: new StandardMaterial('dark', scene),
    burned: new StandardMaterial('burned', scene),
    hostile: new StandardMaterial('hostile', scene),
    hostileBeam: new StandardMaterial('beam', scene),
    impact: new StandardMaterial('impact', scene),
  };
  return { engine, scene, materials };
}

function snapshot(definition: ThreatDefinition): ThreatSnapshot {
  return {
    id: definition.id,
    position: { ...definition.position },
    radius: definition.radius,
    armor: definition.armor,
    aimingAt: null,
    windupTicksRemaining: 0,
  };
}

describe('authored ground threat presentation', () => {
  it('moves an armored patrol, aligns its weapon, and settles the burned vehicle with borrowed materials intact', async () => {
    const { engine, scene, materials } = fixture();
    const definition: ThreatDefinition = {
      id: 'armor',
      position: { x: 10, y: 6.5, z: 10 },
      radius: 1.5,
      armor: 90,
      attackProfile: 'armored',
      groundFootprintRadius: 1.6,
      patrol: {
        kind: 'scout-loop',
        waypoints: [
          { x: 10, z: 10 },
          { x: 14, z: 10 },
        ],
        speedPerTick: 0.1,
      },
    };
    let surface = 5;
    const asset = await loadTestGroundModel(scene, 't-72');
    const view = createGroundThreatView(scene, materials, definition, asset, () => surface);
    const root = scene.getTransformNodeByName('ground-armor-t-72-root')!;
    const swivel = scene.getTransformNodeByName('ground-armor-t-72-swivel')!;
    const beam = scene.getMeshByName('ground-aim-armor')!;
    const coil = scene.getMeshByName('ground-windup-armor')!;
    const state = snapshot(definition);
    try {
      state.position.x += 0.2;
      state.aimingAt = { x: 10.2, y: 10, z: 18 };
      state.windupTicksRemaining = 6;
      view.update(state, 1 / 60, 1);
      expect(root.position.asArray()).toEqual([10.2, 5, 10]);
      expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
      expect(swivel.rotation.y).toBeCloseTo(-Math.PI / 2);
      expect(beam.isEnabled()).toBe(true);
      expect(coil.isEnabled()).toBe(true);
      const muzzle = view.muzzlePointAt(state.position);
      expect(beam.position.x).toBeCloseTo((muzzle.x + state.aimingAt.x) / 2);
      expect(beam.position.y).toBeCloseTo((muzzle.y + state.aimingAt.y) / 2);
      expect(beam.position.z).toBeCloseTo((muzzle.z + state.aimingAt.z) / 2);
      const shifted = view.muzzlePointAt({
        x: state.position.x + 2,
        y: state.position.y,
        z: state.position.z,
      });
      expect(shifted.x).toBeCloseTo(muzzle.x + 2);
      view.flashDamage();
      view.update(state, 0, 1);
      expect(coil.material).toBe(materials.impact);
      view.markDestroyed();
      state.armor = 0;
      surface = 4;
      view.update(state, 0.1, 1.1);
      expect(root.position.y).toBe(4);
      expect(beam.isEnabled()).toBe(false);
      expect(coil.isEnabled()).toBe(false);
      expect(view.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      view.dispose();
      view.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(scene.materials).toEqual(expect.arrayContaining(Object.values(materials)));
    } finally {
      view.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('initializes convoy heading and follows authoritative slope without changing combat state', async () => {
    const { engine, scene, materials } = fixture();
    const route = {
      id: 'road-route',
      waypoints: [
        { x: 10, z: 10 },
        { x: 40, z: 10 },
        { x: 40, z: 40 },
      ],
      speedPerTick: 0.06,
      footprintRadius: 1.5,
      spacing: 6,
    };
    const definition: ThreatDefinition = {
      id: 'convoy',
      position: { x: 20, y: 6.4, z: 10 },
      radius: 1.4,
      armor: 60,
      roadTravel: { routeId: route.id, initialDistance: 10 },
    };
    const asset = await loadTestGroundModel(scene, 'bmp-2');
    const view = createGroundThreatView(scene, materials, definition, asset, () => 5, route);
    const root = scene.getTransformNodeByName('ground-convoy-bmp-2-root')!;
    try {
      expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
      const state = snapshot(definition);
      state.position = { x: 20.2, y: 6.45, z: 10 };
      const before = structuredClone(state);
      view.update(state, 1 / 60, 1);
      expect(root.position.y).toBeCloseTo(5.05);
      expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
      expect(root.rotation.x).toBeLessThan(0);
      expect(state).toEqual(before);
      state.position = { x: 20.2, y: 6.4, z: 10.2 };
      view.update(state, 1 / 60, 2);
      expect(root.rotation.y).toBeCloseTo(0);
      expect(root.rotation.x).toBeGreaterThan(0);
      // A render can skip the turn and the entire windup. The tick pose still wins.
      state.weaponHitBoxes = {
        ...vehicleHitBoxes('bmp-2', definition.radius),
        yaw: 1.2,
        pitch: -0.19,
        swivelYaw: 2.8,
      };
      view.update(state, 1 / 60, 3);
      expect(root.rotation.asArray()).toEqual([-0.19, 1.2, 0]);
      expect(scene.getTransformNodeByName('ground-convoy-bmp-2-swivel')!.rotation.y).toBe(2.8);
    } finally {
      view.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it.each(['scud-b', 'bm-21-grad'] as const)(
    'presents a stationary passive %s objective and settles its wreck',
    async (equipment) => {
      const { engine, scene, materials } = fixture();
      const definition: ThreatDefinition = {
        id: 'launcher',
        position: { x: 8, y: 5.65, z: 12 },
        radius: 1.65,
        armor: 80,
        attackProfile: 'passive',
        groundFootprintRadius: 1.75,
      };
      let ground = 4;
      const asset = await loadTestGroundModel(scene, equipment);
      const view = createGroundThreatView(scene, materials, definition, asset, () => ground);
      const state = snapshot(definition);
      try {
        const root = scene.getTransformNodeByName(`strategic-launcher-${equipment}-root`)!;
        view.update(state, 1 / 60, 1);
        expect(root.position.x).toBe(8);
        expect(root.position.y).toBeCloseTo(4);
        expect(root.position.z).toBe(12);
        expect(scene.getMeshByName('ground-aim-launcher')!.isEnabled()).toBe(false);
        expect(scene.getMeshByName('ground-windup-launcher')!.isEnabled()).toBe(false);
        expect(view.shadowMeshes.length).toBeGreaterThan(0);
        state.armor = 0;
        ground = 3.5;
        view.update(state, 1 / 60, 2);
        expect(root.position.y).toBe(3.5);
        expect(view.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      } finally {
        view.dispose();
        scene.dispose();
        engine.dispose();
      }
    },
  );

  it.each(['igla', 'strela'] as const)('restores the entire %s pose after a skipped windup', async (id) => {
    const { engine, scene, materials } = fixture();
    const definition = { id: 'soldier', radius: 0.55, armor: 36, position: { x: 4, y: 3.55, z: 5 } };
    const asset = await loadTestGroundModel(scene, id);
    const view = createGroundThreatView(scene, materials, definition, asset, () => 3);
    try {
      const state = snapshot(definition);
      state.weaponHitBoxes = { ...infantryHitBoxes(id, definition.radius), yaw: -Math.PI / 2 };
      view.update(state, 0, 0);
      const root = scene.getTransformNodeByName('missile-soldier-soldier')!;
      expect(root.rotation.y).toBe(state.weaponHitBoxes.yaw);
      expect(view.muzzlePointAt(state.position).x).toBeCloseTo(4 - (id === 'igla' ? 0.508 : 0.418));
      state.weaponHitBoxes.yaw = 0.83;
      state.armor = 0;
      view.markDestroyed();
      view.update(state, 0, 0);
      expect(root.rotation.y).toBe(0.83);
      expect(root.rotation.z).toBeCloseTo(1.15);
    } finally {
      view.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('aims a stationary infantry miniature with its actual launcher tip and restores a fallen wreck', async () => {
    const { engine, scene, materials } = fixture();
    const definition: ThreatDefinition = {
      id: 'soldier',
      position: { x: 4, y: 3.7, z: 5 },
      radius: 0.7,
      armor: 36,
      attackProfile: 'infantry',
      groundFootprintRadius: 0.4,
    };
    const asset = await loadTestGroundModel(scene, 'igla');
    const view = createGroundThreatView(scene, materials, definition, asset, () => 3);
    const state = snapshot(definition);
    try {
      state.aimingAt = { x: 8, y: 9, z: 5 };
      state.windupTicksRemaining = 10;
      view.update(state, 1 / 60, 1);
      const root = scene.getTransformNodeByName('missile-soldier-soldier')!;
      const launcher = scene.getMeshByName('missile-soldier-igla-front-soldier')!;
      launcher.computeWorldMatrix(true);
      const muzzle = view.muzzlePointAt(state.position);
      expect(root.rotation.y).toBeCloseTo(Math.PI / 2);
      expect(muzzle.x).toBeCloseTo(launcher.getBoundingInfo().boundingBox.maximumWorld.x);
      state.armor = 0;
      view.dispose();
      const restored = createGroundThreatView(scene, materials, definition, asset, () => 3);
      try {
        restored.update(state, 0, 0);
        expect(scene.getMeshByName('ground-windup-soldier')?.isEnabled()).toBe(false);
        expect(scene.getTransformNodeByName('missile-soldier-soldier')?.rotation.z).toBeCloseTo(1.15);
        expect(restored.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      } finally {
        restored.dispose();
      }
    } finally {
      view.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('aims a compact mortar team from the tube muzzle and restores its burned position', async () => {
    const { engine, scene, materials } = fixture();
    const definition: ThreatDefinition = {
      id: 'mortar-crew',
      position: { x: 6, y: 3.8, z: 7 },
      radius: 0.7,
      armor: 36,
      attackProfile: 'infantry',
      groundFootprintRadius: 0.55,
    };
    const asset = await loadTestGroundModel(scene, 'mortar-team');
    const view = createGroundThreatView(scene, materials, definition, asset, () => 3);
    const state = snapshot(definition);
    try {
      state.aimingAt = { x: 6, y: 3, z: 18 };
      state.windupTicksRemaining = 12;
      view.update(state, 1 / 60, 1);
      const root = scene.getTransformNodeByName('mortar-team-mortar-crew-root')!;
      const anchor = scene.getTransformNodeByName('mortar-team-mortar-crew-weapon-anchor')!;
      anchor.computeWorldMatrix(true);
      const muzzle = view.muzzlePointAt(state.position);
      expect(root.rotation.y).toBeCloseTo(0);
      expect(muzzle.x).toBeCloseTo(anchor.getAbsolutePosition().x);
      expect(muzzle.y).toBeCloseTo(anchor.getAbsolutePosition().y);
      expect(muzzle.z).toBeCloseTo(anchor.getAbsolutePosition().z);
      expect(view.shadowMeshes).toHaveLength(12);

      state.armor = 0;
      view.markDestroyed();
      view.update(state, 0, 2);
      expect(scene.getMeshByName('ground-windup-mortar-crew')?.isEnabled()).toBe(false);
      expect(view.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
    } finally {
      view.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
