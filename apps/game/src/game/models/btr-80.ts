import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { ScoutBuild, ScoutWeapon } from './scout-vehicles.js';

// The wider space between the inner axles accommodates the two-part troop doors.
const axles = [-0.874, -0.417, 0.235, 0.692] as const;
const doorZ = (axles[1] + axles[2]) / 2;

export function createBtr80(build: ScoutBuild): ScoutWeapon {
  const { scene, materials, id, assemble } = build;
  const { olive, dark, sand, glass = dark, steel = dark, lamp = sand, amber = sand } = materials;
  const { box, round } = airframeDetails(scene);

  // The keel rises to meet the break in the bow. The upper hull slopes inward above the fenders.
  assemble(`hull-${id}`, olive, [
    loft(
      'keel',
      scene,
      [
        [-1.128, 0.358, 0.289, 0.55],
        [-1.026, 0.366, 0.216, 0.55],
        [0.892, 0.366, 0.216, 0.55],
        [1.157, 0.332, 0.459, 0.516],
      ],
      0.195,
    ),
  ]);
  assemble(`upper-hull-${id}`, olive, [
    loft(
      'armor',
      scene,
      [
        [-1.127, 0.487, 0.474, 0.759, 0.55],
        [-1.04, 0.54, 0.469, 0.89, 0.557],
        [0.476, 0.54, 0.469, 0.89, 0.557],
        [0.79, 0.535, 0.469, 0.67, 0.557],
        [0.957, 0.485, 0.469, 0.61, 0.546],
        [1.157, 0.349, 0.46, 0.519, 0.484],
      ],
      0.3,
    ),
  ]);
  const nose = box(0.594, 0.033, 0.304, 0, 0.345, 1.034);
  nose.rotation.x = -0.742;
  assemble(`nose-${id}`, olive, [nose]);

  const panels: Mesh[] = [];
  const fittings: Mesh[] = [];
  const panes: Mesh[] = [];
  const lamps: Mesh[] = [];
  const markers: Mesh[] = [];
  const trim: Mesh[] = [];
  const fenders: Mesh[] = [];
  const hatch = box(0.312, 0.028, 0.172, 0, 0.64, 0.885);
  hatch.rotation.x = 0.346;
  panels.push(hatch, box(0.657, 0.034, 0.047, 0, 0.523, 1.128));
  // Engine louvers sit below the barrel even with the turret facing aft.
  fittings.push(box(0.549, 0.027, 0.314, 0, 0.897, -0.839));
  for (let i = 0; i < 6; i++) panels.push(box(0.55, 0.034, 0.025, 0, 0.917, -0.969 + i * 0.052));
  panels.push(box(0.041, 0.038, 0.314, 0, 0.922, -0.839));
  // The circular waterjet cover breaks up the flat stern.
  fittings.push(round(0.314, 0.042, 0, 0.469, -1.132));
  panels.push(round(0.275, 0.03, 0, 0.469, -1.157), box(0.184, 0.043, 0.032, 0, 0.607, -1.151));

  for (const side of [-1, 1]) {
    const x = side * 0.178;
    const window = box(0.264, 0.026, 0.146, x, 0.793, 0.64);
    window.rotation.x = 0.611;
    const rim = box(0.303, 0.035, 0.189, x, 0.779, 0.633);
    rim.rotation.x = 0.611;
    const visor = box(0.306, 0.04, 0.102, x, 0.865, 0.58);
    visor.rotation.x = 0.206;
    panes.push(window);
    fittings.push(rim);
    panels.push(visor, box(0.069, 0.034, 0.094, x, 0.569, 1.058));
    const hook = CreateTorus('tow', { diameter: 0.08, thickness: 0.022, tessellation: 8 }, scene);
    hook.rotation.x = Math.PI / 2;
    hook.position.set(side * 0.232, 0.415, 1.134);
    trim.push(hook, box(0.032, 0.057, 0.054, side * 0.232, 0.455, 1.115));

    const lightX = side * 0.411;
    panels.push(box(0.159, 0.08, 0.168, lightX, 0.61, 0.854), box(0.162, 0.024, 0.066, lightX, 0.772, 0.888));
    for (const offset of [-0.071, 0.071]) panels.push(box(0.022, 0.142, 0.062, lightX + offset, 0.7, 0.888));
    fittings.push(round(0.121, 0.117, lightX, 0.696, 0.837));
    lamps.push(round(0.095, 0.025, lightX, 0.696, 0.901));
    markers.push(
      round(0.052, 0.036, side * 0.475, 0.615, 0.911),
      box(0.078, 0.052, 0.032, side * 0.418, 0.574, -1.142),
    );
    fittings.push(box(0.113, 0.085, 0.045, side * 0.418, 0.574, -1.119));
    trim.push(box(0.062, 0.047, 0.069, side * 0.256, 0.391, -1.142));

    // Each arch follows the same axle as its tire. Sills taper toward the door step.
    const arch = loft(
      'sill',
      scene,
      [
        [-1.118, 0.083, 0.347, 0.531],
        ...axles.flatMap((z): [number, number, number, number][] => [
          [z - 0.222, 0.098, 0.353, 0.539],
          [z - 0.12, 0.098, 0.457, 0.539],
          [z + 0.12, 0.098, 0.457, 0.539],
          [z + 0.222, 0.098, 0.353, 0.539],
        ]),
        [0.958, 0.066, 0.406, 0.528],
      ],
      0.13,
    );
    arch.position.x = side * 0.456;
    fenders.push(arch);
    panels.push(
      box(0.218, 0.266, 0.241, side * 0.432, 0.394, doorZ),
      box(0.028, 0.241, 0.216, side * 0.554, 0.394, doorZ),
    );
    trim.push(box(0.134, 0.03, 0.251, side * 0.532, 0.25, doorZ));
    const door = box(0.036, 0.189, 0.232, side * 0.518, 0.625, doorZ);
    door.rotation.z = side * 0.451;
    panels.push(door);
    for (const z of [doorZ - 0.077, doorZ + 0.077]) {
      panels.push(box(0.036, 0.04, 0.041, side * 0.574, 0.33, z));
    }
    trim.push(box(0.048, 0.027, 0.083, side * 0.508, 0.672, doorZ));

    for (const z of [-0.86, -0.574, -0.287, 0.057, 0.369]) {
      const surround = box(0.037, 0.094, 0.163, side * 0.46, 0.733, z);
      const port = box(0.019, 0.052, 0.122, side * 0.476, 0.742, z);
      surround.rotation.z = port.rotation.z = side * 0.451;
      panels.push(surround);
      fittings.push(port);
    }
    for (const z of [-0.39, 0.215]) {
      panels.push(box(0.023, 0.022, 0.231, side * 0.549, 0.618, z));
      for (const offset of [-0.103, 0.103])
        panels.push(box(0.066, 0.022, 0.024, side * 0.524, 0.618, z + offset));
    }
    panels.push(
      box(0.277, 0.032, 0.239, x, 0.896, -0.456),
      box(0.037, 0.052, 0.348, side * 0.292, 0.904, -0.845),
    );
    trim.push(box(0.101, 0.022, 0.033, x, 0.916, -0.407));
    for (const z of [-0.556, 0.414]) {
      panels.push(box(0.027, 0.03, 0.125, side * 0.282, 0.943, z));
      for (const offset of [-0.049, 0.049])
        panels.push(box(0.028, 0.059, 0.027, side * 0.282, 0.916, z + offset));
    }
    trim.push(round(0.071, 0.208, side * 0.337, 0.902, -0.99));
    fittings.push(round(0.048, 0.017, side * 0.337, 0.902, -1.094));
  }
  assemble(`fenders-${id}`, olive, fenders);
  assemble(`armor-${id}`, olive, panels);
  assemble(`ports-${id}`, dark, fittings);
  assemble(`windscreens-${id}`, glass, panes);
  assemble(`lamps-${id}`, lamp, lamps);
  assemble(`markers-${id}`, amber, markers);
  assemble(`trim-${id}`, steel, trim);
  addWheels(build);
  return addTurret(build);
}

