import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframe, airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';
import { trackedAssembly, type Assembly } from './tracked-parts.js';

// Match the UV attribute on Babylon primitives before merging solid-painted panels.
function loft(...args: Parameters<typeof airframe>): Mesh {
  const mesh = airframe(...args);
  mesh.setVerticesData(VertexBuffer.UVKind, new Float32Array(mesh.getTotalVertices() * 2));
  return mesh;
}

const axles = [-0.9, -0.08, 0.74] as const;
const sides = [-1, 1] as const;

export function buildOsa(context: BuildContext): readonly TransformNode[] {
  const assemble = trackedAssembly(context);
  addHull(context, assemble);
  addWheels(context, assemble);
  context.swivel.position.set(0, 1.12, -0.45);
  addRadars(context, assemble);
  return [addLaunchers(context, assemble)];
}

function addHull({ scene, materials }: BuildContext, assemble: Assembly): void {
  const {
    olive,
    dark,
    glass = dark,
    lamp = materials.sand,
    amber = materials.sand,
    steel = dark,
  } = materials;
  const { box, round } = airframeDetails(scene);
  const hull = [
    loft(
      'keel',
      scene,
      [
        [-1.486, 0.404, 0.436, 0.685],
        [-1.282, 0.412, 0.161, 0.68],
        [1.157, 0.412, 0.161, 0.632],
        [1.49, 0.546, 0.414, 0.542],
      ],
      0.24,
    ),
    loft(
      'body',
      scene,
      [
        [-1.494, 0.594, 0.49, 0.93],
        [-1.412, 0.64, 0.61, 0.999],
        [0.76, 0.64, 0.61, 0.999],
        [0.808, 0.623, 0.61, 0.963],
      ],
      0.135,
    ),
    loft(
      'cab',
      scene,
      [
        [0.68, 0.599, 0.608, 0.991],
        [0.769, 0.61, 0.614, 1.01],
        [1.107, 0.606, 0.583, 1.01],
        [1.32, 0.592, 0.453, 0.692],
        [1.479, 0.562, 0.421, 0.536],
      ],
      0.11,
    ),
    box(1.174, 0.099, 0.127, 0, 0.475, 1.456),
    round(0.819, 0.071, 0, 1.033, -0.45, 'y'),
  ];
  const nose = box(0.676, 0.034, 0.382, 0, 0.291, 1.328);
  nose.rotation.x = -0.65;
  assemble('sloped-nose', olive, [nose]);
  const panes: Mesh[] = [],
    panels: Mesh[] = [],
    hardware: Mesh[] = [],
    lamps: Mesh[] = [],
    markers: Mesh[] = [];
  const trim: Mesh[] = [];
  for (const x of [-0.24, -0.08, 0.08, 0.24]) {
    const rib = box(0.027, 0.018, 0.299, x, 0.273, 1.337);
    rib.rotation.x = nose.rotation.x;
    panels.push(rib);
  }
  const rake = Math.atan2(0.318, 0.213);
  const hatch = box(0.246, 0.043, 0.178, 0, 1.029, 0.911);
  panels.push(hatch, box(0.298, 0.021, 0.218, 0, 1.017, 0.911));
  for (const side of sides) {
    // Chamfered wheel arches follow the same three stations as the axles.
    const arch = loft(
      'arch',
      scene,
      [
        [-1.477, 0.101, 0.512, 0.65],
        ...axles.flatMap((z): [number, number, number, number][] => [
          [z - 0.361, 0.119, 0.387, 0.668],
          [z - 0.196, 0.119, 0.614, 0.668],
          [z + 0.196, 0.119, 0.614, 0.668],
          [z + 0.361, 0.119, 0.387, 0.668],
        ]),
        [1.335, 0.107, 0.421, 0.598],
        [1.471, 0.067, 0.447, 0.526],
      ],
      0.09,
    );
    arch.position.x = side * 0.543;
    hull.push(arch);
    // Keep an olive border around the four raked windshields.
    for (const dx of [0.134, 0.404]) {
      const frame = box(0.261, 0.024, 0.306, side * dx, 0.853, 1.222);
      const pane = box(0.236, 0.019, 0.277, side * dx, 0.861, 1.235);
      frame.rotation.x = pane.rotation.x = rake;
      hardware.push(frame);
      panes.push(pane);
    }
    const doorX = side * 0.611;
    panels.push(box(0.032, 0.372, 0.287, doorX, 0.787, 0.932), box(0.052, 0.022, 0.074, doorX, 0.714, 0.851));
    hardware.push(box(0.038, 0.212, 0.242, side * 0.618, 0.858, 0.932));
    panes.push(box(0.031, 0.183, 0.212, side * 0.628, 0.858, 0.932));
    // The slanted quarter light follows the windscreen rake.
    const quarter = loft(
      'quarter-light',
      scene,
      [
        [1.102, 0.013, 0.75, 0.959],
        [1.121, 0.013, 0.75, 0.959],
        [1.247, 0.013, 0.75, 0.77],
      ],
      0.075,
    );
    quarter.position.x = side * 0.604;
    panes.push(quarter);
    // Guard rails and paired lamps on the bow.
    const x = side * 0.473;
    panels.push(box(0.208, 0.036, 0.193, x, 0.541, 1.411));
    for (const z of [1.361, 1.478]) {
      panels.push(box(0.191, 0.026, 0.029, x, 0.761, z));
      for (const dx of [-0.083, 0.083]) panels.push(box(0.025, 0.215, 0.029, x + dx, 0.649, z));
    }
    hardware.push(round(0.123, 0.14, x, 0.682, 1.404), round(0.075, 0.122, x, 0.586, 1.416));
    lamps.push(round(0.095, 0.015, x, 0.682, 1.48));
    markers.push(round(0.057, 0.024, x, 0.586, 1.481));
    const tow = CreateTorus('tow', { diameter: 0.105, thickness: 0.024, tessellation: 12 }, scene);
    tow.rotation.x = Math.PI / 2;
    tow.position.set(side * 0.274, 0.418, 1.536);
    trim.push(tow, round(0.038, 0.143, side * 0.274, 0.471, 1.534, 'x'));
    panels.push(box(0.057, 0.049, 0.078, side * 0.274, 0.473, 1.526));
    for (const z of [0.981, -1.237]) {
      panels.push(box(0.137, 0.019, 0.028, side * 0.406, 1.048, z));
      for (const dx of [-0.057, 0.057]) panels.push(box(0.022, 0.056, 0.028, side * 0.406 + dx, 1.022, z));
    }
    // Low access hatches leave room for the launcher as it sweeps across the deck.
    panels.push(
      box(0.429, 0.025, 0.293, side * 0.286, 1.007, 0.453),
      box(0.109, 0.022, 0.044, side * 0.286, 1.028, 0.373),
      box(0.068, 0.031, 0.289, side * 0.531, 1.004, 0.461),
    );
    for (const z of [0.51, 0.061, -0.425]) {
      panels.push(box(0.037, 0.228, 0.394, side * 0.644, 0.814, z));
      for (const dz of [-0.151, 0.151]) {
        for (const y of [0.732, 0.899]) panels.push(box(0.037, 0.049, 0.033, side * 0.664, y, z + dz));
      }
    }
    hardware.push(box(0.035, 0.242, 0.577, side * 0.637, 0.811, -1.02));
    for (let i = 0; i < 6; i++) panels.push(box(0.041, 0.019, 0.59, side * 0.65, 0.696 + i * 0.046, -1.02));
    panels.push(
      box(0.334, 0.033, 0.21, side * 0.265, 1.011, -1.187),
      box(0.485, 0.224, 0.037, side * 0.279, 0.774, -1.49),
    );
    hardware.push(
      round(0.214, 0.044, side * 0.257, 0.506, -1.497),
      box(0.114, 0.041, 0.028, side * 0.27, 0.799, -1.518),
    );
    panels.push(round(0.174, 0.023, side * 0.257, 0.506, -1.521));
    markers.push(box(0.08, 0.056, 0.032, side * 0.503, 0.622, -1.505));
  }
  assemble('boat-hull', olive, hull);
  assemble('panels', olive, panels);
  assemble('windscreen', glass, panes);
  assemble('grilles', dark, hardware);
  assemble('towing-eyes', steel, trim);
  assemble('headlights', lamp, lamps);
  assemble('markers', amber, markers);
}

