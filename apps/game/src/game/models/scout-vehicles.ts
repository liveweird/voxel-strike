import type { Material } from '@babylonjs/core/Materials/material.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { createModelPartRegistry } from './model-parts';
import type { UazAsset } from './uaz-asset';

export type ScoutVehicleVariant = 'uaz-469' | 'btr-80';

export interface ScoutVehicleMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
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

/**
 * Creates a compact, original miniature inspired by the named vehicle silhouette.
 * The root sits at ground level and faces local +Z.
 */
export function createScoutVehicle(
  scene: Scene,
  materials: ScoutVehicleMaterials,
  id: string,
  variant: ScoutVehicleVariant,
  uazAsset?: UazAsset,
): ScoutVehicleModel {
  if (variant === 'uaz-469' && uazAsset) return uazAsset.instantiate(id);
  const root = new TransformNode(`scout-${id}`, scene);
  const registry = createModelPartRegistry(root);
  const armoredParts: Mesh[] = [];
  const part = <T extends Mesh>(mesh: T, parent: TransformNode = root): T => {
    armoredParts.push(mesh);
    return registry.register(mesh, { parent });
  };

  return variant === 'uaz-469'
    ? createUaz469(scene, materials, id, root, armoredParts, registry.opaqueShadowMeshes, part)
    : createBtr80(scene, materials, id, root, armoredParts, registry.opaqueShadowMeshes, part);
}

