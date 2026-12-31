import type { Material } from '@babylonjs/core/Materials/material.js';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { createBtr80 } from './btr-80.js';
import { sizeMiniature } from './miniature-scale.js';
import { createModelPartRegistry } from './model-parts';
import { createUaz469 } from './uaz-469.js';

export type ScoutVehicleVariant = 'uaz-469' | 'btr-80';

export interface ScoutVehicleMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
  readonly glass?: Material;
  readonly steel?: Material;
  readonly lamp?: Material;
  readonly amber?: Material;
  readonly skin?: Material;
}

export interface ScoutVehicleModel {
  readonly root: TransformNode;
  readonly swivel: TransformNode;
  readonly weaponAnchor: TransformNode;
  readonly armoredParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
  /** Ground-relative centerline used to originate the aiming telegraph. */
  readonly weaponHeight: number;
  /** Position of the windup marker in the swivel's local coordinates. */
  readonly windupPosition: Vector3;
}

export interface ScoutBuild {
  readonly scene: Scene;
  readonly materials: ScoutVehicleMaterials;
  readonly id: string;
  readonly root: TransformNode;
  assemble(name: string, finish: Material, pieces: Mesh[], parent?: TransformNode): void;
}

export type ScoutWeapon = Pick<
  ScoutVehicleModel,
  'swivel' | 'weaponAnchor' | 'weaponHeight' | 'windupPosition'
>;

/**
 * Creates a compact, original miniature inspired by the named vehicle silhouette.
 * The root sits at ground level and faces local +Z.
 */
export function createScoutVehicle(
  scene: Scene,
  materials: ScoutVehicleMaterials,
  id: string,
  variant: ScoutVehicleVariant,
): ScoutVehicleModel {
  const root = new TransformNode(`scout-${id}`, scene);
  const registry = createModelPartRegistry(root);
  const armoredParts: Mesh[] = [];
  // Merge fittings in their parent's local frame before registering casters and wreck parts.
  function assemble(name: string, finish: Material, pieces: Mesh[], parent = root): void {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble scout ${name}`);
    mesh.name = `scout-${name}`;
    mesh.material = finish;
    armoredParts.push(mesh);
    registry.register(mesh, { parent });
  }

  const build = { scene, materials, id, root, assemble };
  const weapon = variant === 'uaz-469' ? createUaz469(build) : createBtr80(build);
  const factor = variant === 'uaz-469' ? sizeMiniature(root, variant) : 1;
  return {
    root,
    armoredParts,
    opaqueShadowMeshes: registry.opaqueShadowMeshes,
    ...weapon,
    weaponHeight: weapon.weaponHeight * factor,
    windupPosition: weapon.windupPosition.scale(factor),
  };
}
