import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { createModelPartRegistry } from './model-parts.js';
import { MORTAR_LAYOUT } from './mortar-layout.js';

export interface MortarTeamMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
}

export interface MortarTeamModel {
  readonly root: TransformNode;
  readonly weaponAnchor: TransformNode;
  readonly recolorableParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
  dispose(): void;
}

/** Original compact two-person mortar position facing local +Z. */
export function createMortarTeam(scene: Scene, materials: MortarTeamMaterials, id: string): MortarTeamModel {
  const prefix = `mortar-team-${id}`;
  const root = new TransformNode(`${prefix}-root`, scene);
  const registry = createModelPartRegistry(root);
  const recolorableParts: Mesh[] = [];
  const part = <T extends Mesh>(mesh: T, material: Material): T => {
    recolorableParts.push(mesh);
    mesh.material = material;
    return registry.register(mesh);
  };

  const { seat, tube: barrel, muzzle: tip, bipod: support } = MORTAR_LAYOUT;
  const baseplate = part(
    CreateCylinder(`${prefix}-baseplate`, { height: 0.06, diameter: 0.58, tessellation: 10 }, scene),
    materials.dark,
  );
  baseplate.position.set(0, seat.y, seat.z);

  const tube = part(
    CreateCylinder(
      `${prefix}-tube`,
      { height: barrel.length, diameter: 2 * barrel.radius, tessellation: 10 },
      scene,
    ),
    materials.dark,
  );
  tube.position.set(0, barrel.y, barrel.z);
  tube.rotation.x = barrel.pitch;

  const muzzle = new TransformNode(`${prefix}-weapon-anchor`, scene);
  muzzle.parent = root;
  muzzle.position.set(0, tip.y, tip.z);

  for (const side of [-1, 1] as const) {
    const bipod = part(
      CreateCylinder(
        `${prefix}-bipod-${side}`,
        { height: support.length, diameter: 0.055, tessellation: 7 },
        scene,
      ),
      materials.sand,
    );
    bipod.position.set(side * 0.2, support.y, support.z);
    bipod.rotation.z = side * support.angle;

    const torso = part(
      CreateBox(`${prefix}-crew-torso-${side}`, { width: 0.28, height: 0.4, depth: 0.22 }, scene),
      materials.olive,
    );
    torso.position.set(side * 0.48, 0.46, -0.22);
    torso.rotation.y = side * -0.24;
    const head = part(
      CreateSphere(`${prefix}-crew-head-${side}`, { diameter: 0.22, segments: 7 }, scene),
      materials.sand,
    );
    head.position.set(side * 0.48, 0.77, -0.19);
    for (const legSide of [-1, 1] as const) {
      const leg = part(
        CreateCylinder(
          `${prefix}-crew-leg-${side}-${legSide}`,
          { height: 0.36, diameter: 0.09, tessellation: 7 },
          scene,
        ),
        materials.olive,
      );
      leg.position.set(side * 0.48 + legSide * 0.08, 0.2, -0.22);
      leg.rotation.z = legSide * 0.25;
    }
  }

  let disposed = false;
  return {
    root,
    weaponAnchor: muzzle,
    recolorableParts,
    opaqueShadowMeshes: registry.opaqueShadowMeshes,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false);
    },
  };
}
