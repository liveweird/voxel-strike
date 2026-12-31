import { readFile } from 'node:fs/promises';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import type { ThreatDefinition } from '@voxel-strike/simulation';
import { describe, expect, it } from 'vitest';

import { createGroundThreatView } from '../ground-threat-view.js';
import { createScoutVehicle, type ScoutVehicleModel } from './scout-vehicles.js';
import { loadGroundModelAsset } from './ground-model-asset';
import { loadUazAsset } from './uaz-asset.js';

const bytes = () => readFile(new URL('../../assets/models/uaz-469.glb', import.meta.url));

describe('UAZ GLB', () => {
  it('round-trips silhouette, colors, weapon pivots and opaque shadows', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: paint(scene, 'olive', '#596244'),
      sand: paint(scene, 'sand', '#b69b65'),
      dark: paint(scene, 'dark', '#282c28'),
    };
    try {
      const asset = await loadUazAsset(scene, await bytes());
      const original = createScoutVehicle(scene, materials, 'original', 'uaz-469');
      const model = asset.instantiate('glb');
      expect(model.opaqueShadowMeshes).toEqual(model.armoredParts);
      expect(model.opaqueShadowMeshes).toHaveLength(original.opaqueShadowMeshes.length);
      expect(model.swivel.name).toBe('scout-swivel-glb');
      expect(model.windupPosition.equalsWithEpsilon(original.windupPosition)).toBe(true);
      expect(model.weaponHeight).toBeCloseTo(original.weaponHeight);
      for (const [heading, swivel] of [
        [0, 0],
        [0.7, -1.15],
      ]) {
        for (const candidate of [original, model]) {
          candidate.root.position.set(1, 2, 3);
          candidate.root.rotation.y = heading;
          candidate.swivel.rotation.y = swivel;
        }
        expect(
          modelBounds(model).every((point, index) => point.equalsWithEpsilon(modelBounds(original)[index])),
        ).toBe(true);
        expect(muzzle(model).equalsWithEpsilon(muzzle(original))).toBe(true);
      }
      const hull = model.armoredParts.find(({ name }) => name === 'scout-hull-glb');
      expect(hull?.material).toBeInstanceOf(PBRMaterial);
      expect(
        (hull?.material as PBRMaterial).albedoColor.equalsWithEpsilon(
          materials.olive.diffuseColor.toLinearSpace(true),
        ),
      ).toBe(true);
      model.root.dispose();
      expect(model.armoredParts.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(asset.instantiate('next').armoredParts).toHaveLength(original.armoredParts.length);
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps four mirrored road wheels grounded and the spare flat against the tailgate', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadUazAsset(scene, await bytes());
      const model = asset.instantiate('glb');
      expect(model.armoredParts.filter(({ name }) => name.startsWith('scout-wheel-glb-'))).toHaveLength(4);
      for (const longitudinal of [-1, 1]) {
        const left = partBounds(model, `scout-wheel-glb--1-${longitudinal}`);
        const right = partBounds(model, `scout-wheel-glb-1-${longitudinal}`);
        expect(left.centerWorld.x * right.centerWorld.x).toBeLessThan(0);
        expect(left.centerWorld.z * longitudinal).toBeGreaterThan(0);
        expect(left.minimumWorld.asArray()).toEqual([
          expect.closeTo(-right.maximumWorld.x, 4),
          expect.closeTo(0, 2),
          expect.closeTo(right.minimumWorld.z, 4),
        ]);
        expect(right.minimumWorld.y).toBeCloseTo(0, 2);
        expect(left.maximumWorld.asArray()).toEqual([
          expect.closeTo(-right.minimumWorld.x, 4),
          expect.closeTo(right.maximumWorld.y, 4),
          expect.closeTo(right.maximumWorld.z, 4),
        ]);
        const size = right.maximumWorld.subtract(right.minimumWorld);
        expect(size.x).toBeLessThan(Math.min(size.y, size.z));
      }

      const spare = partBounds(model, 'scout-spare-glb');
      const tailgate = partBounds(model, 'scout-tailgate-glb');
      expect(spare.centerWorld.x).toBeCloseTo(0, 4);
      expect(tailgate.minimumWorld.z).toBeLessThan(0);
      expect(spare.centerWorld.z).toBeLessThan(tailgate.minimumWorld.z);
      expect(spare.centerWorld.y).toBeGreaterThan(tailgate.minimumWorld.y);
      expect(spare.centerWorld.y).toBeLessThan(tailgate.maximumWorld.y);
      expect(Math.abs(spare.maximumWorld.z - tailgate.minimumWorld.z)).toBeLessThan(0.04);
      const size = spare.maximumWorld.subtract(spare.minimumWorld);
      expect(size.z).toBeLessThan(Math.min(size.x, size.y));
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('keeps the driver on the chassis and turns the gunner with the muzzle when aiming', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    try {
      const asset = await loadUazAsset(scene, await bytes());
      const model = asset.instantiate('glb');
      const barrel = partBounds(model, 'scout-barrel-glb');
      const muzzleAtRest = muzzle(model).clone();
      expect(muzzleAtRest.asArray()).toEqual([
        expect.closeTo(0, 4),
        expect.closeTo(1.1305, 4),
        expect.closeTo(0.527, 4),
      ]);
      expect(barrel.centerWorld.x).toBeCloseTo(muzzleAtRest.x, 4);
      expect(barrel.centerWorld.y).toBeCloseTo(muzzleAtRest.y, 4);
      expect(barrel.maximumWorld.z).toBeCloseTo(muzzleAtRest.z, 4);

      const driver = part(model, 'scout-driver-glb');
      const gunner = part(model, 'scout-gunner-glb');
      for (const suffix of ['', '-face', '-gear']) {
        expect(part(model, `scout-driver${suffix}-glb`).isDescendantOf(model.swivel)).toBe(false);
        expect(part(model, `scout-gunner${suffix}-glb`).isDescendantOf(model.swivel)).toBe(true);
      }
      const driverAtRest = driver.computeWorldMatrix(true).clone();
      const gunnerAtRest = gunner.computeWorldMatrix(true).clone();
      const swivelAtRest = model.swivel.computeWorldMatrix(true).clone();
      model.swivel.rotation.y = Math.PI / 2;
      const aim = swivelAtRest.invert().multiply(model.swivel.computeWorldMatrix(true));
      expect(driver.computeWorldMatrix(true).equals(driverAtRest)).toBe(true);
      expect(gunner.computeWorldMatrix(true).equals(gunnerAtRest)).toBe(false);
      expect(Array.from(gunner.getWorldMatrix().m)).toEqual(
        Array.from(gunnerAtRest.multiply(aim).m, (entry) => expect.closeTo(entry, 4)),
      );
      expect(muzzle(model).equalsWithEpsilon(Vector3.TransformCoordinates(muzzleAtRest, aim), 1e-4)).toBe(
        true,
      );
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it('lets the ground view aim and recolor an imported wreck independently of another scout', async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const materials = {
      olive: paint(scene, 'olive'),
      sand: paint(scene, 'sand'),
      dark: paint(scene, 'dark'),
      burned: paint(scene, 'burned'),
      hostile: paint(scene, 'hostile'),
      hostileBeam: paint(scene, 'beam'),
      impact: paint(scene, 'impact'),
    };
    const definition: ThreatDefinition = {
      id: 'asset-scout',
      position: { x: 8, y: 1.5, z: 8 },
      radius: 1.5,
      armor: 40,
    };
    try {
      const asset = await loadGroundModelAsset(scene, 'uaz-469', await bytes());
      const first = createGroundThreatView(scene, materials, definition, asset, () => 0);
      const second = createGroundThreatView(
        scene,
        materials,
        { ...definition, id: 'second-asset-scout' },
        asset,
        () => 0,
      );
      first.update({ ...definition, aimingAt: { x: 12, y: 1.5, z: 8 }, windupTicksRemaining: 3 }, 0, 0);
      expect(first.muzzlePointAt(definition.position)).toMatchObject({
        x: expect.closeTo(8.816, 4),
        y: expect.closeTo(1.1305, 4),
        z: expect.closeTo(7.711, 4),
      });
      first.markDestroyed();
      expect(first.shadowMeshes.every((mesh) => mesh.material === materials.burned)).toBe(true);
      expect(second.shadowMeshes.every((mesh) => mesh.material instanceof PBRMaterial)).toBe(true);
      first.dispose();
      expect(first.shadowMeshes.every((mesh) => mesh.isDisposed())).toBe(true);
      expect(second.shadowMeshes.every((mesh) => !mesh.isDisposed())).toBe(true);
      second.dispose();
      asset.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

it('imports the editor Apache GLB with its separate animated-part pivots intact', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  try {
    await Promise.all([
      import('@babylonjs/loaders/glTF/glTFFileLoader.js'),
      import('@babylonjs/loaders/glTF/2.0/index.js'),
    ]);
    const bytes = await readFile(new URL('../../assets/models/apache.glb', import.meta.url));
    const apache = await LoadAssetContainerAsync(bytes, scene, { pluginExtension: '.glb' });
    const attitude = apache.transformNodes.find(({ name }) => name === 'helicopter-attitude');
    expect(attitude).toBeDefined();
    for (const [pivot, mesh] of [
      ['main-rotor', 'main-rotor-blade-0'],
      ['tail-rotor', 'tail-rotor-blade-0'],
      ['nose-turret', 'nose-turret-barrel'],
    ]) {
      const joint = apache.transformNodes.find(({ name }) => name === pivot);
      expect(joint?.parent).toBe(attitude);
      expect(apache.meshes.find(({ name }) => name === mesh)?.parent).toBe(joint);
    }
    apache.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

function paint(scene: Scene, name: string, color = '#000000'): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = Color3.FromHexString(color);
  return material;
}

function part(model: ScoutVehicleModel, name: string) {
  const mesh = model.armoredParts.find((mesh) => mesh.name === name);
  if (!mesh) throw new Error(`The UAZ GLB mesh ${name} is missing.`);
  return mesh;
}

function partBounds(model: ScoutVehicleModel, name: string) {
  const mesh = part(model, name);
  mesh.computeWorldMatrix(true);
  return mesh.getBoundingInfo().boundingBox;
}

function modelBounds(model: ScoutVehicleModel): readonly Vector3[] {
  let minimum = new Vector3(Infinity, Infinity, Infinity);
  let maximum = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of model.armoredParts) {
    mesh.computeWorldMatrix(true);
    const bounds = mesh.getBoundingInfo().boundingBox;
    minimum = Vector3.Minimize(minimum, bounds.minimumWorld);
    maximum = Vector3.Maximize(maximum, bounds.maximumWorld);
  }
  return [minimum, maximum];
}

function muzzle(model: ScoutVehicleModel): Vector3 {
  model.weaponAnchor.computeWorldMatrix(true);
  return model.weaponAnchor.getAbsolutePosition();
}
