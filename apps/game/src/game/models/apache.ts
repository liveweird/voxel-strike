import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { createModelPartRegistry } from './model-parts.js';

const MAIN_ROTOR_RADIUS = 2.48;

type ApacheMaterialName =
  'olive' | 'sand' | 'glass' | 'dark' | 'rotor' | 'rotorBlur' | 'rotorEdge' | 'rotorSweep' | 'orange';

export interface ApacheModel {
  root: TransformNode;
  attitude: TransformNode;
  mainRotor: TransformNode;
  tailRotor: TransformNode;
  turret: TransformNode;
  cannonMuzzle: TransformNode;
  missileLaunch: TransformNode;
  shadowMeshes: readonly AbstractMesh[];
  dispose(): void;
}

/** Builds an original miniature inspired by the AH-64D's distinctive silhouette. */
export function createApacheModel(scene: Scene): ApacheModel {
  const root = new TransformNode('helicopter-root', scene);
  const attitude = new TransformNode('helicopter-attitude', scene);
  attitude.parent = root;
  const parts = createModelPartRegistry(attitude);
  const materials = createMaterials(scene);

  const solid = <T extends Mesh>(mesh: T, material: StandardMaterial, parent = attitude): T => {
    parts.register(mesh, { parent });
    mesh.material = material;
    return mesh;
  };
  const transparent = <T extends Mesh>(mesh: T, material: StandardMaterial, parent = attitude): T => {
    parts.register(mesh, { parent, castsShadow: false });
    mesh.material = material;
    return mesh;
  };
  const effect = <T extends Mesh>(mesh: T, material: StandardMaterial, parent: TransformNode): T => {
    parts.register(mesh, { parent, castsShadow: false });
    mesh.material = material;
    mesh.isPickable = false;
    return mesh;
  };

  const body = solid(
    CreateSphere('helicopter-fuselage', { diameter: 2, segments: 8 }, scene),
    materials.olive,
  );
  body.scaling.set(0.82, 0.55, 1.24);
  body.position.set(0, 0.02, 0.05);
  body.convertToFlatShadedMesh();

  const belly = solid(
    CreateBox('fuselage-belly', { width: 0.92, height: 0.34, depth: 1.7 }, scene),
    materials.dark,
  );
  belly.position.set(0, -0.43, 0.22);
  belly.rotation.x = -0.04;

  const forwardCanopy = transparent(
    CreateCylinder(
      'helicopter-cockpit-forward',
      { height: 0.92, diameterTop: 0.7, diameterBottom: 0.88, tessellation: 4 },
      scene,
    ),
    materials.glass,
  );
  forwardCanopy.position.set(0, 0.22, 1.16);
  forwardCanopy.rotation.x = Math.PI / 2 - 0.08;
  forwardCanopy.scaling.set(0.78, 1, 0.72);
  forwardCanopy.convertToFlatShadedMesh();

  const rearCanopy = transparent(
    CreateCylinder(
      'helicopter-cockpit-rear',
      { height: 0.78, diameterTop: 0.88, diameterBottom: 1.02, tessellation: 4 },
      scene,
    ),
    materials.glass,
  );
  rearCanopy.position.set(0, 0.42, 0.48);
  rearCanopy.rotation.x = Math.PI / 2 - 0.05;
  rearCanopy.scaling.set(0.76, 1, 0.72);
  rearCanopy.convertToFlatShadedMesh();

  const canopyDivider = solid(
    CreateBox('cockpit-divider', { width: 0.82, height: 0.08, depth: 0.1 }, scene),
    materials.dark,
  );
  canopyDivider.position.set(0, 0.58, 0.79);
  canopyDivider.rotation.x = -0.32;

  const missileLaunch = new TransformNode('helicopter-missile-launch', scene);
  const podLength = 1.18;
  for (const side of [-1, 1]) {
    const engine = solid(
      CreateCylinder(
        `engine-nacelle-${side}`,
        { height: 1.42, diameterTop: 0.58, diameterBottom: 0.66, tessellation: 8 },
        scene,
      ),
      materials.olive,
    );
    engine.position.set(side * 0.69, 0.46, -0.24);
    engine.rotation.x = Math.PI / 2;
    engine.convertToFlatShadedMesh();

    const intake = solid(
      CreateCylinder(`engine-intake-${side}`, { height: 0.14, diameter: 0.48, tessellation: 8 }, scene),
      materials.dark,
    );
    intake.position.set(side * 0.69, 0.48, 0.5);
    intake.rotation.x = Math.PI / 2;

    const stubWing = solid(
      CreateBox(`stub-wing-${side}`, { width: 1.22, height: 0.11, depth: 0.62 }, scene),
      materials.olive,
    );
    stubWing.position.set(side * 0.99, -0.08, 0.02);
    stubWing.rotation.z = side * -0.08;

    const pylon = solid(
      CreateBox(`weapon-pylon-${side}`, { width: 0.12, height: 0.35, depth: 0.22 }, scene),
      materials.sand,
    );
    pylon.position.set(side * 1.46, -0.28, 0.03);

    const weaponPod = solid(
      CreateCylinder(`weapon-pod-${side}`, { height: podLength, diameter: 0.3, tessellation: 8 }, scene),
      materials.dark,
    );
    weaponPod.position.set(side * 1.46, -0.42, 0.12);
    weaponPod.rotation.x = Math.PI / 2;
    if (side === 1) {
      missileLaunch.parent = weaponPod;
      missileLaunch.position.y = podLength / 2;
    }

    const mainStrut = solid(
      CreateCylinder(`landing-strut-${side}`, { height: 0.74, diameter: 0.09, tessellation: 6 }, scene),
      materials.dark,
    );
    mainStrut.position.set(side * 0.64, -0.53, -0.14);
    mainStrut.rotation.z = side * -0.24;

    const mainWheel = solid(
      CreateCylinder(`landing-wheel-${side}`, { height: 0.16, diameter: 0.35, tessellation: 12 }, scene),
      materials.dark,
    );
    mainWheel.position.set(side * 0.77, -0.9, -0.14);
    mainWheel.rotation.z = Math.PI / 2;
  }

  const tailBoom = solid(
    CreateCylinder(
      'tail-boom',
      { height: 2.75, diameterTop: 0.5, diameterBottom: 0.22, tessellation: 6 },
      scene,
    ),
    materials.olive,
  );
  tailBoom.position.set(0, 0.1, -2.05);
  tailBoom.rotation.x = Math.PI / 2;

  const tailFin = solid(
    CreateBox('tail-fin', { width: 0.13, height: 0.98, depth: 0.63 }, scene),
    materials.sand,
  );
  tailFin.position.set(0, 0.49, -3.25);
  tailFin.rotation.x = -0.24;

  const tailPlane = solid(
    CreateBox('tail-plane', { width: 1.18, height: 0.09, depth: 0.45 }, scene),
    materials.olive,
  );
  tailPlane.position.set(0, 0.19, -3.02);

  const tailStrut = solid(
    CreateCylinder('landing-strut-tail', { height: 0.48, diameter: 0.07, tessellation: 6 }, scene),
    materials.dark,
  );
  tailStrut.position.set(0, -0.33, -2.91);
  tailStrut.rotation.x = -0.16;
  const tailWheel = solid(
    CreateCylinder('landing-wheel-tail', { height: 0.13, diameter: 0.27, tessellation: 10 }, scene),
    materials.dark,
  );
  tailWheel.position.set(0, -0.59, -2.86);
  tailWheel.rotation.z = Math.PI / 2;

  const mast = solid(
    CreateCylinder('main-rotor-mast', { height: 0.58, diameter: 0.17, tessellation: 8 }, scene),
    materials.dark,
  );
  mast.position.set(0, 0.93, -0.12);

  const mainRotor = new TransformNode('main-rotor', scene);
  mainRotor.parent = attitude;
  mainRotor.position.set(0, 1.1, -0.12);
  solid(
    CreateCylinder('main-rotor-hub', { height: 0.14, diameter: 0.38, tessellation: 8 }, scene),
    materials.sand,
    mainRotor,
  );

  const radarSupport = solid(
    CreateCylinder('longbow-radar-support', { height: 0.2, diameter: 0.1, tessellation: 8 }, scene),
    materials.dark,
  );
  radarSupport.position.set(0, 1.26, -0.12);
  const radar = solid(
    CreateSphere('longbow-radar-dome', { diameter: 0.58, segments: 10 }, scene),
    materials.dark,
  );
  radar.position.set(0, 1.39, -0.12);
  radar.scaling.set(1, 0.31, 0.7);
  radar.convertToFlatShadedMesh();

  const rotorDisc = effect(
    CreateDisc('main-rotor-blur', { radius: MAIN_ROTOR_RADIUS, tessellation: 48 }, scene),
    materials.rotorBlur,
    mainRotor,
  );
  rotorDisc.position.y = -0.025;
  rotorDisc.rotation.x = Math.PI / 2;
  const rotorEdge = effect(
    CreateTorus('main-rotor-edge', { diameter: 4.86, thickness: 0.025, tessellation: 48 }, scene),
    materials.rotorEdge,
    mainRotor,
  );
  rotorEdge.position.y = -0.02;
  for (let index = 0; index < 2; index += 1) {
    const sweep = effect(
      CreateBox(`main-rotor-sweep-${index}`, { width: 4.66, height: 0.012, depth: 0.055 }, scene),
      materials.rotorSweep,
      mainRotor,
    );
    sweep.position.y = -0.005;
    sweep.rotation.y = (index * Math.PI) / 2 + Math.PI / 7;
  }
  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = solid(
      CreateBox(`main-rotor-blade-${index}`, { width: 2.35, height: 0.045, depth: 0.24 }, scene),
      materials.rotor,
      mainRotor,
    );
    blade.position.set(Math.cos(angle) * 1.28, 0, -Math.sin(angle) * 1.28);
    blade.rotation.y = angle;
  }

  const tailRotor = new TransformNode('tail-rotor', scene);
  tailRotor.parent = attitude;
  tailRotor.position.set(0.13, 0.38, -3.43);
  const tailHub = solid(
    CreateCylinder('tail-rotor-hub', { height: 0.26, diameter: 0.2, tessellation: 8 }, scene),
    materials.sand,
    tailRotor,
  );
  tailHub.rotation.z = Math.PI / 2;
  const tailDisc = effect(
    CreateDisc('tail-rotor-blur', { radius: 0.78, tessellation: 32 }, scene),
    materials.rotorBlur,
    tailRotor,
  );
  tailDisc.position.x = 0.015;
  tailDisc.rotation.y = Math.PI / 2;
  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = solid(
      CreateBox(`tail-rotor-blade-${index}`, { width: 0.07, height: 0.78, depth: 0.08 }, scene),
      materials.rotor,
      tailRotor,
    );
    blade.position.set(0, Math.cos(angle) * 0.39, Math.sin(angle) * 0.39);
    blade.rotation.x = angle;
  }

  const turret = new TransformNode('nose-turret', scene);
  turret.parent = attitude;
  turret.position.set(0, -0.55, 1.13);
  const turretPod = solid(
    CreateSphere('nose-turret-pod', { diameter: 0.42, segments: 6 }, scene),
    materials.dark,
    turret,
  );
  turretPod.convertToFlatShadedMesh();
  const gunCradle = solid(
    CreateBox('nose-turret-cradle', { width: 0.31, height: 0.16, depth: 0.3 }, scene),
    materials.sand,
    turret,
  );
  gunCradle.position.z = 0.18;
  const barrelLength = 0.85;
  const turretBarrel = solid(
    CreateCylinder('nose-turret-barrel', { height: barrelLength, diameter: 0.075, tessellation: 8 }, scene),
    materials.dark,
    turret,
  );
  turretBarrel.position.z = 0.58;
  turretBarrel.rotation.x = Math.PI / 2;
  const cannonMuzzle = new TransformNode('helicopter-cannon-muzzle', scene);
  cannonMuzzle.parent = turretBarrel;
  cannonMuzzle.position.y = barrelLength / 2;

  const accent = solid(
    CreateBox('fuselage-accent', { width: 0.48, height: 0.06, depth: 0.28 }, scene),
    materials.orange,
  );
  accent.position.set(0, 0.56, -0.05);

  let disposed = false;
  return {
    root,
    attitude,
    mainRotor,
    tailRotor,
    turret,
    cannonMuzzle,
    missileLaunch,
    shadowMeshes: parts.opaqueShadowMeshes,
    dispose(): void {
      if (disposed) return;
      disposed = true;
      root.dispose(false);
      for (const material of Object.values(materials)) material.dispose();
    },
  };
}