function addWheels({ scene, materials }: BuildContext, assemble: Assembly): void {
  const { box, round } = airframeDetails(scene);
  const hubs: Mesh[] = [],
    fittings: Mesh[] = [];
  const radius = 0.28125;
  for (const [index, z] of axles.entries()) {
    fittings.push(round(0.116, 1.02, 0, radius, z, 'x'));
    for (const side of sides) {
      const x = side * 0.536;
      const tire = [round(0.539, 0.22, x, radius, z, 'x')];
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8;
        // Avoid a tiny tilt from sin(pi) on the tread touching the ground.
        const radial = i === 8 ? new Quaternion(1, 0, 0, 0) : Quaternion.RotationAxis(Vector3.Right(), angle);
        for (const edge of sides) {
          const block = box(
            0.116,
            0.03125,
            0.065,
            x + edge * 0.055,
            radius + 0.265625 * Math.cos(angle),
            z + 0.265625 * Math.sin(angle),
          );
          block.rotationQuaternion = radial.multiply(Quaternion.RotationAxis(Vector3.Up(), edge * 0.32));
          tire.push(block);
        }
      }
      assemble(`wheel-${side}-${index + 1}`, materials.dark, tire);
      hubs.push(
        round(0.318, 0.038, side * 0.647, radius, z, 'x'),
        round(0.112, 0.045, side * 0.681, radius, z, 'x'),
      );
      fittings.push(round(0.257, 0.023, side * 0.663, radius, z, 'x'));
      for (let j = 0; j < 8; j++) {
        const angle = (j * Math.PI) / 4;
        hubs.push(
          box(
            0.023,
            0.024,
            0.024,
            side * 0.683,
            radius + 0.101 * Math.cos(angle),
            z + 0.101 * Math.sin(angle),
          ),
        );
      }
    }
  }
  assemble('hubs', materials.olive, hubs);
  assemble('axles', materials.steel ?? materials.dark, fittings);
}

