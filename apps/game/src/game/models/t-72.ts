import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { type Assembly, trackedAssembly, trackBelt } from './tracked-parts.js';

export function buildT72(context: BuildContext): readonly TransformNode[] {
  const { scene, materials } = context;
  const { olive, dark, sand, steel = dark, lamp = sand, amber = sand, glass = dark } = materials;
  const assemble = trackedAssembly(context);
  const { box, round } = airframeDetails(scene);
  const hull = [
    loft(
      'hull',
      scene,
      [
        [-1.325, 0.532, 0.253, 0.753, 0.62],
        [-1.218, 0.55, 0.182, 0.765, 0.635],
        [-0.681, 0.555, 0.182, 0.79, 0.64],
        [0.592, 0.555, 0.182, 0.79, 0.64],
        [1.035, 0.535, 0.182, 0.632, 0.558],
        [1.362, 0.501, 0.432, 0.515, 0.478],
      ],
      0.173,
    ),
  ];

  const panels: Mesh[] = [];
  const darkParts: Mesh[] = [];
  const fittings: Mesh[] = [];
  const lamps: Mesh[] = [];
  const markers: Mesh[] = [];
  const engine: Mesh[] = [];
  // The sloped bow carries a shallow V-shaped splash guard below the driver's sight.
  const pitch = Math.atan(0.275 / 0.77);
  const sight = box(0.241, 0.083, 0.162, 0, 0.776, 0.744);
  sight.rotation.x = pitch;
  panels.push(sight);
  const pane = box(0.168, 0.043, 0.027, 0, 0.786, 0.82);
  pane.rotation.x = pitch;
  assemble('driver-optic', glass, [pane]);
  panels.push(box(0.96, 0.042, 0.049, 0, 0.507, 1.346));
  for (const side of [-1, 1]) {
    const ridge = box(0.406, 0.041, 0.045, side * 0.19, 0.659, 0.996);
    ridge.rotation.x = pitch;
    ridge.rotation.y = side * 0.34;
    ridge.rotation.z = side * 0.117;
    panels.push(ridge);
    const tow = CreateTorus('tow', { diameter: 0.1, thickness: 0.026, tessellation: 8 }, scene);
    tow.position.set(side * 0.334, 0.369, 1.301);
    tow.rotation.x = Math.PI / 2;
    fittings.push(tow);
    panels.push(box(0.084, 0.054, 0.084, side * 0.334, 0.427, 1.304));
    // Front fenders curve down over the idlers. The skirts stop above the wheel hubs.
    const x = side * 0.656;
    const fender = loft(
      'fender',
      scene,
      [
        [-1.347, 0.154, 0.495, 0.565],
        [-1.219, 0.17, 0.535, 0.663],
        [1.064, 0.17, 0.535, 0.663],
        [1.213, 0.17, 0.517, 0.637],
        [1.324, 0.168, 0.475, 0.578],
        [1.397, 0.166, 0.418, 0.48],
      ],
      0.135,
    );
    fender.position.x = x;
    hull.push(fender);
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.374;
      const end = i === 0 || i === 5;
      darkParts.push(box(0.055, end ? 0.134 : 0.185, 0.36, side * 0.813, end ? 0.516 : 0.49, z));
      for (const offset of [-0.149, 0.149])
        fittings.push(round(0.029, 0.017, side * 0.841, 0.55, z + offset, 'x'));
    }
    for (const z of [-1.059, -0.606, 0.302, 0.784]) {
      panels.push(box(0.263, 0.093, 0.376, x, 0.7, z), box(0.28, 0.025, 0.387, x, 0.751, z));
      fittings.push(box(0.022, 0.038, 0.046, side * 0.794, 0.731, z));
      for (const offset of [-0.126, 0.126]) panels.push(box(0.293, 0.063, 0.029, x, 0.731, z + offset));
    }
    const light = side * 0.529;
    panels.push(box(0.191, 0.069, 0.191, light, 0.676, 1.09), box(0.178, 0.023, 0.083, light, 0.843, 1.126));
    for (const dx of [-0.079, 0.079]) panels.push(box(0.022, 0.149, 0.081, light + dx, 0.773, 1.126));
    darkParts.push(round(0.131, 0.128, light, 0.768, 1.082));
    lamps.push(round(0.101, 0.032, light, 0.768, 1.147));
    markers.push(
      round(0.052, 0.031, side * 0.622, 0.69, 1.177),
      box(0.087, 0.049, 0.043, side * 0.64, 0.549, -1.34),
    );
    // Recessed rear grilles and paired hinge blocks.
    darkParts.push(box(0.374, 0.032, 0.448, side * 0.243, 0.77, -1.004));
    for (let i = 0; i < 9; i++)
      engine.push(box(0.394, 0.028, 0.022, side * 0.243, 0.792, -1.201 + i * 0.049));
    engine.push(
      box(0.029, 0.055, 0.471, side * 0.437, 0.781, -1.005),
      box(0.111, 0.062, 0.054, side * 0.343, 0.77, -1.271),
    );
    panels.push(box(0.186, 0.068, 0.071, side * 0.365, 0.399, -1.33));
  }
  engine.push(box(0.102, 0.054, 0.51, 0, 0.78, -1.008));
  darkParts.push(box(0.519, 0.126, 0.041, 0, 0.525, -1.325));
  for (let i = 0; i < 3; i++) panels.push(box(0.536, 0.019, 0.042, 0, 0.483 + i * 0.042, -1.347));
  assemble('t72-engine-deck', olive, engine);
  assemble('hull', olive, hull);
  assemble('panels', olive, panels);
  assemble('skirts', dark, darkParts);
  assemble('hardware', steel, fittings);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
  addRunningGear(context, assemble);
  return [addTurret(context, assemble)];
}

