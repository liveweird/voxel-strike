import { readFile } from 'node:fs/promises';
import type { BoundingBox } from '@babylonjs/core/Culling/boundingBox.js';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { CONTRACT_FORMAT_VERSION, type FlightSnapshot } from '@voxel-strike/contracts';
import { describe, expect, it } from 'vitest';

import { createHelicopter } from '../helicopter.js';
import { createApacheModel } from './apache.js';
import { loadApacheAsset } from './apache-asset.js';

const bytes = () => readFile(new URL('../../assets/models/apache.glb', import.meta.url));

const flight: FlightSnapshot = {
  formatVersion: CONTRACT_FORMAT_VERSION,
  tick: 1,
  playerId: 'pilot-one',
  position: { x: 12, y: 9, z: 18 },
  velocity: { x: 8, y: -1, z: 5 },
  yawRadians: 0.7,
  aimRadians: -1.2,
  hoverActive: false,
};

describe('Apache GLB', () => {
  it('places the cannon and launch anchors at the visible barrel and center rocket tube faces', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadApacheAsset(scene, await bytes());
      const model = asset.instantiate();
      const barrel = boundsOf(scene, 'nose-turret-barrel');
      const muzzle = positionOf(scene, model.cannonMuzzle.name);
      expect(muzzle.asArray()).toEqual([
        expect.closeTo(barrel.centerWorld.x, 5),
        expect.closeTo(barrel.centerWorld.y, 5),
        expect.closeTo(barrel.maximumWorld.z, 5),
      ]);

      const pod = boundsOf(scene, 'weapon-pod-1');
      const launch = positionOf(scene, model.missileLaunch.name);
      const hardware = scene.getMeshByName('airframe-hardware')!;
      const positions = hardware.getVerticesData('position')!;
      const matrix = hardware.computeWorldMatrix(true);
      let front = -Infinity;
      for (let index = 0; index < positions.length; index += 3) {
        const vertex = Vector3.TransformCoordinates(Vector3.FromArray(positions, index), matrix);
        // The circular center tube fits within this radius, with the surrounding tubes outside it.
        if (Math.hypot(vertex.x - pod.centerWorld.x, vertex.y - pod.centerWorld.y) < 0.04) {
          front = Math.max(front, vertex.z);
        }
      }
      expect(front).toBeGreaterThan(pod.maximumWorld.z);
      expect(launch.asArray()).toEqual([
        expect.closeTo(pod.centerWorld.x, 5),
        expect.closeTo(pod.centerWorld.y, 5),
        expect.closeTo(front, 5),
      ]);

      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('matches the procedural rotor, turret and weapon poses in the right-handed flight scene', async () => {
    const engine = new NullEngine();
    const source = new Scene(engine);
    const imported = new Scene(engine);
    source.useRightHandedSystem = true;
    imported.useRightHandedSystem = true;
    try {
      const originalView = createHelicopter({
        instantiate: () => createApacheModel(source),
        dispose: () => undefined,
      });
      const asset = await loadApacheAsset(imported, await bytes());
      const glbView = createHelicopter(asset);
      expect(glbView.shadowMeshes.map(({ name }) => name).sort()).toEqual(
        originalView.shadowMeshes.map(({ name }) => name).sort(),
      );
      const initialMeshCount = imported.meshes.length;
      originalView.reset(flight);
      glbView.reset(flight);

      for (const [heading, aim, frameSeconds] of [
        [0.7, -1.2, 0.017],
        [-1.4, 1.8, 0.047],
      ] as const) {
        const next = { ...flight, yawRadians: heading, aimRadians: aim };
        originalView.update(next, frameSeconds);
        glbView.update(next, frameSeconds);
        for (const part of [
          'helicopter-fuselage',
          'main-rotor-blade-0',
          'tail-rotor-blade-0',
          'nose-turret-barrel',
          'helicopter-cannon-muzzle',
          'helicopter-missile-launch',
        ]) {
          expect(positionOf(imported, part).equalsWithEpsilon(positionOf(source, part), 1e-4), part).toBe(
            true,
          );
        }
        for (const [weapon, anchor] of [
          ['cannon', 'helicopter-cannon-muzzle'],
          ['missile', 'helicopter-missile-launch'],
        ] as const) {
          const worldOrigin = glbView.weaponOriginAt(weapon, next);
          const visualAnchor = positionOf(imported, anchor);
          expect(worldOrigin).toMatchObject({
            x: expect.closeTo(visualAnchor.x, 4),
            y: expect.closeTo(visualAnchor.y, 4),
            z: expect.closeTo(visualAnchor.z, 4),
          });
        }
      }

      const renderedRoot = glbView.root.position.clone();
      const muzzleForEvent = glbView.weaponOriginAt('cannon', {
        ...flight,
        position: { x: 40, y: 9, z: 18 },
      });
      expect(muzzleForEvent.x).toBeGreaterThan(38);
      expect(glbView.root.position.equals(renderedRoot)).toBe(true);
      expect(imported.meshes).toHaveLength(initialMeshCount);
      const bounds = (scene: Scene) => {
        const body = scene.getMeshByName('helicopter-fuselage')!;
        body.computeWorldMatrix(true);
        return body.getBoundingInfo().boundingBox;
      };
      expect(bounds(imported).minimumWorld.equalsWithEpsilon(bounds(source).minimumWorld, 1e-4)).toBe(true);
      expect(bounds(imported).maximumWorld.equalsWithEpsilon(bounds(source).maximumWorld, 1e-4)).toBe(true);
      glbView.dispose();
      expect(imported.meshes).toHaveLength(0);
      const replacement = createHelicopter(asset);
      expect(replacement.shadowMeshes).toHaveLength(originalView.shadowMeshes.length);
      replacement.dispose();
      originalView.dispose();
      asset.dispose();
    } finally {
      imported.dispose();
      source.dispose();
      engine.dispose();
    }
  });

  it('mirrors the paired airframe parts and aligns the radar dome with the rotor mast', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadApacheAsset(scene, await bytes());
      const model = asset.instantiate();

      for (const part of ['engine-nacelle', 'stub-wing', 'weapon-pod', 'landing-wheel']) {
        const negative = boundsOf(scene, `${part}--1`);
        const positive = boundsOf(scene, `${part}-1`);
        expect(positive.centerWorld.x, part).toBeGreaterThan(0);
        expect(negative.minimumWorld.asArray(), part).toEqual([
          expect.closeTo(-positive.maximumWorld.x, 4),
          expect.closeTo(positive.minimumWorld.y, 4),
          expect.closeTo(positive.minimumWorld.z, 4),
        ]);
        expect(negative.maximumWorld.asArray(), part).toEqual([
          expect.closeTo(-positive.minimumWorld.x, 4),
          expect.closeTo(positive.maximumWorld.y, 4),
          expect.closeTo(positive.maximumWorld.z, 4),
        ]);
      }

      const dome = boundsOf(scene, 'longbow-radar-dome').centerWorld;
      const cap = boundsOf(scene, 'longbow-radar-cap');
      expect(cap.maximumWorld.y).toBeLessThanOrEqual(1.5);
      expect(cap.centerWorld.x).toBeCloseTo(dome.x, 4);
      expect(cap.centerWorld.z).toBeCloseTo(dome.z, 4);
      const mast = boundsOf(scene, 'main-rotor-mast').centerWorld;
      expect(dome.x).toBeCloseTo(mast.x, 4);
      expect(dome.z).toBeCloseTo(mast.z, 4);

      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('preserves the linear paint, translucent glass and unlit rotor blur', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadApacheAsset(scene, await bytes());
      const model = asset.instantiate();
      const painted = scene.getMeshByName('helicopter-fuselage')!.material;
      expect(painted).toBeInstanceOf(PBRMaterial);
      expect(
        (painted as PBRMaterial).albedoColor.equalsWithEpsilon(
          Color3.FromHexString('#596244').toLinearSpace(true),
        ),
      ).toBe(true);
      const tinted = scene.getMeshByName('helicopter-cockpit-forward')!;
      expect(tinted.material?.alpha).toBeCloseTo(0.92);
      expect(tinted.material?.needAlphaBlendingForMesh(tinted)).toBe(true);
      const blurred = scene.getMeshByName('main-rotor-blur')!;
      expect(blurred.material).toBeInstanceOf(PBRMaterial);
      expect((blurred.material as PBRMaterial).unlit).toBe(true);
      expect(blurred.material?.alpha).toBeCloseTo(0.075);
      expect(blurred.material?.backFaceCulling).toBe(false);
      model.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('rejects a missing cannon anchor and releases the invalid asset', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const invalid = await bytes();
      const nameOffset = invalid.indexOf('"helicopter-cannon-muzzle"');
      expect(nameOffset).toBeGreaterThan(0);
      invalid.write('x', nameOffset + 1, 'ascii');
      await expect(loadApacheAsset(scene, invalid)).rejects.toThrow('helicopter-cannon-muzzle');
      expect(scene.meshes).toHaveLength(0);
      expect(scene.transformNodes).toHaveLength(0);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

function boundsOf(scene: Scene, name: string): BoundingBox {
  const mesh = scene.getMeshByName(name);
  if (!mesh || mesh.getTotalVertices() === 0) throw new Error(`The Apache mesh ${name} is missing.`);
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

function positionOf(scene: Scene, name: string): Vector3 {
  const node = scene.getTransformNodeByName(name) ?? scene.getMeshByName(name);
  if (!node) throw new Error(`The Apache part ${name} is missing.`);
  node.computeWorldMatrix(true);
  return node.getAbsolutePosition();
}
