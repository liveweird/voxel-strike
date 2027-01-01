import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addTankRunningGear } from './tank-parts.js';
import { addForwardBarrel, type Assembly, trackedAssembly } from './tracked-parts.js';

export function buildTunguska(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addTankRunningGear(context, assemble, 'dished');
  addHull(context, assemble);
  return addTurret(context, assemble);
}

function addHull({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { olive, dark, glass = dark, lamp = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  const hull = [
    loft(
      'hull',
      scene,
      [
        [-1.349, 0.51, 0.303, 0.669],
        [-1.21, 0.562, 0.173, 0.774, 0.702],
        [0.671, 0.562, 0.173, 0.774, 0.702],
        [1.124, 0.537, 0.235, 0.59, 0.521],
        [1.372, 0.504, 0.369, 0.489],
      ],
      0.135,
    ),
  ];
  const panels: Mesh[] = [];
  const fittings: Mesh[] = [];
  const lamps: Mesh[] = [];
  const slope = Math.atan(0.184 / 0.453);
  const hatch = box(0.468, 0.035, 0.28, 0, 0.718, 0.854);
  hatch.rotation.x = slope;
  panels.push(hatch, box(0.247, 0.105, 0.122, 0, 0.764, 0.862));
  assemble('driver-optic', glass, [box(0.185, 0.062, 0.025, 0, 0.775, 0.924)]);
  for (const side of [-1, 1]) {
    const x = side * 0.664;
    const fender = loft(
      'fender',
      scene,
      [
        [-1.386, 0.166, 0.437, 0.511],
        [-1.232, 0.177, 0.528, 0.681],
        [1.017, 0.177, 0.528, 0.681],
        [1.214, 0.177, 0.515, 0.623],
        [1.393, 0.17, 0.437, 0.507],
      ],
      0.16,
    );
    fender.position.x = x;
    hull.push(fender);
    // Stowage lockers sit on the fenders, below the rotating launcher trays.
    for (let i = 0; i < 5; i++) {
      const z = -0.973 + i * 0.433;
      panels.push(box(0.309, 0.159, 0.417, x, 0.616, z), box(0.321, 0.053, 0.41, x, 0.72, z));
      for (const dz of [-0.126, 0.126])
        panels.push(
          box(0.041, 0.077, 0.034, side * 0.834, 0.674, z + dz),
          box(0.05, 0.024, 0.048, side * 0.841, 0.702, z + dz),
        );
    }
    const light = side * 0.621;
    panels.push(box(0.196, 0.061, 0.159, light, 0.661, 1.121));
    for (const z of [1.057, 1.164]) {
      panels.push(box(0.199, 0.023, 0.027, light, 0.834, z));
      for (const dx of [-0.087, 0.087]) panels.push(box(0.025, 0.16, 0.027, light + dx, 0.755, z));
    }
    fittings.push(round(0.134, 0.136, light, 0.754, 1.11));
    lamps.push(round(0.099, 0.024, light, 0.754, 1.18));
    const tow = CreateTorus('tow', { diameter: 0.104, thickness: 0.026, tessellation: 8 }, scene);
    tow.position.set(side * 0.338, 0.405, 1.385);
    tow.rotation.x = Math.PI / 2;
    fittings.push(tow);
    panels.push(box(0.118, 0.054, 0.072, side * 0.338, 0.455, 1.38));
    const handle = box(0.033, 0.032, 0.163, side * 0.332, 0.621, 1.164);
    handle.rotation.x = slope;
    panels.push(handle);
    for (const dz of [-0.059, 0.059]) {
      panels.push(box(0.033, 0.071, 0.034, side * 0.332, 0.586 - dz * Math.tan(slope), 1.164 + dz));
    }
    const flap = box(0.287, 0.176, 0.035, x, 0.382, 1.377);
    flap.rotation.x = 0.21;
    fittings.push(flap);
    // Engine grilles and paired rear service doors.
    const vent = side * 0.237;
    fittings.push(box(0.418, 0.031, 0.358, vent, 0.773, -1.024));
    for (let j = 0; j < 6; j++) panels.push(box(0.43, 0.025, 0.026, vent, 0.794, -1.172 + j * 0.059));
    panels.push(box(0.422, 0.273, 0.045, vent, 0.492, -1.35));
    for (const dy of [-0.092, 0.092]) panels.push(box(0.098, 0.034, 0.047, side * 0.394, 0.492 + dy, -1.377));
    fittings.push(box(0.032, 0.086, 0.041, side * 0.087, 0.516, -1.38));
  }
  assemble('hull', olive, hull);
  assemble('deck', olive, panels);
  assemble('hardware', dark, fittings);
  assemble('headlights', lamp, lamps);
}

function addTurret(context: BuildContext, assemble: Assembly): readonly TransformNode[] {
  const { scene, swivel, materials } = context;
  const { olive, dark, steel = dark, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  swivel.position.set(0, 0.82, -0.04);
  const cabin = loft(
    'turret',
    scene,
    [
      [-0.82, 0.423, 0.127, 0.398, 0.328],
      [-0.627, 0.571, 0.056, 0.485, 0.413],
      [0.263, 0.571, 0.056, 0.485, 0.413],
      [0.408, 0.519, 0.056, 0.448, 0.354],
      [0.53, 0.317, 0.082, 0.388, 0.312],
    ],
    0.17,
  );
  const panels = [round(1.054, 0.129, 0, 0.01, -0.032, 'y')];
  const fittings: Mesh[] = [];
  const optics: Mesh[] = [];
  const anchors: TransformNode[] = [];
  // The tracking radome projects from the nose between the two gun cradles.
  const dome = CreateLathe(
    'radome',
    {
      shape: [
        new Vector3(0, -0.061, 0),
        new Vector3(0.248, -0.061, 0),
        new Vector3(0.248, 0.025, 0),
        new Vector3(0.218, 0.025, 0),
        new Vector3(0.204, 0.071, 0),
        new Vector3(0.167, 0.119, 0),
        new Vector3(0.103, 0.158, 0),
        new Vector3(0, 0.177, 0),
      ],
      tessellation: 24,
    },
    scene,
  );
  dome.rotation.x = Math.PI / 2;
  dome.position.set(0, 0.276, 0.538);
  panels.push(dome, round(0.329, 0.049, 0, 0.498, 0.041, 'y'), round(0.284, 0.036, 0, 0.539, 0.041, 'y'));
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5;
    panels.push(round(0.024, 0.022, 0.23 * Math.cos(a), 0.276 + 0.23 * Math.sin(a), 0.568));
  }
  for (const side of [-1, 1]) {
    const x = side * 0.43;
    panels.push(box(0.211, 0.32, 0.231, x, 0.219, 0.414));
    fittings.push(box(0.154, 0.253, 0.034, x, 0.201, 0.537));
    for (const y of [0.13, 0.27]) {
      anchors.push(addForwardBarrel(context, `autocannon-${side}-${y}`, x, y, 0.7, 1.18, 0.05));
      panels.push(round(0.119, 0.116, x, y, 0.575));
      for (const z of [0.646, 0.681, 0.716, 0.751]) fittings.push(round(0.079, 0.026, x, y, z));
      fittings.push(round(0.066, 0.053, x, y, 1.257));
    }
    const hood = side * 0.296;
    panels.push(box(0.175, 0.09, 0.13, hood, 0.505, 0.289));
    optics.push(box(0.127, 0.049, 0.021, hood, 0.51, 0.357));
    panels.push(box(0.237, 0.066, 0.213, side * 0.321, 0.498, -0.128));
    fittings.push(box(0.249, 0.022, 0.225, side * 0.321, 0.479, -0.128));
    for (const dx of [-0.057, 0.057]) panels.push(box(0.024, 0.059, 0.03, side * 0.321 + dx, 0.544, -0.128));
    panels.push(box(0.132, 0.024, 0.033, side * 0.321, 0.575, -0.128));
    fittings.push(box(0.298, 0.185, 0.049, side * 0.223, 0.255, -0.823));
    for (let i = 0; i < 4; i++) panels.push(box(0.32, 0.021, 0.036, side * 0.223, 0.188 + i * 0.045, -0.852));
    // Four canisters per side share a tray. The bands and end caps follow each tube axis.
    const pod = [box(0.447, 0.058, 1.016, side * 0.726, 0.095, -0.012)];
    for (const z of [-0.225, 0.21]) {
      pod.push(box(0.126, 0.281, 0.084, side * 0.595, 0.229, z));
      fittings.push(box(0.349, 0.181, 0.042, side * 0.815, 0.292, z));
    }
    for (const column of [0.727, 0.903]) {
      for (const y of [0.204, 0.38]) {
        const tube = side * column;
        pod.push(round(0.166, 1.14, tube, y, -0.01));
        for (const z of [-0.519, 0.501]) pod.push(round(0.185, 0.037, tube, y, z));
        for (const z of [-0.225, 0.21]) fittings.push(round(0.189, 0.061, tube, y, z));
        for (const z of [-0.582, 0.562]) fittings.push(round(0.145, 0.022, tube, y, z));
      }
    }
    assemble(`missile-pod-${side}`, olive, pod, swivel);
  }
  addSearchRadar(context, assemble, panels, fittings);
  assemble('central-turret', olive, [cabin], swivel);
  assemble('turret-trim', olive, panels, swivel);
  assemble('fittings', steel, fittings, swivel);
  assemble('optics', glass, optics, swivel);
  return [anchors[0]!, anchors[2]!, anchors[1]!, anchors[3]!];
}

function addSearchRadar(
  { scene, swivel, materials }: BuildContext,
  assemble: Assembly,
  panels: Mesh[],
  fittings: Mesh[],
): void {
  const { box, round } = airframeDetails(scene);
  const z = -0.528;
  panels.push(
    round(0.396, 0.061, 0, 0.509, z, 'y'),
    box(0.25, 0.245, 0.151, 0, 0.643, z),
    round(0.157, 0.349, 0, 0.65, z, 'x'),
  );
  for (const side of [-1, 1]) {
    panels.push(box(0.042, 0.175, 0.132, side * 0.139, 0.593, z));
    fittings.push(round(0.088, 0.034, side * 0.18, 0.65, z, 'x'));
  }
  // Facets follow a shallow arc. Tilt the frame, inset and ribs together on the roof hinge.
  const dish: Mesh[] = [];
  const pitch = -0.235;
  for (let i = -3; i <= 3; i++) {
    const yaw = -i * 0.094;
    const x = -1.52 * Math.sin(yaw);
    const depth = 1.52 * (1 - Math.cos(yaw));
    const height = Math.abs(i) === 3 ? 0.34 : 0.392;
    function facet(width: number, h: number, d: number, y: number, offset: number): Mesh {
      const piece = box(width, h, d, x + offset * Math.sin(yaw), y, depth + offset * Math.cos(yaw));
      piece.rotation.y = yaw;
      piece.bakeCurrentTransformIntoVertices();
      piece.rotation.x = pitch;
      piece.position.set(0, 0.911, z);
      return piece;
    }
    dish.push(facet(0.15, height, 0.091, 0, 0));
    fittings.push(facet(0.145, height - 0.071, 0.014, 0, 0.046));
    for (let j = -3; j <= 3; j++) dish.push(facet(0.145, 0.011, 0.014, j * 0.04, 0.056));
    if (i % 2 === 0) dish.push(facet(0.037, 0.414, 0.051, 0, -0.05));
    if (Math.abs(i) === 3) {
      const edge = facet(0.031, 0.335, 0.043, 0, 0.054);
      edge.position.x += Math.sign(i) * 0.061;
      dish.push(edge);
    }
  }
  assemble('search-radar-dish', materials.olive, dish, swivel);
}
