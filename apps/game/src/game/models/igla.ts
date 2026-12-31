import type { Material } from '@babylonjs/core/Materials/material.js';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails } from './airframe';
import type { ShoulderFiredSoldierMaterials } from './shoulder-fired-soldier';

type Point = [x: number, y: number, z: number];
type Ring = [height: number, halfWidth: number, halfDepth: number, x?: number, z?: number];

// Offset elliptical sections follow the fabric around the knees, waist and shoulders.
function sculpt(scene: Scene, rings: Ring[], sides = 12): Mesh {
  const positions: number[] = [],
    indices: number[] = [],
    uvs: number[] = [];
  for (const [row, [y, rx, rz, x = 0, z = 0]] of rings.entries()) {
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides;
      positions.push(x + rx * Math.sin(a), y, z + rz * Math.cos(a));
      uvs.push(i / sides, row / (rings.length - 1));
      if (!row) continue;
      const start = (row - 1) * sides + i;
      const next = (row - 1) * sides + ((i + 1) % sides);
      indices.push(start, start + sides, next, next, start + sides, next + sides);
    }
  }
  const last = (rings.length - 1) * sides;
  for (let i = 1; i < sides - 1; i++) indices.push(0, i, i + 1, last, last + i + 1, last + i);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.uvs = uvs;
  data.normals = [];
  VertexData.ComputeNormals(positions, indices, data.normals);
  const mesh = new Mesh('sculpt', scene);
  data.applyToMesh(mesh);
  return mesh;
}

function figureParts(scene: Scene) {
  function oval(width: number, height: number, depth: number, x: number, y: number, z: number): Mesh {
    const mesh = CreateSphere(
      'oval',
      { diameterX: width, diameterY: height, diameterZ: depth, segments: 5 },
      scene,
    );
    mesh.position.set(x, y, z);
    return mesh;
  }
  function link(from: Point, to: Point, start: number, end = start): Mesh {
    const axis = new Vector3(...to).subtract(new Vector3(...from));
    const length = axis.length();
    const mesh = sculpt(
      scene,
      [
        [0, start * 0.78, start * 0.78],
        [length * 0.1, start, start],
        [length * 0.89, end, end],
        [length, end * 0.83, end * 0.83],
      ],
      10,
    );
    mesh.position.set(...from);
    mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(
      Vector3.Up(),
      axis.normalize(),
      new Quaternion(),
    );
    return mesh;
  }
  return { ...airframeDetails(scene), oval, link };
}

type Group = (label: string, material: Material, pieces: Mesh[], suffix?: string) => void;

