import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { buildBmp2 } from './bmp-2.js';
import { createModelPartRegistry } from './model-parts.js';
import { buildT72 } from './t-72.js';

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

  if (variant !== 'bmp-2' && variant !== 't-72') createTrackedChassis(context, 0.94, 2.65);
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

function createTrackedChassis(context: BuildContext, width: number, length: number): void {
  const { scene, prefix, materials, part } = context;
  const belly = part(
    CreateBox(`${prefix}-chassis-belly`, { width, height: 0.24, depth: length * 0.88 }, scene),
    materials.dark,
  );
  belly.position.y = 0.3;

  const hull = part(
    CreateBox(`${prefix}-hull`, { width: width + 0.54, height: 0.38, depth: length }, scene),
    materials.olive,
  );
  hull.position.y = 0.55;

  const glacis = part(
    CreateBox(`${prefix}-glacis`, { width: width + 0.46, height: 0.25, depth: 0.48 }, scene),
    materials.sand,
  );
  glacis.position.set(0, 0.7, length / 2 - 0.17);
  glacis.rotation.x = -0.3;

  for (const side of [-1, 1] as const) {
    const track = part(
      CreateBox(`${prefix}-track-${side}`, { width: 0.2, height: 0.42, depth: length - 0.08 }, scene),
      materials.dark,
    );
    track.position.set(side * (width / 2 + 0.22), 0.24, 0);

    for (let index = 0; index < 5; index += 1) {
      const wheel = part(
        CreateCylinder(
          `${prefix}-road-wheel-${side}-${index + 1}`,
          { height: 0.22, diameter: 0.42, tessellation: 12 },
          scene,
        ),
        materials.sand,
      );
      wheel.position.set(side * (width / 2 + 0.23), 0.25, -length * 0.36 + index * length * 0.18);
      wheel.rotation.z = Math.PI / 2;
    }
  }
}

function buildT80(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  swivel.position.set(0, 0.81, -0.1);
  addT80EngineDeck(context);
  addSideSkirts(context, materials.sand, 0.24);
  const turret = part(
    CreateCylinder(
      `${prefix}-angular-turret`,
      { height: 0.36, diameterTop: 0.92, diameterBottom: 1.18, tessellation: 8 },
      scene,
    ),
    materials.olive,
    swivel,
  );
  turret.position.y = 0.17;
  for (const side of [-1, 1] as const) {
    const cheek = part(
      CreateBox(`${prefix}-front-armor-${side}`, { width: 0.45, height: 0.26, depth: 0.36 }, scene),
      materials.sand,
      swivel,
    );
    cheek.position.set(side * 0.27, 0.16, 0.47);
    cheek.rotation.y = side * -0.18;
  }
  return [addForwardBarrel(context, 'main-gun', 0, 0.17, 1.12, 1.7, 0.09)];
}

function buildShilka(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  swivel.position.set(0, 0.8, -0.04);
  const turret = part(
    CreateBox(`${prefix}-box-turret`, { width: 1.1, height: 0.52, depth: 0.9 }, scene),
    materials.olive,
    swivel,
  );
  turret.position.y = 0.25;
  const anchors: TransformNode[] = [];
  for (const x of [-0.16, 0.16]) {
    for (const y of [0.2, 0.34]) {
      anchors.push(addForwardBarrel(context, `autocannon-${x}-${y}`, x, y, 0.75, 1.02, 0.055));
    }
  }
  addRadar(context, 'folding-radar', 0, 0.72, -0.31, 0.62);
  return anchors;
}

function buildTunguska(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, swivel, materials, part } = context;
  swivel.position.set(0, 0.82, -0.04);
  const turret = part(
    CreateBox(`${prefix}-central-turret`, { width: 0.72, height: 0.54, depth: 0.92 }, scene),
    materials.olive,
    swivel,
  );
  turret.position.y = 0.27;
  const anchors: TransformNode[] = [];
  for (const side of [-1, 1] as const) {
    const pod = part(
      CreateBox(`${prefix}-missile-pod-${side}`, { width: 0.34, height: 0.48, depth: 0.68 }, scene),
      materials.sand,
      swivel,
    );
    pod.position.set(side * 0.65, 0.24, 0);
    for (const row of [-1, 1] as const) {
      const tube = part(
        CreateCylinder(
          `${prefix}-missile-tube-${side}-${row}`,
          { height: 0.72, diameter: 0.12, tessellation: 8 },
          scene,
        ),
        materials.dark,
        swivel,
      );
      tube.position.set(side * 0.65, 0.24 + row * 0.12, 0.08);
      tube.rotation.x = Math.PI / 2;
    }
    for (const y of [0.13, 0.27]) {
      anchors.push(addForwardBarrel(context, `autocannon-${side}-${y}`, side * 0.43, y, 0.7, 1.18, 0.05));
    }
  }
  addRadar(context, 'search-radar', 0, 0.79, -0.18, 0.68);
  return anchors;
}

function addT80EngineDeck(context: BuildContext): void {
  const height = 0.28;
  const deck = context.part(
    CreateBox(`${context.prefix}-t80-engine-deck`, { width: 1.22, height, depth: 0.72 }, context.scene),
    context.materials.olive,
  );
  deck.position.set(0, 0.78 + height / 2, -0.76);
  for (const side of [-1, 0, 1]) {
    const grille = context.part(
      CreateBox(
        `${context.prefix}-t80-engine-grille-${side}`,
        { width: 0.27, height: 0.03, depth: 0.48 },
        context.scene,
      ),
      context.materials.dark,
    );
    grille.position.set(side * 0.36, 0.8 + height, -0.76);
  }
}

function addSideSkirts(context: BuildContext, material: Material, height: number): void {
  for (const side of [-1, 1]) {
    const skirt = context.part(
      CreateBox(`${context.prefix}-side-skirt-${side}`, { width: 0.12, height, depth: 2.45 }, context.scene),
      material,
    );
    skirt.position.set(side * 0.79, 0.49, 0);
  }
}

function addForwardBarrel(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  centerZ: number,
  length: number,
  diameter: number,
): TransformNode {
  const barrel = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-barrel`,
      { height: length, diameter, tessellation: 8 },
      context.scene,
    ),
    context.materials.dark,
    context.swivel,
  );
  barrel.position.set(x, y, centerZ);
  barrel.rotation.x = Math.PI / 2;
  const anchor = new TransformNode(`${context.prefix}-${label}-muzzle`, context.scene);
  anchor.parent = context.swivel;
  anchor.position.set(x, y, centerZ + length / 2);
  return anchor;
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
      { height: 0.42, diameter: 0.08, tessellation: 7 },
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
