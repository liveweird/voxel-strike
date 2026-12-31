import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { buildBmp2 } from './bmp-2.js';
import { createModelPartRegistry } from './model-parts.js';
import { buildT72 } from './t-72.js';
import { buildT80 } from './t-80.js';
import { buildTunguska } from './tunguska.js';
import { buildShilka } from './zsu-23-4.js';

export type GroundEquipmentVariant = 'bmp-2' | 't-72' | 't-80' | 'zsu-23-4' | '2k22-tunguska-m';

export interface GroundEquipmentMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
  readonly glass?: Material;
  readonly steel?: Material;
  readonly lamp?: Material;
  readonly amber?: Material;
}

export interface GroundEquipmentModel<Variant extends string = GroundEquipmentVariant> {
  readonly variant: Variant;
  /** Ground-origin authoritative pose; local +Z is forward. */
  readonly root: TransformNode;
  /** Presentation aim yaw belongs on this node. */
  readonly swivel: TransformNode;
  /** Actual gun tips parented to the swivel. */
  readonly weaponAnchors: readonly TransformNode[];
  readonly primaryWeaponAnchor: TransformNode;
  /** Every opaque model part can be reassigned to a shared wreck material. */
  readonly recolorableParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
  /** Idempotently disposes owned nodes without disposing borrowed materials. */
  dispose(): void;
}

export interface BuildContext {
  scene: Scene;
  prefix: string;
  root: TransformNode;
  swivel: TransformNode;
  materials: GroundEquipmentMaterials;
  part<T extends Mesh>(mesh: T, material: Material, parent?: TransformNode): T;
}

/**
 * Creates an original tracked miniature. Hulls stay near x ±1.0 / z ±1.4;
 * barrels are deliberate presentation overhang beyond the arcade hit radius.
 */
export function createGroundEquipment(
  scene: Scene,
  materials: GroundEquipmentMaterials,
  id: string,
  variant: GroundEquipmentVariant,
): GroundEquipmentModel {
  const prefix = `ground-${id}-${variant}`;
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
    variant === 'bmp-2'
      ? buildBmp2(context)
      : variant === 't-72'
        ? buildT72(context)
        : variant === 't-80'
          ? buildT80(context)
          : variant === 'zsu-23-4'
            ? buildShilka(context)
            : buildTunguska(context);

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
