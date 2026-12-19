import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type FlightSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { createHelicopter } from './helicopter.js';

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
  it('updates the fixed presentation model without allocating per frame and releases it', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const view = createHelicopter(scene);
    try {
      const initialMeshCount = scene.meshes.length;
      const blurNames = ['main-rotor-blur', 'main-rotor-edge', 'main-rotor-sweep-0', 'tail-rotor-blur'];

      expect(initialMeshCount).toBeGreaterThan(20);
      expect(blurNames.every((name) => scene.getMeshByName(name) !== null)).toBe(true);
      expect(view.shadowMeshes.some(({ name }) => blurNames.includes(name))).toBe(false);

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
      expect(scene.materials).toHaveLength(0);
      expect(() => view.dispose()).not.toThrow();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
