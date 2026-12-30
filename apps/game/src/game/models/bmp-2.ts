import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';

import { airframe as loft, airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';

type Assembly = (name: string, material: Material, pieces: Mesh[], parent?: TransformNode) => void;

export function buildBmp2(context: BuildContext): readonly TransformNode[] {
  const { scene, prefix, part, materials } = context;
  const { olive, dark, sand, steel = dark, lamp = sand, amber = sand, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  // Merge fittings in hull or turret space before attaching them to the rig.
  const assemble: Assembly = (name, material, pieces, parent) => {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble BMP-2 ${name}`);
    mesh.name = `${prefix}-${name}`;
    part(mesh, material, parent);
  };
  assemble('hull', olive, [
    loft(
      'keel',
      scene,
      [
        [-1.278, 0.392, 0.236, 0.581],
        [-1.16, 0.41, 0.178, 0.59],
        [0.98, 0.41, 0.178, 0.59],
        [1.365, 0.424, 0.465, 0.529],
      ],
      0.18,
    ),
  ]);
  assemble('troop-deck', olive, [
    loft(
      'deck',
      scene,
      [
        [-1.274, 0.54, 0.504, 0.798, 0.59],
        [-1.22, 0.563, 0.503, 0.832, 0.595],
        [0.336, 0.563, 0.503, 0.832, 0.595],
        [0.814, 0.55, 0.49, 0.728, 0.572],
        [1.365, 0.508, 0.466, 0.529, 0.485],
      ],
      0.185,
    ),
  ]);
  const lower = box(0.644, 0.041, 0.409, 0, 0.323, 1.18);
  lower.rotation.x = -0.64;
  assemble('sloped-upper-hull', olive, [lower]);
  const panels: Mesh[] = [];
  const hatches: Mesh[] = [];
  const darkParts: Mesh[] = [];
  const hardware: Mesh[] = [];
  const lamps: Mesh[] = [];
  const markers: Mesh[] = [];
  const panes: Mesh[] = [];
  // Trim vane and engine louvers follow the two pitches of the upper glacis.
  function slope(width: number, height: number, depth: number, x: number, z: number, offset: number) {
    const forward = z > 0.814;
    const gradient = forward ? 0.199 / 0.551 : 0.104 / 0.478;
    const piece = box(width, height, depth, x, 0.728 - (z - 0.814) * gradient + offset, z);
    piece.rotation.x = Math.atan(gradient);
    return piece;
  }
  panels.push(slope(0.832, 0.031, 0.532, 0, 1.089, 0.012));
  for (let i = 0; i < 5; i++) panels.push(slope(0.764, 0.027, 0.028, 0, 0.861 + i * 0.084, 0.036));
  for (const x of [-0.333, 0, 0.333]) panels.push(slope(0.064, 0.046, 0.09, x, 1.3, 0.032));
  darkParts.push(slope(0.381, 0.033, 0.31, -0.246, 0.6, 0.015));
  for (let i = 0; i < 8; i++) panels.push(slope(0.396, 0.029, 0.021, -0.246, 0.459 + i * 0.04, 0.036));
  panels.push(slope(0.304, 0.054, 0.254, 0.258, 0.612, 0.02), box(0.214, 0.089, 0.151, 0.258, 0.825, 0.604));
  panes.push(box(0.163, 0.048, 0.024, 0.258, 0.829, 0.679), box(0.019, 0.046, 0.089, 0.365, 0.83, 0.608));

  for (const side of [-1, 1]) {
    const x = side * 0.516;
    panels.push(box(0.232, 0.058, 2.351, x, 0.548, -0.064));
    const guard = box(0.222, 0.058, 0.249, x, 0.529, 1.22);
    guard.rotation.x = 0.175;
    panels.push(guard);
    for (let i = 0; i < 8; i++) {
      const z = -1.091 + i * 0.294;
      darkParts.push(box(0.041, 0.136, 0.283, side * 0.624, 0.471, z));
      hardware.push(round(0.029, 0.019, side * 0.648, 0.502, z + 0.101, 'x'));
    }
    const light = side * 0.503;
    panels.push(box(0.161, 0.075, 0.141, light, 0.59, 1.183), box(0.159, 0.019, 0.053, light, 0.745, 1.2));
    for (const dx of [-0.071, 0.071]) panels.push(box(0.018, 0.138, 0.052, light + dx, 0.68, 1.2));
    darkParts.push(round(0.123, 0.106, light, 0.679, 1.17));
    lamps.push(round(0.094, 0.028, light, 0.679, 1.224));
    markers.push(
      round(0.047, 0.031, side * 0.584, 0.619, 1.224),
      box(0.066, 0.043, 0.033, side * 0.491, 0.556, -1.286),
    );
    const tow = CreateTorus('tow', { diameter: 0.088, thickness: 0.023, tessellation: 8 }, scene);
    tow.position.set(side * 0.314, 0.389, 1.308);
    tow.rotation.x = Math.PI / 2;
    hardware.push(tow);
    panels.push(box(0.062, 0.04, 0.087, side * 0.314, 0.433, 1.302));
    // The aft troop compartment has paired roof hatches and outward-opening doors.
    hatches.push(
      box(0.366, 0.037, 0.537, side * 0.214, 0.837, -0.884),
      box(0.326, 0.526, 0.063, side * 0.175, 0.526, -1.276),
    );
    for (const z of [-1.124, -0.644]) {
      panels.push(box(0.067, 0.041, 0.06, side * 0.342, 0.855, z));
    }
    hardware.push(box(0.084, 0.027, 0.035, side * 0.089, 0.569, -1.311));
    for (const y of [0.365, 0.673]) panels.push(box(0.066, 0.052, 0.044, side * 0.34, y, -1.308));
    for (const z of [-1.071, -0.845, -0.619]) {
      const rim = round(0.105, 0.042, side * 0.514, 0.718, z, 'x');
      const port = round(0.068, 0.024, side * 0.534, 0.726, z, 'x');
      rim.rotation.z = port.rotation.z = Math.PI / 2 + side * 0.414;
      panels.push(rim);
      darkParts.push(port);
    }
    for (const z of [-1.109, -0.603, 0.36]) {
      panels.push(box(0.027, 0.027, 0.146, side * 0.438, 0.88, z));
      for (const dz of [-0.06, 0.06]) panels.push(box(0.028, 0.075, 0.027, side * 0.438, 0.849, z + dz));
    }
  }
  assemble('rear-hatch', olive, hatches);
  assemble('armor', olive, panels);
  assemble('skirts', dark, darkParts);
  assemble('hardware', steel, hardware);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
  assemble('periscopes', glass, panes);
  addRunningGear(context, assemble);
  return [addTurret(context, assemble)];
}

// Outside edge of the belt in (forward, height) coordinates, from the ground to the upper run.
// Both ends climb from the level row of road wheels onto the raised sprocket and idler.
const climb = [
  [0.8, 0],
  [0.887, 0.019],
  [1.183, 0.163],
  [1.243, 0.231],
  [1.267, 0.32],
  [1.241, 0.409],
  [1.177, 0.475],
  [1.09, 0.5],
] as const;
const belt = [...climb, ...climb.map(([z, y]) => [-z, y] as const).reverse()];

function addRunningGear({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const rims: Mesh[] = [];
  const runningGear: Mesh[] = [];
  // An exact binary fraction keeps the merged tread vertices at Y = 0 in Float32.
  const linkThickness = 3 / 128;
  for (const side of [-1, 1]) {
    const x = side * 0.51;
    const track: Mesh[] = [];
    for (const [index, [z, y]] of belt.entries()) {
      const [endZ, endY] = belt[(index + 1) % belt.length]!;
      const dz = endZ - z,
        dy = endY - y;
      const length = Math.hypot(dz, dy);
      // The local Y axis points into the loop. Overlap the band at each joint.
      function segment(t: number, inset: number, width: number, thickness: number, depth: number): Mesh {
        const mesh = box(
          width,
          thickness,
          depth,
          x,
          y + dy * t + (dz / length) * inset,
          z + dz * t - (dy / length) * inset,
        );
        mesh.rotation.x = -Math.atan2(dy, dz);
        return mesh;
      }
      track.push(segment(0.5, 0.031, 0.197, 0.038, length + 0.014));
      const count = Math.max(1, Math.round(length / 0.083));
      for (let j = 0; j < count; j++) {
        track.push(
          segment((j + 0.5) / count, linkThickness / 2, 0.217, linkThickness, (length / count) * 0.76),
        );
      }
    }
    for (let i = 0; i < 6; i++) {
      const z = (i - 2.5) * 0.315;
      const y = 0.193;
      assemble(`road-wheel-${side}-${i + 1}`, materials.dark, [round(0.292, 0.17, x, y, z, 'x')]);
      rims.push(round(0.235, 0.034, side * 0.596, y, z, 'x'), round(0.086, 0.045, side * 0.617, y, z, 'x'));
      for (let lug = 0; lug < 6; lug++) {
        const angle = (lug * Math.PI) / 3;
        runningGear.push(
          box(0.016, 0.022, 0.022, side * 0.614, y + 0.079 * Math.cos(angle), z + 0.079 * Math.sin(angle)),
        );
      }
    }
    for (const z of [-1.086, 1.086]) {
      runningGear.push(round(0.268, 0.166, x, 0.319, z, 'x'));
      rims.push(
        round(z > 0 ? 0.221 : 0.25, 0.047, side * 0.593, 0.319, z, 'x'),
        round(0.096, 0.04, side * 0.616, 0.319, z, 'x'),
      );
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const tooth = box(
        0.049,
        0.039,
        0.037,
        side * 0.593,
        0.319 + 0.12 * Math.cos(a),
        1.086 + 0.12 * Math.sin(a),
      );
      tooth.rotation.x = a;
      rims.push(tooth);
    }
    // Backing plate ties the wheel centers to the lower hull.
    runningGear.push(
      box(0.069, 0.165, 1.84, side * 0.411, 0.254, 0),
      box(0.066, 0.134, 2.218, side * 0.414, 0.328, 0),
    );
    assemble(`track-${side}`, materials.steel ?? materials.dark, track);
  }
  assemble('wheel-hubs', materials.olive, rims);
  assemble('running-gear', materials.dark, runningGear);
}

function addTurret({ scene, prefix, swivel, materials }: BuildContext, assemble: Assembly): TransformNode {
  const { olive, dark, steel = dark, glass = dark } = materials;
  const { box, round } = airframeDetails(scene);
  swivel.position.set(0, 0.82, -0.08);
  const shell = CreateCylinder(
    'shell',
    { height: 0.233, diameterTop: 0.601, diameterBottom: 0.875, tessellation: 16 },
    scene,
  );
  shell.position.y = 0.158;
  const armor = [
    shell,
    round(0.901, 0.055, 0, 0.035, 0, 'y'),
    round(0.239, 0.081, 0.132, 0.308, -0.048, 'y'),
    round(0.207, 0.026, 0.132, 0.352, -0.048, 'y'),
    round(0.133, 0.026, 0.132, 0.374, -0.048, 'y'),
    round(0.119, 0.031, 0.043, 0.282, 0.187, 'y'),
  ];
  const optics = [
    box(0.113, 0.041, 0.028, 0.132, 0.317, 0.062),
    box(0.027, 0.041, 0.09, 0.241, 0.317, -0.048),
  ];
  const fittings = [box(0.221, 0.147, 0.147, 0, 0.208, 0.337), round(0.107, 0.15, 0, 0.23, 0.463)];
  const ports = [round(0.078, 0.106, 0, 0.23, 1.275)];
  for (const side of [-1, 1]) {
    const rack = box(0.082, 0.077, 0.229, side * 0.388, 0.126, 0.019);
    rack.rotation.z = side * 0.49;
    armor.push(rack);
    for (const z of [-0.055, 0.019, 0.093]) {
      const tube = round(0.065, 0.141, side * 0.407, 0.186, z, 'y');
      const cap = round(0.046, 0.013, side * 0.449, 0.242, z, 'y');
      tube.rotation.z = cap.rotation.z = -side * 0.64;
      fittings.push(tube);
      ports.push(cap);
    }
  }
  for (const z of [1.255, 1.296]) fittings.push(box(0.082, 0.023, 0.02, 0, 0.23, z));
  assemble('turret', olive, armor, swivel);
  assemble('optics', glass, optics, swivel);
  assemble('mantlet', steel, fittings, swivel);
  assemble('muzzle-brake', dark, ports, swivel);
  // A single capped roof canister follows the gun but has no additional gameplay anchor.
  assemble(
    'launcher',
    olive,
    [
      box(0.12, 0.098, 0.126, -0.122, 0.317, 0.091),
      round(0.128, 0.339, -0.122, 0.409, 0.116),
      round(0.15, 0.047, -0.122, 0.409, -0.034),
      round(0.15, 0.047, -0.122, 0.409, 0.264),
      round(0.098, 0.019, -0.122, 0.409, 0.288),
    ],
    swivel,
  );
  const reach = 1.33;
  const start = 0.38;
  assemble('autocannon-barrel', steel, [round(0.047, reach - start, 0, 0.23, (start + reach) / 2)], swivel);
  const anchor = new TransformNode(`${prefix}-autocannon-muzzle`, scene);
  anchor.parent = swivel;
  anchor.position.set(0, 0.23, reach);
  return anchor;
}