function addLaunchers({ scene, prefix, swivel, materials }: BuildContext, assemble: Assembly): TransformNode {
  const { round, box } = airframeDetails(scene);
  const { olive, dark, steel = dark } = materials;
  const tip = new TransformNode(`${prefix}-launcher-tip`, scene);
  tip.parent = swivel;
  tip.position.set(-0.43, 0.31, 0.63);
  const pitch = 0.105;
  const straps: Mesh[] = [],
    trim: Mesh[] = [],
    mounts: Mesh[] = [];
  // Place every box and end lid in the same inclined frame, measured back from the muzzle.
  function place(mesh: Mesh, x: number, distance: number): Mesh {
    mesh.rotation.x = -pitch;
    mesh.position.set(
      x,
      tip.position.y - distance * Math.sin(pitch),
      tip.position.z - distance * Math.cos(pitch),
    );
    return mesh;
  }
  function casing(width: number, height: number, depth: number): Mesh {
    return loft(
      'case',
      scene,
      [
        [-depth / 2, width / 2, -height / 2, height / 2],
        [depth / 2, width / 2, -height / 2, height / 2],
      ],
      0.24,
    );
  }
  for (const side of sides) {
    const center = side * Math.abs(tip.position.x);
    const bank: Mesh[] = [];
    mounts.push(
      box(0.309, 0.105, 0.599, center, 0.072, 0.005),
      round(0.182, 0.375, center, 0.136, 0.029, 'x'),
    );
    for (const offset of [-0.138, 0, 0.138]) {
      const x = center + offset;
      bank.push(place(casing(0.13, 0.147, 1.049), x, 0.5585));
      trim.push(place(casing(0.134, 0.15, 0.025), x, 0.031), place(casing(0.121, 0.136, 0.014), x, 1.084));
      const lid = [casing(0.123, 0.139, 0.021)];
      // The centre rivet is the visual launch point, including after a turn.
      lid.push(round(0.015, 0.006, 0, 0, 0.011));
      for (const dx of sides)
        for (const dy of sides) lid.push(round(0.013, 0.005, dx * 0.044, dy * 0.052, 0.011));
      const cap = place(Mesh.MergeMeshes(lid, true)!, x, 0.014);
      assemble(`canister-cap-${side}-${offset}`, olive, [cap], swivel);
    }
    for (const distance of [0.277, 0.841]) {
      straps.push(place(casing(0.425, 0.166, 0.046), center, distance));
    }
    assemble(`canister-bank-${side}`, olive, bank, swivel);
  }
  assemble('canister-launcher', olive, mounts, swivel);
  assemble('clamps', steel, straps, swivel);
  assemble('seals', dark, trim, swivel);
  return tip;
}

