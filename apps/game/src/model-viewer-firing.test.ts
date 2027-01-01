import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Scene } from '@babylonjs/core/scene.js';
import { expect, it } from 'vitest';

import { glbBytes } from './game/sortie-model-test-helpers';
import { FiringPreview } from './model-viewer-firing';
import { loadViewerAsset, VIEWER_MODELS } from './model-viewer-models';

const camera = new Vector3(3, 5, 6);
const pixel = 0.001;

it.each(VIEWER_MODELS)('fires every $id mount in order, wraps, and releases the preview', async ({ id }) => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadViewerAsset(scene, id, await glbBytes(id));
    const { weapons, root } = asset.instantiate();
    const inventory = () => [scene.meshes.length, scene.transformNodes.length, scene.materials.length];
    const baseline = inventory();
    const preview = new FiringPreview(weapons, () => {});
    let allocated;
    for (const [index, weapon] of weapons.entries()) {
      preview.select(index);
      expect(preview.count).toBe(0);
      for (const muzzle of [...weapon.muzzles, weapon.muzzles[0]!]) {
        preview.fire();
        preview.update(0.06, camera, pixel);
        const origin = scene.getTransformNodeByName('preview-origin')!;
        const locator = scene.getMeshByName('preview-locator')!;
        expect(origin.position.asArray()).toEqual(muzzle.getAbsolutePosition().asArray());
        expect(locator.position.asArray()).toEqual(origin.position.asArray());
        expect(origin.rotation.x).toBeCloseTo(-weapon.elevation);
        expect(origin.isEnabled()).toBe(true);
        expect(scene.getMeshByName('preview-flash')!.isEnabled()).toBe(true);
        preview.update(0.06, camera, pixel);
        const moving =
          weapon.kind === 'gun' || weapon.kind === 'shell'
            ? scene.getMeshByName('preview-streak')!
            : scene.getTransformNodeByName('preview-round')!;
        moving.computeWorldMatrix(true);
        expect(moving.isEnabled()).toBe(true);
        const travel = moving.getAbsolutePosition().subtract(origin.position);
        expect(travel.z).toBeGreaterThanOrEqual(-1e-6);
        expect(travel.y).toBeGreaterThanOrEqual(-1e-6);
        expect(travel.length()).toBeGreaterThan(0);
        allocated ??= inventory();
        expect(inventory()).toEqual(allocated);
      }
      expect(preview.lastIndex).toBe(0);
    }
    for (let i = 0; i < 20; i++) preview.update(0.08, camera, pixel);
    expect(scene.getTransformNodeByName('preview-origin')!.isEnabled()).toBe(false);
    expect(scene.getMeshByName('preview-locator')!.isEnabled()).toBe(true);
    preview.dispose();
    expect(inventory()).toEqual(baseline);
    root.dispose();
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});

it('keeps auto fire readable through stalls and resumes each weapon at its own next muzzle', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.useRightHandedSystem = true;
  try {
    const asset = await loadViewerAsset(scene, 'apache', await glbBytes('apache'));
    const { weapons } = asset.instantiate();
    const shots: number[] = [];
    const preview = new FiringPreview(weapons, (p) => {
      if (p.automatic) shots.push(p.lastIndex);
    });
    preview.select(1);
    preview.setAutomatic(true);
    preview.update(30, camera, pixel);
    expect(shots).toEqual([0]);
    for (let i = 0; i < 7; i++) preview.update(0.08, camera, pixel);
    expect(shots).toEqual([0, 1]);
    preview.select(2);
    preview.select(1);
    expect(shots).toEqual([0, 1, 0, 2]);
    preview.setAutomatic(false);
    for (let i = 0; i < 40; i++) preview.update(0.08, camera, pixel);
    expect(preview.count).toBe(3);
    preview.select(2);
    expect(preview.count).toBe(1);
    expect(scene.getMeshByName('preview-locator')!.position.asArray()).toEqual(
      weapons[2]!.muzzles[0]!.getAbsolutePosition().asArray(),
    );
    preview.setAutomatic(true);
    preview.reset();
    expect(preview.count).toBe(0);
    expect(preview.automatic).toBe(false);
    expect(scene.getMeshByName('preview-locator')!.isEnabled()).toBe(false);
    preview.dispose();
    asset.dispose();
  } finally {
    scene.dispose();
    engine.dispose();
  }
});