function createMaterials(scene: Scene): Record<ApacheMaterialName, StandardMaterial> {
  const create = (name: string, diffuse: string, specular: string): StandardMaterial => {
    const material = new StandardMaterial(name, scene);
    material.diffuseColor = Color3.FromHexString(diffuse);
    material.specularColor = Color3.FromHexString(specular);
    return material;
  };
  const glass = create('helicopter-glass', '#223a40', '#8aa5a0');
  glass.alpha = 0.92;
  const rotorBlur = create('helicopter-rotor-blur', '#74786d', '#000000');
  rotorBlur.alpha = 0.075;
  rotorBlur.disableLighting = true;
  rotorBlur.backFaceCulling = false;
  const rotorEdge = create('helicopter-rotor-edge', '#9a9b8e', '#000000');
  rotorEdge.alpha = 0.14;
  rotorEdge.disableLighting = true;
  const rotorSweep = create('helicopter-rotor-sweep', '#b4b2a1', '#000000');
  rotorSweep.alpha = 0.18;
  rotorSweep.disableLighting = true;
  return {
    olive: create('helicopter-olive', '#596244', '#252b1e'),
    sand: create('helicopter-sand', '#a9915f', '#3b3324'),
    glass,
    dark: create('helicopter-dark', '#272b28', '#555b55'),
    rotor: create('helicopter-rotor', '#34372f', '#11130f'),
    rotorBlur,
    rotorEdge,
    rotorSweep,
    orange: create('helicopter-accent', '#c96730', '#482415'),
  };
}