// The lower run spans six wheel stations. The smaller idler is at the bow and the teeth are aft.
const climb = [
  [0.867, 0],
  [0.966, 0.023],
  [1.248, 0.145],
  [1.325, 0.216],
  [1.358, 0.313],
  [1.341, 0.411],
  [1.283, 0.487],
  [1.177, 0.533],
] as const;

function addRunningGear({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const rims: Mesh[] = [];
  const runningGear: Mesh[] = [];
  const axleHeight = 0.334;
  for (const side of [-1, 1]) {
    const x = side * 0.664;
    assemble(`track-${side}`, materials.steel ?? materials.dark, trackBelt(scene, x, 0.296, climb));
    runningGear.push(box(0.096, 0.194, 2.38, side * 0.531, 0.305, 0));
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.343;
      const y = 0.213;
      assemble(`road-wheel-${side}-${i + 1}`, materials.dark, [round(0.332, 0.216, x, y, z, 'x')]);
      rims.push(round(0.276, 0.039, side * 0.77, y, z, 'x'), round(0.093, 0.069, side * 0.794, y, z, 'x'));
      // Recess the dark wheel face between the olive rim and the raised radial ribs.
      runningGear.push(round(0.231, 0.011, side * 0.791, y, z, 'x'));
      for (let j = 0; j < 4; j++) {
        const spoke = box(0.022, 0.032, 0.253, side * 0.797, y, z);
        spoke.rotation.x = (j * Math.PI) / 4;
        rims.push(spoke);
      }
    }
    for (const z of [-1.156, 1.156]) {
      runningGear.push(round(0.304, 0.215, x, axleHeight, z, 'x'));
      rims.push(
        round(z > 0 ? 0.245 : 0.26, 0.049, side * 0.772, axleHeight, z, 'x'),
        round(0.108, 0.058, side * 0.795, axleHeight, z, 'x'),
      );
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        runningGear.push(
          box(
            0.023,
            0.023,
            0.023,
            side * 0.799,
            axleHeight + 0.084 * Math.cos(angle),
            z + 0.084 * Math.sin(angle),
          ),
        );
      }
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const tooth = box(
        0.049,
        0.047,
        0.044,
        side * 0.772,
        axleHeight + 0.138 * Math.cos(a),
        -1.156 + 0.138 * Math.sin(a),
      );
      tooth.rotation.x = a;
      rims.push(tooth);
    }
  }
  assemble('wheel-hubs', materials.olive, rims);
  assemble('running-gear', materials.dark, runningGear);
}

