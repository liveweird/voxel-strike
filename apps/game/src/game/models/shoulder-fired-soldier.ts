import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { buildIgla } from './igla';
import { createModelPartRegistry } from './model-parts';

export type ShoulderFiredSoldierVariant = 'igla' | 'strela';

export interface ShoulderFiredSoldierMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
  readonly skin?: Material;
  readonly webbing?: Material;
  readonly steel?: Material;
  readonly glass?: Material;
  readonly tube?: Material;
}

export interface ShoulderFiredSoldierModel {
  readonly root: TransformNode;
  readonly weaponAnchor: TransformNode;
  readonly armoredParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
}

/** Creates an undeployed, presentation-only miniature facing local +Z. */
export function createShoulderFiredSoldier(
  scene: Scene,
  materials: ShoulderFiredSoldierMaterials,
  id: string,
  variant: ShoulderFiredSoldierVariant,
): ShoulderFiredSoldierModel {
  const root = new TransformNode(`missile-soldier-${id}`, scene);
  const registry = createModelPartRegistry(root);
  const armoredParts: Mesh[] = [];
  const part = <T extends Mesh>(mesh: T): T => {
    armoredParts.push(mesh);
    return registry.register(mesh);
  };

  const tip =
    variant === 'igla' ? buildIgla(scene, materials, id, part) : buildStrela(scene, materials, id, part);
  const weaponAnchor = new TransformNode(`missile-soldier-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = root;
  weaponAnchor.position.set(tip.x, tip.y, tip.z);
  return { root, weaponAnchor, armoredParts, opaqueShadowMeshes: registry.opaqueShadowMeshes };
}

function buildStrela(
  scene: Scene,
  materials: ShoulderFiredSoldierMaterials,
  id: string,
  part: (mesh: Mesh) => Mesh,
): { x: number; y: number; z: number } {
  const torso = part(
    CreateBox(`missile-soldier-torso-${id}`, { width: 0.34, height: 0.48, depth: 0.24 }, scene),
  );
  torso.position.y = 0.73;
  torso.material = materials.olive;

  for (const side of [-1, 1] as const) {
    const leg = part(
      CreateCylinder(
        `missile-soldier-leg-${id}-${side}`,
        { height: 0.48, diameter: 0.11, tessellation: 8 },
        scene,
      ),
    );
    leg.position.set(side * 0.1, 0.31, 0);
    leg.rotation.z = side * 0.08;
    leg.material = materials.olive;

    const boot = part(
      CreateBox(`missile-soldier-boot-${id}-${side}`, { width: 0.13, height: 0.11, depth: 0.22 }, scene),
    );
    boot.position.set(side * 0.12, 0.07, 0.045);
    boot.material = materials.dark;

    const arm = part(
      CreateCylinder(
        `missile-soldier-arm-${id}-${side}`,
        { height: 0.4, diameter: 0.1, tessellation: 8 },
        scene,
      ),
    );
    arm.position.set(side * 0.22, 0.85, 0.08);
    arm.rotation.x = side < 0 ? -0.75 : 0.7;
    arm.rotation.z = side * 0.32;
    arm.material = materials.olive;
  }

  const head = part(CreateSphere(`missile-soldier-head-${id}`, { diameter: 0.23, segments: 8 }, scene));
  head.position.y = 1.09;
  head.material = materials.sand;

  const helmet = part(
    CreateSphere(`missile-soldier-helmet-${id}`, { diameter: 0.29, segments: 8, slice: 0.58 }, scene),
  );
  helmet.position.y = 1.15;
  helmet.scaling.y = 0.7;
  helmet.material = materials.olive;

  const tubeDiameter = 0.145;
  const tubeLength = 0.78;
  const tube = part(
    CreateCylinder(
      `missile-soldier-launcher-${id}`,
      { height: tubeLength, diameter: tubeDiameter, tessellation: 10 },
      scene,
    ),
  );
  tube.position.set(0.18, 1.1, 0.12);
  tube.rotation.x = Math.PI / 2;
  tube.material = materials.sand;
  const rearBell = part(
    CreateCylinder(
      `missile-soldier-strela-rear-${id}`,
      { height: 0.13, diameterTop: 0.18, diameterBottom: 0.25, tessellation: 10 },
      scene,
    ),
  );
  rearBell.position.set(0.18, 1.1, -0.33);
  rearBell.rotation.x = Math.PI / 2;
  rearBell.material = materials.dark;

  const grip = part(
    CreateBox(`missile-soldier-strela-grip-${id}`, { width: 0.09, height: 0.18, depth: 0.09 }, scene),
  );
  grip.position.set(0.18, 0.98, 0.04);
  grip.rotation.x = -0.2;
  grip.material = materials.dark;
  return { x: tube.position.x, y: tube.position.y, z: tube.position.z + tubeLength / 2 };
}