function addWheels({ scene, id, materials, assemble }: ScoutBuild): void {
  const { box, round } = airframeDetails(scene);
  const radius = 0.21;
  const hubs: Mesh[] = [];
  const steel: Mesh[] = [];
  for (const [index, z] of axles.entries()) {
    steel.push(round(0.073, 0.915, 0, radius, z, 'x'));
    for (const side of [-1, 1]) {
      const x = side * 0.46;
      const tire = [round(0.398, 0.172, x, radius, z, 'x')];
      // Rotate each chevron around the axle after angling the two halves in tire space.
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const radial = Quaternion.RotationAxis(Vector3.Right(), a);
        for (const edge of [-1, 1]) {
          const block = box(
            0.09,
            0.024,
            0.05,
            x + edge * 0.044,
            radius + 0.198 * Math.cos(a),
            z + 0.198 * Math.sin(a),
          );
          block.rotationQuaternion = radial.multiply(Quaternion.RotationAxis(Vector3.Up(), edge * 0.26));
          tire.push(block);
        }
      }
      assemble(`wheel-${id}-${side}-${index + 1}`, materials.dark, tire);
      hubs.push(
        round(0.262, 0.034, side * 0.547, radius, z, 'x'),
        round(0.222, 0.02, side * 0.565, radius, z, 'x'),
      );
      steel.push(round(0.091, 0.032, side * 0.58, radius, z, 'x'));
      for (let lug = 0; lug < 6; lug++) {
        const a = (lug * Math.PI) / 3;
        steel.push(
          box(0.018, 0.024, 0.024, side * 0.577, radius + 0.083 * Math.sin(a), z + 0.083 * Math.cos(a)),
        );
      }
    }
  }
  assemble(`rims-${id}`, materials.olive, hubs);
  assemble(`axles-${id}`, materials.steel ?? materials.dark, steel);
}