export function buildIgla(
  scene: Scene,
  materials: ShoulderFiredSoldierMaterials,
  id: string,
  part: (mesh: Mesh) => Mesh,
): Vector3 {
  const group: Group = (label, material, pieces, suffix = '') => {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble Igla ${label}`);
    mesh.name = `missile-soldier-${label}-${id}${suffix}`;
    part(mesh).material = material;
  };
  addUniform(scene, materials, group);
  addHead(scene, materials, group);
  addArms(scene, materials, group);
  return addLauncher(scene, materials, group);
}

function addUniform(
  scene: Scene,
  { olive, dark, webbing = dark, steel = dark }: ShoulderFiredSoldierMaterials,
  group: Group,
): void {
  const { box, link } = figureParts(scene);
  const body = [
    sculpt(
      scene,
      [
        [0.554, 0.15, 0.104],
        [0.567, 0.166, 0.113],
        [0.596, 0.164, 0.109],
        [0.647, 0.15, 0.102],
        [0.703, 0.149, 0.103],
        [0.765, 0.159, 0.112],
        [0.87, 0.185, 0.127],
        [0.945, 0.193, 0.112],
        [0.995, 0.163, 0.098],
        [1.022, 0.08, 0.08],
      ],
      16,
    ),
  ];
  const straps = [
    sculpt(
      scene,
      [
        [0.627, 0.155, 0.109],
        [0.635, 0.16, 0.114],
        [0.687, 0.16, 0.114],
        [0.693, 0.153, 0.106],
      ],
      16,
    ),
  ];
  const hardware: Mesh[] = [];
  // The chest turns farther than the hips so the forward hand can reach across the body.
  const turn = 0.54;
  const stance = 0.16;
  const trousers: Mesh[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.205;
    const leg = sculpt(scene, [
      [0.17, 0.056, 0.055, x],
      [0.192, 0.067, 0.067, x],
      [0.204, 0.061, 0.061, x],
      [0.223, 0.078, 0.073, x],
      [0.242, 0.077, 0.068, x],
      [0.264, 0.065, 0.063, x, 0.01],
      [0.315, 0.077, 0.074, side * 0.19, 0.01],
      [0.347, 0.071, 0.071, side * 0.181, 0.025],
      [0.381, 0.078, 0.083, side * 0.171, 0.029],
      [0.412, 0.077, 0.08, side * 0.16, 0.018],
      [0.504, 0.093, 0.092, side * 0.118],
      [0.576, 0.09, 0.095, side * 0.084],
      [0.619, 0.077, 0.08, side * 0.08],
    ]);
    const pocket = box(0.045, 0.109, 0.106, side * 0.217, 0.493, 0.003);
    const flap = box(0.053, 0.038, 0.113, side * 0.207, 0.532, 0.003);
    pocket.rotation.z = flap.rotation.z = side * 0.386;
    trousers.push(leg, pocket, flap);
    const boot = sculpt(
      scene,
      [
        [0.012, 0.071, 0.114, 0, 0.033],
        [0.037, 0.071, 0.114, 0, 0.033],
        [0.044, 0.067, 0.11, 0, 0.033],
        [0.077, 0.066, 0.104, 0, 0.033],
        [0.094, 0.059, 0.089, 0, 0.022],
        [0.112, 0.054, 0.062],
        [0.148, 0.052, 0.059],
        [0.185, 0.057, 0.063],
        [0.194, 0.056, 0.059],
      ],
      16,
    );
    const footwear = [boot];
    for (let j = 0; j < 7; j++) {
      footwear.push(box(j === 0 || j === 6 ? 0.079 : 0.118, 0.023, 0.023, 0, 0.0115, -0.057 + j * 0.03));
    }
    for (let j = 0; j < 4; j++)
      footwear.push(box(0.067, 0.011, 0.023, 0, 0.108 + j * 0.021, j === 0 ? 0.063 : 0.053));
    const shoe = Mesh.MergeMeshes(footwear, true)!;
    shoe.position.set(x * Math.cos(stance), 0, -x * Math.sin(stance));
    shoe.rotation.y = stance + side * 0.29;
    group('boot', dark, [shoe], `-${side}`);
    // Webbing follows the chest and wraps over both shoulders.
    const sx = side * 0.099;
    straps.push(
      link([sx, 0.681, 0.083], [sx, 0.9, 0.113], 0.022),
      link([sx, 0.896, 0.113], [side * 0.12, 0.998, 0.063], 0.022),
      link([side * 0.12, 0.996, 0.065], [side * 0.12, 0.997, -0.068], 0.022),
      link([side * 0.12, 1, -0.068], [side * 0.068, 0.668, -0.097], 0.022),
    );
    hardware.push(box(0.055, 0.042, 0.026, sx, 0.821, 0.114));
    straps.push(box(0.034, 0.024, 0.016, sx, 0.821, 0.131));
    const collar = box(0.083, 0.041, 0.087, side * 0.064, 0.993, 0.074);
    collar.rotation.z = side * 0.43;
    body.push(collar);
  }
  for (const i of [-2, -1, 0, 1, 2]) {
    const a = i * 0.555;
    function pouch(w: number, h: number, d: number, r: number, y: number): Mesh {
      const piece = box(w, h, d, (0.16 + r) * Math.sin(a), y, (0.109 + r) * Math.cos(a));
      piece.rotation.y = a;
      return piece;
    }
    body.push(pouch(0.087, 0.105, 0.055, 0.017, 0.66), pouch(0.092, 0.04, 0.063, 0.024, 0.695));
    straps.push(pouch(0.027, 0.042, 0.016, 0.051, 0.678));
    hardware.push(pouch(0.015, 0.016, 0.01, 0.062, 0.67));
  }
  const legs = Mesh.MergeMeshes(trousers, true)!;
  legs.rotation.y = stance - turn;
  body.push(legs);
  for (const [name, material, pieces] of [
    ['torso', olive, body],
    ['webbing', webbing, straps],
    ['buckles', steel, hardware],
  ] as const) {
    const mesh = Mesh.MergeMeshes(pieces, true)!;
    mesh.rotation.y = turn;
    group(name, material, [mesh]);
  }
}

function addHead(
  scene: Scene,
  { olive, sand, dark, skin = sand, webbing = dark }: ShoulderFiredSoldierMaterials,
  group: Group,
): void {
  const { oval, link } = figureParts(scene);
  const face = [
    sculpt(
      scene,
      [
        [1.01, 0.058, 0.06],
        [1.065, 0.063, 0.062],
        [1.075, 0.068, 0.075, 0, 0.026],
        [1.1, 0.084, 0.093, 0, 0.014],
        [1.142, 0.092, 0.097, 0, 0.011],
        [1.167, 0.091, 0.099, 0, 0.009],
        [1.207, 0.083, 0.086],
      ],
      16,
    ),
    sculpt(
      scene,
      [
        [1.109, 0.016, 0.016, 0, 0.108],
        [1.117, 0.02, 0.02, 0, 0.113],
        [1.147, 0.009, 0.011, 0, 0.102],
      ],
      8,
    ),
  ];
  const features = [oval(0.053, 0.005, 0.009, 0, 1.093, 0.107)];
  const strap = [oval(0.102, 0.022, 0.053, 0, 1.061, 0.069)];
  for (const side of [-1, 1]) {
    face.push(oval(0.034, 0.059, 0.039, side * 0.087, 1.127, 0.002));
    features.push(oval(0.016, 0.012, 0.013, side * 0.036, 1.138, 0.1));
    const brow = oval(0.045, 0.009, 0.014, side * 0.037, 1.153, 0.101);
    brow.rotation.z = side * 0.15;
    features.push(brow);
    strap.push(
      link([side * 0.092, 1.164, 0.036], [side * 0.08, 1.093, 0.04], 0.009),
      link([side * 0.08, 1.093, 0.04], [side * 0.036, 1.059, 0.077], 0.01),
    );
  }
  group('head', skin, face);
  group('expression', dark, features);
  group('chinstrap', webbing, strap);
  const helmet = sculpt(
    scene,
    [
      [0, 0.122, 0.132],
      [0.003, 0.131, 0.142],
      [0.013, 0.131, 0.142],
      [0.021, 0.124, 0.135],
      [0.055, 0.115, 0.124],
      [0.092, 0.094, 0.1],
      [0.118, 0.065, 0.074],
      [0.132, 0.032, 0.035],
      [0.135, 0.008, 0.009],
    ],
    20,
  );

  helmet.rotation.x = -0.14;
  helmet.position.set(0, 1.15, -0.003);
  group('helmet', olive, [helmet]);
}

function addArms(
  scene: Scene,
  { olive, dark, webbing = dark }: ShoulderFiredSoldierMaterials,
  group: Group,
): void {
  const { oval, link } = figureParts(scene);
  const sleeves: Mesh[] = [],
    gloves: Mesh[] = [],
    cuffs: Mesh[] = [];
  const poses: { shoulder: Point; elbow: Point; wrist: Point }[] = [
    { shoulder: [0.165, 0.984, -0.085], elbow: [0.294, 0.763, 0.116], wrist: [0.211, 0.907, 0.244] },
    { shoulder: [-0.155, 0.95, 0.092], elbow: [-0.123, 0.765, 0.286], wrist: [0.092, 0.924, 0.424] },
  ];
  for (const { shoulder, elbow, wrist } of poses) {
    const cuff = Vector3.Lerp(new Vector3(...elbow), new Vector3(...wrist), 0.86);
    const seam: Point = [cuff.x, cuff.y, cuff.z];
    sleeves.push(
      oval(0.163, 0.161, 0.158, ...shoulder),
      link(shoulder, elbow, 0.081, 0.067),
      oval(0.14, 0.141, 0.14, ...elbow),
      link(elbow, seam, 0.07, 0.057),
    );
    cuffs.push(link(seam, wrist, 0.058, 0.05));
  }
  gloves.push(oval(0.104, 0.104, 0.1, 0.187, 0.944, 0.257), oval(0.137, 0.069, 0.101, 0.161, 0.944, 0.42));
  for (let i = 0; i < 4; i++) {
    gloves.push(
      oval(0.071, 0.021, 0.036, 0.171, 0.915 + i * 0.02, 0.292),
      oval(0.033, 0.06, 0.02, 0.219, 0.965, 0.388 + i * 0.022),
    );
  }
  gloves.push(
    oval(0.035, 0.036, 0.077, 0.219, 0.971, 0.26),
    link([0.122, 0.95, 0.398], [0.139, 0.995, 0.43], 0.018),
  );
  group('sleeves', olive, sleeves);
  group('cuffs', webbing, cuffs);
  group('gloves', dark, gloves);
}

function addLauncher(
  scene: Scene,
  { olive, dark, steel = dark, glass = dark, tube = dark }: ShoulderFiredSoldierMaterials,
  group: Group,
): Vector3 {
  const { box, round } = airframeDetails(scene);
  const tip = new Vector3(0.18, 1.1, 0.62);
  const { x, y, z } = tip;
  group('launcher', tube, [round(0.091, 1.089, x, y, 0.0225)]);
  const rim = CreateTorus('rim', { diameter: 0.129, thickness: 0.016, tessellation: 16 }, scene);
  rim.position.set(x, y, z - 0.008);
  rim.rotation.x = Math.PI / 2;
  group('igla-front', olive, [rim, round(0.145, 0.036, x, y, z - 0.026), round(0.123, 0.078, x, y, 0.544)]);
  group('igla-sight', dark, [
    box(0.046, 0.036, 0.052, x, 1.157, 0.217),
    box(0.074, 0.057, 0.106, x, 1.194, 0.216),
  ]);
  group('sight-glass', glass, [box(0.052, 0.036, 0.011, x, 1.194, 0.27)]);
  const bands = [round(0.116, 0.032, x, y, -0.519), round(0.11, 0.022, x, y, 0.489)];
  for (const at of [-0.451, -0.238, 0.142, 0.451]) bands.push(round(0.103, 0.026, x, y, at));
  group('collars', steel, bands);
  group('fittings', olive, [
    box(0.062, 0.066, 0.209, x, 1.04, 0.302),
    box(0.061, 0.155, 0.069, x, 0.961, 0.254),
    box(0.052, 0.081, 0.064, x, 1.027, 0.417),
    round(0.078, 0.173, x, 0.999, 0.416),
    round(0.069, 0.025, x, 0.999, 0.51),
    round(0.105, 0.108, x, y, 0.342),
  ]);
  group('end-caps', dark, [round(0.115, 0.006, x, y, z - 0.009), round(0.091, 0.009, x, y, -0.536)]);
  return tip;
}
