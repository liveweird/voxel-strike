import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateLathe } from '@babylonjs/core/Meshes/Builders/latheBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframeDetails, panelLoft as loft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addMazChassis } from './maz-chassis.js';
import { trackedAssembly, type Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;

export function buildScud(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addEquipment(context, assemble);
  addSplitCab(context, assemble);
  context.swivel.position.set(0, 0.72, -0.48);
  return [addRocket(context, assemble)];
}

function addEquipment(context: BuildContext, assemble: Assembly): void {
  const { scene } = context;
  const { box } = airframeDetails(scene);
  const shelter: Mesh[] = [],
    vents: Mesh[] = [];
  const deck = [box(0.479, 0.078, 1.357, 0, 0.621, -0.79), box(0.412, 0.044, 0.155, 0, 0.594, 1.413)];
  for (const side of sides) {
    const x = side * 0.387;
    const locker = loft(
      'locker',
      scene,
      [
        [-1.492, 0.136, 0.55, 0.738],
        [-1.453, 0.154, 0.55, 0.799],
        [0.689, 0.154, 0.55, 0.799],
        [0.729, 0.146, 0.55, 0.751],
      ],
      0.133,
    );
    locker.position.x = x;
    shelter.push(locker);
    for (const z of [-1.276, -0.539, 0.198, 0.537]) {
      shelter.push(
        box(0.029, 0.142, 0.294, side * 0.545, 0.689, z),
        box(0.024, 0.04, 0.026, side * 0.564, 0.687, z - 0.108),
      );
      for (const dy of [-0.047, 0.047])
        shelter.push(box(0.027, 0.023, 0.029, side * 0.561, 0.69 + dy, z + 0.114));
    }
    for (const z of [-0.913, -0.17]) {
      vents.push(box(0.022, 0.133, 0.339, side * 0.54, 0.688, z));
      for (let i = 0; i < 4; i++) shelter.push(box(0.03, 0.017, 0.352, side * 0.55, 0.629 + 0.039 * i, z));
    }
    for (const z of [-1.302, -0.594, 0.1, 0.512])
      shelter.push(box(0.194, 0.034, 0.226, x, 0.806, z), box(0.11, 0.027, 0.042, x, 0.831, z));
    deck.push(box(0.233, 0.045, 0.221, side * 0.446, 0.307, 1.326));
  }
  addMazChassis(context, assemble, { deck, shelter, vents });
}

function addSplitCab({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const { olive, dark, glass = dark } = materials;
  const glasswork: Mesh[] = [],
    frames: Mesh[] = [];
  for (const side of sides) {
    const x = side * 0.343;
    const cab = loft(
      'cab',
      scene,
      [
        [0.701, 0.174, 0.557, 0.994],
        [0.744, 0.2, 0.557, 1.032],
        [1.143, 0.2, 0.409, 1.032],
        [1.356, 0.2, 0.382, 0.741],
        [1.441, 0.198, 0.36, 0.713],
        [1.501, 0.192, 0.36, 0.606],
      ],
      0.097,
    );
    cab.position.x = x;
    const panels = [
      cab,
      box(0.261, 0.038, 0.223, x, 1.04, 0.973),
      box(0.117, 0.048, 0.085, x, 1.064, 0.973),
      box(0.025, 0.357, 0.246, side * 0.548, 0.79, 1.011),
      box(0.032, 0.026, 0.082, side * 0.568, 0.715, 0.961),
    ];
    // Leave an olive center mullion on each of the two sloping windshields.
    for (const dx of [-0.086, 0.086]) {
      const frame = box(0.163, 0.025, 0.298, x + dx, 0.893, 1.254);
      const pane = box(0.141, 0.023, 0.276, x + dx, 0.901, 1.265);
      frame.rotation.x = pane.rotation.x = Math.atan2(0.291, 0.213);
      frames.push(frame);
      glasswork.push(pane);
    }
    frames.push(
      box(0.024, 0.202, 0.208, side * 0.56, 0.871, 1.011),
      box(0.025, 0.196, 0.112, side * 0.543, 0.869, 0.811),
    );
    glasswork.push(box(0.023, 0.179, 0.182, side * 0.571, 0.871, 1.011));
    for (let i = 0; i < 5; i++) panels.push(box(0.033, 0.016, 0.115, side * 0.553, 0.781 + i * 0.044, 0.811));
    const quarter = loft(
      'quarter',
      scene,
      [
        [1.143, 0.01, 0.774, 0.955],
        [1.174, 0.01, 0.774, 0.955],
        [1.294, 0.01, 0.774, 0.792],
      ],
      0.08,
    );
    quarter.position.x = side * 0.546;
    glasswork.push(quarter);
    const mirror = side * 0.674;
    panels.push(
      round(0.032, 0.154, side * 0.608, 0.733, 1.179, 'x'),
      round(0.03, 0.128, mirror, 0.784, 1.179, 'y'),
      box(0.084, 0.145, 0.053, mirror, 0.862, 1.179),
    );
    glasswork.push(box(0.067, 0.125, 0.022, mirror, 0.862, 1.154));
    assemble('cab-' + side, olive, panels);
  }
  assemble('cab-trim', dark, frames);
  assemble('glazing', glass, glasswork);
}

function addRocket(
  { scene, swivel, prefix, materials, part }: BuildContext,
  assemble: Assembly,
): TransformNode {
  const { box, round } = airframeDetails(scene);
  const { olive, steel = materials.dark, lamp = materials.sand } = materials;
  const pitch = 0.516;
  const tail = new Vector3(0, 1.076, -1.318).subtract(swivel.position);
  const along = new Vector3(0, Math.sin(pitch), Math.cos(pitch));
  const below = new Vector3(0, -along.z, along.y);
  const length = 2.687;
  const coneLength = 0.63;
  // Measure every component along the same centerline, starting at the tail.
  function place(mesh: Mesh, distance: number, drop = 0): Mesh {
    mesh.position.copyFrom(tail).addInPlace(along.scale(distance)).addInPlace(below.scale(drop));
    mesh.rotation.x = Math.PI / 2 - pitch;
    return mesh;
  }
  function tube(diameter: number, height: number, distance: number): Mesh {
    return place(CreateCylinder('ring', { diameter, height, tessellation: 24 }, scene), distance);
  }
  assemble('single-rocket-body', olive, [tube(0.351, length, length / 2)], swivel);
  const nose = CreateLathe(
    prefix + '-single-rocket-nose',
    {
      shape: [
        Vector3.Zero(),
        new Vector3(0.175, 0, 0),
        new Vector3(0.151, 0.129, 0),
        new Vector3(0.087, 0.347, 0),
        new Vector3(0.017, 0.607, 0),
        new Vector3(0, coneLength, 0),
      ],
      tessellation: 24,
    },
    scene,
  );
  part(place(nose, length), lamp, swivel);
  const tip = new TransformNode(prefix + '-rocket-tip', scene);
  tip.parent = swivel;
  tip.position.copyFrom(tail).addInPlace(along.scale(length + coneLength));

  const trim = [tube(0.247, 0.043, -0.009), tube(0.133, 0.025, -0.046)];
  const bands = [tube(0.336, 0.049, 0), tube(0.164, 0.025, -0.028)];
  for (const distance of [0.453, 1.208, 1.958, length - 0.017]) {
    bands.push(tube(0.383, 0.047, distance));
    trim.push(tube(0.366, 0.013, distance - 0.029));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const stud = box(0.019, 0.019, 0.019, 0, 0, 0);
      place(stud, distance, 0.191 * Math.cos(a));
      stud.position.x = 0.191 * Math.sin(a);
      bands.push(stud);
    }
  }
  assemble('rocket-bands', olive, bands, swivel);
  const fins: Mesh[] = [];
  for (const sign of sides)
    for (const edge of sides) {
      const fin = loft(
        'fin',
        scene,
        [
          [0.015, 0.014, 0.128, 0.336],
          [0.067, 0.017, 0.128, 0.336],
          [0.348, 0.013, 0.128, 0.201],
          [0.415, 0.012, 0.128, 0.164],
        ],
        0.182,
      );
      fin.rotation.z = sign * (edge > 0 ? Math.PI / 4 : (3 * Math.PI) / 4);
      fins.push(fin);
    }
  const tailFins = Mesh.MergeMeshes(fins, true)!;
  tailFins.position.copyFrom(tail);
  tailFins.rotation.x = -pitch;
  assemble('tail-fins', olive, [tailFins], swivel);

  const girders: Mesh[] = [];
  for (const side of sides) {
    for (const dy of [-0.059, 0.059]) girders.push(box(0.059, 0.043, 2.284, side * 0.087, dy, 1.288));
    for (let i = 0; i < 8; i++) girders.push(box(0.057, 0.127, 0.053, side * 0.087, 0, 0.2 + 0.311 * i));
  }
  for (const z of [0.218, 1.135, 1.913, 2.381]) {
    girders.push(box(0.279, 0.058, 0.115, 0, 0.07, z));
    for (const side of sides) girders.push(box(0.059, 0.095, 0.109, side * 0.144, 0.11, z));
  }
  const cradle = Mesh.MergeMeshes(girders, true)!;
  cradle.rotation.x = -pitch;
  cradle.position.copyFrom(tail).addInPlace(below.scale(0.266));
  assemble('raised-cradle', olive, [cradle], swivel);

  const supports: Mesh[] = [];
  for (const [distance, footZ] of [
    [0.227, -0.984],
    [1.113, -0.744],
  ] as const) {
    const joint = cradle.position.add(along.scale(distance));
    const foot = new Vector3(0, 0.711, footZ).subtract(swivel.position);
    const mid = Vector3.Center(foot, joint);
    const span = joint.subtract(foot);
    supports.push(box(0.426, 0.08, 0.236, 0, foot.y - 0.017, foot.z));
    for (const pivot of [joint, foot]) {
      supports.push(round(0.152, 0.395, 0, pivot.y, pivot.z, 'x'));
      trim.push(round(0.089, 0.428, 0, pivot.y, pivot.z, 'x'));
    }
    for (const side of sides) {
      const strut = box(0.077, span.length(), 0.107, side * 0.151, mid.y, mid.z);
      strut.rotation.x = Math.atan2(span.z, span.y);
      supports.push(strut);
    }
  }
  assemble('cradle-support', olive, supports, swivel);
  assemble('hardware', steel, trim, swivel);
  return tip;
}
