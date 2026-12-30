import type { Material } from '@babylonjs/core/Materials/material.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { ScoutVehicleMaterials, ScoutVehicleModel } from './scout-vehicles.js';

/** Measurements are in the scout's local frame, with the ground at Y = 0 and the grille facing +Z. */
export function createUaz469(
  scene: Scene,
  materials: ScoutVehicleMaterials,
  id: string,
  root: TransformNode,
  armoredParts: Mesh[],
  opaqueShadowMeshes: readonly Mesh[],
  part: <T extends Mesh>(mesh: T, parent?: TransformNode) => T,
): ScoutVehicleModel {
  const { olive, dark, sand, glass = dark, steel = dark, lamp = sand, amber = sand } = materials;
  const { box, round } = airframeDetails(scene);
  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.set(0, 1.02, -0.34);

  // Merge fittings in their parent's local frame before registering casters and wreck parts.
  function assemble(name: string, finish: Material, pieces: Mesh[], parent = root): void {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble scout ${name}`);
    mesh.name = `scout-${name}`;
    mesh.material = finish;
    part(mesh, parent);
  }

  const body = [
    box(0.73, 0.125, 1.75, 0, 0.382, 0),
    box(0.86, 0.17, 0.68, 0, 0.47, 0),
    box(0.88, 0.07, 0.59, 0, 0.575, -0.607),
    box(0.82, 0.2, 0.068, 0, 0.546, -0.868),
  ];
  const trim = [box(1.035, 0.084, 0.088, 0, 0.402, 0.974), box(0.98, 0.076, 0.079, 0, 0.39, -0.921)];
  const black = [box(0.62, 0.133, 1.73, 0, 0.29, 0), box(0.77, 0.048, 0.77, 0, 0.552, -0.08)];
  const lights: Mesh[] = [];
  const arches: Mesh[] = [];
  const markers: Mesh[] = [];

  // The bonnet narrows toward the grille. Leave the tub behind it open for the two seats.
  assemble(`bonnet-${id}`, olive, [
    loft(
      'bonnet',
      scene,
      [
        [0.26, 0.396, 0.398, 0.839],
        [0.366, 0.393, 0.398, 0.839],
        [0.868, 0.381, 0.398, 0.804],
        [0.943, 0.356, 0.408, 0.751],
      ],
      0.245,
    ),
  ]);
  for (const y of [0.508, 0.584, 0.66]) {
    black.push(box(0.434, 0.046, 0.018, 0, y, 0.945));
  }
  body.push(box(0.029, 0.228, 0.024, 0, 0.584, 0.954));
  assemble(`tailgate-${id}`, olive, [box(0.886, 0.235, 0.055, 0, 0.73, -0.879)]);

  // Build each tread around a common axle. The fifth tire lies flat against the tailgate.
  const radius = 0.252;
  function tire(): Mesh {
    const pieces = [round(0.47, 0.177, 0, 0, 0)];
    for (let i = 0; i < 16; i++) {
      const angle = (i * Math.PI) / 8;
      const tread = box(0.07, 0.032, 0.18, 0, 0, 0);
      tread.position.set(-Math.sin(angle) * (radius - 0.016), Math.cos(angle) * (radius - 0.016), 0);
      tread.rotation.z = angle;
      pieces.push(tread);
    }
    const mesh = Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error('Could not assemble UAZ tire');
    return mesh;
  }
  for (const end of [-1, 1]) {
    const z = end * 0.62;
    black.push(round(0.087, 0.85, 0, radius, z, 'x'));
    for (const side of [-1, 1]) {
      const wheel = tire();
      wheel.position.set(side * 0.442, radius, z);
      wheel.rotation.y = Math.PI / 2;
      assemble(`wheel-${id}-${side}-${end}`, dark, [wheel]);
      body.push(round(0.302, 0.027, side * 0.531, radius, z, 'x'));
      trim.push(round(0.108, 0.039, side * 0.545, radius, z, 'x'));
      for (let lug = 0; lug < 6; lug++) {
        const a = (lug * Math.PI) / 3;
        black.push(
          round(0.036, 0.012, side * 0.546, radius + 0.102 * Math.sin(a), z + 0.102 * Math.cos(a), 'x'),
        );
      }

      // Sweep the underside over the tread instead of enclosing the whole wheel.
      const arch = loft(
        'arch',
        scene,
        [
          [-0.32, 0.114, 0.393, 0.513],
          [-0.245, 0.119, 0.406, 0.599],
          [-0.166, 0.12, 0.495, 0.646],
          [-0.074, 0.12, 0.535, 0.66],
          [0.074, 0.12, 0.535, 0.66],
          [0.166, 0.12, 0.495, 0.646],
          [0.245, 0.119, 0.406, 0.599],
          [0.32, 0.114, 0.393, 0.513],
        ],
        0.24,
      );
      arch.position.set(side * 0.416, 0, z);
      arches.push(arch);
    }
  }
  assemble(`fenders-${id}`, olive, arches);
  const spare = tire();
  spare.position.set(0, 0.738, -0.994);
  assemble(`spare-${id}`, dark, [spare]);
  body.push(round(0.302, 0.025, 0, 0.738, -1.087));
  trim.push(round(0.108, 0.04, 0, 0.738, -1.105));
  for (let lug = 0; lug < 6; lug++) {
    const angle = (lug * Math.PI) / 3;
    black.push(round(0.036, 0.012, 0.102 * Math.cos(angle), 0.738 + 0.102 * Math.sin(angle), -1.1));
  }

  for (const side of [-1, 1]) {
    const x = side * 0.426;
    body.push(
      box(0.067, 0.227, 0.42, x, 0.721, -0.677),
      box(0.069, 0.212, 0.849, x, 0.677, -0.079),
      box(0.112, 0.073, 0.636, side * 0.439, 0.388, 0),
    );
    for (const z of [-0.298, 0.112]) {
      body.push(
        box(0.032, 0.239, 0.399, side * 0.462, 0.672, z),
        box(0.026, 0.127, 0.321, side * 0.468, 0.632, z),
      );
      trim.push(box(0.039, 0.026, 0.098, side * 0.484, 0.738, z - 0.105));
      for (const y of [0.61, 0.745]) body.push(box(0.037, 0.044, 0.031, side * 0.477, y, z + 0.18));
    }
    body.push(
      box(0.095, 0.19, 0.51, side * 0.407, 0.63, 0.607),
      round(0.198, 0.17, side * 0.364, 0.617, 0.842),
    );
    black.push(round(0.156, 0.037, side * 0.364, 0.617, 0.925));
    lights.push(round(0.121, 0.034, side * 0.364, 0.617, 0.944));
    markers.push(
      round(0.066, 0.034, side * 0.354, 0.484, 0.939),
      box(0.084, 0.062, 0.029, side * 0.357, 0.59, -0.911),
    );
    const hook = CreateTorus('tow', { diameter: 0.077, thickness: 0.021, tessellation: 8 }, scene);
    hook.rotation.x = Math.PI / 2;
    hook.position.set(side * 0.301, 0.383, 1.022);
    trim.push(hook);
    black.push(
      box(0.302, 0.071, 0.289, side * 0.199, 0.605, 0.094),
      box(0.296, 0.265, 0.055, side * 0.199, 0.754, -0.062),
    );
    body.push(box(0.066, 0.024, 0.092, side * 0.204, 0.84, 0.397));

    const pane = box(0.377, 0.302, 0.025, side * 0.207, 0.987, 0.284);
    pane.rotation.x = -0.247;
    assemble(`windscreen-${id}-${side}`, glass, [pane]);
    const wiper = box(0.224, 0.015, 0.019, side * 0.207, 0.888, 0.325);
    wiper.rotation.z = -side * 0.115;
    black.push(wiper);
  }
  for (const x of [-0.416, 0, 0.416]) {
    const frame = box(0.041, 0.354, 0.05, x, 0.987, 0.284);
    frame.rotation.x = -0.247;
    body.push(frame);
  }
  body.push(box(0.87, 0.042, 0.055, 0, 1.148, 0.243), box(0.87, 0.044, 0.069, 0, 0.838, 0.322));
  const steering = CreateTorus('steering', { diameter: 0.206, thickness: 0.023, tessellation: 12 }, scene);
  steering.rotation.x = 0.97;
  steering.position.set(-0.2, 0.799, 0.207);
  black.push(steering, round(0.049, 0.097, -0.2, 0.799, 0.24), box(0.194, 0.023, 0.023, -0.2, 0.799, 0.207));
  assemble(`hull-${id}`, olive, body);
  assemble(`chassis-${id}`, dark, black);
  assemble(`trim-${id}`, steel, trim);
  assemble(`lamps-${id}`, lamp, lights);
  assemble(`markers-${id}`, amber, markers);

  // Keep the gunner inside the rear tub throughout a full turn. The driver's seat is fixed.
  function crew(role: 'driver' | 'gunner', x: number, y: number, z: number, parent: TransformNode): void {
    const seated = role === 'driver';
    const uniform: Mesh[] = [];
    const gear: Mesh[] = [];
    const head = round(0.152, 0.157, x, y, z, 'y');
    const chin = round(0.122, 0.043, x, y - 0.07, z + 0.01, 'y');
    assemble(
      `${role}-face-${id}`,
      sand,
      [head, chin, box(0.032, 0.037, 0.035, x, y - 0.012, z + 0.074)],
      parent,
    );
    const helmet = CreateSphere('helmet', { diameter: 0.213, segments: 5, slice: 0.5 }, scene);
    helmet.position.set(x, y + 0.04, z);
    uniform.push(
      helmet,
      round(0.222, 0.028, x, y + 0.038, z, 'y'),
      round(0.128, 0.095, x, y - 0.105, z, 'y'),
    );
    const jacket = round(0.252, seated ? 0.243 : 0.334, x, y - (seated ? 0.237 : 0.28), z, 'y');
    jacket.scaling.z = 0.665;
    uniform.push(jacket);
    const handZ = z + (seated ? 0.178 : 0.154);
    const handY = y - (seated ? 0.211 : 0.122);
    for (const side of [-1, 1]) {
      const shoulder = x + side * 0.123;
      const arm = round(0.087, 0.163, shoulder, y - 0.215, z + 0.042, 'y');
      arm.rotation.x = -0.5;
      const sleeve = round(
        0.08,
        seated ? 0.127 : 0.159,
        x + side * 0.107,
        (y - 0.279 + handY) / 2,
        z + (seated ? 0.132 : 0.115),
        'y',
      );
      sleeve.rotation.x = seated ? 0.96 : 0.411;
      sleeve.rotation.z = side * 0.26;
      uniform.push(arm, sleeve);
      const strap = box(0.016, 0.112, 0.023, x + side * 0.073, y - 0.021, z + 0.007);
      strap.rotation.x = -0.44;
      gear.push(
        strap,
        box(0.026, 0.195, 0.02, x + side * 0.062, y - 0.227, z - 0.072),
        box(0.065, 0.067, 0.063, x + side * 0.087, handY, handZ),
        box(0.024, 0.198, 0.023, x + side * 0.065, y - 0.222, z + 0.07),
        box(0.024, 0.015, 0.013, x + side * 0.034, y + 0.003, z + 0.069),
      );
      if (seated) {
        uniform.push(round(0.102, 0.21, x + side * 0.06, y - 0.36, z + 0.085));
      } else {
        uniform.push(round(0.095, 0.436, x + side * 0.065, y - 0.634, z, 'y'));
        gear.push(box(0.065, 0.072, 0.089, x + side * 0.115, y - 0.384, z));
      }
    }
    if (!seated) gear.push(box(0.229, 0.045, 0.174, x, y - 0.386, z));
    assemble(`${role}-${id}`, olive, uniform, parent);
    assemble(`${role}-gear-${id}`, dark, gear, parent);
  }
  crew('driver', -0.2, 1.043, 0.025, root);
  crew('gunner', 0, 0.414, -0.182, swivel);

  // The barrel and both gameplay anchors share the original aim axis.
  const bore = 0.31;
  const reach = 0.96;
  assemble(
    `pintle-${id}`,
    steel,
    [
      round(0.104, 0.714, 0, -0.084, 0, 'y'),
      round(0.173, 0.052, 0, -0.418, 0, 'y'),
      round(0.159, 0.053, 0, 0.223, 0, 'y'),
    ],
    swivel,
  );
  assemble(
    `turret-${id}`,
    dark,
    [
      box(0.165, 0.137, 0.316, 0, bore, 0.099),
      box(0.073, 0.041, 0.063, 0, 0.393, 0.146),
      round(0.106, 0.222, 0, bore, 0.356),
      round(0.074, 0.075, 0, bore, reach - 0.038),
    ],
    swivel,
  );
  assemble(
    `ammunition-${id}`,
    olive,
    [box(0.119, 0.129, 0.174, -0.134, 0.294, 0.084), box(0.133, 0.028, 0.182, -0.134, 0.357, 0.084)],
    swivel,
  );
  const start = 0.246;
  assemble(`barrel-${id}`, steel, [round(0.052, reach - start, 0, bore, (reach + start) / 2)], swivel);
  const weaponAnchor = new TransformNode(`scout-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = swivel;
  weaponAnchor.position.set(0, bore, reach);
  return {
    root,
    swivel,
    weaponAnchor,
    armoredParts,
    opaqueShadowMeshes,
    weaponHeight: swivel.position.y + bore,
    windupPosition: new Vector3(0, bore, 0.38),
  };
}
