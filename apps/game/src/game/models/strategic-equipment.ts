import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { buildBuk } from './buk.js';
import type { BuildContext, GroundEquipmentMaterials, GroundEquipmentModel } from './ground-equipment.js';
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

function buildGrad(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  addWheeledBase(context, 2.75, 3);
  addTruckCab(context, 'utility-cab', 0.96);
  swivel.position.set(0, 0.86, -0.48);
  const rack = part(
    CreateBox(`${prefix}-multi-tube-rack`, { width: 1.15, height: 0.18, depth: 1.05 }, scene),
    materials.olive,
    swivel,
  );
  rack.position.set(0, 0.05, 0.14);
  rack.rotation.x = -0.15;
  const rotation = Math.PI / 2 - 0.15;
  for (const x of [-0.42, 0, 0.42]) {
    for (const y of [0.18, 0.42]) {
      const tube = part(
        CreateCylinder(
          `${prefix}-tube-group-${x}-${y}`,
          { height: 1.22, diameter: 0.2, tessellation: 8 },
          scene,
        ),
        materials.olive,
        swivel,
      );
      tube.position.set(x, y, 0.14);
      tube.rotation.x = rotation;
      const port = part(
        CreateCylinder(`${prefix}-port-${x}-${y}`, { height: 0.04, diameter: 0.17, tessellation: 8 }, scene),
        materials.dark,
        swivel,
      );
      port.position.set(x, y + Math.cos(rotation) * 0.63, 0.14 + Math.sin(rotation) * 0.63);
      port.rotation.x = rotation;
    }
  }
  return [anchorAlongCylinder(context, 'rack-tip', 0, 0.42, 0.14, 1.3, rotation)];
}

function addWheeledBase(context: BuildContext, length: number, axleCount: number): void {
  const frame = context.part(
    CreateBox(`${context.prefix}-frame`, { width: 1.02, height: 0.2, depth: length }, context.scene),
    context.materials.dark,
  );
  frame.position.y = 0.36;
  const deck = context.part(
    CreateBox(`${context.prefix}-deck`, { width: 1.34, height: 0.25, depth: length * 0.88 }, context.scene),
    context.materials.olive,
  );
  deck.position.y = 0.57;
  for (const side of [-1, 1] as const) {
    for (let axle = 0; axle < axleCount; axle += 1) {
      const wheel = context.part(
        CreateCylinder(
          `${context.prefix}-wheel-${side}-${axle + 1}`,
          { height: 0.2, diameter: 0.48, tessellation: 12 },
          context.scene,
        ),
        context.materials.dark,
      );
      const fraction = axleCount === 1 ? 0 : axle / (axleCount - 1) - 0.5;
      wheel.position.set(side * 0.74, 0.28, fraction * length * 0.68);
      wheel.rotation.z = Math.PI / 2;
    }
  }
}

function addTruckCab(context: BuildContext, label: string, frontZ: number): void {
  const cab = context.part(
    CreateBox(`${context.prefix}-${label}`, { width: 1.15, height: 0.7, depth: 0.72 }, context.scene),
    context.materials.olive,
  );
  cab.position.set(0, 0.94, frontZ);
  const windscreen = context.part(
    CreateBox(
      `${context.prefix}-${label}-windscreen`,
      { width: 0.86, height: 0.28, depth: 0.04 },
      context.scene,
    ),
    context.materials.dark,
  );
  windscreen.position.set(0, 1.04, frontZ + 0.37);
}

function anchorAlongCylinder(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  z: number,
  length: number,
  rotationX: number,
): TransformNode {
  return anchor(
    context,
    label,
    x,
    y + (Math.cos(rotationX) * length) / 2,
    z + (Math.sin(rotationX) * length) / 2,
  );
}

function anchor(context: BuildContext, label: string, x: number, y: number, z: number): TransformNode {
  const node = new TransformNode(`${context.prefix}-${label}`, context.scene);
  node.parent = context.swivel;
  node.position.set(x, y, z);
  return node;
}
