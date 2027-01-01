import { Color3 } from '@babylonjs/core/Maths/math.color.js';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { aircraftFittings } from './aircraft-fittings.js';
import { airframe, airframeDetails } from './airframe.js';
import {
  apacheCannon,
  apacheMissileLaunchNames,
  apacheMissileLaunchPoints,
  apacheMissileRack,
  apacheRocketLaunchNames,
  apacheRocketLaunchPoints,
  apacheRocketPod,
  rocketTubeCenters,
} from './helicopter-launches.js';
import { sizeMiniature } from './miniature-scale.js';
import { createModelPartRegistry } from './model-parts.js';

const MAIN_ROTOR_RADIUS = 2.48;

type ApacheMaterialName =
  | 'olive'
  | 'trim'
  | 'steel'
  | 'sand'
  | 'glass'
  | 'dark'
  | 'rotor'
  | 'rotorBlur'
  | 'rotorEdge'
  | 'rotorSweep'
  | 'orange';

export interface ApacheModel {
  root: TransformNode;
  attitude: TransformNode;
  mainRotor: TransformNode;
  tailRotor: TransformNode;
  turret: TransformNode;
  cannonMuzzle: TransformNode;
  missileLaunch: TransformNode;
  readonly rocketLaunches: readonly TransformNode[];
  readonly missileLaunches: readonly TransformNode[];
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

  // Dimensions taken from the leveled reference, in the existing +Z flight frame.
  // Keep the mast, turret and launch socket fixed while fairing the body around them.
  solid(
    airframe(
      'helicopter-fuselage',
      scene,
      [
        [-1.34, 0.29, -0.22, 0.28],
        [-0.91, 0.48, -0.38, 0.58],
        [-0.33, 0.51, -0.43, 0.76],
        [0.17, 0.46, -0.44, 0.74],
        [0.36, 0.39, -0.44, 0.25],
        [1.32, 0.34, -0.39, 0.13],
        [1.65, 0.26, -0.31, 0.09],
        [1.76, 0.21, -0.27, 0.03],
      ],
      0.36,
    ),
    materials.olive,
  );

  // Batch small fixed details by finish. Animated components stay on their own pivots.
  const trim: Mesh[] = [];
  const graphite: Mesh[] = [];
  const amber: Mesh[] = [];
  const metal: Mesh[] = [];
  const { box, round } = airframeDetails(scene);
  const { accessPanel, wheelFasteners } = aircraftFittings(scene);
  function batch(name: string, parts: Mesh[], material: StandardMaterial, parent = attitude): void {
    const mesh = Mesh.MergeMeshes(parts, true);
    if (!mesh) throw new Error(`Could not assemble ${name}`);
    mesh.name = name;
    solid(mesh, material, parent);
  }

  // Two stepped windshields, with narrow frames following the sloping roof.
  transparent(
    airframe(
      'helicopter-cockpit-rear',
      scene,
      [
        [0.14, 0.32, 0.21, 0.77],
        [0.57, 0.32, 0.19, 0.77],
        [0.96, 0.29, 0.14, 0.49],
      ],
      0.14,
    ),
    materials.glass,
  );
  transparent(
    airframe(
      'helicopter-cockpit-forward',
      scene,
      [
        [0.96, 0.29, 0.14, 0.49],
        [1.14, 0.29, 0.11, 0.48],
        [1.51, 0.25, 0.07, 0.12],
      ],
      0.14,
    ),
    materials.glass,
  );
  trim.push(
    box(0.68, 0.06, 0.18, 0, 0.77, 0.23),
    box(0.64, 0.047, 0.05, 0, 0.77, 0.57),
    box(0.61, 0.052, 0.23, 0, 0.49, 1.05),
    box(0.54, 0.05, 0.06, 0, 0.12, 1.5),
  );
  graphite.push(box(0.64, 0.12, 1.92, 0, -0.4, 0.31));
  // Stacked day/night optics ahead of the independent chin gun.
  const optics = airframe(
    'nose-sensors',
    scene,
    [
      [1.63, 0.21, -0.3, 0.06],
      [1.83, 0.23, -0.3, 0.06],
      [1.9, 0.18, -0.26, 0.02],
    ],
    0.36,
  );
  solid(optics, materials.trim);
  trim.push(box(0.28, 0.11, 0.22, 0, 0.09, 1.71));
  graphite.push(
    box(0.21, 0.065, 0.06, 0, 0.1, 1.815),
    round(0.157, 0.06, -0.086, -0.085, 1.9),
    round(0.14, 0.06, 0.083, -0.16, 1.9),
  );
  metal.push(round(0.108, 0.02, -0.086, -0.085, 1.932), round(0.09, 0.02, 0.083, -0.16, 1.932));
  amber.push(box(0.075, 0.04, 0.02, 0.08, -0.036, 1.91));

