import { readFile } from 'node:fs/promises';
import type { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { GroundEquipmentId } from '@voxel-strike/generation';

import { loadGroundModelAsset } from './models/ground-model-asset';
import { SortieModelLibrary } from './sortie-model-library';
import type { SortiePresentation } from './sortie-replay';
import { createSortieVisuals } from './sortie-visuals';

const libraries = new WeakMap<Scene, SortieModelLibrary>();

export function glbBytes(id: string) {
  return readFile(new URL(`../assets/models/${id}.glb`, import.meta.url));
}

export async function createTestSortieVisuals(
  scene: Scene,
  shadows: ShadowGenerator,
  generated: SortiePresentation,
) {
  scene.useRightHandedSystem = true;
  let models = libraries.get(scene);
  if (!models) {
    models = new SortieModelLibrary(scene, glbBytes);
    libraries.set(scene, models);
    const library = models;
    scene.onDisposeObservable.addOnce(() => library.dispose());
  }
  await models.prepare(generated);
  return createSortieVisuals(scene, shadows, generated, models);
}

export async function loadTestGroundModel(scene: Scene, id: GroundEquipmentId) {
  scene.useRightHandedSystem = true;
  const asset = await loadGroundModelAsset(scene, id, await glbBytes(id));
  scene.onDisposeObservable.addOnce(() => asset.dispose());
  return asset;
}
