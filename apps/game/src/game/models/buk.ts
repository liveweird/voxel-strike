import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails, panelLoft as loft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addTankRunningGear } from './tank-parts.js';
import { trackedAssembly, type Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;

export function buildBuk(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addTankRunningGear(context, assemble, 'dished');
  addHull(context, assemble);
  context.swivel.position.set(0, 0.82, -0.1);
  addCabin(context, assemble);
  return addRack(context, assemble);
}

function addHull({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { olive, dark, lamp = materials.sand, amber = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  const hull = [
    loft(
      'keel',
      scene,
      [
        [-1.349, 0.508, 0.34, 0.634],
        [-1.229, 0.541, 0.168, 0.691],
        [0.746, 0.541, 0.168, 0.691],
        [1.207, 0.519, 0.257, 0.517],
        [1.383, 0.482, 0.379, 0.451],
      ],
      0.125,
    ),
    round(0.887, 0.065, 0, 0.72, -0.1, 'y'),
  ];
  const trim: Mesh[] = [],
    lamps: Mesh[] = [],
    markers: Mesh[] = [];
  const slope = Math.atan2(0.174, 0.461);
  const hatch = box(0.421, 0.035, 0.245, 0, 0.642, 0.923);
  hatch.rotation.x = slope;
  hull.push(hatch, box(0.241, 0.097, 0.149, 0, 0.683, 0.93));
  trim.push(box(0.178, 0.048, 0.022, 0, 0.695, 1.005));
  for (const side of sides) {
    const x = side * 0.661;
    const fender = loft(
      'fender',
      scene,
      [
        [-1.387, 0.158, 0.442, 0.512],
        [-1.215, 0.171, 0.533, 0.644],
        [0.967, 0.171, 0.533, 0.644],
        [1.221, 0.17, 0.514, 0.581],
        [1.397, 0.157, 0.445, 0.502],
      ],
      0.14,
    );
    fender.position.x = x;
    hull.push(fender);
    for (let i = 0; i < 5; i++) {
      const z = -0.994 + i * 0.429;
      hull.push(box(0.319, 0.155, 0.409, x, 0.587, z), box(0.329, 0.046, 0.418, x, 0.675, z));
      for (const dz of [-0.126, 0.126]) hull.push(box(0.042, 0.087, 0.04, side * 0.819, 0.624, z + dz));
    }
    hull.push(box(0.079, 0.112, 0.382, side * 0.845, 0.591, -0.059));
    for (const z of [-0.194, -0.059, 0.076]) hull.push(box(0.044, 0.068, 0.033, side * 0.886, 0.613, z));
    // The glacis and corner guards wrap around the front idlers.
    for (const z of [-1.004, 0.695]) {
      hull.push(box(0.246, 0.034, 0.287, x, 0.71, z), box(0.109, 0.024, 0.051, x, 0.733, z + 0.078));
    }
    const light = side * 0.659;
    hull.push(box(0.201, 0.055, 0.194, light, 0.58, 1.152));
    for (const z of [1.099, 1.225]) {
      hull.push(box(0.187, 0.023, 0.028, light, 0.74, z));
      for (const dx of [-0.081, 0.081]) hull.push(box(0.025, 0.146, 0.029, light + dx, 0.665, z));
    }
    trim.push(round(0.121, 0.147, light, 0.667, 1.147));
    lamps.push(round(0.093, 0.021, light, 0.667, 1.224));
    markers.push(round(0.049, 0.045, light, 0.597, 1.231));
    const flap = box(0.269, 0.168, 0.034, x, 0.386, 1.379);
    flap.rotation.x = 0.244;
    trim.push(flap);
    const tow = CreateTorus('tow', { diameter: 0.108, thickness: 0.026, tessellation: 12 }, scene);
    tow.position.set(side * 0.298, 0.386, 1.402);
    tow.rotation.x = Math.PI / 2;
    trim.push(tow);
    hull.push(box(0.142, 0.054, 0.068, side * 0.298, 0.427, 1.378));
    const handle = box(0.028, 0.029, 0.143, side * 0.34, 0.578, 1.121);
    handle.rotation.x = slope;
    hull.push(handle);
    for (const dz of [-0.055, 0.055])
      hull.push(box(0.031, 0.067, 0.031, side * 0.34, 0.552 - dz * Math.tan(slope), 1.121 + dz));
    trim.push(box(0.426, 0.027, 0.334, side * 0.243, 0.694, -1.017));
    for (let i = 0; i < 6; i++) hull.push(box(0.443, 0.022, 0.024, side * 0.243, 0.714, -1.15 + i * 0.053));
    hull.push(box(0.431, 0.221, 0.04, side * 0.253, 0.476, -1.351));
    trim.push(box(0.115, 0.071, 0.053, side * 0.425, 0.564, -1.379));
    markers.push(box(0.081, 0.041, 0.018, side * 0.425, 0.564, -1.407));
  }
  assemble('tracked-hull', olive, hull);
  assemble('hull-fittings', dark, trim);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
}

// Flatten the sides and top of the rounded cover while retaining a convex face.
function radarCover(scene: Scene): Mesh {
  const cover = CreateLathe(
    'radome',
    {
      shape: [
        [0, 0],
        [0.91, 0],
        [1, 0.028],
        [1, 0.132],
        [0.964, 0.174],
        [0.883, 0.201],
        [0.673, 0.215],
        [0.337, 0.224],
        [0, 0.226],
      ].map(([r, z]) => new Vector3(r!, z!, 0)),
      tessellation: 32,
    },
    scene,
  );
  const data = VertexData.ExtractFromMesh(cover);
  const positions = data.positions!;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i]!,
      z = positions[i + 2]!;
    const scale = Math.hypot(x, z) / (Math.sqrt(Math.hypot(x * x, z * z)) || 1);
    positions[i] = 0.417 * x * scale;
    positions[i + 2] = 0.201 * z * scale;
  }
  VertexData.ComputeNormals(positions, data.indices!, data.normals!);
  data.applyToMesh(cover);
  cover.position.set(0, 0.209, 0.581);
  cover.rotation.x = Math.PI / 2;
  return cover;
}

function addCabin({ scene, swivel, materials }: BuildContext, assemble: Assembly): void {
  const { olive, sand, dark, glass = dark } = materials;
  const { round, box } = airframeDetails(scene);
  const cabin = [
    round(0.805, 0.087, 0, -0.024, 0, 'y'),
    loft(
      'cabin',
      scene,
      [
        [-0.617, 0.432, 0.008, 0.368],
        [-0.549, 0.49, -0.005, 0.432],
        [0.518, 0.49, -0.005, 0.432],
        [0.612, 0.489, 0.002, 0.416],
      ],
      0.152,
    ),
    box(0.207, 0.081, 0.141, 0, 0.456, 0.455),
  ];
  const recesses = [box(0.161, 0.043, 0.028, 0, 0.458, 0.522)];
  for (const side of sides) {
    const x = side * 0.49;
    cabin.push(box(0.057, 0.261, 0.294, x, 0.193, 0.336), box(0.061, 0.189, 0.048, x, 0.17, -0.517));
    for (const dy of [-0.083, 0.083]) cabin.push(box(0.039, 0.037, 0.036, side * 0.521, 0.19 + dy, 0.446));
    recesses.push(box(0.038, 0.185, 0.236, x, 0.152, 0.006));
    for (let i = 0; i < 5; i++) cabin.push(box(0.041, 0.019, 0.246, side * 0.497, 0.066 + i * 0.043, 0.006));
    cabin.push(box(0.128, 0.043, 0.183, side * 0.324, 0.438, 0.364), box(0.061, 0.03, 0.127, x, 0.331, 0.01));
    for (const dy of [0.065, 0.343]) cabin.push(round(0.037, 0.044, side * 0.427, dy, 0.62));
    cabin.push(
      round(0.034, 0.043, side * 0.448, 0.204, 0.618),
      box(0.228, 0.034, 0.178, side * 0.231, 0.44, 0.058),
      round(0.034, 0.031, side * 0.522, 0.139, 0.238, 'x'),
    );
    cabin.push(
      box(0.368, 0.269, 0.036, side * 0.202, 0.178, -0.612),
      box(0.043, 0.088, 0.038, side * 0.079, 0.19, -0.639),
    );
  }
  assemble('sensor-cabin', olive, cabin, swivel);
  assemble('optic', glass, recesses, swivel);
  assemble('compact-radar-dish', sand, [radarCover(scene)], swivel);
}

// Build the rack and its four parallel loads in a single frame, with Z = 0 at the nose tips.
function addRack(
  { scene, swivel, prefix, materials }: BuildContext,
  assemble: Assembly,
): readonly TransformNode[] {
  const { box, round } = airframeDetails(scene);
  const { olive, lamp = materials.sand } = materials;
  const pitch = 0.405;
  const tipY = 1.329;
  // Retain the previous horizontal launch position as the rack rises.
  const tipZ = 0.12 + 0.915 * Math.cos(0.08);
  const lanes = [-0.45, -0.15, 0.15, 0.45] as const;
  const anchors: TransformNode[] = [];

  function incline(mesh: Mesh, x: number): Mesh {
    mesh.rotation.x = -pitch;
    mesh.position.set(x, tipY, tipZ);
    return mesh;
  }
  const rack = [
    box(1.179, 0.068, 0.134, 0, -0.157, -0.922),
    box(1.179, 0.068, 0.134, 0, -0.157, -1.596),
    box(1.173, 0.156, 0.042, 0, -0.105, -1.791),
  ];
  for (const [index, x] of lanes.entries()) {
    const name = `missile-${index + 1}`;
    const body = [
      round(0.164, 1.474, 0, 0, -1.031),
      round(0.178, 0.032, 0, 0, -0.301),
      round(0.181, 0.041, 0, 0, -0.386),
      round(0.177, 0.044, 0, 0, -1.703),
      round(0.137, 0.028, 0, 0, -1.755),
    ];
    // Swept cruciform fins sit diagonally to leave a clear channel over each rail.
    for (const dir of sides)
      for (const edge of sides) {
        const fin = loft(
          'fin',
          scene,
          [
            [-1.479, 0.009, 0.06, 0.097],
            [-1.414, 0.011, 0.06, 0.184],
            [-1.275, 0.011, 0.06, 0.184],
            [-1.075, 0.009, 0.06, 0.078],
          ],
          0.22,
        );
        fin.rotation.z = dir * (edge > 0 ? Math.PI / 4 : (3 * Math.PI) / 4);
        body.push(fin);
      }
    assemble(name + '-body', olive, [incline(Mesh.MergeMeshes(body, true)!, x)], swivel);
    const nose = CreateLathe(
      'nose',
      {
        shape: [
          new Vector3(0, -0.29, 0),
          new Vector3(0.082, -0.29, 0),
          new Vector3(0.072, -0.201, 0),
          new Vector3(0.048, -0.104, 0),
          new Vector3(0.015, -0.017, 0),
          Vector3.Zero(),
        ],
        tessellation: 16,
      },
      scene,
    );
    incline(nose, x);
    nose.rotation.x += Math.PI / 2;
    assemble(name + '-nose', lamp, [nose], swivel);
    const label = index === 1 ? 'launcher-tip' : `${name}-tip`;
    const anchor = new TransformNode(`${prefix}-${label}`, scene);
    anchor.parent = swivel;
    anchor.position.set(x, tipY, tipZ);
    anchors.push(anchor);
    rack.push(box(0.087, 0.063, 0.954, x, -0.109, -1.308));
    for (const at of [-0.922, -1.596]) {
      rack.push(box(0.142, 0.072, 0.114, x, -0.103, at), round(0.039, 0.033, x, -0.152, at + 0.07));
    }
  }
  const supports = [incline(Mesh.MergeMeshes(rack, true)!, 0)];
  for (const side of sides) {
    const x = side * 0.508;
    const strut = box(0.082, 0.707, 0.103, x, 0.521, -0.078);
    strut.rotation.x = 0.562;
    supports.push(
      strut,
      round(0.157, 0.139, x, 0.234, -0.254, 'x'),
      round(0.074, 0.031, side * 0.587, 0.234, -0.254, 'x'),
      round(0.088, 0.116, x, 0.813, 0.112, 'x'),
    );
    supports.push(box(0.138, 0.154, 0.134, side * 0.361, 0.468, -0.511));
  }
  assemble('four-missile-rack', olive, supports, swivel);
  // Alternate across the rack, keeping the original inner-left primary.
  return [anchors[1]!, anchors[2]!, anchors[0]!, anchors[3]!];
}
