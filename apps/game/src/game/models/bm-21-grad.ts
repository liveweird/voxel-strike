import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails, panelLoft as loft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addOffroadWheels, offroadTire } from './offroad-wheels.js';
import { trackedAssembly, type Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;
const axles = [-1.084, -0.472, 0.945] as const;
const pedestalZ = (axles[0] + axles[1]) / 2;

export function buildGrad(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addOffroadWheels(context, assemble, axles);
  addTruck(context, assemble);
  addCab(context, assemble);
  context.swivel.position.set(0, 0.86, -0.48);
  return [addRack(context, assemble)];
}

function addTruck({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const { olive, dark, steel = dark, amber = materials.sand, lamp = materials.sand } = materials;
  const frame = [
    box(0.762, 0.198, 2.822, 0, 0.39, -0.011),
    box(1.192, 0.091, 1.355, 0, 0.636, -0.776),
    box(1.267, 0.157, 0.133, 0, 0.33, 1.429),
    box(1.197, 0.122, 0.102, 0, 0.443, -1.406),
    round(0.848, 0.091, 0, 0.716, pedestalZ, 'y'),
    round(0.747, 0.062, 0, 0.782, pedestalZ, 'y'),
    box(0.912, 0.097, 0.5, 0, 0.511, 0.103),
  ];
  const rings: Mesh[] = [],
    recesses: Mesh[] = [],
    lamps: Mesh[] = [],
    markers: Mesh[] = [];
  for (const side of sides) {
    const x = side * 0.519;
    frame.push(box(0.088, 0.143, 1.316, side * 0.313, 0.541, pedestalZ));
    const rear = loft(
      'rear-arch',
      scene,
      [
        [-1.444, 0.146, 0.394, 0.515],
        [-1.274, 0.146, 0.57, 0.665],
        [-0.292, 0.146, 0.57, 0.665],
        [-0.119, 0.146, 0.39, 0.514],
      ],
      0.12,
    );
    const front = loft(
      'front-arch',
      scene,
      [
        [0.568, 0.148, 0.41, 0.512],
        [0.701, 0.155, 0.551, 0.683],
        [0.807, 0.158, 0.601, 0.726],
        [1.097, 0.158, 0.601, 0.726],
        [1.235, 0.158, 0.506, 0.687],
        [1.366, 0.148, 0.391, 0.592],
      ],
      0.17,
    );
    front.position.x = rear.position.x = x;
    frame.push(front, rear, box(0.258, 0.175, 0.136, x, 0.473, 1.333));
    frame.push(
      box(0.216, 0.072, 0.529, x, 0.293, 0.315),
      box(0.259, 0.224, 0.314, side * 0.487, 0.427, 0.033),
    );
    for (let i = 0; i < 5; i++) frame.push(box(0.134, 0.014, 0.029, x, 0.333, 0.227 + i * 0.068));
    for (const z of [-0.05, 0.117]) frame.push(box(0.025, 0.175, 0.032, side * 0.619, 0.415, z));
    const tow = CreateTorus('tow', { diameter: 0.124, thickness: 0.031, tessellation: 12 }, scene);
    tow.position.set(side * 0.243, 0.291, 1.528);
    tow.rotation.x = Math.PI / 2;
    rings.push(tow);
    frame.push(box(0.151, 0.048, 0.082, side * 0.243, 0.352, 1.507));
    recesses.push(round(0.164, 0.089, x, 0.544, 1.372), box(0.201, 0.082, 0.043, x, 0.442, -1.461));
    lamps.push(round(0.126, 0.034, x, 0.544, 1.426));
    markers.push(round(0.066, 0.049, x, 0.427, 1.414), box(0.142, 0.052, 0.022, x, 0.442, -1.483));
    frame.push(box(0.122, 0.043, 0.116, side * 0.489, 0.699, -1.287));
  }
  // Stow a single upright spare between the cab and the pedestal, beside the locker.
  const spareX = 0.232,
    spareY = 0.837,
    spareZ = 0.049;
  const spare = Mesh.MergeMeshes(offroadTire(scene, 0, 0, 0), true)!;
  spare.rotation.y = Math.PI / 2;
  spare.position.set(spareX, spareY, spareZ);
  frame.push(
    box(0.113, 0.323, 0.091, spareX, 0.708, 0.181),
    round(0.308, 0.054, spareX, spareY, -0.053),
    round(0.138, 0.041, spareX, spareY, -0.092),
    box(0.413, 0.263, 0.286, -0.25, 0.684, 0.042),
    box(0.441, 0.044, 0.302, -0.25, 0.826, 0.042),
    box(0.171, 0.092, 0.061, -0.25, 0.792, -0.122),
  );
  assemble('chassis', olive, frame);
  assemble('spare-tire', dark, [spare]);
  assemble('tow-eyes', steel, rings);
  assemble('lamp-housings', dark, recesses);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
}

function addCab({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const { olive, dark, glass = dark } = materials;
  const body = [
    loft(
      'cab',
      scene,
      [
        [0.204, 0.444, 0.467, 1.101],
        [0.248, 0.491, 0.457, 1.168],
        [0.601, 0.491, 0.422, 1.168],
        [0.665, 0.486, 0.422, 1.131],
        [0.766, 0.463, 0.412, 0.836],
        [0.803, 0.411, 0.421, 0.763],
      ],
      0.126,
    ),
    loft(
      'bonnet',
      scene,
      [
        [0.728, 0.357, 0.351, 0.869],
        [0.826, 0.355, 0.367, 0.873],
        [1.311, 0.344, 0.372, 0.853],
        [1.39, 0.329, 0.372, 0.826],
        [1.424, 0.305, 0.37, 0.786],
      ],
      0.238,
    ),
    box(0.068, 0.023, 0.57, 0, 0.869, 1.058),
  ];
  const panes: Mesh[] = [],
    trim = [box(0.568, 0.387, 0.043, 0, 0.598, 1.422)];
  for (let i = -4; i <= 4; i++) body.push(box(0.028, 0.39, 0.052, i * 0.061, 0.599, 1.439));
  for (const y of [0.405, 0.793]) body.push(box(0.597, 0.046, 0.057, 0, y, 1.434));
  for (const side of sides) {
    // Paired louver banks give the bonnet a readable top surface behind the grille.
    const ventX = side * 0.207;
    trim.push(box(0.137, 0.021, 0.216, ventX, 0.873, 0.965));
    for (let i = 0; i < 3; i++) body.push(box(0.142, 0.025, 0.026, ventX, 0.887, 0.899 + i * 0.066));
    const frame = box(0.429, 0.027, 0.269, side * 0.225, 0.987, 0.724);
    const pane = box(0.393, 0.027, 0.237, side * 0.225, 0.993, 0.741);
    frame.rotation.x = pane.rotation.x = Math.atan2(0.295, 0.101);
    trim.push(frame, box(0.023, 0.232, 0.323, side * 0.507, 0.981, 0.451));
    panes.push(pane, box(0.019, 0.204, 0.297, side * 0.521, 0.981, 0.451));
    body.push(
      box(0.029, 0.535, 0.369, side * 0.492, 0.85, 0.447),
      box(0.037, 0.024, 0.095, side * 0.516, 0.792, 0.339),
      box(0.088, 0.036, 0.066, side * 0.311, 1.176, 0.531),
    );
    const quarter = loft(
      'quarter',
      scene,
      [
        [0.627, 0.012, 0.882, 1.08],
        [0.658, 0.012, 0.882, 1.08],
        [0.723, 0.012, 0.882, 0.898],
      ],
      0.095,
    );
    quarter.position.x = side * 0.484;
    panes.push(quarter);
    const x = side * 0.641;
    body.push(
      round(0.034, 0.183, side * 0.562, 0.786, 0.637, 'x'),
      round(0.032, 0.155, x, 0.853, 0.637, 'y'),
      box(0.102, 0.164, 0.057, x, 0.977, 0.637),
    );
    panes.push(box(0.082, 0.143, 0.021, x, 0.977, 0.61));
    for (const z of [0.91, 1.218]) body.push(box(0.048, 0.049, 0.067, side * 0.347, 0.751, z));
  }
  assemble('cab', olive, body);
  assemble('windscreen', glass, panes);
  assemble('grille-trim', dark, trim);
}

function addRack({ scene, swivel, prefix, materials }: BuildContext, assemble: Assembly): TransformNode {
  const { box, round } = airframeDetails(scene);
  const { olive, dark, steel = dark } = materials;
  const pitch = 0.15;
  const halfLength = 0.818;
  const spacing = 0.116;
  const center = new Vector3(0, 1.446, -0.619).subtract(swivel.position);
  const pivotZ = pedestalZ - swivel.position.z;
  const base = [round(0.806, 0.109, 0, -0.002, pivotZ, 'y'), box(0.722, 0.073, 0.503, 0, 0.065, pivotZ)];
  const pins: Mesh[] = [];
  for (const side of sides) {
    const x = side * 0.277;
    for (const end of sides) {
      const strut = box(0.102, 0.323, 0.105, x, 0.194, pivotZ + end * 0.203);
      strut.rotation.x = end * 0.501;
      base.push(strut, round(0.14, 0.13, x, 0.107, pivotZ + end * 0.155, 'x'));
      pins.push(round(0.079, 0.035, side * 0.347, 0.107, pivotZ + end * 0.155, 'x'));
    }
  }
  assemble('pedestal', olive, base, swivel);
  assemble('hinges', steel, pins, swivel);

  // Merge in rack space so all forty tubes, rims and bands share a single incline.
  function incline(pieces: Mesh[]): Mesh {
    const mesh = Mesh.MergeMeshes(pieces, true)!;
    mesh.position.copyFrom(center);
    mesh.rotation.x = -pitch;
    return mesh;
  }
  const rack = [box(0.77, 0.085, 1.032, 0, -0.264, -0.12), box(0.022, 0.468, 2 * halfLength, 0, 0, 0)];
  for (const z of [-0.672, -0.012, 0.649]) {
    for (const side of sides) {
      rack.push(box(1.233, 0.035, 0.072, 0, side * 0.242, z), box(0.035, 0.485, 0.072, side * 0.599, 0, z));
      for (const y of [-0.191, 0.191]) rack.push(round(0.038, 0.024, side * 0.619, y, z, 'x'));
    }
  }

  const tip = new TransformNode(prefix + '-rack-tip', scene);
  tip.parent = swivel;
  const face = halfLength - 0.01;
  // The short return at the mouth leaves a visible olive lip around each recessed dark disk.
  const profile = [
    new Vector3(0.045, -face + 0.006, 0),
    new Vector3(0.045, -halfLength, 0),
    new Vector3(0.056, -halfLength, 0),
    new Vector3(0.056, halfLength, 0),
    new Vector3(0.045, halfLength, 0),
    new Vector3(0.045, face - 0.006, 0),
  ];
  const backs: Mesh[] = [];
  for (let row = 0; row < 4; row++) {
    const ports: Mesh[] = [];
    const y = (row - 1.5) * spacing;
    for (let column = 0; column < 10; column++) {
      const x = (column - 4.5) * spacing + (column < 5 ? -0.009 : 0.009);
      const tube = CreateLathe('tube', { shape: profile, tessellation: 12 }, scene);
      tube.position.set(x, y, 0);
      tube.rotation.x = Math.PI / 2;
      rack.push(tube);
      ports.push(round(0.091, 0.014, x, y, face - 0.007));
      backs.push(round(0.091, 0.014, x, y, -face + 0.007));
      if (row === 3 && column === 4) {
        // The muzzle is at the tube lip, just beyond the recessed dark disk.
        tip.position
          .set(
            x,
            y * Math.cos(pitch) + halfLength * Math.sin(pitch),
            halfLength * Math.cos(pitch) - y * Math.sin(pitch),
          )
          .addInPlace(center);
      }
    }
    assemble('ports-' + (row + 1), dark, [incline(ports)], swivel);
  }
  assemble('rear-openings', dark, [incline(backs)], swivel);
  assemble('multi-tube-rack', olive, [incline(rack)], swivel);
  return tip;
}