function addRadars({ scene, swivel, materials }: BuildContext, assemble: Assembly): void {
  const { olive, dark, steel = dark } = materials;
  const { round, box } = airframeDetails(scene);
  const mast = [
    round(0.938, 0.083, 0, -0.01, 0, 'y'),
    box(1.034, 0.079, 0.434, 0, 0.027, 0),
    loft('housing', scene, [
      [-0.342, 0.147, 0.039, 0.381],
      [-0.228, 0.176, 0.039, 0.518],
      [0.17, 0.176, 0.039, 0.518],
      [0.355, 0.139, 0.039, 0.337],
    ]),
    box(0.167, 0.17, 0.169, 0, 0.575, -0.067),
    round(0.106, 0.264, 0, 0.572, -0.067, 'x'),
  ];
  const fittings = [round(0.71, 0.056, 0, 0.034, 0, 'y')];
  for (const side of sides) {
    mast.push(
      box(0.034, 0.17, 0.125, side * 0.098, 0.577, -0.067),
      box(0.397, 0.061, 0.152, side * 0.28, 0.045, 0.269),
      box(0.071, 0.153, 0.102, side * 0.211, 0.108, 0.315),
    );
    fittings.push(round(0.06, 0.021, side * 0.132, 0.572, -0.067, 'x'));
  }
  const tracking: Mesh[] = [];
  for (const side of [-1, 0, 1]) {
    const x = side * 0.215,
      y = side === 0 ? 0.333 : 0.182,
      z = side === 0 ? 0.424 : 0.393;
    const diameter = side === 0 ? 0.369 : 0.124;
    const rim = CreateTorus(
      'rim',
      { diameter, thickness: side === 0 ? 0.023 : 0.014, tessellation: side === 0 ? 24 : 12 },
      scene,
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(x, y, z);
    tracking.push(rim, round(diameter, 0.094, x, y, z - 0.049));
    fittings.push(round(diameter * 0.897, 0.012, x, y, z - 0.004));
  }
  tracking.push(round(0.059, 0.083, 0, 0.333, 0.455));
  assemble('tracking-radar-dish', olive, tracking, swivel);
  assemble('radar-mast', olive, mast, swivel);
  const radar = searchReflector(scene);
  fittings.push(radar.inset);
  assemble('search-radar', olive, radar.frame, swivel);
  assemble('radar-trim', steel, fittings, swivel);
}

// A rounded rectangular reflector. Bend the rim, inset and horizontal ribs about
// the same vertical axis so both tips have identical depth and elevation.
function searchReflector(scene: Scene): { frame: Mesh[]; inset: Mesh } {
  function strip(width: number, height: number, depth: number, y: number, offset: number): Mesh {
    const r = Math.min(0.104, height / 2);
    const profile: [number, number, number, number][] = [];
    for (const i of [-4, -3, -2, -1, 0, 1, 2, 3, 4]) {
      profile.push([(i * (width / 2 - r)) / 4, depth / 2, y - height / 2, y + height / 2]);
    }
    for (const angle of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) {
      const end = width / 2 - r + r * Math.sin(angle);
      const h = height / 2 - r * (1 - Math.cos(angle));
      if (h < 0.001) break;
      profile.push([end, depth / 2, y - h, y + h]);
      profile.unshift([-end, depth / 2, y - h, y + h]);
    }
    const mesh = loft('strip', scene, profile, 0.08);
    const data = VertexData.ExtractFromMesh(mesh);
    const positions = data.positions!;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i + 2]!;
      positions[i] = positions[i]! - offset - 0.31 * x * x;
    }
    VertexData.ComputeNormals(positions, data.indices!, data.normals!);
    data.applyToMesh(mesh);
    mesh.rotationQuaternion = Quaternion.RotationAxis(Vector3.Right(), -0.177).multiply(
      Quaternion.RotationAxis(Vector3.Up(), Math.PI / 2),
    );
    mesh.position.set(0, 0.841, -0.068);
    return mesh;
  }
  const frame = [strip(1.089, 0.421, 0.086, 0, 0)];
  const inset = strip(1.031, 0.362, 0.017, 0, 0.043);
  for (let i = -6; i <= 6; i++) {
    const width = 0.99 - Math.max(0, Math.abs(i) - 3) ** 2 * 0.012;
    frame.push(strip(width, 0.012, 0.014, i * 0.026, 0.053));
  }
  return { frame, inset };
}