  const rocketLaunches = apacheRocketLaunchPoints.map(({ x, y, z }, index) => {
    const launch = new TransformNode(apacheRocketLaunchNames[index]!, scene);
    launch.parent = attitude;
    launch.position.set(x, y, z);
    return launch;
  });
  const missileLaunches = apacheMissileLaunchPoints.map(({ x, y, z }, index) => {
    const launch = new TransformNode(apacheMissileLaunchNames[index]!, scene);
    launch.parent = attitude;
    launch.position.set(x, y, z);
    return launch;
  });
  const missileLaunch = rocketLaunches[0]!;
  const podLength = 1.18;
  const podZ = 0.12;
  const { y: podY, tubeDepth } = apacheRocketPod;
  const { columns, rows, tipZ, tipDepth } = apacheMissileRack;
  for (const side of [-1, 1]) {
    const frame = box(0.048, 0.05, 0.49, side * 0.27, 0.63, 0.765);
    frame.rotation.x = 0.62;
    const front = box(0.046, 0.05, 0.53, side * 0.24, 0.3, 1.325);
    front.rotation.x = 0.77;
    const pillar = box(0.052, 0.458, 0.056, side * 0.308, 0.415, 0.738);
    pillar.rotation.x = -0.15;
    trim.push(frame, front, pillar, box(0.05, 0.055, 0.36, side * 0.283, 0.77, 0.405));
    const cheek = solid(
      airframe(
        `avionics-${side}`,
        scene,
        [
          [0.14, 0.125, -0.3, 0.21],
          [0.55, 0.145, -0.31, 0.21],
          [1.34, 0.112, -0.26, 0.11],
          [1.55, 0.065, -0.2, 0.05],
        ],
        0.32,
      ),
      materials.trim,
    );
    cheek.position.x = side * 0.391;
    accessPanel(trim, graphite, side, 0.524, -0.035, 0.829, 0.143, 0.458, -0.042);
    accessPanel(trim, graphite, side, 0.186, 0.07, -2.685, 0.131, 0.284, 0.053);

    const engineX = side * 0.69;
    const engine = solid(
      airframe(
        `engine-nacelle-${side}`,
        scene,
        [
          [-1.07, 0.207, 0.17, 0.58],
          [-0.82, 0.29, 0.105, 0.7],
          [0.17, 0.29, 0.14, 0.725],
          [0.32, 0.235, 0.19, 0.66],
        ],
        0.46,
      ),
      materials.olive,
    );
    engine.position.x = engineX;
    trim.push(round(0.49, 0.22, engineX, 0.425, 0.355), round(0.44, 0.1, engineX, 0.38, -1.05));
    graphite.push(round(0.39, 0.025, engineX, 0.425, 0.469), round(0.36, 0.05, engineX, 0.38, -1.09));
    metal.push(round(0.122, 0.066, engineX, 0.425, 0.48));
    accessPanel(trim, graphite, side, 0.983, 0.393, -0.21, 0.2, 0.57);
    for (const y of [0.346, 0.39, 0.434]) {
      graphite.push(box(0.019, 0.022, 0.266, side * 0.999, y, -0.248));
    }
    for (let vent = 0; vent < 4; vent++) {
      graphite.push(box(0.205, 0.023, 0.04, engineX, 0.713, -0.42 - vent * 0.081));
    }

    const wing = solid(
      airframe(`stub-wing-${side}`, scene, [
        [-0.32, 0.602, -0.08, 0.006],
        [-0.17, 0.61, -0.1, 0.055],
        [0.29, 0.61, -0.1, 0.055],
        [0.38, 0.57, -0.07, 0.013],
      ]),
      materials.olive,
    );
    wing.position.x = side * 1.02;
    amber.push(box(0.1, 0.061, 0.061, side * 1.535, -0.03, 0.369));
    trim.push(
      box(0.13, 0.22, 0.35, side * 1.46, -0.17, 0.02),
      box(0.18, 0.16, 0.41, side * 0.96, -0.14, 0.02),
    );

    const podX = side * apacheRocketPod.x;
    const weaponPod = solid(
      CreateCylinder(`weapon-pod-${side}`, { height: podLength, diameter: 0.33, tessellation: 16 }, scene),
      materials.trim,
    );
    weaponPod.position.set(podX, podY, podZ);
    weaponPod.rotation.x = Math.PI / 2;
    if (side === 1) {
      missileLaunch.parent = weaponPod;
      missileLaunch.position.set(0, apacheRocketLaunchPoints[0]!.z - podZ, 0);
    }
    graphite.push(round(0.339, 0.049, podX, podY, 0.57), round(0.339, 0.049, podX, podY, -0.348));
    metal.push(round(0.304, 0.012, podX, podY, 0.71));
    for (const [tube, { x, y, z }] of rocketTubeCenters(apacheRocketPod, side).entries()) {
      graphite.push(round(tube === 0 ? 0.074 : 0.067, tubeDepth, x, y, z));
    }
    // A compact four-round rack inboard of each rocket pod.
    graphite.push(box(0.42, 0.052, 0.62, side * 0.96, -0.397, 0.06));
    for (const offset of columns) {
      for (const y of rows) {
        const x = side * offset;
        graphite.push(round(0.167, 1.03, x, y, 0.11));
        const nose = CreateCylinder(
          'missile-tip',
          { diameterTop: 0.073, diameterBottom: 0.166, height: 0.16, tessellation: 10 },
          scene,
        );
        nose.rotation.x = Math.PI / 2;
        nose.position.set(x, y, 0.705);
        trim.push(nose);
        amber.push(round(0.084, tipDepth, x, y, tipZ));
      }
    }

    const strut = solid(
      CreateCylinder(`landing-strut-${side}`, { height: 0.73, diameter: 0.091, tessellation: 8 }, scene),
      materials.dark,
    );
    strut.position.set(side * 0.55, -0.598, 0.68);
    strut.rotation.z = side * 0.49;
    const brace = box(0.061, 0.816, 0.07, side * 0.557, -0.57, 0.884);
    brace.rotation.x = 0.57;
    brace.rotation.z = side * 0.392;
    metal.push(brace);
    const wheel = solid(round(0.35, 0.17, side * 0.74, -0.9, 0.68, 'x'), materials.dark);
    wheel.name = `landing-wheel-${side}`;
    trim.push(round(0.2, 0.192, side * 0.74, -0.9, 0.68, 'x'));
    metal.push(round(0.085, 0.212, side * 0.74, -0.9, 0.68, 'x'));
    wheelFasteners(metal, side, 0.841, -0.9, 0.68, 0.073, 0.029);
    const piston = round(0.058, 0.212, side * 0.65, -0.754, 0.68, 'y');
    piston.rotation.z = side * 0.49;
    metal.push(piston);
  }

