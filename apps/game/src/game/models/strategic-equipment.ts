import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import type { GroundEquipmentMaterials, GroundEquipmentModel } from './ground-equipment.js';
import { createModelPartRegistry } from './model-parts.js';

export type StrategicEquipmentVariant = '9k33-osa' | '9k37-buk' | 's-300ps' | 'scud-b' | 'bm-21-grad';

interface BuildContext {
  scene: Scene;
  prefix: string;
  root: TransformNode;
  swivel: TransformNode;
  materials: GroundEquipmentMaterials;
  part<T extends Mesh>(mesh: T, material: Material, parent?: TransformNode): T;
}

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

function buildOsa(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  addWheeledBase(context, 2.55, 3);
  const boatHull = part(
    CreateBox(`${prefix}-boat-hull`, { width: 1.35, height: 0.42, depth: 2.28 }, scene),
    materials.olive,
  );
  boatHull.position.y = 0.67;
  const nose = part(
    CreateBox(`${prefix}-sloped-nose`, { width: 1.2, height: 0.32, depth: 0.48 }, scene),
    materials.sand,
  );
  nose.position.set(0, 0.78, 1.12);
  nose.rotation.x = -0.3;
  const cabin = part(
    CreateBox(`${prefix}-sensor-cabin`, { width: 0.88, height: 0.52, depth: 0.72 }, scene),
    materials.olive,
  );
  cabin.position.set(0, 1.02, 0.34);

  swivel.position.set(0, 1.12, -0.45);
  const launcher = part(
    CreateBox(`${prefix}-canister-launcher`, { width: 1.05, height: 0.5, depth: 0.68 }, scene),
    materials.sand,
    swivel,
  );
  launcher.position.y = 0.32;
  for (const side of [-1, 1] as const) {
    const bank = part(
      CreateBox(`${prefix}-canister-bank-${side}`, { width: 0.38, height: 0.36, depth: 0.82 }, scene),
      materials.dark,
      swivel,
    );
    bank.position.set(side * 0.43, 0.31, 0.15);
    for (const offset of [-0.11, 0, 0.11]) {
      const cap = part(
        CreateCylinder(
          `${prefix}-canister-cap-${side}-${offset}`,
          { height: 0.07, diameter: 0.09, tessellation: 8 },
          scene,
        ),
        materials.sand,
        swivel,
      );
      cap.position.set(side * 0.43 + offset, 0.31, 0.595);
      cap.rotation.x = Math.PI / 2;
    }
  }
  addRadar(context, 'tracking-radar', 0, 0.96, -0.18, 0.62);
  return [anchor(context, 'launcher-tip', -0.43, 0.31, 0.63)];
}

function buildBuk(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  addTrackedBase(context, 2.65);
  swivel.position.set(0, 0.82, -0.1);
  const pedestal = part(
    CreateCylinder(`${prefix}-launcher-pedestal`, { height: 0.32, diameter: 0.8, tessellation: 8 }, scene),
    materials.olive,
    swivel,
  );
  pedestal.position.y = 0.16;
  const rack = part(
    CreateBox(`${prefix}-four-missile-rack`, { width: 1.15, height: 0.12, depth: 1.15 }, scene),
    materials.sand,
    swivel,
  );
  rack.position.set(0, 0.48, 0.02);
  for (const [index, x] of [-0.45, -0.15, 0.15, 0.45].entries()) {
    addMissile(context, `missile-${index + 1}`, x, 0.58, 0.12, 1.35, 0.13, Math.PI / 2 - 0.08);
  }
  addRadar(context, 'compact-radar', 0, 0.96, -0.43, 0.5);
  return [anchorAlongCylinder(context, 'launcher-tip', -0.15, 0.58, 0.12, 1.35 + 0.48, Math.PI / 2 - 0.08)];
}

function buildS300(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  addWheeledBase(context, 3.2, 4);
  addTruckCab(context, 'heavy-cab', 1.08);
  swivel.position.set(0, 0, -0.36);
  const rack = part(
    CreateBox(`${prefix}-launcher-bed`, { width: 1.25, height: 0.18, depth: 1.5 }, scene),
    materials.dark,
    swivel,
  );
  rack.position.y = 0.76;
  const anchors: TransformNode[] = [];
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.3, 0.3]) {
      const canister = part(
        CreateCylinder(
          `${prefix}-launch-canister-${x}-${z}`,
          { height: 1.65, diameter: 0.32, tessellation: 10 },
          scene,
        ),
        materials.olive,
        swivel,
      );
      canister.position.set(x, 1.66, z);
      const cap = part(
        CreateCylinder(
          `${prefix}-canister-cap-${x}-${z}`,
          { height: 0.08, diameter: 0.34, tessellation: 10 },
          scene,
        ),
        materials.sand,
        swivel,
      );
      cap.position.set(x, 2.525, z);
      anchors.push(anchor(context, `canister-tip-${x}-${z}`, x, 2.565, z));
    }
  }
  return anchors;
}

