import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';
import type { IExportOptions } from '@babylonjs/serializers/glTF/2.0/glTFSerializer.js';

import type { SortieModelId } from '../src/game/models/sortie-model-assets.js';

const id = 'model-instance';

const builders: Record<SortieModelId, (scene: Scene, root: TransformNode) => void> = {
  'legacy-turret'(scene, root) {
    const base = CreateCylinder(
      `turret-base-${id}`,
      { height: 0.5, diameterTop: 1.8, diameterBottom: 2.35, tessellation: 8 },
      scene,
    );
    base.parent = root;
    base.position.y = 0.25;
    base.material = paint(scene, 'sand', '#b69b65');

    const swivel = new TransformNode(`turret-swivel-${id}`, scene);
    swivel.parent = root;
    swivel.position.y = 0.62;
    const olive = paint(scene, 'olive', '#596244');
    const housing = CreateSphere(`turret-housing-${id}`, { diameter: 1.55, segments: 6 }, scene);
    housing.parent = swivel;
    housing.scaling.set(1, 0.65, 1.05);
    housing.position.y = 0.35;
    housing.material = olive;
    housing.convertToFlatShadedMesh();

    const barrel = CreateCylinder(
      `turret-barrel-${id}`,
      { height: 2.1, diameter: 0.18, tessellation: 8 },
      scene,
    );
    barrel.parent = swivel;
    barrel.position.set(0, 0.38, 1.2);
    barrel.rotation.x = Math.PI / 2;
    barrel.material = paint(scene, 'dark', '#282c28');

    const shield = CreateBox(`turret-shield-${id}`, { width: 1.25, height: 0.58, depth: 0.16 }, scene);
    shield.parent = swivel;
    shield.position.set(0, 0.32, 0.78);
    shield.material = olive;
  },

  'wave-raider'(scene, root) {
    const hull = CreateBox(`${id}-hull`, { width: 0.86, height: 0.45, depth: 1.65 }, scene);
    hull.parent = root;
    hull.position.y = 0.49;
    hull.material = paint(scene, 'olive', '#596244');
    const cab = CreateBox(`${id}-cab`, { width: 0.76, height: 0.43, depth: 0.74 }, scene);
    cab.parent = root;
    cab.position.set(0, 0.83, -0.15);
    cab.material = paint(scene, 'hostile', '#b9412f', '#d65730');
    const dark = paint(scene, 'dark', '#282c28');
    for (const [index, x] of [-0.5, 0.5].entries()) {
      const track = CreateBox(`${id}-track-${index}`, { width: 0.25, height: 0.42, depth: 1.75 }, scene);
      track.parent = root;
      track.position.set(x, 0.24, 0);
      track.material = dark;
    }
  },

  'supply-crate'(scene, root) {
    const band = paint(scene, 'supply', '#5a9e77', '#65c391');
    const box = CreateBox(`supply-box-${id}`, { width: 1.7, height: 1.05, depth: 1.25 }, scene);
    box.parent = root;
    box.material = paint(scene, 'olive', '#596244');
    const bandX = CreateBox(`supply-band-x-${id}`, { width: 1.82, height: 0.14, depth: 1.34 }, scene);
    bandX.parent = root;
    bandX.material = band;
    const bandZ = CreateBox(`supply-band-z-${id}`, { width: 0.18, height: 1.14, depth: 1.34 }, scene);
    bandZ.parent = root;
    bandZ.material = band;
  },

  'supply-parachute'(scene, root) {
    const canopy = CreateSphere(`supply-canopy-${id}`, { diameter: 4.2, segments: 12 }, scene);
    canopy.parent = root;
    canopy.scaling.y = 0.22;
    canopy.material = paint(scene, 'supply', '#5a9e77', '#65c391');
    const sand = paint(scene, 'sand', '#b69b65');
    for (const x of [-1.25, 1.25]) {
      for (const z of [-0.85, 0.85]) {
        const cord = CreateCylinder(
          `supply-cord-${id}-${x}-${z}`,
          { height: 3.4, diameter: 0.035, tessellation: 5 },
          scene,
        );
        cord.parent = root;
        cord.position.set(x * 0.45, -1.72, z * 0.45);
        cord.rotation.x = z * 0.16;
        cord.rotation.z = -x * 0.16;
        cord.material = sand;
      }
    }
  },

  'rescue-person'(scene, root) {
    const body = CreateCylinder(
      `rescue-body-${id}`,
      { height: 1.05, diameterTop: 0.48, diameterBottom: 0.68, tessellation: 7 },
      scene,
    );
    body.parent = root;
    body.position.y = 0.58;
    body.material = paint(scene, 'rescue', '#d8a34d', '#714315');
    const head = CreateSphere(`rescue-head-${id}`, { diameter: 0.4, segments: 6 }, scene);
    head.parent = root;
    head.position.y = 1.34;
    head.material = paint(scene, 'sand', '#b69b65');
  },

  'retrieve-case'(scene, root) {
    const fieldCase = CreateBox(`retrieve-case-${id}`, { width: 1.05, height: 0.48, depth: 0.76 }, scene);
    fieldCase.parent = root;
    fieldCase.position.y = 0.3;
    fieldCase.material = paint(scene, 'dark', '#282c28');
    const stripe = CreateBox(`retrieve-stripe-${id}`, { width: 1.1, height: 0.08, depth: 0.8 }, scene);
    stripe.parent = root;
    stripe.position.y = 0.54;
    stripe.material = paint(scene, 'objective', '#2e8e9b', '#42b9c3');
  },

  'allied-relay'(scene, root) {
    const base = CreateBox('allied-relay-cabinet', { width: 2.4, height: 1.15, depth: 1.65 }, scene);
    base.parent = root;
    base.position.y = 0.58;
    base.material = paint(scene, 'dark', '#282c28');
    const signal = CreateBox('allied-relay-panel', { width: 2.48, height: 0.18, depth: 1.73 }, scene);
    signal.parent = root;
    signal.position.y = 1.1;
    signal.material = paint(scene, 'objective', '#2e8e9b', '#42b9c3');
    const mast = CreateCylinder('allied-relay-mast', { height: 1.8, diameter: 0.16, tessellation: 6 }, scene);
    mast.parent = root;
    mast.position.set(0.65, 1.85, 0);
    mast.material = paint(scene, 'sand', '#b69b65');
  },
};

export async function exportSortieModels(
  exportModel: (name: string, create: (scene: Scene) => void, options?: IExportOptions) => Promise<void>,
): Promise<void> {
  for (const [name, build] of Object.entries(builders)) {
    await exportModel(
      name,
      (scene) => {
        scene.useRightHandedSystem = true;
        build(scene, new TransformNode('asset-root', scene));
      },
      { removeNoopRootNodes: false },
    );
  }
}

function paint(scene: Scene, name: string, color: string, emissive = '#000000'): PBRMaterial {
  const material = new PBRMaterial(name, scene);
  material.albedoColor = Color3.FromHexString(color).toLinearSpace(true);
  material.emissiveColor = Color3.FromHexString(emissive).toLinearSpace(true);
  material.metallic = 0;
  material.roughness = 0.9;
  return material;
}
