import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import type { EnemyHelicopterVariant } from '../enemy-aircraft.js';
import { addBlackSharkAirframe } from './black-shark.js';
import { addHavocAirframe } from './havoc.js';
import {
  chinGunBarrelCenter,
  enemyCannonPoints,
  enemyChinGuns,
  enemyLaunchName,
  enemyMissileLaunchPoints,
  enemyRocketLaunchPoints,
} from './helicopter-launches.js';
import { addHindAirframe } from './hind.js';
import { sizeMiniature } from './miniature-scale.js';
import { createModelPartRegistry } from './model-parts.js';

export type { EnemyHelicopterVariant };

export interface EnemyHelicopterModel {
  readonly variant: EnemyHelicopterVariant;
  /** Authoritative position and yaw belong here; local +Z is forward. */
  readonly root: TransformNode;
  /** Body pitch and local +Z roll follow the combat pose when supplied. */
  readonly body: TransformNode;
  readonly mainRotors: readonly TransformNode[];
  readonly tailRotor: TransformNode | null;
  /** Child of body; query its absolute position after updating world matrices. */
  readonly weaponAnchor: TransformNode;
  readonly rocketLaunches: readonly TransformNode[];
  readonly missileLaunches: readonly TransformNode[];
  /** Opaque casters only. Glass and rotor blur are deliberately excluded. */
  readonly opaqueShadowMeshes: readonly Mesh[];
  readonly rotorBlurMeshes: readonly Mesh[];
  /** Advances presentation-only rotor phases without allocating geometry. */
  animateRotors(deltaSeconds: number): void;
  /** Idempotently disposes hierarchy and factory-owned materials. */
  dispose(): void;
}

interface ModelMaterials {
  olive: StandardMaterial;
  sand: StandardMaterial;
  dark: StandardMaterial;
  glass: StandardMaterial;
  rotor: StandardMaterial;
  rotorBlur: StandardMaterial;
}

export interface BuildContext {
  scene: Scene;
  prefix: string;
  body: TransformNode;
  materials: ModelMaterials;
  solid<T extends Mesh>(mesh: T, material: StandardMaterial, parent?: TransformNode): T;
  transparent<T extends Mesh>(mesh: T, material: StandardMaterial, parent?: TransformNode): T;
  effect<T extends Mesh>(mesh: T, material: StandardMaterial, parent?: TransformNode): T;
}

interface BuiltVariant {
  mainRotors: readonly TransformNode[];
  tailRotor: TransformNode | null;
}

