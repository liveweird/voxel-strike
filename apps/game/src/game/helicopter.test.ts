import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type FlightSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { createHelicopter } from './helicopter.js';
import { loadApacheAsset } from './models/apache-asset.js';

const bytes = () => readFile(new URL('../assets/models/apache.glb', import.meta.url));

const snapshot: FlightSnapshot = {
  formatVersion: CONTRACT_FORMAT_VERSION,
  tick: 1,
  playerId: 'pilot-one',
  position: { x: 12, y: 9, z: 18 },
  velocity: { x: 8, y: -1, z: 5 },
  yawRadians: 0.7,
  aimRadians: -1.2,
  hoverActive: false,
};

describe('helicopter view', () => {
  it('updates the fixed presentation model without allocating per frame and releases it', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const asset = await loadApacheAsset(scene, await bytes());
    const view = createHelicopter(asset);
    try {
      const initialMeshCount = scene.meshes.length;
      const blurNames = ['main-rotor-blur', 'main-rotor-edge', 'main-rotor-sweep-0', 'tail-rotor-blur'];

      expect(initialMeshCount).toBeGreaterThan(35);
      expect(initialMeshCount).toBeLessThanOrEqual(60);
      expect(blurNames.every((name) => scene.getMeshByName(name) !== null)).toBe(true);
      expect(view.shadowMeshes.some(({ name }) => blurNames.includes(name))).toBe(false);
      expect(view.shadowMeshes.some(({ name }) => name === 'helicopter-fuselage')).toBe(true);
      expect(view.shadowMeshes.some(({ name }) => name === 'tail-boom')).toBe(true);
      expect(view.shadowMeshes.some(({ name }) => name === 'longbow-radar-dome')).toBe(true);
      expect(view.shadowMeshes.some(({ name }) => name === 'helicopter-cockpit-forward')).toBe(false);
      expect(view.shadowMeshes.filter(({ name }) => name.startsWith('main-rotor-blade-'))).toHaveLength(4);
      expect(view.shadowMeshes.filter(({ name }) => name.startsWith('tail-rotor-blade-'))).toHaveLength(4);

      view.update(snapshot, 1 / 60);
      view.update(
        {
          ...snapshot,
          tick: 2,
          position: { x: 13, y: 8.8, z: 19 },
          velocity: { x: -7, y: 2, z: 3 },
          hoverActive: true,
        },
        1 / 30,
      );

      expect(scene.meshes).toHaveLength(initialMeshCount);
      expect(view.root.position.asArray()).toEqual([13, 8.8, 19]);
      expect(
        view.root.getChildTransformNodes().every((node) => node.rotation.asArray().every(Number.isFinite)),
      ).toBe(true);

      view.dispose();
      expect(scene.meshes).toHaveLength(0);
      expect(() => view.dispose()).not.toThrow();
    } finally {
      asset.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps the Longbow silhouette inside its vertical allowance and preserves rotor scale', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const asset = await loadApacheAsset(scene, await bytes());
    const view = createHelicopter(asset);
    try {
      const radar = scene.getMeshByName('longbow-radar-dome');
      const mainRotor = scene.getTransformNodeByName('main-rotor');
      expect(radar).not.toBeNull();
      expect(mainRotor).not.toBeNull();

      radar?.computeWorldMatrix(true);
      const radarTop = radar?.getBoundingInfo().boundingBox.maximumWorld.y ?? Number.POSITIVE_INFINITY;
      expect(radarTop).toBeLessThanOrEqual(1.5);

      const rotorBounds = mainRotor?.getHierarchyBoundingVectors(true);
      expect(rotorBounds?.max.x).toBeCloseTo(2.108, 3);
      expect(rotorBounds?.min.x).toBeCloseTo(-2.108, 3);
      const opaqueBlades = view.shadowMeshes.filter(({ name }) => name.startsWith('main-rotor-blade-'));
      for (const blade of opaqueBlades) blade.computeWorldMatrix(true);
      expect(
        Math.max(...opaqueBlades.map((blade) => blade.getBoundingInfo().boundingBox.maximumWorld.x)),
      ).toBeCloseTo(2.08675, 4);
      expect(
        Math.min(...opaqueBlades.map((blade) => blade.getBoundingInfo().boundingBox.minimumWorld.x)),
      ).toBeCloseTo(-2.08675, 4);
      expect(view.root.scaling.asArray()).toEqual([1, 1, 1]);

      for (const requiredPart of [
        'helicopter-cockpit-forward',
        'helicopter-cockpit-rear',
        'engine-nacelle--1',
        'engine-nacelle-1',
        'landing-wheel--1',
        'landing-wheel-1',
        'weapon-pod--1',
        'weapon-pod-1',
        'nose-turret-barrel',
      ]) {
        expect(scene.getMeshByName(requiredPart), requiredPart).not.toBeNull();
      }
    } finally {
      view.dispose();
      asset.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('shows pronounced lateral drift and forward momentum without moving the authoritative root', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const asset = await loadApacheAsset(scene, await bytes());
    const view = createHelicopter(asset);
    try {
      const attitude = scene.getTransformNodeByName('helicopter-attitude');
      expect(attitude).not.toBeNull();

      const drifting = {
        ...snapshot,
        velocity: { x: 10, y: 0, z: 0 },
        yawRadians: 0,
      } satisfies FlightSnapshot;
      for (let frame = 0; frame < 60; frame += 1) view.update(drifting, 1 / 60);

      expect(attitude?.rotation.z).toBeLessThan(-0.22);
      expect(view.root.rotation.z).toBe(0);

      const advancing = {
        ...drifting,
        tick: 2,
        velocity: { x: 0, y: 0, z: 10 },
      } satisfies FlightSnapshot;
      for (let frame = 0; frame < 60; frame += 1) view.update(advancing, 1 / 60);

      expect(attitude?.rotation.x).toBeGreaterThan(0.15);
      expect(view.root.position.asArray()).toEqual([12, 9, 18]);

      // Replaying a combat pose must bypass the legacy frame-rate easing.
      view.reset(advancing, { pitch: -0.12, bank: 0.21 });
      expect(attitude?.rotation.asArray()).toEqual([-0.12, 0, 0.21]);
      view.update(drifting, 0, { pitch: 0.09, bank: -0.15 });
      expect(attitude?.rotation.asArray()).toEqual([0.09, 0, -0.15]);
    } finally {
      view.dispose();
      asset.dispose();
      scene.dispose();
      engine.dispose();
    }
  });

  it('responds consistently across frame rates and explicitly resets same-tick presentation state', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    const asset = await loadApacheAsset(scene, await bytes());
    const sixtyFps = createHelicopter(asset);
    const thirtyFps = createHelicopter(asset);
    try {
      const drifting = {
        ...snapshot,
        tick: 120,
        velocity: { x: 0, y: 0, z: 10 },
        yawRadians: 0.75,
      } satisfies FlightSnapshot;
      const resting = {
        ...drifting,
        tick: 119,
        velocity: { x: 0, y: 0, z: 0 },
        yawRadians: 0,
      } satisfies FlightSnapshot;
      sixtyFps.update(resting, 0);
      thirtyFps.update(resting, 0);
      for (let frame = 0; frame < 60; frame += 1) sixtyFps.update(drifting, 1 / 60);
      for (let frame = 0; frame < 30; frame += 1) thirtyFps.update(drifting, 1 / 30);

      const sixtyAttitude = sixtyFps.root
        .getChildTransformNodes()
        .find(({ name }) => name === 'helicopter-attitude');
      const thirtyAttitude = thirtyFps.root
        .getChildTransformNodes()
        .find(({ name }) => name === 'helicopter-attitude');
      expect(sixtyAttitude?.rotation.z).toBeCloseTo(thirtyAttitude?.rotation.z ?? Number.NaN, 5);
      expect(sixtyAttitude?.rotation.x).toBeCloseTo(thirtyAttitude?.rotation.x ?? Number.NaN, 5);
      expect(Math.abs(sixtyAttitude?.rotation.z ?? 0)).toBeGreaterThan(0.22);

      const frozenBank = sixtyAttitude?.rotation.z;
      const resetSnapshot = {
        ...drifting,
        velocity: { x: 0, y: 0, z: 0 },
        yawRadians: 0,
      } satisfies FlightSnapshot;
      sixtyFps.update(resetSnapshot, 0);
      expect(sixtyAttitude?.rotation.z).toBe(frozenBank);

      sixtyFps.reset(resetSnapshot);
      expect(sixtyAttitude?.rotation.x).toBeCloseTo(0, 10);
      expect(sixtyAttitude?.rotation.z).toBeCloseTo(0, 10);
      expect(sixtyFps.root.position.asArray()).toEqual([12, 9, 18]);
    } finally {
      sixtyFps.dispose();
      thirtyFps.dispose();
      asset.dispose();
      scene.dispose();
      engine.dispose();
    }
  });
});
