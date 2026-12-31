import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { aircraftFittings } from './aircraft-fittings.js';
import { airframe } from './airframe.js';
import type { BuildContext } from './enemy-helicopters.js';
import { helicopterDetails } from './helicopter-details.js';

/** The Ka-50 has a single armored cockpit, a fixed side gun and two rotors on one shaft. */
export function addBlackSharkAirframe(
  context: BuildContext,
  lower: TransformNode,
  upper: TransformNode,
): readonly [number, number, number] {
  const { scene, materials, solid, transparent } = context;
  const prefix = `${context.prefix}-ka50`;
  const { box, round, batch, wingStores, olive, dark, accents, metal } = helicopterDetails(context, prefix);
  const { accessPanel, wheelFasteners } = aircraftFittings(scene);

  solid(
    airframe(
      `${prefix}-fuselage`,
      scene,
      [
        [-0.755, 0.235, -0.212, 0.267],
        [-0.523, 0.376, -0.379, 0.454],
        [0.163, 0.399, -0.401, 0.485],
        [0.413, 0.384, -0.397, 0.332],
        [0.793, 0.335, -0.364, 0.184],
        [1.052, 0.302, -0.288, 0.155],
        [1.483, 0.202, -0.216, 0.051],
        [1.634, 0.141, -0.159, 0.006],
      ],
      0.36,
    ),
    materials.olive,
  );
  dark.push(box(0.216, 0.124, 0.043, 0, -0.075, 1.63));
  const optic = transparent(box(0.173, 0.081, 0.028, 0, -0.075, 1.653), materials.glass);
  optic.name = `${prefix}-optic-lens`;
  const hood = box(0.199, 0.058, 0.308, 0, 0.145, 1.133);
  hood.rotation.x = 0.229;
  olive.push(hood, box(0.146, 0.069, 0.167, 0, 0.203, 1.038));

  // Short roof, raked windscreen and two deep side panes on a single seat.
  transparent(
    airframe(
      `${prefix}-cockpit-single`,
      scene,
      [
        [0.239, 0.26, 0.202, 0.622],
        [0.578, 0.264, 0.161, 0.622],
        [1.021, 0.254, 0.122, 0.189],
      ],
      0.109,
    ),
    materials.glass,
  );
  olive.push(
    box(0.565, 0.043, 0.377, 0, 0.632, 0.413),
    box(0.57, 0.402, 0.064, 0, 0.431, 0.249),
    box(0.556, 0.067, 0.068, 0, 0.164, 1.018),
    box(0.256, 0.056, 0.195, 0, 0.663, 0.355),
  );

  solid(
    airframe(
      `${prefix}-gearbox`,
      scene,
      [
        [-0.576, 0.195, 0.298, 0.498],
        [-0.257, 0.289, 0.324, 0.719],
        [0.198, 0.295, 0.325, 0.724],
        [0.265, 0.275, 0.329, 0.615],
      ],
      0.32,
    ),
    materials.olive,
  );

  for (const side of [-1, 1]) {
    const rail = box(0.047, 0.654, 0.047, side * 0.253, 0.401, 0.794);
    rail.rotation.x = -0.795;
    const sill = box(0.065, 0.07, 0.784, side * 0.267, 0.181, 0.637);
    sill.rotation.x = 0.091;
    olive.push(rail, sill);
    const cheek = solid(
      airframe(
        `${prefix}-cheek-${side}`,
        scene,
        [
          [0.061, 0.087, -0.275, 0.156],
          [0.598, 0.079, -0.267, 0.126],
          [0.818, 0.057, -0.211, 0.069],
        ],
        0.38,
      ),
      materials.olive,
    );
    cheek.position.x = side * 0.331;
    olive.push(
      box(0.028, 0.182, 0.218, side * 0.412, -0.044, 0.379),
      box(0.043, 0.072, 0.105, side * 0.427, -0.026, 0.192),
    );
    accessPanel(olive, dark, side, 0.423, -0.145, 0.405, 0.116, 0.302, -0.013);
    accessPanel(olive, dark, side, 0.154, 0.153, -1.477, 0.11, 0.214, 0.099);
    const marker = box(0.043, 0.045, 0.091, side * 0.261, -0.072, 1.23);
    marker.rotation.y = -side * 0.223;
    accents.push(marker);

    const x = side * 0.548;
    const engine = solid(
      airframe(
        `${prefix}-engine-${side}`,
        scene,
        [
          [-0.593, 0.173, 0.268, 0.572],
          [-0.444, 0.234, 0.218, 0.643],
          [0.178, 0.236, 0.21, 0.666],
          [0.305, 0.209, 0.227, 0.624],
        ],
        0.56,
      ),
      materials.olive,
    );
    engine.position.x = x;
    olive.push(
      round(0.429, 0.164, x, 0.425, 0.335),
      box(0.158, 0.243, 0.481, side * 0.317, 0.414, -0.087),
      box(0.054, 0.167, 0.28, side * 0.784, 0.443, -0.163),
    );
    dark.push(round(0.329, 0.022, x, 0.425, 0.42), round(0.271, 0.053, x, 0.421, -0.726));
    metal.push(round(0.126, 0.069, x, 0.425, 0.447), round(0.348, 0.202, x, 0.421, -0.62));
    for (let i = 0; i < 3; i++) dark.push(box(0.02, 0.021, 0.214, side * 0.816, 0.399 + i * 0.044, -0.163));
    for (const z of [-0.359, -0.302, -0.245]) {
      dark.push(box(0.13, 0.024, 0.027, x, 0.651 + (z + 0.359) * 0.037, z));
    }
    accents.push(box(0.104, 0.049, 0.098, x, 0.66, 0.09));

    // Broad, nearly level wings and the same paired stores as the Mi-28.
    const wing = solid(
      airframe(`${prefix}-stub-wing-${side}`, scene, [
        [-0.332, 0.559, -0.042, 0.047],
        [-0.259, 0.624, -0.062, 0.068],
        [0.182, 0.624, -0.062, 0.068],
        [0.243, 0.571, -0.037, 0.041],
      ]),
      materials.olive,
    );
    wing.position.set(side * 0.934, 0.096, -0.067);
    wing.rotation.z = -side * 0.023;
    olive.push(box(0.164, 0.153, 0.542, side * 1.516, 0.091, -0.076));
    accents.push(box(0.109, 0.064, 0.028, side * 1.516, 0.093, 0.202));
    wingStores(side);

    const strut = round(0.092, 0.524, side * 0.456, -0.437, 0.026, 'y');
    strut.rotation.z = side * 0.671;
    const brace = round(0.069, 0.583, side * 0.451, -0.439, 0.163, 'y');
    brace.rotation.z = side * 0.56;
    brace.rotation.x = 0.587;
    metal.push(strut, brace);
    const wheel = solid(round(0.349, 0.143, side * 0.609, -0.604, 0.026, 'x'), materials.dark);
    wheel.name = `${prefix}-landing-wheel-${side}`;
    olive.push(round(0.182, 0.157, side * 0.609, -0.604, 0.026, 'x'));
    metal.push(round(0.092, 0.169, side * 0.609, -0.604, 0.026, 'x'));
    wheelFasteners(dark, side, 0.691, -0.604, 0.026, 0.067, 0.026);
    dark.push(round(0.219, 0.082, side * 0.062, -0.661, 1.265, 'x'));
    olive.push(round(0.111, 0.097, side * 0.062, -0.661, 1.265, 'x'));
  }
  metal.push(
    round(0.077, 0.451, 0, -0.451, 1.265, 'y'),
    round(0.124, 0.158, 0, -0.303, 1.265, 'y'),
    round(0.093, 0.186, 0, -0.661, 1.265, 'x'),
  );

  solid(
    airframe(
      `${prefix}-tail-boom`,
      scene,
      [
        [-1.992, 0.103, 0.064, 0.302],
        [-1.614, 0.136, 0.013, 0.309],
        [-0.825, 0.214, -0.176, 0.302],
        [-0.546, 0.292, -0.23, 0.37],
      ],
      0.38,
    ),
    materials.olive,
  );
  solid(
    airframe(
      `${prefix}-tail-fin`,
      scene,
      [
        [-2.124, 0.049, 0.727, 0.854],
        [-2.024, 0.081, 0.151, 0.857],
        [-1.898, 0.085, 0.109, 0.847],
        [-1.531, 0.073, 0.188, 0.277],
      ],
      0.24,
    ),
    materials.olive,
  );
  accents.push(box(0.111, 0.04, 0.216, 0, 0.852, -2.012));
  solid(
    airframe(`${prefix}-tail-plane`, scene, [
      [-1.997, 0.579, 0.239, 0.292],
      [-1.815, 0.675, 0.223, 0.313],
      [-1.6, 0.639, 0.235, 0.298],
    ]),
    materials.olive,
  );
  for (const side of [-1, 1]) {
    const hatch = box(0.033, 0.151, 0.187, side * 0.186, 0.098, -1.087);
    hatch.rotation.y = side * 0.098;
    olive.push(hatch);
    const fin = solid(
      airframe(`${prefix}-tail-fin-${side}`, scene, [
        [-1.969, 0.033, 0.134, 0.484],
        [-1.816, 0.041, 0.111, 0.497],
        [-1.638, 0.037, 0.153, 0.325],
      ]),
      materials.olive,
    );
    fin.position.x = side * 0.629;
    accents.push(box(0.071, 0.035, 0.152, side * 0.629, 0.488, -1.891));
  }

  // This is the one asymmetric fitting. Its muzzle also defines the gameplay anchor.
  const muzzle = [0.54, -0.25, 0.95] as const;
  const length = 0.556;
  const [gunX, gunY, gunZ] = muzzle;
  const gun = solid(round(0.066, length, gunX, gunY, gunZ - length / 2), materials.dark);
  gun.name = `${prefix}-side-cannon`;
  olive.push(box(0.196, 0.186, 0.548, 0.443, -0.209, 0.278));
  metal.push(box(0.117, 0.131, 0.282, gunX, gunY, 0.404), round(0.091, 0.115, gunX, gunY, gunZ - 0.059));

  const shaftZ = lower.position.z;
  metal.push(
    round(0.348, 0.073, 0, 0.743, shaftZ, 'y'),
    round(0.145, upper.position.y - 0.743, 0, (upper.position.y + 0.743) / 2, shaftZ, 'y'),
  );
  batch('fairings', olive, materials.olive);
  batch('fittings', dark, materials.dark);
  batch('hardware', metal, materials.rotor);
  batch('markings', accents, materials.sand);

  // Use each blade's local angle so its cuff and painted tip keep the same phase.
  for (const [layer, pivot] of [
    ['lower', lower],
    ['upper', upper],
  ] as const) {
    const hub = [round(0.254, 0.055, 0, -0.116, 0, 'y'), round(0.217, 0.057, 0, 0.069, 0, 'y')];
    const tips = [];
    for (const blade of pivot.getChildMeshes()) {
      if (!blade.name.includes('-blade-')) continue;
      const angle = blade.rotation.y;
      const x = Math.cos(angle);
      const z = -Math.sin(angle);
      const cuff = box(0.197, 0.09, 0.187, 0.219 * x, 0, 0.219 * z);
      cuff.rotation.y = angle;
      hub.push(cuff, round(0.044, 0.127, 0.122 * x, -0.067, 0.122 * z, 'y'));
      const link = box(0.164, 0.055, 0.078, 0.31 * x, 0.032, 0.31 * z);
      link.rotation.y = angle;
      hub.push(link, round(0.048, 0.044, 0.25 * x, 0.054, 0.25 * z, 'y'));
      const tip = box(0.133, 0.047, 0.186, 1.938 * x, 0, 1.938 * z);
      tip.rotation.y = angle;
      tips.push(tip);
    }
    batch(`main-rotor-${layer}-links`, hub, materials.dark, pivot);
    batch(`main-rotor-${layer}-tips`, tips, materials.sand, pivot);
  }
  return muzzle;
}
