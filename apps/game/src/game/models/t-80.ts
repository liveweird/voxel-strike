import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails, panelLoft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addTankGun, addTankRunningGear, tankGunTrim } from './tank-parts.js';
import { type Assembly, trackedAssembly } from './tracked-parts.js';

export function buildT80(context: BuildContext): readonly TransformNode[] {
  const { scene, materials } = context;
  const { olive, dark, sand, steel = dark, lamp = sand, amber = sand, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  const assemble = trackedAssembly(context);
  const hull = [
    loft(
      'hull',
      scene,
      [
        [-1.34, 0.539, 0.272, 0.745, 0.68],
        [-1.195, 0.56, 0.183, 0.761, 0.683],
        [-0.72, 0.563, 0.183, 0.787, 0.699],
        [0.572, 0.563, 0.183, 0.787, 0.689],
        [1.035, 0.548, 0.183, 0.618, 0.567],
        [1.36, 0.51, 0.404, 0.5, 0.477],
      ],
      0.13,
    ),
  ];
  const deck: Mesh[] = [];
  const rubber: Mesh[] = [];
  const hardware: Mesh[] = [];
  const lights: Mesh[] = [];
  const markers: Mesh[] = [];
  // Align the tile grid and driver's hood to the slope of the upper glacis.
  const pitch = Math.atan((0.787 - 0.5) / (1.36 - 0.572));
  for (let row = 0; row < 3; row++) {
    const z = 1.233 - row * 0.205;
    for (const column of [-1, 0, 1]) {
      if (row === 2 && column === 0) continue;
      const x = column * 0.299;
      const y = 0.517 + (1.36 - z) * Math.tan(pitch);
      const tile = box(0.271, 0.056, 0.185, x, y, z);
      const seat = box(0.296, 0.022, 0.208, x, y - 0.021, z - 0.008);
      tile.rotation.x = seat.rotation.x = pitch;
      deck.push(tile);
      rubber.push(seat);
    }
  }
  deck.push(box(0.272, 0.085, 0.18, 0, 0.751, 0.803), box(0.904, 0.043, 0.071, 0, 0.503, 1.34));
  assemble('driver-optic', glass, [box(0.192, 0.049, 0.022, 0, 0.756, 0.893)]);
  for (const side of [-1, 1]) {
    const x = side * 0.661;
    const fender = loft(
      'fender',
      scene,
      [
        [-1.395, 0.155, 0.486, 0.579],
        [-1.241, 0.171, 0.524, 0.671],
        [0.99, 0.171, 0.524, 0.671],
        [1.178, 0.17, 0.518, 0.651],
        [1.31, 0.169, 0.476, 0.58],
        [1.393, 0.166, 0.41, 0.474],
      ],
      0.18,
    );
    fender.position.x = x;
    hull.push(fender);
    const flap = box(0.27, 0.151, 0.039, x, 0.369, 1.398);
    flap.rotation.x = -0.44;
    rubber.push(flap);
    const tow = CreateTorus('tow', { diameter: 0.102, thickness: 0.025, tessellation: 8 }, scene);
    tow.position.set(side * 0.338, 0.376, 1.351);
    tow.rotation.x = Math.PI / 2;
    hardware.push(tow);
    deck.push(box(0.082, 0.043, 0.072, side * 0.338, 0.425, 1.353));

    // Four rigid skirt panels ahead of the shorter flexible rear sections.
    for (let i = 0; i < 7; i++) {
      const z = 1.031 - i * 0.357;
      const front = i < 4;
      const height = front ? 0.246 : i === 6 ? 0.128 : 0.19;
      const panel = box(
        front ? 0.088 : 0.049,
        height,
        0.334,
        side * (front ? 0.823 : 0.81),
        0.635 - height / 2,
        z,
      );
      (front ? deck : rubber).push(panel);
      for (const dz of [-0.141, 0.141])
        hardware.push(round(0.029, 0.021, side * (front ? 0.867 : 0.836), 0.599, z + dz, 'x'));
      deck.push(box(0.267, 0.069, 0.327, x, 0.695, z));
      if (i % 2 === 0) deck.push(box(0.285, 0.032, 0.069, x, 0.739, z));
    }
    const light = side * 0.562;
    deck.push(box(0.182, 0.063, 0.17, light, 0.676, 1.1), box(0.197, 0.027, 0.093, light, 0.841, 1.136));
    for (const dx of [-0.085, 0.085]) deck.push(box(0.024, 0.159, 0.094, light + dx, 0.755, 1.136));
    rubber.push(round(0.137, 0.133, light, 0.765, 1.089));
    lights.push(round(0.106, 0.03, light, 0.765, 1.159));
    markers.push(round(0.056, 0.055, light, 0.673, 1.188), box(0.101, 0.043, 0.028, x, 0.567, -1.384));
    // Broad slatted turbine intake and the recessed rear exhaust.
    rubber.push(box(0.432, 0.039, 0.41, side * 0.237, 0.764, -1.078));
    for (let i = 0; i < 7; i++) deck.push(box(0.429, 0.034, 0.027, side * 0.237, 0.79, -1.252 + i * 0.058));
    deck.push(
      box(0.032, 0.065, 0.445, side * 0.454, 0.781, -1.076),
      box(0.124, 0.058, 0.063, side * 0.38, 0.759, -1.31),
    );
    deck.push(box(0.195, 0.058, 0.094, side * 0.342, 0.388, -1.345));
  }
  deck.push(box(0.067, 0.067, 0.482, 0, 0.782, -1.079));
  rubber.push(box(0.805, 0.164, 0.043, 0, 0.542, -1.339));
  for (let i = 0; i < 4; i++) deck.push(box(0.823, 0.019, 0.052, 0, 0.477 + i * 0.043, -1.356));
  assemble('hull', olive, hull);
  assemble('t80-engine-deck', olive, deck);
  assemble('skirts', dark, rubber);
  assemble('hardware', steel, hardware);
  assemble('headlights', lamp, lights);
  assemble('markers', amber, markers);
  addTankRunningGear(context, assemble, 'dished');
  return [addTurret(context, assemble)];
}

function addTurret(context: BuildContext, assemble: Assembly): TransformNode {
  const { scene, swivel, materials } = context;
  const { olive, dark, steel = dark, glass = dark, lamp = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  swivel.position.set(0, 0.81, -0.1);
  const turret = loft(
    'turret',
    scene,
    [
      [-0.547, 0.236, 0.062, 0.243, 0.177],
      [-0.384, 0.473, 0.045, 0.316, 0.194],
      [-0.146, 0.584, 0.038, 0.351, 0.189],
      [0.147, 0.568, 0.039, 0.351, 0.185],
      [0.36, 0.452, 0.053, 0.31, 0.173],
      [0.555, 0.205, 0.068, 0.254, 0.178],
    ],
    0.298,
  );
  assemble('angular-turret', olive, [turret], swivel);
  const trim: Mesh[] = [round(1.09, 0.103, 0, 0.018, 0, 'y')];
  const rubber: Mesh[] = [];
  const optics: Mesh[] = [];
  const steelParts: Mesh[] = [];
  for (const side of [-1, 1]) {
    // The wedge ends widen along the arc. Each flexible flap sits under its own plate.
    const wedges: Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const angle = side * (0.356 + i * 0.237);
      const wedge = loft(
        'wedge',
        scene,
        [
          [0.372, 0.032, 0.153, 0.373, 0.359],
          [0.647, 0.06, 0.105, 0.24, 0.226],
          [0.69, 0.065, 0.102, 0.209, 0.191],
        ],
        0.102,
      );
      wedge.rotation.y = angle;
      wedges.push(wedge);
      const backing = panelLoft(
        'plate-seat',
        scene,
        [
          [0.372, 0.041, 0.125, 0.168],
          [0.67, 0.076, 0.078, 0.147],
        ],
        0.1,
      );
      backing.rotation.y = angle;
      rubber.push(backing);
      const flap = box(0.149, 0.111, 0.039, 0.657 * Math.sin(angle), 0.061, 0.657 * Math.cos(angle));
      flap.rotation.set(-0.38, angle, 0);
      rubber.push(flap);
      for (const dx of [-0.048, 0.048]) {
        const stud = round(
          0.018,
          0.014,
          0.691 * Math.sin(angle) + dx * Math.cos(angle),
          0.164,
          0.691 * Math.cos(angle) - dx * Math.sin(angle),
        );
        stud.rotation.y = angle;
        trim.push(stud);
      }
    }
    assemble(`front-armor-${side}`, olive, wedges, swivel);
    // Stowage behind the two hatches, with a bank of smoke launchers on each flank.
    for (const angle of [0.263, 0.79, 1.26]) {
      const x = side * 0.575 * Math.sin(angle),
        z = -0.575 * Math.cos(angle);
      const bin = box(0.248, 0.179, 0.172, x, 0.201, z);
      const lid = box(0.264, 0.036, 0.189, x, 0.298, z);
      const strap = box(0.034, 0.22, 0.208, x, 0.214, z);
      bin.rotation.y = lid.rotation.y = strap.rotation.y = -side * angle;
      trim.push(bin, lid, strap);
    }
    trim.push(box(0.114, 0.1, 0.276, side * 0.541, 0.213, -0.014));
    for (const dz of [-0.087, 0, 0.087]) {
      const tube = round(0.074, 0.182, side * 0.584, 0.294, dz, 'y');
      const cap = round(0.052, 0.012, side * 0.631, 0.371, dz + 0.015, 'y');
      tube.rotation.set(0.19, 0, -side * 0.54);
      cap.rotation.copyFrom(tube.rotation);
      steelParts.push(tube);
      rubber.push(cap);
    }
    const cx = side * 0.217;
    trim.push(
      round(0.309, 0.048, cx, 0.35, -0.048, 'y'),
      round(0.265, 0.093, cx, 0.401, -0.048, 'y'),
      round(0.273, 0.027, cx, 0.451, -0.048, 'y'),
    );
    for (const angle of [-0.87, 0, 0.87]) {
      const pane = box(
        0.092,
        0.049,
        0.023,
        cx + 0.13 * Math.sin(angle),
        0.406,
        -0.048 + 0.13 * Math.cos(angle),
      );
      pane.rotation.y = angle;
      optics.push(pane);
    }
    trim.push(box(0.024, 0.06, 0.044, 0.217 + side * 0.059, 0.49, -0.048));
  }
  trim.push(box(0.142, 0.023, 0.044, 0.217, 0.52, -0.048), box(0.146, 0.059, 0.093, 0, 0.366, 0.221));
  // Offset roof gun and lamp leave the centerline clear for the mantlet.
  trim.push(
    round(0.172, 0.044, -0.217, 0.481, -0.048, 'y'),
    round(0.073, 0.123, -0.217, 0.552, -0.048, 'y'),
    box(0.092, 0.103, 0.117, -0.136, 0.604, -0.072),
    box(0.049, 0.118, 0.049, -0.287, 0.477, 0.076),
    round(0.127, 0.108, -0.287, 0.522, 0.113),
  );
  assemble('searchlight', lamp, [round(0.094, 0.02, -0.287, 0.522, 0.168)], swivel);
  steelParts.push(
    box(0.083, 0.092, 0.218, -0.217, 0.621, -0.019),
    round(0.036, 0.341, -0.217, 0.626, 0.241),
    round(0.051, 0.055, -0.217, 0.626, 0.389),
    round(0.055, 0.037, -0.217, 0.626, 0.139),
    box(0.026, 0.036, 0.029, -0.217, 0.659, 0.32),
  );
  rubber.push(round(0.029, 0.012, -0.217, 0.626, 0.416));
  const bore = 0.17;
  trim.push(
    box(0.281, 0.218, 0.193, 0, bore, 0.548),
    round(0.215, 0.082, 0, bore, 0.646),
    round(0.167, 0.055, 0, bore, 0.691),
  );
  const reach = 1.97;
  tankGunTrim(context, trim, rubber, bore, reach);
  assemble('turret-trim', olive, trim, swivel);
  assemble('flaps', dark, rubber, swivel);
  assemble('optics', glass, optics, swivel);
  assemble('fittings', steel, steelParts, swivel);
  return addTankGun(context, assemble, bore, reach);
}