  solid(
    airframe(
      'tail-boom',
      scene,
      [
        [-3.45, 0.145, -0.125, 0.267],
        [-2.8, 0.18, -0.15, 0.285],
        [-1.51, 0.248, -0.21, 0.34],
        [-0.82, 0.34, -0.29, 0.49],
      ],
      0.46,
    ),
    materials.olive,
  );
  const fin = solid(
    airframe('tail-fin', scene, [
      [-0.68, 0.058, 0.95, 1.02],
      [-0.48, 0.089, 0.36, 1.02],
      [-0.3, 0.097, 0.04, 0.98],
      [0.09, 0.093, 0.02, 0.24],
    ]),
    materials.trim,
  );
  fin.position.z = -3.08;
  const stabilator = solid(
    airframe('tail-plane', scene, [
      [-3.32, 0.78, 0.079, 0.15],
      [-3.05, 0.83, 0.054, 0.16],
      [-2.94, 0.71, 0.081, 0.15],
    ]),
    materials.olive,
  );
  stabilator.position.y = -0.04;
  const tailStrut = solid(round(0.07, 0.48, 0, -0.33, -2.91, 'y'), materials.dark);
  tailStrut.name = 'landing-strut-tail';
  tailStrut.rotation.x = -0.16;
  const tailWheel = solid(round(0.27, 0.13, 0, -0.59, -2.86, 'x'), materials.dark);
  tailWheel.name = 'landing-wheel-tail';
  trim.push(round(0.146, 0.15, 0, -0.59, -2.86, 'x'), round(0.61, 0.09, 0, 0.782, -0.12, 'y'));
  amber.push(round(0.1, 0.065, 0, 1.035, -3.47, 'y'), round(0.106, 0.065, 0, 0.684, -0.586, 'y'));
  batch('airframe-trim', trim, materials.trim);
  batch('airframe-hardware', graphite, materials.dark);
  batch('airframe-steel', metal, materials.steel);
  batch('airframe-markings', amber, materials.orange);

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
    CreateCylinder('longbow-radar-dome', { diameter: 0.84, height: 0.155, tessellation: 24 }, scene),
    materials.trim,
  );
  radar.position.set(0, 1.359, -0.12);
  const crown = solid(
    CreateCylinder(
      'longbow-radar-cap',
      { diameterTop: 0.71, diameterBottom: 0.84, height: 0.055, tessellation: 24 },
      scene,
    ),
    materials.trim,
  );
  crown.position.set(0, 1.463, -0.12);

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
  const mainTips: Mesh[] = [];
  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = Mesh.MergeMeshes(
      [box(2.35, 0.045, 0.24, 0, 0, 0), box(0.362, 0.082, 0.29, -0.988, 0, 0)],
      true,
    );
    if (!blade) throw new Error('Could not assemble Apache rotor blade');
    blade.name = `main-rotor-blade-${index}`;
    solid(blade, materials.rotor, mainRotor);
    blade.position.set(Math.cos(angle) * 1.28, 0, -Math.sin(angle) * 1.28);
    blade.rotation.y = angle;
    const tip = box(0.119, 0.051, 0.246, Math.cos(angle) * 2.401, 0, -Math.sin(angle) * 2.401);
    tip.rotation.y = angle;
    mainTips.push(tip);
  }
  batch('main-blade-tips', mainTips, materials.orange, mainRotor);

  const tailTips: Mesh[] = [];
  const tailRotor = new TransformNode('tail-rotor', scene);
  tailRotor.parent = attitude;
  tailRotor.position.set(0.224, 0.755, -3.48);
  const tailHub = solid(
    CreateCylinder('tail-rotor-hub', { height: 0.32, diameter: 0.2, tessellation: 8 }, scene),
    materials.sand,
    tailRotor,
  );
  tailHub.rotation.z = Math.PI / 2;
  const tailDisc = effect(
    CreateDisc('tail-rotor-blur', { radius: 0.635, tessellation: 32 }, scene),
    materials.rotorBlur,
    tailRotor,
  );
  tailDisc.position.x = 0.015;
  tailDisc.rotation.y = Math.PI / 2;
  for (let index = 0; index < 4; index += 1) {
    const angle = (index * Math.PI) / 2;
    const blade = solid(
      CreateBox(`tail-rotor-blade-${index}`, { width: 0.07, height: 0.6, depth: 0.105 }, scene),
      materials.rotor,
      tailRotor,
    );
    blade.position.set(0, Math.cos(angle) * 0.3, Math.sin(angle) * 0.3);
    blade.rotation.x = angle;
    const tailTip = box(0.076, 0.08, 0.111, 0, Math.cos(angle) * 0.59, Math.sin(angle) * 0.59);
    tailTip.rotation.x = angle;
    tailTips.push(tailTip);
  }
  batch('tail-blade-tips', tailTips, materials.orange, tailRotor);

  const turret = new TransformNode('nose-turret', scene);
  turret.parent = attitude;
  const { pivotY, pivotZ, barrelLength, barrelZ } = apacheCannon;
  turret.position.set(0, pivotY, pivotZ);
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
  const turretBarrel = solid(
    CreateCylinder('nose-turret-barrel', { height: barrelLength, diameter: 0.075, tessellation: 8 }, scene),
    materials.dark,
    turret,
  );
  turretBarrel.position.z = barrelZ;
  turretBarrel.rotation.x = Math.PI / 2;
  const cannonMuzzle = new TransformNode('helicopter-cannon-muzzle', scene);
  cannonMuzzle.parent = turretBarrel;
  cannonMuzzle.position.y = barrelLength / 2;

  sizeMiniature(root, 'apache');
  let disposed = false;
  return {
    root,
    attitude,
    mainRotor,
    tailRotor,
    turret,
    cannonMuzzle,
    missileLaunch,
    rocketLaunches,
    missileLaunches,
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
  const glass = create('helicopter-glass', '#28465e', '#8aa5a0');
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
    trim: create('helicopter-trim', '#747e55', '#33382a'),
    steel: create('helicopter-steel', '#596369', '#535d6a'),
    olive: create('helicopter-olive', '#596244', '#252b1e'),
    sand: create('helicopter-sand', '#71775a', '#3b3324'),
    glass,
    dark: create('helicopter-dark', '#272b28', '#555b55'),
    rotor: create('helicopter-rotor', '#34372f', '#11130f'),
    rotorBlur,
    rotorEdge,
    rotorSweep,
    orange: create('helicopter-accent', '#eea238', '#482415'),
  };
}