/** Creates an original stylized miniature inspired by the selected recognizable silhouette. */
export function createEnemyHelicopterModel(
  scene: Scene,
  id: string,
  variant: EnemyHelicopterVariant,
): EnemyHelicopterModel {
  const prefix = `enemy-${id}`;
  const root = new TransformNode(`${prefix}-root`, scene);
  const body = new TransformNode(`${prefix}-body`, scene);
  body.parent = root;
  const parts = createModelPartRegistry(body);
  const materials = createMaterials(scene, prefix, variant);
  const rotorBlurMeshes: Mesh[] = [];
  const context: BuildContext = {
    scene,
    prefix,
    body,
    materials,
    solid<T extends Mesh>(mesh: T, material: StandardMaterial, parent = body): T {
      parts.register(mesh, { parent });
      mesh.material = material;
      return mesh;
    },
    transparent<T extends Mesh>(mesh: T, material: StandardMaterial, parent = body): T {
      parts.register(mesh, { parent, castsShadow: false });
      mesh.material = material;
      return mesh;
    },
    effect<T extends Mesh>(mesh: T, material: StandardMaterial, parent = body): T {
      parts.register(mesh, { parent, castsShadow: false });
      mesh.material = material;
      mesh.isPickable = false;
      rotorBlurMeshes.push(mesh);
      return mesh;
    },
  };
  const built =
    variant === 'mi-24' ? buildMi24(context) : variant === 'mi-28' ? buildMi28(context) : buildKa50(context);
  const weaponAnchor = new TransformNode(`${prefix}-weapon-anchor`, scene);
  weaponAnchor.parent = body;
  const { x, y, z } = enemyCannonPoints[variant];
  weaponAnchor.position.set(x, y, z);
  const rocketLaunches = enemyRocketLaunchPoints[variant].map(({ x, y, z }, index) => {
    const launch = new TransformNode(`${prefix}-${enemyLaunchName('rocket', index)}`, scene);
    launch.parent = body;
    launch.position.set(x, y, z);
    return launch;
  });
  const missileLaunches = enemyMissileLaunchPoints[variant].map(({ x, y, z }, index) => {
    const launch = new TransformNode(`${prefix}-${enemyLaunchName('missile', index)}`, scene);
    launch.parent = body;
    launch.position.set(x, y, z);
    return launch;
  });

  const animateRotors = createEnemyRotorAnimation(built.mainRotors, built.tailRotor);
  sizeMiniature(root, variant);
  let disposed = false;
  return {
    variant,
    root,
    body,
    mainRotors: built.mainRotors,
    tailRotor: built.tailRotor,
    weaponAnchor,
    rocketLaunches,
    missileLaunches,
    opaqueShadowMeshes: parts.opaqueShadowMeshes,
    rotorBlurMeshes,
    animateRotors(deltaSeconds: number): void {
      if (!disposed) animateRotors(deltaSeconds);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false);
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

/** Drives the rig's game-axis pivots for both authored GLBs and procedural models. */
export function createEnemyRotorAnimation(
  mainRotors: readonly TransformNode[],
  tailRotor: TransformNode | null,
): (deltaSeconds: number) => void {
  let mainPhase = 0;
  let tailPhase = 0;
  return (deltaSeconds) => {
    const delta = Number.isFinite(deltaSeconds) ? Math.min(Math.max(deltaSeconds, 0), 0.1) : 0;
    mainPhase = (mainPhase + delta * 31) % (Math.PI * 2);
    for (const [index, rotor] of mainRotors.entries()) {
      rotor.rotation.y = index % 2 === 0 ? mainPhase : -mainPhase;
    }
    if (tailRotor) {
      tailPhase = (tailPhase + delta * 66) % (Math.PI * 2);
      tailRotor.rotation.x = tailPhase;
    }
  };
}

function buildMi24(context: BuildContext): BuiltVariant {
  const mainRotor = addMainRotor(context, 'mi24-main-rotor', 5, 2.05, 1.06, 0.06);
  const tailRotor = addTailRotor(context, 'mi24-tail-rotor', 0.17, 0.61, -1.83, 0.39, 3);
  addHindAirframe(context, mainRotor, tailRotor);
  // Keep the muzzle at +1.90 while making room for the twin nose wheels aft of the turret.
  addChinGun(context, 'mi-24', 'mi24');
  return { mainRotors: [mainRotor], tailRotor };
}

function buildMi28(context: BuildContext): BuiltVariant {
  const mainRotor = addMainRotor(context, 'mi28-main-rotor', 5, 2.05, 1.14, -0.035);
  const tailRotor = addTailRotor(context, 'mi28-tail-rotor', 0.17, 0.64, -1.835, 0.39, 4);
  addHavocAirframe(context, mainRotor, tailRotor);
  addChinGun(context, 'mi-28', 'mi28');
  return { mainRotors: [mainRotor], tailRotor };
}

function buildKa50(context: BuildContext): BuiltVariant {
  const hub = context.materials.rotor;
  const lower = addMainRotor(context, 'ka50-main-rotor-lower', 3, 2, 0.965, 0.055, hub);
  const upper = addMainRotor(context, 'ka50-main-rotor-upper', 3, 2, 1.375, 0.055, hub, Math.PI / 3);
  addBlackSharkAirframe(context, lower, upper);
  return { mainRotors: [lower, upper], tailRotor: null };
}

function addMainRotor(
  context: BuildContext,
  label: string,
  bladeCount: number,
  radius: number,
  y: number,
  z: number,
  hubMaterial = context.materials.sand,
  phase = 0,
): TransformNode {
  const rotor = new TransformNode(`${context.prefix}-${label}`, context.scene);
  rotor.parent = context.body;
  rotor.position.set(0, y, z);
  context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-hub`,
      { height: 0.13, diameter: 0.34, tessellation: 8 },
      context.scene,
    ),
    hubMaterial,
    rotor,
  );
  const blur = context.effect(
    CreateDisc(`${context.prefix}-${label}-blur`, { radius, tessellation: 40 }, context.scene),
    context.materials.rotorBlur,
    rotor,
  );
  blur.rotation.x = Math.PI / 2;
  for (let index = 0; index < bladeCount; index += 1) {
    const angle = phase + (index * Math.PI * 2) / bladeCount;
    const blade = context.solid(
      CreateBox(
        `${context.prefix}-${label}-blade-${index}`,
        { width: radius, height: 0.04, depth: 0.18 },
        context.scene,
      ),
      context.materials.rotor,
      rotor,
    );
    blade.position.set((Math.cos(angle) * radius) / 2, 0, (-Math.sin(angle) * radius) / 2);
    blade.rotation.y = angle;
  }
  return rotor;
}

function addTailRotor(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  z: number,
  radius: number,
  bladeCount: number,
): TransformNode {
  const rotor = new TransformNode(`${context.prefix}-${label}`, context.scene);
  rotor.parent = context.body;
  rotor.position.set(x, y, z);
  const hub = context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-hub`,
      { height: 0.2, diameter: 0.17, tessellation: 8 },
      context.scene,
    ),
    context.materials.sand,
    rotor,
  );
  hub.rotation.z = Math.PI / 2;
  const blur = context.effect(
    CreateDisc(`${context.prefix}-${label}-blur`, { radius, tessellation: 28 }, context.scene),
    context.materials.rotorBlur,
    rotor,
  );
  blur.rotation.y = Math.PI / 2;
  for (let index = 0; index < bladeCount; index += 1) {
    const angle = (index * Math.PI * 2) / bladeCount;
    const blade = context.solid(
      CreateBox(
        `${context.prefix}-${label}-blade-${index}`,
        { width: 0.07, height: radius, depth: 0.07 },
        context.scene,
      ),
      context.materials.rotor,
      rotor,
    );
    blade.position.set(0, (Math.cos(angle) * radius) / 2, (Math.sin(angle) * radius) / 2);
    blade.rotation.x = angle;
  }
  return rotor;
}

