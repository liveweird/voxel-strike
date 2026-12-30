import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe } from './airframe.js';
import type { BuildContext } from './enemy-helicopters.js';
import { milDetails } from './mil-details.js';

/** The two armored stations sit on a narrow spine between the engine pods. */
export function addHavocAirframe(
  context: BuildContext,
  mainRotor: TransformNode,
  tailRotor: TransformNode,
): void {
  const { scene, materials, solid, transparent } = context;
  const prefix = `${context.prefix}-mi28`;
  const { box, round, batch, rotorTips } = milDetails(context, prefix);
  const olive: Mesh[] = [];
  const dark: Mesh[] = [];
  const metal: Mesh[] = [];
  const accents: Mesh[] = [];

  solid(
    airframe(
      `${prefix}-fuselage`,
      scene,
      [
        [-0.88, 0.21, -0.116, 0.28],
        [-0.53, 0.322, -0.328, 0.484],
        [-0.2, 0.358, -0.4, 0.54],
        [0.545, 0.355, -0.402, 0.485],
        [0.705, 0.349, -0.39, 0.234],
        [1.18, 0.314, -0.31, 0.196],
        [1.417, 0.229, -0.218, 0.12],
      ],
      0.37,
    ),
    materials.olive,
  );

  // The windscreens rake forward, with raised frames following each pane.
  for (const [station, back, base, halfWidth, height] of [
    ['front', 0.608, 0.165, 0.26, 0.321],
    ['rear', 0.05, 0.445, 0.273, 0.344],
  ] as const) {
    const roof = base + height;
    const edge = back + 0.316;
    const sill = back + 0.559;
    transparent(
      airframe(
        `${prefix}-cockpit-${station}`,
        scene,
        [
          [back, halfWidth, base, roof],
          [edge, halfWidth, base, roof],
          [sill, halfWidth, base, base + 0.031],
        ],
        0.085,
      ),
      materials.glass,
    );
    olive.push(
      box(halfWidth * 2 + 0.039, 0.042, 0.356, 0, roof + 0.006, back + 0.15),
      box(halfWidth * 2 + 0.046, height + 0.021, 0.068, 0, base + height / 2, back),
      box(halfWidth * 2 + 0.05, 0.07, 0.575, 0, base - 0.007, back + 0.29),
    );
    for (const side of [-1, 1]) {
      const rail = box(
        0.048,
        Math.hypot(sill - edge, height) + 0.018,
        0.049,
        side * halfWidth,
        base + height / 2 + 0.014,
        (edge + sill) / 2,
      );
      rail.rotation.x = -Math.atan2(sill - edge, height);
      olive.push(rail);
    }
  }

  // Blunt nose, underslung optic and the turret's mounting collar.
  const radome = solid(
    CreateSphere(`${prefix}-nose-radome`, { diameter: 2, segments: 10 }, scene),
    materials.rotor,
  );
  radome.position.set(0, -0.009, 1.439);
  radome.scaling.set(0.219, 0.173, 0.315);
  metal.push(round(0.351, 0.176, 0, -0.009, 1.367));
  const sight = solid(CreateSphere(`${prefix}-optic`, { diameter: 2, segments: 8 }, scene), materials.olive);
  sight.position.set(0, -0.258, 1.414);
  sight.scaling.set(0.167, 0.161, 0.153);
  dark.push(round(0.198, 0.05, 0, -0.255, 1.534));
  const lens = transparent(round(0.144, 0.029, 0, -0.255, 1.56), materials.glass);
  lens.name = `${prefix}-optic-lens`;
  olive.push(round(0.294, 0.165, 0, -0.327, 1.16, 'y'));

  metal.push(round(0.091, 0.111, 0, -0.52, 1.782), round(0.117, 0.14, 0, -0.52, 1.334));
  solid(
    airframe(
      `${prefix}-gearbox`,
      scene,
      [
        [-0.659, 0.195, 0.199, 0.47],
        [-0.359, 0.298, 0.327, 0.802],
        [0.073, 0.294, 0.359, 0.823],
      ],
      0.32,
    ),
    materials.olive,
  );
  metal.push(round(0.387, 0.086, 0, 0.844, -0.035, 'y'), round(0.167, 0.234, 0, 0.98, -0.035, 'y'));

  for (const side of [-1, 1]) {
    const x = side * 0.574;
    const engine = solid(
      airframe(
        `${prefix}-engine-${side}`,
        scene,
        [
          [-0.71, 0.172, 0.328, 0.581],
          [-0.522, 0.245, 0.243, 0.699],
          [0.172, 0.25, 0.233, 0.731],
          [0.358, 0.221, 0.265, 0.689],
        ],
        0.56,
      ),
      materials.olive,
    );
    engine.position.x = x;
    olive.push(box(0.188, 0.246, 0.516, side * 0.319, 0.452, -0.103));
    olive.push(round(0.457, 0.171, x, 0.48, 0.39), round(0.32, 0.135, side * 0.797, 0.46, -0.483, 'x'));
    dark.push(round(0.354, 0.023, x, 0.48, 0.478), round(0.235, 0.107, side * 0.908, 0.46, -0.483, 'x'));
    metal.push(round(0.139, 0.067, x, 0.48, 0.51), round(0.284, 0.092, side * 0.894, 0.46, -0.483, 'x'));
    for (let vent = 0; vent < 4; vent++)
      dark.push(box(0.021, 0.139, 0.033, side * 0.824, 0.46, -0.205 + vent * 0.079));
    olive.push(
      box(0.051, 0.215, 0.333, side * 0.341, -0.024, 0.783),
      box(0.109, 0.142, 0.324, side * 0.279, -0.035, 1.229),
    );
    accents.push(box(0.025, 0.051, 0.098, side * 0.335, -0.028, 1.288));

    const wing = solid(
      airframe(`${prefix}-stub-wing-${side}`, scene, [
        [-0.343, 0.54, -0.048, 0.048],
        [-0.258, 0.608, -0.065, 0.069],
        [0.124, 0.608, -0.065, 0.069],
        [0.2, 0.565, -0.036, 0.043],
      ]),
      materials.olive,
    );
    wing.position.set(side * 0.907, 0.115, -0.11);
    wing.rotation.z = -side * 0.052;
    olive.push(box(0.158, 0.159, 0.411, side * 1.478, 0.093, -0.128));
    accents.push(box(0.098, 0.063, 0.034, side * 1.478, 0.102, 0.086));

    const podX = side * 0.971;
    olive.push(box(0.158, 0.17, 0.313, podX, -0.014, -0.149));
    const pod = solid(round(0.32, 0.827, podX, -0.233, -0.146), materials.rotor);
    pod.name = `${prefix}-weapon-pod-${side}`;
    olive.push(round(0.333, 0.047, podX, -0.233, 0.26), round(0.333, 0.043, podX, -0.233, -0.527));
    dark.push(round(0.067, 0.022, podX, -0.233, 0.291));
    for (let tube = 0; tube < 8; tube++) {
      const angle = (Math.PI * tube) / 4;
      dark.push(round(0.057, 0.022, podX + Math.cos(angle) * 0.103, -0.233 + Math.sin(angle) * 0.103, 0.291));
    }
    olive.push(box(0.204, 0.141, 0.297, side * 1.371, -0.035, -0.165));
    // Each saddle wraps both rows of tubes and connects them to the pylon.
    for (const z of [-0.268, -0.04]) metal.push(box(0.246, 0.218, 0.044, side * 1.374, -0.202, z));
    for (const offset of [1.307, 1.44]) {
      for (const y of [-0.156, -0.278]) {
        dark.push(round(0.117, 0.82, side * offset, y, -0.115));
        olive.push(round(0.119, 0.055, side * offset, y, 0.241));
        accents.push(round(0.082, 0.047, side * offset, y, 0.304));
      }
    }

    const strut = round(0.091, 0.535, side * 0.431, -0.432, 0.484, 'y');
    strut.rotation.z = side * 0.716;
    const brace = round(0.075, 0.658, side * 0.421, -0.428, 0.305, 'y');
    brace.rotation.z = side * 0.607;
    brace.rotation.x = -0.75;
    metal.push(strut, brace);
    const wheel = solid(round(0.354, 0.149, side * 0.61, -0.607, 0.484, 'x'), materials.dark);
    wheel.name = `${prefix}-landing-wheel-${side}`;
    olive.push(round(0.187, 0.165, side * 0.61, -0.607, 0.484, 'x'));
    metal.push(round(0.083, 0.177, side * 0.61, -0.607, 0.484, 'x'));
  }

  solid(
    airframe(
      `${prefix}-tail-boom`,
      scene,
      [
        [-1.905, 0.1, -0.033, 0.197],
        [-1.435, 0.126, -0.068, 0.216],
        [-0.868, 0.215, -0.159, 0.292],
        [-0.534, 0.286, -0.245, 0.367],
      ],
      0.41,
    ),
    materials.olive,
  );
  solid(
    airframe(`${prefix}-tail-fin`, scene, [
      [-2.083, 0.057, 0.674, 0.841],
      [-1.942, 0.087, 0.083, 0.855],
      [-1.811, 0.088, 0.044, 0.813],
      [-1.471, 0.077, 0.106, 0.173],
    ]),
    materials.olive,
  );
  solid(
    airframe(`${prefix}-tail-plane`, scene, [
      [-1.78, 0.527, 0.14, 0.212],
      [-1.579, 0.551, 0.134, 0.216],
      [-1.473, 0.483, 0.141, 0.201],
    ]),
    materials.olive,
  );
  const tailWheel = solid(round(0.211, 0.104, 0, -0.335, -1.682, 'x'), materials.dark);
  tailWheel.name = `${prefix}-tail-wheel`;
  metal.push(round(0.084, 0.373, 0, -0.161, -1.682, 'y'));
  olive.push(round(0.107, 0.12, 0, -0.335, -1.682, 'x'));
  accents.push(round(0.067, 0.054, 0, 0.86, -1.949, 'y'));

  batch('fairings', olive, materials.olive);
  batch('fittings', dark, materials.dark);
  batch('hardware', metal, materials.rotor);
  batch('markings', accents, materials.sand);
  rotorTips(mainRotor, tailRotor, 4);
}