function buildScud(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  addWheeledBase(context, 3.25, 4);
  addTruckCab(context, 'tel-cab', 1.12);
  swivel.position.set(0, 0.72, -0.48);
  const support = part(
    CreateBox(`${prefix}-cradle-support`, { width: 0.52, height: 0.66, depth: 0.78 }, scene),
    materials.olive,
    swivel,
  );
  support.position.set(0, 0.28, 0.09);
  const cradle = part(
    CreateBox(`${prefix}-raised-cradle`, { width: 0.58, height: 0.16, depth: 1.42 }, scene),
    materials.dark,
    swivel,
  );
  cradle.position.set(0, 0.88, 0.24);
  cradle.rotation.x = 0.72 - Math.PI / 2;
  const missile = addMissile(context, 'single-rocket', 0, 1.05, 0.06, 2.05, 0.25, 0.72, 0.42);
  const axisY = Math.cos(0.72);
  const axisZ = Math.sin(0.72);
  const tipDistance = 2.05 / 2 + 0.42;
  return [
    anchor(
      context,
      'rocket-tip',
      0,
      missile.position.y + axisY * tipDistance,
      missile.position.z + axisZ * tipDistance,
    ),
  ];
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

function addTrackedBase(context: BuildContext, length: number): void {
  const hull = context.part(
    CreateBox(`${context.prefix}-tracked-hull`, { width: 1.38, height: 0.4, depth: length }, context.scene),
    context.materials.olive,
  );
  hull.position.y = 0.52;
  for (const side of [-1, 1] as const) {
    const track = context.part(
      CreateBox(
        `${context.prefix}-track-${side}`,
        { width: 0.2, height: 0.42, depth: length - 0.08 },
        context.scene,
      ),
      context.materials.dark,
    );
    track.position.set(side * 0.78, 0.24, 0);
    for (let wheelIndex = 0; wheelIndex < 5; wheelIndex += 1) {
      const wheel = context.part(
        CreateCylinder(
          `${context.prefix}-road-wheel-${side}-${wheelIndex + 1}`,
          { height: 0.2, diameter: 0.4, tessellation: 10 },
          context.scene,
        ),
        context.materials.sand,
      );
      wheel.position.set(side * 0.79, 0.25, -length * 0.35 + wheelIndex * length * 0.175);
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

function addMissile(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  z: number,
  bodyLength: number,
  diameter: number,
  rotationX: number,
  noseLength = 0.24,
): Mesh {
  const axisY = Math.cos(rotationX);
  const axisZ = Math.sin(rotationX);
  const body = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-body`,
      { height: bodyLength, diameter, tessellation: 9 },
      context.scene,
    ),
    context.materials.olive,
    context.swivel,
  );
  body.position.set(x, y, z);
  body.rotation.x = rotationX;
  const nose = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-nose`,
      { height: noseLength, diameterTop: 0, diameterBottom: diameter, tessellation: 9 },
      context.scene,
    ),
    context.materials.sand,
    context.swivel,
  );
  const noseDistance = bodyLength / 2 + noseLength / 2;
  nose.position.set(x, y + axisY * noseDistance, z + axisZ * noseDistance);
  nose.rotation.x = rotationX;
  return body;
}

function addRadar(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  z: number,
  diameter: number,
): void {
  const mast = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-mast`,
      { height: 0.4, diameter: 0.08, tessellation: 7 },
      context.scene,
    ),
    context.materials.dark,
    context.swivel,
  );
  mast.position.set(x, y - 0.18, z);
  const dish = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-dish`,
      { diameter, height: 0.06, tessellation: 12 },
      context.scene,
    ),
    context.materials.sand,
    context.swivel,
  );
  dish.position.set(x, y, z);
  dish.rotation.x = Math.PI / 2 - 0.48;
  dish.scaling.z = 0.66;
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
