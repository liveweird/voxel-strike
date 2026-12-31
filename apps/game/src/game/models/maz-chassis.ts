import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import type { Mesh } from '@babylonjs/core/Meshes/mesh.js';

import { airframeDetails, panelLoft as loft } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { addOffroadWheels } from './offroad-wheels.js';
import type { Assembly } from './tracked-parts.js';

const sides = [-1, 1] as const;
// Short overhangs and a forward rear tandem keep the enlarged truck inside its 1.75-unit pad.
const axles = [-1.15, -0.615, 0.38, 0.915] as const;
export const rearAxleCenter = (axles[0] + axles[1]) / 2;

// The two heavy trucks share their frame, running gear and lighting, but carry different equipment.
export function addMazChassis(
  context: BuildContext,
  assemble: Assembly,
  { deck, shelter, vents }: { deck: Mesh[]; shelter: Mesh[]; vents: Mesh[] },
): void {
  const { scene, materials } = context;
  addOffroadWheels(context, assemble, axles, 0.875);
  const { olive, dark, steel = dark, lamp = materials.sand, amber = materials.sand } = materials;
  const { box, round } = airframeDetails(scene);
  const hull = [
    box(0.78, 0.24, 2.994, 0, 0.373, 0),
    box(1.102, 0.086, 2.96, 0, 0.543, 0),
    box(1.09, 0.145, 0.157, 0, 0.314, 1.41),
    box(1.092, 0.099, 0.077, 0, 0.424, -1.446),
    ...deck,
  ];
  const trim: Mesh[] = [],
    recesses: Mesh[] = [],
    lamps: Mesh[] = [],
    markers: Mesh[] = [];
  for (const side of sides) {
    const x = side * 0.47;
    for (const start of [axles[0], axles[2]]) {
      const fender = loft(
        'fender',
        scene,
        [
          [start - 0.306, 0.119, 0.35, 0.456],
          [start - 0.169, 0.119, 0.502, 0.59],
          [start + 0.704, 0.119, 0.502, 0.59],
          [start + 0.841, 0.119, 0.35, 0.456],
        ],
        0.085,
      );
      fender.position.x = x;
      hull.push(fender);
    }
    for (const z of [-0.287, -0.034]) {
      hull.push(box(0.234, 0.236, 0.239, x, 0.39, z), box(0.252, 0.049, 0.243, x, 0.495, z));
      for (const dz of [-0.066, 0.066]) hull.push(box(0.027, 0.071, 0.031, side * 0.595, 0.469, z + dz));
    }
    hull.push(box(0.204, 0.069, 0.505, x, 0.239, -0.16));
    hull.push(box(0.14, 0.037, 0.092, side * 0.342, 0.598, -0.235));
    const light = side * 0.425;
    hull.push(box(0.179, 0.189, 0.089, light, 0.472, 1.438));
    recesses.push(round(0.122, 0.048, light, 0.49, 1.476));
    lamps.push(round(0.096, 0.022, light, 0.49, 1.503));
    markers.push(round(0.055, 0.042, light, 0.401, 1.493), box(0.122, 0.055, 0.029, light, 0.423, -1.486));
    const tow = CreateTorus('tow', { diameter: 0.108, thickness: 0.029, tessellation: 12 }, scene);
    tow.position.set(side * 0.223, 0.308, 1.552);
    tow.rotation.x = Math.PI / 2;
    trim.push(tow);
    hull.push(box(0.128, 0.046, 0.074, side * 0.223, 0.363, 1.514));
    hull.push(box(0.068, 0.054, 0.068, light, 0.606, -1.422));
  }
  assemble('chassis', olive, hull);
  assemble('shelter', olive, shelter);
  assemble('vents', dark, vents);
  assemble('tow-eyes', steel, trim);
  assemble('recesses', dark, recesses);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
}
