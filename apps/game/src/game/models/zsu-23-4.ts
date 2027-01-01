import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addTankRunningGear } from './tank-parts.js';
import { addForwardBarrel, type Assembly, trackedAssembly } from './tracked-parts.js';

export function buildShilka(context: BuildContext): readonly TransformNode[] {
  const { scene, materials } = context;
  const { olive, dark, glass = dark, lamp = materials.sand, amber = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  const assemble = trackedAssembly(context);
  const hull = [
    loft(
      'hull',
      scene,
      [
        [-1.34, 0.529, 0.274, 0.702, 0.661],
        [-1.214, 0.553, 0.199, 0.763, 0.694],
        [-0.707, 0.561, 0.183, 0.786, 0.704],
        [0.608, 0.561, 0.183, 0.786, 0.704],
        [1.046, 0.547, 0.183, 0.629, 0.564],
        [1.356, 0.516, 0.374, 0.518, 0.475],
      ],
      0.123,
    ),
  ];
  const panels: Mesh[] = [];
  const hardware: Mesh[] = [];
  const lamps: Mesh[] = [];
  const markers: Mesh[] = [];
  const slope = Math.atan(0.268 / 0.748);
  const hatch = box(0.353, 0.042, 0.221, 0, 0.733, 0.813);
  hatch.rotation.x = slope;
  panels.push(hatch, box(0.239, 0.089, 0.111, 0, 0.789, 0.812));
  assemble('driver-optic', glass, [box(0.169, 0.048, 0.019, 0, 0.794, 0.869)]);
  // The Shilka has clear wheel arches and a low continuous ledge over the tracks.
  for (const side of [-1, 1]) {
    const x = side * 0.661;
    const fender = loft(
      'fender',
      scene,
      [
        [-1.392, 0.166, 0.49, 0.573],
        [-1.217, 0.172, 0.536, 0.659],
        [1.036, 0.172, 0.536, 0.659],
        [1.213, 0.17, 0.517, 0.63],
        [1.326, 0.17, 0.475, 0.561],
        [1.399, 0.165, 0.424, 0.476],
      ],
      0.142,
    );
    fender.position.x = x;
    hull.push(fender);
    panels.push(box(0.083, 0.138, 2.067, side * 0.8, 0.58, -0.035));
    for (let i = 0; i < 6; i++) {
      const z = -0.937 + i * 0.36;
      panels.push(
        box(0.035, 0.081, 0.043, side * 0.85, 0.603, z),
        box(0.047, 0.031, 0.064, side * 0.852, 0.638, z),
      );
    }
    for (const z of [-1.016, -0.577, 0.537]) {
      panels.push(box(0.267, 0.091, 0.389, x, 0.683, z), box(0.279, 0.021, 0.398, x, 0.736, z));
      for (const dz of [-0.135, 0.135]) panels.push(box(0.297, 0.054, 0.03, x, 0.732, z + dz));
    }
    // Guard rails straddle each round lamp. Tow eyes sit on the lower nose.
    const light = side * 0.555;
    panels.push(box(0.183, 0.049, 0.18, light, 0.663, 1.116), box(0.084, 0.053, 0.093, light, 0.698, 1.091));
    for (const z of [1.035, 1.14])
      panels.push(box(0.026, 0.061, 0.025, side * 0.306, 0.806 - (z - 0.608) * Math.tan(slope), z));
    const grip = box(0.027, 0.022, 0.139, side * 0.306, 0.658, 1.088);
    grip.rotation.x = slope;
    panels.push(grip);
    for (const z of [1.058, 1.155]) {
      panels.push(box(0.187, 0.024, 0.027, light, 0.84, z));
      for (const dx of [-0.082, 0.082]) panels.push(box(0.023, 0.16, 0.027, light + dx, 0.755, z));
    }
    hardware.push(round(0.134, 0.146, light, 0.765, 1.09));
    lamps.push(round(0.102, 0.023, light, 0.765, 1.166));
    markers.push(round(0.05, 0.057, light, 0.679, 1.195), box(0.082, 0.043, 0.039, x, 0.54, -1.385));
    const tow = CreateTorus('tow', { diameter: 0.098, thickness: 0.025, tessellation: 8 }, scene);
    tow.position.set(side * 0.331, 0.404, 1.369);
    tow.rotation.x = Math.PI / 2;
    hardware.push(tow);
    panels.push(box(0.129, 0.05, 0.083, side * 0.331, 0.454, 1.349));
    // Flush rear cooling vents and service covers.
    hardware.push(box(0.389, 0.041, 0.354, side * 0.222, 0.754, -1.048));
    for (let i = 0; i < 6; i++) panels.push(box(0.408, 0.032, 0.027, side * 0.222, 0.78, -1.191 + i * 0.058));
    panels.push(box(0.377, 0.262, 0.064, side * 0.216, 0.512, -1.343));
    for (const dy of [-0.09, 0.09]) panels.push(box(0.092, 0.034, 0.043, side * 0.354, 0.512 + dy, -1.379));
    hardware.push(box(0.029, 0.081, 0.029, side * 0.089, 0.534, -1.383));
  }
  assemble('hull', olive, hull);
  assemble('deck', olive, panels);
  assemble('hardware', dark, hardware);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
  addTankRunningGear(context, assemble, 'dished');
  return addTurret(context, assemble);
}

function addTurret(context: BuildContext, assemble: Assembly): readonly TransformNode[] {
  const { scene, swivel, materials } = context;
  const { olive, dark, steel = dark, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  swivel.position.set(0, 0.8, -0.04);
  const cabin = loft(
    'cabin',
    scene,
    [
      [-0.681, 0.442, 0.106, 0.423, 0.361],
      [-0.488, 0.58, 0.063, 0.492, 0.416],
      [0.212, 0.58, 0.063, 0.492, 0.416],
      [0.324, 0.526, 0.063, 0.478, 0.406],
      [0.394, 0.495, 0.079, 0.173, 0.147],
    ],
    0.153,
  );
  const shell = [cabin];
  const panels = [round(1.088, 0.116, 0, 0.022, -0.081, 'y')];
  const recesses = [box(0.511, 0.305, 0.092, 0, 0.265, 0.368)];
  const fittings: Mesh[] = [];
  const optics: Mesh[] = [];
  const anchors: TransformNode[] = [];
  panels.push(box(0.028, 0.278, 0.033, 0, 0.263, 0.416), box(0.164, 0.049, 0.118, 0, 0.504, 0.162));
  for (const side of [-1, 1]) {
    const cheek = loft(
      'cheek',
      scene,
      [
        [0.247, 0.142, 0.073, 0.486, 0.438],
        [0.362, 0.142, 0.072, 0.479, 0.426],
        [0.52, 0.128, 0.097, 0.192, 0.172],
      ],
      0.162,
    );
    cheek.position.x = side * 0.397;
    shell.push(cheek);
    for (const dx of [-0.081, 0.081])
      for (const y of [0.177, 0.388])
        panels.push(round(0.031, 0.04, side * 0.397 + dx, y, 0.629 - y * 0.545));
    const x = side * 0.16;
    for (const y of [0.2, 0.34]) {
      anchors.push(addForwardBarrel(context, `autocannon-${x}-${y}`, x, y, 0.75, 1.02, 0.055));
      panels.push(round(0.105, 0.205, x, y, 0.493), round(0.115, 0.033, x, y, 0.584));
      fittings.push(
        round(0.079, 0.086, x, y, 0.641),
        round(0.069, 0.048, x, y, 1.229),
        round(0.065, 0.023, x, y, 1.085),
      );
    }
    const edge = side * 0.583;
    panels.push(
      box(0.045, 0.274, 0.221, edge, 0.251, 0.066),
      box(0.054, 0.034, 0.058, side * 0.612, 0.255, 0.142),
    );
    for (const y of [0.161, 0.342]) panels.push(box(0.042, 0.043, 0.063, side * 0.61, y, -0.041));
    recesses.push(box(0.045, 0.209, 0.312, edge, 0.26, -0.304));
    for (let i = 0; i < 5; i++)
      panels.push(box(0.042, 0.022, 0.325, side * 0.605, 0.168 + i * 0.046, -0.304));
    const bin = side * 0.344;
    panels.push(box(0.31, 0.211, 0.207, bin, 0.261, -0.682), box(0.329, 0.036, 0.228, bin, 0.381, -0.682));
    for (const dx of [-0.099, 0.099]) panels.push(box(0.037, 0.089, 0.039, bin + dx, 0.331, -0.788));
    const hood = side * 0.334;
    panels.push(box(0.179, 0.081, 0.117, hood, 0.526, 0.223));
    optics.push(box(0.125, 0.042, 0.021, hood, 0.529, 0.282));
    for (const z of [0.028, 0.196]) {
      for (const dz of [-0.042, 0.042]) panels.push(box(0.021, 0.055, 0.024, side * 0.471, 0.503, z + dz));
      panels.push(box(0.022, 0.019, 0.106, side * 0.471, 0.533, z));
    }
  }
  // The hatch and radar share the roof, with the dish offset to clear the hatch.
  panels.push(
    round(0.346, 0.061, -0.223, 0.512, -0.141, 'y'),
    round(0.302, 0.046, -0.223, 0.56, -0.141, 'y'),
  );
  recesses.push(round(0.32, 0.022, -0.223, 0.546, -0.141, 'y'));
  for (const dx of [-0.057, 0.057]) panels.push(box(0.027, 0.06, 0.03, -0.223 + dx, 0.609, -0.141));
  panels.push(box(0.139, 0.021, 0.032, -0.223, 0.636, -0.141));
  addRadar(context, assemble, panels, fittings);
  assemble('box-turret', olive, shell, swivel);
  assemble('turret-trim', olive, panels, swivel);
  assemble('cradle-and-vents', dark, recesses, swivel);
  assemble('fittings', steel, fittings, swivel);
  assemble('optics', glass, optics, swivel);
  return [anchors[0]!, anchors[2]!, anchors[1]!, anchors[3]!];
}

// Revolve a solid cross-section so the dish reads as a bowl from both the front and back.
function addRadar(
  { scene, swivel, materials }: BuildContext,
  assemble: Assembly,
  panels: Mesh[],
  fittings: Mesh[],
): void {
  const { box, round } = airframeDetails(scene);
  const x = 0.179,
    y = 0.948,
    z = -0.353;
  const tilt = Math.PI / 2 - 0.49;
  const dish = CreateLathe(
    'dish',
    {
      shape: [
        new Vector3(0, -0.076, 0),
        new Vector3(0.112, -0.071, 0),
        new Vector3(0.244, -0.022, 0),
        new Vector3(0.318, 0.044, 0),
        new Vector3(0.318, 0.089, 0),
        new Vector3(0.294, 0.089, 0),
        new Vector3(0.224, 0.035, 0),
        new Vector3(0.111, -0.009, 0),
        new Vector3(0, -0.015, 0),
      ],
      tessellation: 28,
    },
    scene,
  );
  dish.rotation.x = tilt;
  dish.position.set(x, y, z);
  assemble('folding-radar-dish', materials.olive, [dish], swivel);
  panels.push(
    round(0.323, 0.056, x, 0.509, z, 'y'),
    round(0.242, 0.092, x, 0.566, z, 'y'),
    box(0.339, 0.071, 0.129, x, 0.631, z),
    round(0.099, 0.347, x, 0.727, z, 'x'),
    box(0.137, 0.132, 0.104, x, 0.785, z - 0.035),
  );
  for (const side of [-1, 1]) {
    panels.push(box(0.052, 0.15, 0.099, x + side * 0.144, 0.686, z));
    fittings.push(round(0.064, 0.029, x + side * 0.176, 0.727, z, 'x'));
  }
  // Feed and supports are authored along the same local axis as the dish profile.
  const sin = Math.sin(tilt),
    cos = Math.cos(tilt);
  const feed = round(0.073, 0.193, x, y + 0.071 * cos, z + 0.071 * sin, 'y');
  const cap = round(0.112, 0.074, x, y + 0.187 * cos, z + 0.187 * sin, 'y');
  feed.rotation.x = cap.rotation.x = tilt;
  panels.push(feed);
  fittings.push(cap);
  for (const side of [-1, 1]) {
    const strut = box(
      0.026,
      Math.hypot(0.193, 0.149),
      0.026,
      x + side * 0.115,
      y + 0.089 * cos,
      z + 0.089 * sin,
    );
    strut.rotation.set(tilt, 0, side * 0.913);
    panels.push(strut);
  }
}
