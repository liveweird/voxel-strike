import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails, panelLoft as loft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addOffroadWheels } from './offroad-wheels.js';
import { trackedAssembly, type Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;
const axles = [-1.23, -0.695, 0.38, 0.915] as const;
const rackZ = (axles[0] + axles[1]) / 2;

export function buildS300(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addOffroadWheels(context, assemble, axles, 0.875);
  addChassis(context, assemble);
  addCab(context, assemble);
  context.swivel.position.set(0, 0, rackZ);
  return addCanisters(context, assemble);
}

function addChassis({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { olive, dark, steel = dark, lamp = materials.sand, amber = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  const hull = [
    box(0.78, 0.24, 2.994, 0, 0.373, 0),
    box(1.102, 0.086, 2.98, 0, 0.543, -0.01),
    box(1.09, 0.145, 0.157, 0, 0.314, 1.495),
    box(1.092, 0.099, 0.077, 0, 0.424, -1.494),
    round(0.81, 0.06, 0, 0.613, rackZ, 'y'),
  ];
  const shelter = [
    loft(
      'shelter',
      scene,
      [
        [-0.113, 0.458, 0.568, 0.983],
        [-0.078, 0.489, 0.568, 1.016],
        [0.626, 0.489, 0.568, 1.016],
        [0.665, 0.46, 0.568, 0.983],
      ],
      0.12,
    ),
    box(0.68, 0.032, 0.276, 0, 1.025, 0.153),
    box(0.26, 0.044, 0.143, 0, 1.044, 0.163),
    box(0.77, 0.04, 0.085, 0, 1.026, 0.504),
  ];
  const trim: Mesh[] = [],
    vents: Mesh[] = [],
    recesses: Mesh[] = [],
    lamps: Mesh[] = [],
    markers: Mesh[] = [];
  for (const side of sides) {
    const x = side * 0.47;
    for (const start of [axles[0], axles[2]]) {
      const fender = loft(
        'fender',
        scene,
        [
          [start - 0.306, 0.119, 0.35, 0.456],
          [start - 0.169, 0.119, 0.502, 0.59],
          [start + 0.704, 0.119, 0.502, 0.59],
          [start + 0.841, 0.119, 0.35, 0.456],
        ],
        0.085,
      );
      fender.position.x = x;
      hull.push(fender);
    }
    for (const z of [-0.287, -0.034]) {
      hull.push(box(0.234, 0.236, 0.239, x, 0.39, z), box(0.252, 0.049, 0.243, x, 0.495, z));
      for (const dz of [-0.066, 0.066]) hull.push(box(0.027, 0.071, 0.031, side * 0.595, 0.469, z + dz));
    }
    hull.push(box(0.204, 0.069, 0.505, x, 0.239, -0.16));
    // Recessed ventilation grille and the two equipment access doors.
    vents.push(box(0.02, 0.255, 0.206, side * 0.49, 0.791, 0.054));
    for (let i = 0; i < 6; i++) shelter.push(box(0.039, 0.02, 0.222, side * 0.496, 0.678 + i * 0.045, 0.054));
    for (const z of [0.289, 0.505]) {
      shelter.push(
        box(0.029, 0.302, 0.201, side * 0.493, 0.791, z),
        box(0.026, 0.053, 0.02, side * 0.513, 0.788, z - 0.06),
      );
      for (const dy of [-0.097, 0.097])
        shelter.push(box(0.024, 0.052, 0.031, side * 0.514, 0.788 + dy, z + 0.088));
    }
    hull.push(box(0.14, 0.037, 0.092, side * 0.342, 0.598, -0.235));
    const light = side * 0.425;
    hull.push(box(0.179, 0.189, 0.089, light, 0.472, 1.512));
    recesses.push(round(0.122, 0.048, light, 0.49, 1.55));
    lamps.push(round(0.096, 0.022, light, 0.49, 1.577));
    markers.push(round(0.055, 0.042, light, 0.401, 1.567), box(0.122, 0.055, 0.029, light, 0.423, -1.534));
    const tow = CreateTorus('tow', { diameter: 0.108, thickness: 0.029, tessellation: 12 }, scene);
    tow.position.set(side * 0.223, 0.308, 1.607);
    tow.rotation.x = Math.PI / 2;
    trim.push(tow);
    hull.push(box(0.128, 0.046, 0.074, side * 0.223, 0.363, 1.581));
    hull.push(box(0.068, 0.054, 0.068, light, 0.606, -1.422));
  }
  assemble('chassis', olive, hull);
  assemble('shelter', olive, shelter);
  assemble('vents', dark, vents);
  assemble('tow-eyes', steel, trim);
  assemble('recesses', dark, recesses);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
}

function addCab({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { olive, dark, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  // Only the driver's side rises to a full cab. The other side is a vented engine cover.
  const cab = loft(
    'cab',
    scene,
    [
      [0.668, 0.248, 0.539, 0.939],
      [0.711, 0.267, 0.539, 0.974],
      [1.065, 0.267, 0.439, 0.974],
      [1.307, 0.267, 0.376, 0.646],
      [1.369, 0.255, 0.376, 0.589],
    ],
    0.1,
  );
  cab.position.x = 0.251;
  const hood = loft(
    'hood',
    scene,
    [
      [0.664, 0.252, 0.535, 0.806],
      [1.055, 0.252, 0.461, 0.806],
      [1.337, 0.252, 0.381, 0.606],
    ],
    0.111,
  );
  hood.position.x = -0.259;
  const panels = [
    cab,
    hood,
    box(1.047, 0.226, 0.319, 0, 0.482, 1.362),
    box(0.397, 0.029, 0.227, 0.25, 0.982, 0.863),
    box(0.265, 0.027, 0.178, -0.255, 0.814, 0.861),
    box(0.021, 0.332, 0.278, 0.518, 0.766, 0.869),
    box(0.031, 0.022, 0.084, 0.539, 0.671, 0.803),
    box(0.195, 0.038, 0.223, 0.467, 0.305, 1.313),
  ];
  const panes: Mesh[] = [],
    borders: Mesh[] = [];
  const rake = Math.atan2(0.328, 0.242);
  for (const x of [0.136, 0.367]) {
    const frame = box(0.218, 0.025, 0.349, x, 0.815, 1.193);
    const pane = box(0.193, 0.023, 0.324, x, 0.824, 1.206);
    frame.rotation.x = pane.rotation.x = rake;
    borders.push(frame);
    panes.push(pane);
  }
  borders.push(box(0.024, 0.218, 0.267, 0.529, 0.823, 0.871));
  panes.push(box(0.021, 0.194, 0.244, 0.54, 0.823, 0.871));
  const quarter = loft(
    'quarter',
    scene,
    [
      [1.024, 0.012, 0.724, 0.92],
      [1.068, 0.012, 0.724, 0.92],
      [1.198, 0.012, 0.724, 0.741],
    ],
    0.06,
  );
  quarter.position.x = 0.518;
  panes.push(quarter);
  panels.push(
    round(0.032, 0.159, 0.59, 0.682, 1.103, 'x'),
    round(0.031, 0.125, 0.659, 0.734, 1.103, 'y'),
    box(0.084, 0.142, 0.047, 0.659, 0.841, 1.103),
  );
  panes.push(box(0.068, 0.122, 0.023, 0.659, 0.841, 1.081));
  const tilt = Math.atan2(0.2, 0.282);
  const vent = box(0.371, 0.023, 0.263, -0.255, 0.71, 1.2);
  vent.rotation.x = tilt;
  borders.push(vent);
  for (let i = -2; i <= 2; i++) {
    const d = i * 0.053;
    const rib = box(0.389, 0.03, 0.023, -0.255, 0.725 - d * Math.sin(tilt), 1.209 + d * Math.cos(tilt));
    rib.rotation.x = tilt;
    panels.push(rib);
  }
  for (const x of [-0.392, 0.392]) {
    panels.push(round(0.03, 0.117, x, 0.652, 1.421, 'x'));
    for (const dx of [-0.05, 0.05]) panels.push(round(0.028, 0.072, x + dx, 0.622, 1.421, 'y'));
  }
  assemble('offset-cab', olive, panels);
  assemble('glazing', glass, panes);
  assemble('window-trim', dark, borders);
}

function addCanisters(
  { scene, swivel, prefix, part, materials }: BuildContext,
  assemble: Assembly,
): TransformNode[] {
  const { box, round } = airframeDetails(scene);
  const { olive, sand, steel = materials.dark } = materials;
  const bed = [
    round(0.74, 0.056, 0, 0.671, 0, 'y'),
    box(0.938, 0.064, 0.925, 0, 0.71, 0),
    box(0.941, 0.044, 0.933, 0, 0.821, 0),
  ];
  const pins: Mesh[] = [];
  for (const side of sides) {
    for (const z of [-0.39, 0, 0.39]) bed.push(box(0.11, 0.096, 0.089, side * 0.398, 0.767, z));
    bed.push(box(0.052, 0.092, 0.902, side * 0.045, 0.766, 0));
    for (const end of sides) {
      const x = side * 0.459,
        z = end * 0.32;
      const brace = loft(
        'brace',
        scene,
        [
          [z - 0.109, 0.045, 0.695, 0.74],
          [z - 0.036, 0.045, 0.673, 0.947],
          [z + 0.036, 0.045, 0.673, 0.947],
          [z + 0.109, 0.045, 0.695, 0.74],
        ],
        0.09,
      );
      brace.position.x = x;
      bed.push(brace, round(0.137, 0.095, x, 0.734, z, 'x'));
      pins.push(round(0.078, 0.024, side * 0.511, 0.734, z, 'x'));
    }
  }
  assemble('launcher-bed', olive, bed, swivel);
  assemble('hinges', steel, pins, swivel);
  const anchors: TransformNode[] = [];
  const seams: Mesh[] = [];
  const top = 2.565;
  const base = 0.837;
  const lidHeight = 0.061;
  for (const ix of sides)
    for (const iz of sides) {
      const x = ix * 0.213,
        z = iz * 0.213;
      const suffix = `${ix}-${iz}`;
      function cylinder(diameter: number, height: number, y: number): Mesh {
        const mesh = CreateCylinder('canister', { diameter, height, tessellation: 24 }, scene);
        mesh.position.set(x, y, z);
        return mesh;
      }
      const length = top - base - lidHeight;
      const tube = [cylinder(0.365, length, base + length / 2), cylinder(0.401, 0.085, base + 0.043)];
      for (const y of [0.984, 1.353, 1.722, 2.091, 2.47]) {
        tube.push(cylinder(0.389, 0.038, y));
        seams.push(cylinder(0.374, 0.011, y - 0.023));
        for (let i = 0; i < 8; i++) {
          const angle = (i * Math.PI) / 4;
          const stud = box(0.017, 0.018, 0.017, x + 0.194 * Math.cos(angle), y, z + 0.194 * Math.sin(angle));
          stud.rotation.y = -angle;
          tube.push(stud);
        }
      }
      assemble('launch-canister-' + suffix, olive, tube, swivel);
      // Leave the cap center at the original visual launch height.
      const cap = cylinder(0.4, lidHeight, top - lidHeight / 2);
      for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI) / 6;
        seams.push(box(0.014, 0.008, 0.014, x + 0.171 * Math.cos(angle), top, z + 0.171 * Math.sin(angle)));
      }
      cap.name = prefix + '-canister-cap-' + suffix;
      part(cap, sand, swivel);
      const tip = new TransformNode(prefix + '-canister-tip-' + suffix, scene);
      tip.parent = swivel;
      tip.position.set(x, top, z);
      anchors.push(tip);
    }
  assemble('band-trim', steel, seams, swivel);
  return anchors;
}