function createUaz469(
  scene: Scene,
  materials: ScoutVehicleMaterials,
  id: string,
  root: TransformNode,
  armoredParts: Mesh[],
  opaqueShadowMeshes: readonly Mesh[],
  part: <T extends Mesh>(mesh: T, parent?: TransformNode) => T,
): ScoutVehicleModel {
  const chassis = part(CreateBox(`scout-chassis-${id}`, { width: 0.9, height: 0.16, depth: 1.86 }, scene));
  chassis.position.y = 0.38;
  chassis.material = materials.dark;

  const hull = part(CreateBox(`scout-hull-${id}`, { width: 0.96, height: 0.36, depth: 1.58 }, scene));
  hull.position.set(0, 0.58, -0.04);
  hull.material = materials.olive;

  const bonnet = part(CreateBox(`scout-bonnet-${id}`, { width: 0.88, height: 0.22, depth: 0.68 }, scene));
  bonnet.position.set(0, 0.81, 0.57);
  bonnet.material = materials.olive;

  const grille = part(CreateBox(`scout-grille-${id}`, { width: 0.78, height: 0.24, depth: 0.06 }, scene));
  grille.position.set(0, 0.65, 0.91);
  grille.material = materials.sand;

  for (const side of [-1, 1] as const) {
    const pane = part(
      CreateBox(`scout-windscreen-${id}-${side}`, { width: 0.36, height: 0.34, depth: 0.035 }, scene),
    );
    pane.position.set(side * 0.2, 1.04, 0.2);
    pane.rotation.x = -0.12;
    pane.material = materials.dark;

    const rearSide = part(
      CreateBox(`scout-rear-side-${id}-${side}`, { width: 0.08, height: 0.34, depth: 0.7 }, scene),
    );
    rearSide.position.set(side * 0.44, 0.86, -0.47);
    rearSide.material = materials.olive;
  }

  const windscreenTop = part(
    CreateBox(`scout-windscreen-top-${id}`, { width: 0.92, height: 0.065, depth: 0.07 }, scene),
  );
  windscreenTop.position.set(0, 1.23, 0.18);
  windscreenTop.material = materials.olive;

  const windscreenCenter = part(
    CreateBox(`scout-windscreen-center-${id}`, { width: 0.055, height: 0.4, depth: 0.055 }, scene),
  );
  windscreenCenter.position.set(0, 1.04, 0.19);
  windscreenCenter.rotation.x = -0.12;
  windscreenCenter.material = materials.olive;

  const tailgate = part(CreateBox(`scout-tailgate-${id}`, { width: 0.86, height: 0.3, depth: 0.08 }, scene));
  tailgate.position.set(0, 0.76, -0.85);
  tailgate.material = materials.olive;

  for (const side of [-1, 1] as const) {
    for (const longitudinal of [-1, 1] as const) {
      const wheel = part(
        CreateCylinder(
          `scout-wheel-${id}-${side}-${longitudinal}`,
          { height: 0.19, diameter: 0.52, tessellation: 12 },
          scene,
        ),
      );
      wheel.position.set(side * 0.52, 0.29, longitudinal * 0.6);
      wheel.rotation.z = Math.PI / 2;
      wheel.material = materials.dark;

      const fender = part(
        CreateTorus(
          `scout-fender-${id}-${side}-${longitudinal}`,
          { diameter: 0.58, thickness: 0.065, tessellation: 12 },
          scene,
        ),
      );
      fender.position.set(side * 0.48, 0.34, longitudinal * 0.6);
      fender.rotation.z = Math.PI / 2;
      fender.material = materials.olive;
    }
  }

  const spare = part(
    CreateCylinder(`scout-spare-${id}`, { height: 0.14, diameter: 0.48, tessellation: 12 }, scene),
  );
  spare.position.set(0, 0.75, -0.94);
  spare.rotation.x = Math.PI / 2;
  spare.material = materials.dark;

  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.set(0, 1.02, -0.34);

  const pintle = part(
    CreateCylinder(`scout-pintle-${id}`, { height: 0.32, diameter: 0.12, tessellation: 8 }, scene),
    swivel,
  );
  pintle.position.y = 0.1;
  pintle.material = materials.dark;

  const receiver = part(
    CreateBox(`scout-turret-${id}`, { width: 0.26, height: 0.18, depth: 0.34 }, scene),
    swivel,
  );
  receiver.position.set(0, 0.27, 0.08);
  receiver.material = materials.sand;

  const barrelLength = 0.82;
  const barrel = part(
    CreateCylinder(`scout-barrel-${id}`, { height: barrelLength, diameter: 0.075, tessellation: 8 }, scene),
    swivel,
  );
  barrel.position.set(0, 0.31, 0.55);
  barrel.rotation.x = Math.PI / 2;
  barrel.material = materials.dark;
  const weaponAnchor = new TransformNode(`scout-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = swivel;
  weaponAnchor.position.copyFrom(barrel.position);
  weaponAnchor.position.z += barrelLength / 2;

  return {
    root,
    swivel,
    weaponAnchor,
    armoredParts,
    opaqueShadowMeshes,
    weaponHeight: 1.33,
    windupPosition: new Vector3(0, 0.31, 0.38),
  };
}

function createBtr80(
  scene: Scene,
  materials: ScoutVehicleMaterials,
  id: string,
  root: TransformNode,
  armoredParts: Mesh[],
  opaqueShadowMeshes: readonly Mesh[],
  part: <T extends Mesh>(mesh: T, parent?: TransformNode) => T,
): ScoutVehicleModel {
  const belly = part(CreateBox(`scout-belly-${id}`, { width: 0.84, height: 0.2, depth: 1.84 }, scene));
  belly.position.y = 0.35;
  belly.material = materials.dark;

  const hull = part(
    CreateCylinder(
      `scout-hull-${id}`,
      { height: 1.82, diameter: 1.06, tessellation: 6, subdivisions: 1 },
      scene,
    ),
  );
  hull.position.set(0, 0.57, -0.05);
  hull.rotation.x = Math.PI / 2;
  hull.scaling.z = 0.62;
  hull.material = materials.olive;

  const upperHull = part(
    CreateBox(`scout-upper-hull-${id}`, { width: 0.88, height: 0.25, depth: 1.08 }, scene),
  );
  upperHull.position.set(0, 0.78, -0.18);
  upperHull.material = materials.olive;

  const nose = part(CreateBox(`scout-nose-${id}`, { width: 0.86, height: 0.28, depth: 0.43 }, scene));
  nose.position.set(0, 0.68, 0.91);
  nose.rotation.x = -0.3;
  nose.material = materials.sand;

  for (const side of [-1, 1] as const) {
    const fender = part(
      CreateBox(`scout-fender-${id}-${side}`, { width: 0.12, height: 0.12, depth: 1.88 }, scene),
    );
    fender.position.set(side * 0.52, 0.57, -0.04);
    fender.material = materials.olive;

    for (const [index, longitudinal] of [-0.73, -0.25, 0.25, 0.73].entries()) {
      const wheel = part(
        CreateCylinder(
          `scout-wheel-${id}-${side}-${index + 1}`,
          { height: 0.18, diameter: 0.47, tessellation: 12 },
          scene,
        ),
      );
      wheel.position.set(side * 0.58, 0.27, longitudinal);
      wheel.rotation.z = Math.PI / 2;
      wheel.material = materials.dark;
    }
  }

  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.set(0, 0.91, 0.04);

  const turret = part(
    CreateCylinder(
      `scout-turret-${id}`,
      { height: 0.3, diameterTop: 0.38, diameterBottom: 0.58, tessellation: 10 },
      scene,
    ),
    swivel,
  );
  turret.position.y = 0.14;
  turret.material = materials.olive;

  const cupola = part(
    CreateCylinder(`scout-cupola-${id}`, { height: 0.09, diameter: 0.28, tessellation: 10 }, scene),
    swivel,
  );
  cupola.position.y = 0.34;
  cupola.material = materials.dark;

  const barrelLength = 0.88;
  const barrel = part(
    CreateCylinder(`scout-barrel-${id}`, { height: barrelLength, diameter: 0.075, tessellation: 8 }, scene),
    swivel,
  );
  barrel.position.set(0, 0.22, 0.57);
  barrel.rotation.x = Math.PI / 2;
  barrel.material = materials.dark;
  const weaponAnchor = new TransformNode(`scout-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = swivel;
  weaponAnchor.position.copyFrom(barrel.position);
  weaponAnchor.position.z += barrelLength / 2;

  return {
    root,
    swivel,
    weaponAnchor,
    armoredParts,
    opaqueShadowMeshes,
    weaponHeight: 1.13,
    windupPosition: new Vector3(0, 0.22, 0.39),
  };
}