function addChinGun(context: BuildContext, variant: keyof typeof enemyChinGuns, label: string): void {
  const dimensions = enemyChinGuns[variant];
  const pod = context.solid(
    CreateSphere(`${context.prefix}-${label}-chin-gun`, { diameter: 0.35, segments: 6 }, context.scene),
    context.materials.dark,
  );
  pod.position.set(0, dimensions.turretY, dimensions.turretZ);
  pod.convertToFlatShadedMesh();
  const barrel = context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-gun-barrel`,
      { height: dimensions.barrelLength, diameter: 0.065, tessellation: 8 },
      context.scene,
    ),
    context.materials.dark,
  );
  const { x, y, z } = chinGunBarrelCenter(dimensions);
  barrel.position.set(x, y, z);
  barrel.rotation.x = Math.PI / 2;
}

function createMaterials(scene: Scene, prefix: string, variant: EnemyHelicopterVariant): ModelMaterials {
  const create = (name: string, diffuse: string, specular: string): StandardMaterial => {
    const material = new StandardMaterial(`${prefix}-${name}`, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString(specular);
    return material;
  };
  const glass = create('glass', '#28465e', '#849796');
  glass.alpha = 0.9;
  const rotorBlur = create('rotor-blur', '#767b70', '#000000');
  rotorBlur.alpha = 0.07;
  rotorBlur.disableLighting = true;
  rotorBlur.backFaceCulling = false;
  return {
    olive: create(
      'olive',
      { 'mi-24': '#67724a', 'mi-28': '#6b6d42', 'ka-50': '#636642' }[variant],
      '#252b1f',
    ),
    sand: create('sand', '#dea644', '#3b3527'),
    dark: create('dark', '#282c29', '#4b514c'),
    glass,
    rotor: create('rotor', '#343831', '#11130f'),
    rotorBlur,
  };
}