function addTurret({ scene, id, materials, assemble, root }: ScoutBuild): ScoutWeapon {
  const { box, round } = airframeDetails(scene);
  const swivel = new TransformNode(`scout-swivel-${id}`, scene);
  swivel.parent = root;
  swivel.position.set(0, 0.91, 0.04);
  const bore = 0.22;
  const reach = 1.01;
  const shell = CreateCylinder(
    'turret',
    { height: 0.223, diameterTop: 0.356, diameterBottom: 0.566, tessellation: 16 },
    scene,
  );
  shell.position.y = 0.127;
  assemble(
    `turret-${id}`,
    materials.olive,
    [
      shell,
      round(0.606, 0.06, 0, 0, 0, 'y'),
      box(0.206, 0.197, 0.133, 0, 0.163, 0.203),
      round(0.163, 0.037, -0.084, 0.247, -0.034, 'y'),
      round(0.068, 0.075, -0.084, 0.281, -0.034, 'y'),
    ],
    swivel,
  );
  assemble(
    `cupola-${id}`,
    materials.dark,
    [
      box(0.102, 0.085, 0.12, 0.068, 0.279, 0.078),
      box(0.159, 0.146, 0.109, 0, bore, 0.272),
      round(0.12, 0.168, 0, bore, 0.393),
      round(0.081, 0.096, 0, bore, reach - 0.049),
    ],
    swivel,
  );
  const vents = [box(0.068, 0.049, 0.018, 0.068, 0.279, 0.14)];
  for (const z of [0.358, 0.408, 0.458]) {
    vents.push(round(0.025, 0.122, 0, bore, z, 'x'));
  }
  assemble(`sight-${id}`, materials.glass ?? materials.dark, vents, swivel);
  const start = 0.311;
  assemble(
    `barrel-${id}`,
    materials.steel ?? materials.dark,
    [round(0.056, reach - start, 0, bore, (start + reach) / 2)],
    swivel,
  );
  const weaponAnchor = new TransformNode(`scout-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = swivel;
  weaponAnchor.position.set(0, bore, reach);
  return {
    swivel,
    weaponAnchor,
    weaponHeight: swivel.position.y + bore,
    windupPosition: new Vector3(0, bore, 0.39),
  };
}
