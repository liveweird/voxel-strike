import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { createModelPartRegistry } from './model-parts.js';

export type EnemyHelicopterVariant = 'mi-24' | 'mi-28' | 'ka-50';

export interface EnemyHelicopterModel {
  readonly variant: EnemyHelicopterVariant;
  /** Authoritative position and yaw belong here; local +Z is forward. */
  readonly root: TransformNode;
  /** Presentation-only pitch and local +Z roll belong on this child. */
  readonly body: TransformNode;
  readonly mainRotors: readonly TransformNode[];
  readonly tailRotor: TransformNode | null;
  /** Child of body; query its absolute position after updating world matrices. */
  readonly weaponAnchor: TransformNode;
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

interface BuildContext {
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
  weaponPosition: readonly [number, number, number];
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
  weaponAnchor.position.set(...built.weaponPosition);

  const animateRotors = createEnemyRotorAnimation(built.mainRotors, built.tailRotor);
  let disposed = false;
  return {
    variant,
    root,
    body,
    mainRotors: built.mainRotors,
    tailRotor: built.tailRotor,
    weaponAnchor,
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
  const { scene, prefix, body, materials, solid, transparent } = context;
  addFuselage(context, 'mi24', 0.82, 0.58, 1.24);
  const cabin = solid(
    CreateBox(`${prefix}-mi24-cabin`, { width: 1.42, height: 0.76, depth: 1.38 }, scene),
    materials.olive,
  );
  cabin.position.set(0, -0.06, -0.34);
  for (const [station, y, z, width, length] of [
    ['front', 0.22, 1.03, 0.42, 0.46],
    ['rear', 0.51, 0.43, 0.4, 0.43],
  ] as const) {
    const canopy = transparent(
      CreateSphere(`${prefix}-mi24-cockpit-${station}`, { diameter: 2, segments: 8 }, scene),
      materials.glass,
    );
    canopy.scaling.set(width, 0.31, length);
    canopy.position.set(0, y, z);
    canopy.convertToFlatShadedMesh();
  }
  for (const side of [-1, 1] as const) {
    for (const [index, z] of [-0.32, -0.68].entries()) {
      const window = solid(
        CreateBox(
          `${prefix}-mi24-cabin-window-${side}-${index}`,
          { width: 0.035, height: 0.16, depth: 0.21 },
          scene,
        ),
        materials.dark,
      );
      window.position.set(side * 0.715, 0.18, z);
    }
  }
  addTwinEngines(context, 'mi24', 0.62, 0.45, -0.39);
  addStubWings(context, 'mi24', 1.56, -0.1, -0.15, 0.22);
  addTail(context, 'mi24', true);
  const weaponPosition = addChinGun(context, 'mi24', -0.52, 1.08);
  const mainRotor = addMainRotor(context, 'mi24-main-rotor', body, 5, 2.05, 1.06, -0.16);
  const tailRotor = addTailRotor(context, 'mi24-tail-rotor', 0.12, 0.42, -1.82, 0.42, 5);
  return { mainRotors: [mainRotor], tailRotor, weaponPosition };
}

function buildMi28(context: BuildContext): BuiltVariant {
  const { scene, prefix, body, materials, solid, transparent } = context;
  addFuselage(context, 'mi28', 0.56, 0.5, 1.2);
  addCockpit(transparent, scene, materials.glass, `${prefix}-mi28-cockpit-front`, 0.8, 0.44, 0.6, 0.14, 1.04);
  addCockpit(
    transparent,
    scene,
    materials.glass,
    `${prefix}-mi28-cockpit-rear`,
    0.72,
    0.58,
    0.67,
    0.47,
    0.42,
  );
  const radome = solid(
    CreateSphere(`${prefix}-mi28-nose-radome`, { diameter: 0.46, segments: 8 }, scene),
    materials.dark,
  );
  radome.position.set(0, -0.2, 1.28);
  radome.scaling.set(0.82, 0.7, 1);
  addTwinEngines(context, 'mi28', 0.53, 0.36, -0.36);
  addStubWings(context, 'mi28', 1.02, -0.15, -0.1);
  for (const side of [-1, 1] as const) {
    const strut = solid(
      CreateCylinder(
        `${prefix}-mi28-landing-strut-${side}`,
        { height: 0.32, diameter: 0.08, tessellation: 6 },
        scene,
      ),
      materials.dark,
    );
    strut.position.set(side * 0.46, -0.47, -0.08);
    strut.rotation.z = side * -0.3;
    const wheel = solid(
      CreateCylinder(
        `${prefix}-mi28-landing-wheel-${side}`,
        { height: 0.13, diameter: 0.26, tessellation: 10 },
        scene,
      ),
      materials.dark,
    );
    wheel.position.set(side * 0.55, -0.64, -0.08);
    wheel.rotation.z = Math.PI / 2;
  }
  const tailWheel = solid(
    CreateCylinder(`${prefix}-mi28-tail-wheel`, { height: 0.11, diameter: 0.22, tessellation: 10 }, scene),
    materials.dark,
  );
  tailWheel.position.set(0, -0.43, -1.62);
  tailWheel.rotation.z = Math.PI / 2;
  addTail(context, 'mi28', true);
  const tailPlane = solid(
    CreateBox(`${prefix}-mi28-tail-plane`, { width: 1.05, height: 0.08, depth: 0.38 }, scene),
    materials.sand,
  );
  tailPlane.position.set(0, 0.25, -1.82);
  const weaponPosition = addChinGun(context, 'mi28', -0.5, 1.02);
  const mainRotor = addMainRotor(context, 'mi28-main-rotor', body, 5, 2.05, 1.04, -0.16);
  const tailRotor = addTailRotor(context, 'mi28-tail-rotor', 0.13, 0.44, -1.82, 0.42, 4);
  return { mainRotors: [mainRotor], tailRotor, weaponPosition };
}

function buildKa50(context: BuildContext): BuiltVariant {
  const { scene, prefix, body, materials, solid, transparent } = context;
  addFuselage(context, 'ka50', 0.68, 0.48, 1.2);
  addCockpit(
    transparent,
    scene,
    materials.glass,
    `${prefix}-ka50-cockpit-single`,
    0.86,
    0.48,
    0.74,
    0.08,
    1.02,
  );
  addTwinEngines(context, 'ka50', 0.57, 0.34, -0.42);
  addStubWings(context, 'ka50', 1.32, -0.13, -0.14);
  addTail(context, 'ka50', false);
  for (const side of [-1, 1] as const) {
    const fin = solid(
      CreateBox(`${prefix}-ka50-tail-fin-${side}`, { width: 0.1, height: 0.62, depth: 0.4 }, scene),
      materials.sand,
    );
    fin.position.set(side * 0.36, 0.38, -1.92);
    fin.rotation.x = -0.18;
  }
  const cannon = solid(
    CreateCylinder(`${prefix}-ka50-side-cannon`, { height: 0.86, diameter: 0.085, tessellation: 8 }, scene),
    materials.dark,
  );
  cannon.position.set(0.54, -0.25, 0.52);
  cannon.rotation.x = Math.PI / 2;
  const lower = addMainRotor(context, 'ka50-main-rotor-lower', body, 3, 2, 1.0, -0.14);
  const upper = addMainRotor(context, 'ka50-main-rotor-upper', body, 3, 2, 1.28, -0.14);
  return { mainRotors: [lower, upper], tailRotor: null, weaponPosition: [0.54, -0.25, 0.95] };
}

function addFuselage(context: BuildContext, label: string, x: number, y: number, z: number): void {
  const fuselage = context.solid(
    CreateSphere(`${context.prefix}-${label}-fuselage`, { diameter: 2, segments: 8 }, context.scene),
    context.materials.olive,
  );
  fuselage.scaling.set(x, y, z);
  fuselage.convertToFlatShadedMesh();
}

function addCockpit(
  transparent: BuildContext['transparent'],
  scene: Scene,
  material: StandardMaterial,
  name: string,
  length: number,
  top: number,
  bottom: number,
  y: number,
  z: number,
): void {
  const cockpit = transparent(
    CreateCylinder(
      name,
      { height: length, diameterTop: top, diameterBottom: bottom, tessellation: 4 },
      scene,
    ),
    material,
  );
  cockpit.position.set(0, y, z);
  cockpit.rotation.x = Math.PI / 2 - 0.09;
}

function addTwinEngines(context: BuildContext, label: string, x: number, y: number, z: number): void {
  for (const side of [-1, 1] as const) {
    const engine = context.solid(
      CreateCylinder(
        `${context.prefix}-${label}-engine-${side}`,
        { height: 1.12, diameterTop: 0.48, diameterBottom: 0.57, tessellation: 8 },
        context.scene,
      ),
      context.materials.olive,
    );
    engine.position.set(side * x, y, z);
    engine.rotation.x = Math.PI / 2;
    const intake = context.solid(
      CreateCylinder(
        `${context.prefix}-${label}-intake-${side}`,
        { height: 0.12, diameter: 0.42, tessellation: 8 },
        context.scene,
      ),
      context.materials.dark,
    );
    intake.position.set(side * x, y, z + 0.59);
    intake.rotation.x = Math.PI / 2;
  }
}

function addStubWings(
  context: BuildContext,
  label: string,
  span: number,
  y: number,
  z: number,
  dihedral = 0.08,
): void {
  for (const side of [-1, 1] as const) {
    const wing = context.solid(
      CreateBox(
        `${context.prefix}-${label}-stub-wing-${side}`,
        { width: span, height: 0.11, depth: 0.52 },
        context.scene,
      ),
      context.materials.olive,
    );
    wing.position.set(side * (0.3 + span / 2), y, z);
    wing.rotation.z = side * -dihedral;
    const pod = context.solid(
      CreateCylinder(
        `${context.prefix}-${label}-weapon-pod-${side}`,
        { height: 0.96, diameter: 0.24, tessellation: 8 },
        context.scene,
      ),
      context.materials.dark,
    );
    pod.position.set(side * (0.3 + span - 0.16), y - 0.18 - (Math.sin(dihedral) * span) / 2, z + 0.06);
    pod.rotation.x = Math.PI / 2;
  }
}

function addTail(context: BuildContext, label: string, conventional: boolean): void {
  const boom = context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-tail-boom`,
      { height: 2, diameterTop: 0.46, diameterBottom: 0.19, tessellation: 6 },
      context.scene,
    ),
    context.materials.olive,
  );
  boom.position.set(0, 0.04, -1.05);
  boom.rotation.x = Math.PI / 2;
  const fin = context.solid(
    CreateBox(
      `${context.prefix}-${label}-tail-fin`,
      { width: conventional ? 0.13 : 0.2, height: conventional ? 0.86 : 0.7, depth: 0.4 },
      context.scene,
    ),
    context.materials.sand,
  );
  fin.position.set(0, conventional ? 0.43 : 0.36, -1.94);
  fin.rotation.x = -0.2;
}

function addMainRotor(
  context: BuildContext,
  label: string,
  parent: TransformNode,
  bladeCount: number,
  radius: number,
  y: number,
  z: number,
): TransformNode {
  const rotor = new TransformNode(`${context.prefix}-${label}`, context.scene);
  rotor.parent = parent;
  rotor.position.set(0, y, z);
  context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-hub`,
      { height: 0.13, diameter: 0.34, tessellation: 8 },
      context.scene,
    ),
    context.materials.sand,
    rotor,
  );
  const blur = context.effect(
    CreateDisc(`${context.prefix}-${label}-blur`, { radius, tessellation: 40 }, context.scene),
    context.materials.rotorBlur,
    rotor,
  );
  blur.rotation.x = Math.PI / 2;
  for (let index = 0; index < bladeCount; index += 1) {
    const angle = (index * Math.PI * 2) / bladeCount;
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

function addChinGun(
  context: BuildContext,
  label: string,
  y: number,
  z: number,
): readonly [number, number, number] {
  const pod = context.solid(
    CreateSphere(`${context.prefix}-${label}-chin-gun`, { diameter: 0.35, segments: 6 }, context.scene),
    context.materials.dark,
  );
  pod.position.set(0, y, z);
  pod.convertToFlatShadedMesh();
  const barrel = context.solid(
    CreateCylinder(
      `${context.prefix}-${label}-gun-barrel`,
      { height: 0.72, diameter: 0.065, tessellation: 8 },
      context.scene,
    ),
    context.materials.dark,
  );
  const barrelCenterY = y - 0.02;
  const barrelCenterZ = z + 0.46;
  barrel.position.set(0, barrelCenterY, barrelCenterZ);
  barrel.rotation.x = Math.PI / 2;
  return [0, barrelCenterY, barrelCenterZ + 0.36];
}

function createMaterials(scene: Scene, prefix: string, variant: EnemyHelicopterVariant): ModelMaterials {
  const create = (name: string, diffuse: string, specular: string): StandardMaterial => {
    const material = new StandardMaterial(`${prefix}-${name}`, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString(specular);
    return material;
  };
  const glass = create('glass', '#263a3c', '#849796');
  glass.alpha = 0.9;
  const rotorBlur = create('rotor-blur', '#767b70', '#000000');
  rotorBlur.alpha = 0.07;
  rotorBlur.disableLighting = true;
  rotorBlur.backFaceCulling = false;
  return {
    olive: create(
      'olive',
      { 'mi-24': '#67724a', 'mi-28': '#414a3e', 'ka-50': '#505a40' }[variant],
      '#252b1f',
    ),
    sand: create('sand', variant === 'mi-24' ? '#b29b68' : '#9d8b63', '#3b3527'),
    dark: create('dark', '#282c29', '#4b514c'),
    glass,
    rotor: create('rotor', '#343831', '#11130f'),
    rotorBlur,
  };
}
