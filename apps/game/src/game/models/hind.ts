import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTube } from '@babylonjs/core/Meshes/Builders/tubeBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe, airframeDetails } from './airframe.js';
import type { BuildContext } from './enemy-helicopters.js';

/** Rebuild the Hind around one centerline, with the tail rotor offset on its fin. */
export function addHindAirframe(
  context: BuildContext,
  mainRotor: TransformNode,
  tailRotor: TransformNode,
): void {
  const { scene, body, materials, solid, transparent } = context;
  const prefix = `${context.prefix}-mi24`;
  const { box, round } = airframeDetails(scene);
  const olive: Mesh[] = [];
  const dark: Mesh[] = [];
  const accents: Mesh[] = [];

  // Small fittings share a draw call per finish and pivot.
  function batch(name: string, parts: Mesh[], material: StandardMaterial, parent = body): void {
    const mesh = Mesh.MergeMeshes(parts, true);
    if (!mesh) throw new Error(`Could not assemble Hind ${name}`);
    mesh.name = `${prefix}-${name}`;
    solid(mesh, material, parent);
  }

  solid(
    airframe(
      `${prefix}-cabin`,
      scene,
      [
        [-0.94, 0.27, -0.18, 0.36],
        [-0.65, 0.455, -0.39, 0.51],
        [-0.49, 0.49, -0.43, 0.54],
        [0.61, 0.49, -0.43, 0.48],
        [0.81, 0.4, -0.36, 0.33],
      ],
      0.39,
    ),
    materials.olive,
  );
  solid(
    airframe(
      `${prefix}-fuselage`,
      scene,
      [
        [0.55, 0.405, -0.42, 0.52],
        [0.78, 0.425, -0.417, 0.405],
        [1.12, 0.37, -0.405, 0.18],
        [1.45, 0.295, -0.343, 0.087],
        [1.56, 0.228, -0.302, 0.03],
        [1.63, 0.158, -0.25, -0.045],
      ],
      0.5,
    ),
    materials.olive,
  );

  // Follow each bubble's curved glazing with a transverse armored frame.
  for (const [station, y, z, width, height, length] of [
    ['front', 0.085, 1.173, 0.299, 0.31, 0.37],
    ['rear', 0.337, 0.799, 0.331, 0.346, 0.363],
  ] as const) {
    const glass = transparent(
      CreateSphere(`${prefix}-cockpit-${station}`, { diameter: 2, segments: 12 }, scene),
      materials.glass,
    );
    glass.scaling.set(width, height, length);
    glass.position.set(0, y, z);
    for (const offset of [-0.32, 0.43]) {
      const radius = Math.sqrt(1 - offset * offset);
      const path = Array.from({ length: 23 }, (_, index) => {
        const angle = ((index - 3) * Math.PI) / 16;
        return new Vector3(
          width * radius * Math.cos(angle),
          y + height * radius * Math.sin(angle),
          z + length * offset,
        );
      });
      olive.push(CreateTube('canopy-frame', { path, radius: 0.021, tessellation: 6 }, scene));
    }
  }
  olive.push(box(0.31, 0.097, 0.16, 0, -0.02, 1.555), round(0.38, 0.15, 0, 0.84, 0.06, 'y'));
  dark.push(
    round(0.123, 0.075, -0.073, -0.155, 1.638),
    round(0.085, 0.075, 0.075, -0.18, 1.637),
    round(0.15, 0.22, 0, 0.952, 0.06, 'y'),
  );
  accents.push(box(0.063, 0.036, 0.028, 0.079, -0.095, 1.63));
  for (const [index, z] of [0.532, 0.366, 0.2, 0.034].entries()) {
    batch(
      `cabin-window-${index}`,
      [-1, 1].map((side) => box(0.022, 0.19, 0.126, side * 0.49, 0.077, z)),
      materials.dark,
    );
  }

  // Twin circular intakes above the canopies, and a short exhaust on each shoulder.
  solid(
    airframe(
      `${prefix}-gearbox`,
      scene,
      [
        [-0.79, 0.225, 0.27, 0.455],
        [-0.45, 0.391, 0.315, 0.755],
        [-0.1, 0.43, 0.358, 0.837],
        [0.34, 0.36, 0.407, 0.8],
        [0.45, 0.309, 0.422, 0.755],
      ],
      0.42,
    ),
    materials.olive,
  );
  const noseGearZ = 1.046;
  const noseGear = [round(0.069, 0.366, 0, -0.519, noseGearZ, 'y')];
  for (const side of [-1, 1]) {
    const x = side * 0.249;
    const engine = solid(
      airframe(
        `${prefix}-engine-${side}`,
        scene,
        [
          [-0.65, 0.18, 0.302, 0.606],
          [-0.39, 0.258, 0.323, 0.733],
          [0.3, 0.248, 0.369, 0.828],
          [0.455, 0.211, 0.405, 0.793],
        ],
        0.54,
      ),
      materials.olive,
    );
    engine.position.x = x;
    olive.push(round(0.418, 0.16, x, 0.605, 0.473), round(0.113, 0.053, x, 0.605, 0.57));
    dark.push(round(0.33, 0.024, x, 0.605, 0.554), round(0.189, 0.19, side * 0.515, 0.506, -0.471, 'x'));
    olive.push(round(0.228, 0.105, side * 0.515, 0.506, -0.471, 'x'));
    for (let i = 0; i < 4; i++) dark.push(box(0.024, 0.107, 0.027, side * 0.503, 0.549, -0.17 + i * 0.063));
    olive.push(box(0.036, 0.49, 0.276, side * 0.49, -0.025, -0.201));
    dark.push(box(0.028, 0.077, 0.023, side * 0.514, 0.047, -0.108));

    // The stores stay vertical under the downward-sloping wings.
    const wing = solid(
      airframe(`${prefix}-stub-wing-${side}`, scene, [
        [-0.26, 0.509, -0.033, 0.042],
        [-0.174, 0.586, -0.067, 0.066],
        [0.17, 0.586, -0.067, 0.066],
        [0.259, 0.545, -0.037, 0.037],
      ]),
      materials.olive,
    );
    wing.position.set(side * 0.996, 0.035, -0.305);
    wing.rotation.z = -side * 0.22;
    const podX = side * 1.038;
    olive.push(box(0.123, 0.202, 0.28, podX, -0.099, -0.275));
    const pod = solid(round(0.317, 0.816, podX, -0.319, -0.24), materials.rotor);
    pod.name = `${prefix}-weapon-pod-${side}`;
    olive.push(round(0.321, 0.056, podX, -0.319, 0.131), round(0.321, 0.056, podX, -0.319, -0.59));
    dark.push(round(0.074, 0.022, podX, -0.319, 0.172));
    for (let tube = 0; tube < 8; tube++) {
      const angle = (tube * Math.PI) / 4;
      dark.push(round(0.057, 0.022, podX + Math.cos(angle) * 0.103, -0.319 + Math.sin(angle) * 0.103, 0.172));
    }
    olive.push(box(0.168, 0.224, 0.353, side * 1.493, -0.163, -0.287));
    accents.push(box(0.092, 0.047, 0.052, side * 1.493, -0.066, -0.045));
    for (const offset of [1.423, 1.565]) {
      dark.push(round(0.123, 0.72, side * offset, -0.304, -0.23));
      accents.push(round(0.1, 0.066, side * offset, -0.304, 0.14));
    }

    const strut = round(0.082, 0.47, side * 0.521, -0.454, -0.083, 'y');
    strut.rotation.z = side * 0.535;
    const brace = box(0.061, 0.521, 0.064, side * 0.52, -0.453, 0.044);
    brace.rotation.z = side * 0.49;
    brace.rotation.x = 0.56;
    dark.push(strut, brace);
    const wheel = solid(round(0.323, 0.137, side * 0.655, -0.62, -0.083, 'x'), materials.dark);
    wheel.name = `${prefix}-landing-wheel-${side}`;
    olive.push(round(0.169, 0.16, side * 0.655, -0.62, -0.083, 'x'));
    noseGear.push(round(0.208, 0.082, side * 0.058, -0.671, noseGearZ, 'x'));
    olive.push(round(0.102, 0.095, side * 0.058, -0.671, noseGearZ, 'x'));
  }
  batch('nose-gear', noseGear, materials.dark);
  olive.push(round(0.288, 0.116, 0, -0.374, 1.4, 'y'));

  solid(
    airframe(
      `${prefix}-tail-boom`,
      scene,
      [
        [-1.912, 0.086, 0.135, 0.34],
        [-1.633, 0.118, 0.11, 0.353],
        [-1.101, 0.181, 0.013, 0.367],
        [-0.716, 0.266, -0.135, 0.411],
      ],
      0.52,
    ),
    materials.olive,
  );
  solid(
    airframe(`${prefix}-tail-fin`, scene, [
      [-2.034, 0.047, 0.709, 0.788],
      [-1.894, 0.082, 0.201, 0.788],
      [-1.763, 0.082, 0.181, 0.675],
      [-1.506, 0.073, 0.185, 0.31],
    ]),
    materials.olive,
  );
  solid(
    airframe(`${prefix}-tail-plane`, scene, [
      [-1.613, 0.534, 0.126, 0.176],
      [-1.43, 0.559, 0.111, 0.191],
      [-1.342, 0.473, 0.126, 0.176],
    ]),
    materials.olive,
  );
  accents.push(round(0.058, 0.04, 0, 0.795, -1.92, 'y'));
  batch('fairings', olive, materials.olive);
  batch('fittings', dark, materials.dark);
  batch('markings', accents, materials.sand);

  const mainTips = Array.from({ length: 5 }, (_, index) => {
    const angle = (index * 2 * Math.PI) / 5;
    const tip = box(0.106, 0.047, 0.187, 2.003 * Math.cos(angle), 0, -2.003 * Math.sin(angle));
    tip.rotation.y = angle;
    return tip;
  });
  const tailTips = Array.from({ length: 3 }, (_, index) => {
    const angle = (index * 2 * Math.PI) / 3;
    const tip = box(0.076, 0.064, 0.076, 0, 0.364 * Math.cos(angle), 0.364 * Math.sin(angle));
    tip.rotation.x = angle;
    return tip;
  });
  batch('main-tips', mainTips, materials.sand, mainRotor);
  batch('tail-tips', tailTips, materials.sand, tailRotor);
}