function addTurret({ scene, prefix, swivel, materials }: BuildContext, assemble: Assembly): TransformNode {
  const { box, round } = airframeDetails(scene);
  const { olive, dark, steel = dark, glass = dark } = materials;
  swivel.position.set(0, 0.8, -0.08);
  // A low hemisphere sits on the turret ring, leaving clearance above the rear deck.
  const dome = CreateSphere(
    'dome',
    { diameterX: 1.227, diameterY: 0.641, diameterZ: 1.18, slice: 0.5, segments: 12 },
    scene,
  );
  dome.position.y = 0.065;
  assemble('cast-turret', olive, [dome], swivel);
  const armor = [round(1.164, 0.092, 0, 0.033, 0, 'y'), round(1.23, 0.041, 0, 0.07, 0, 'y')];
  const metal: Mesh[] = [];
  const optics: Mesh[] = [];
  const recesses: Mesh[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.209;
    armor.push(round(0.273, 0.122, x, 0.365, -0.051, 'y'), round(0.287, 0.028, x, 0.431, -0.051, 'y'));
    for (const angle of [-0.85, 0, 0.85]) {
      const window = box(
        0.082,
        0.045,
        0.023,
        x + 0.13 * Math.sin(angle),
        0.387,
        -0.051 + 0.13 * Math.cos(angle),
      );
      window.rotation.y = angle;
      optics.push(window);
    }
    const rack = box(0.258, 0.071, 0.104, side * 0.405, 0.213, 0.371);
    rack.rotation.y = side * 0.74;
    armor.push(rack);
    for (const offset of [-1, 0, 1]) {
      const tx = side * (0.418 + offset * 0.061),
        tz = 0.391 - offset * 0.056;
      const tube = round(0.071, 0.163, tx, 0.268, tz, 'y');
      const cap = round(0.051, 0.012, tx + side * 0.033, 0.332, tz + 0.038, 'y');
      tube.rotation.set(0.475, 0, -side * 0.477);
      cap.rotation.copyFrom(tube.rotation);
      metal.push(tube);
      recesses.push(cap);
    }
    for (const angle of [0.25, 0.74, 1.19]) {
      const bin = box(0.244, 0.167, 0.138, side * 0.567 * Math.sin(angle), 0.187, -0.567 * Math.cos(angle));
      const lid = box(0.258, 0.031, 0.153, side * 0.567 * Math.sin(angle), 0.27, -0.567 * Math.cos(angle));
      bin.rotation.y = lid.rotation.y = -side * angle;
      armor.push(bin, lid);
    }
    armor.push(box(0.027, 0.069, 0.061, 0.209 + side * 0.055, 0.465, -0.051));
  }
  armor.push(box(0.138, 0.024, 0.062, 0.209, 0.499, -0.051));
  // The searchlight and commander's machine gun share the far side of the turret.
  armor.push(
    round(0.169, 0.173, -0.204, 0.226, 0.503),
    round(0.133, 0.042, -0.209, 0.461, -0.051, 'y'),
    round(0.063, 0.141, -0.209, 0.519, -0.051, 'y'),
    box(0.103, 0.111, 0.145, -0.143, 0.566, -0.074),
  );
  optics.push(round(0.133, 0.028, -0.204, 0.226, 0.592));
  metal.push(
    box(0.084, 0.081, 0.235, -0.209, 0.594, -0.02),
    round(0.038, 0.303, -0.209, 0.598, 0.22),
    round(0.053, 0.081, -0.209, 0.598, 0.359),
    box(0.032, 0.054, 0.037, -0.209, 0.627, 0.281),
  );
  recesses.push(round(0.032, 0.013, -0.209, 0.598, 0.397));
  const bore = 0.16;
  const start = 0.474;
  const reach = 1.995;
  assemble('round-mantlet', olive, [round(0.287, 0.225, 0, bore, 0.548)], swivel);
  for (const z of [0.571, 0.615, 0.656]) armor.push(round(0.297 - (z - 0.571) * 0.82, 0.034, 0, bore, z));
  // Retaining bands and the fume extractor follow the same straight axis as the muzzle.
  for (const z of [0.715, 0.977, 1.283, 1.689]) armor.push(round(0.116, 0.038, 0, bore, z));
  armor.push(round(0.16, 0.244, 0, bore, 1.49), round(0.121, 0.11, 0, bore, reach - 0.06));
  recesses.push(round(0.073, 0.011, 0, bore, reach - 0.004));
  assemble('turret-trim', olive, armor, swivel);
  assemble('optics', glass, optics, swivel);
  assemble('fittings', steel, metal, swivel);
  assemble('bores', dark, recesses, swivel);
  assemble('main-gun-barrel', olive, [round(0.095, reach - start, 0, bore, (start + reach) / 2)], swivel);
  const anchor = new TransformNode(`${prefix}-main-gun-muzzle`, scene);
  anchor.parent = swivel;
  anchor.position.set(0, bore, reach);
  return anchor;
}
