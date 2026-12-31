import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { buildGrad } from './bm-21-grad.js';
import { buildBuk } from './buk.js';
import type { BuildContext, GroundEquipmentMaterials, GroundEquipmentModel } from './ground-equipment.js';
import { sizeMiniature } from './miniature-scale.js';
import { createModelPartRegistry } from './model-parts.js';
import { buildOsa } from './osa.js';
import { buildS300 } from './s-300ps.js';
import { buildScud } from './scud-b.js';

export type StrategicEquipmentVariant = '9k33-osa' | '9k37-buk' | 's-300ps' | 'scud-b' | 'bm-21-grad';

/** Creates an original arcade miniature; anchors are visual launcher tips, not operational specifications. */
export function createStrategicEquipment(
  scene: Scene,
  materials: GroundEquipmentMaterials,
  id: string,
  variant: StrategicEquipmentVariant,
): GroundEquipmentModel<StrategicEquipmentVariant> {
  const prefix = `strategic-${id}-${variant}`;
  const root = new TransformNode(`${prefix}-root`, scene);
  const swivel = new TransformNode(`${prefix}-swivel`, scene);
  swivel.parent = root;
  const registry = createModelPartRegistry(root);
  const recolorableParts: Mesh[] = [];
  const context: BuildContext = {
    scene,
    prefix,
    root,
    swivel,
    materials,
    part<T extends Mesh>(mesh: T, material: Material, parent = root): T {
      registry.register(mesh, { parent });
      recolorableParts.push(mesh);
      mesh.material = material;
      return mesh;
    },
  };

  const weaponAnchors =
    variant === '9k33-osa'
      ? buildOsa(context)
      : variant === '9k37-buk'
        ? buildBuk(context)
        : variant === 's-300ps'
          ? buildS300(context)
          : variant === 'scud-b'
            ? buildScud(context)
            : buildGrad(context);

  if (variant === 's-300ps' || variant === 'scud-b') sizeMiniature(root, variant);
  let disposed = false;
  return {
    variant,
    root,
    swivel,
    weaponAnchors,
    primaryWeaponAnchor: weaponAnchors[0]!,
    recolorableParts,
    opaqueShadowMeshes: registry.opaqueShadowMeshes,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false);
    },
  };
}
