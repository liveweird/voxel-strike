import type { Material } from '@babylonjs/core/Materials/material.js';
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails } from './airframe';
import { addInfantryFigure, type FigureGroup } from './infantry-figure';
import { sizeMiniature } from './miniature-scale.js';
import { createModelPartRegistry } from './model-parts';

export type ShoulderFiredSoldierVariant = 'igla' | 'strela';

export interface ShoulderFiredSoldierMaterials {
  readonly olive: Material;
  readonly sand: Material;
  readonly dark: Material;
  readonly skin?: Material;
  readonly webbing?: Material;
  readonly steel?: Material;
  readonly glass?: Material;
  readonly tube?: Material;
}

export interface ShoulderFiredSoldierModel {
  readonly root: TransformNode;
  readonly weaponAnchor: TransformNode;
  readonly armoredParts: readonly Mesh[];
  readonly opaqueShadowMeshes: readonly Mesh[];
}

/** Creates an undeployed, presentation-only miniature facing local +Z. */
export function createShoulderFiredSoldier(
  scene: Scene,
  materials: ShoulderFiredSoldierMaterials,
  id: string,
  variant: ShoulderFiredSoldierVariant,
): ShoulderFiredSoldierModel {
  const root = new TransformNode(`missile-soldier-${id}`, scene);
  const registry = createModelPartRegistry(root);
  const armoredParts: Mesh[] = [];
  const group: FigureGroup = (label, material, pieces, suffix = '') => {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble ${variant} ${label}`);
    mesh.name = `missile-soldier-${label}-${id}${suffix}`;
    armoredParts.push(mesh);
    registry.register(mesh).material = material;
  };
  addInfantryFigure(scene, materials, group, variant);
  const tip =
    variant === 'igla'
      ? addIglaLauncher(scene, materials, group)
      : addStrelaLauncher(scene, materials, group);
  const weaponAnchor = new TransformNode(`missile-soldier-weapon-anchor-${id}`, scene);
  weaponAnchor.parent = root;
  weaponAnchor.position.set(tip.x, tip.y, tip.z);
  sizeMiniature(root, variant);
  return { root, weaponAnchor, armoredParts, opaqueShadowMeshes: registry.opaqueShadowMeshes };
}

function addIglaLauncher(
  scene: Scene,
  { olive, dark, steel = dark, glass = dark, tube = dark }: ShoulderFiredSoldierMaterials,
  group: FigureGroup,
): Vector3 {
  const { box, round } = airframeDetails(scene);
  const tip = new Vector3(0.18, 1.1, 0.62);
  const { x, y, z } = tip;
  group('launcher', tube, [round(0.091, 1.089, x, y, 0.0225)]);
  const rim = CreateTorus('rim', { diameter: 0.129, thickness: 0.016, tessellation: 12 }, scene);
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

function addStrelaLauncher(
  scene: Scene,
  { sand, dark, webbing = dark, steel = dark, tube = sand }: ShoulderFiredSoldierMaterials,
  group: FigureGroup,
): Vector3 {
  const { box, round } = airframeDetails(scene);
  const tip = new Vector3(0.18, 1.1, 0.51);
  const { x, y, z } = tip;
  // The downloaded profile spans about 70% of the figure's height, including the bell.
  group('launcher', tube, [round(0.105, 0.762, x, y, 0.102)]);
  const rim = CreateTorus('rim', { diameter: 0.105, thickness: 0.014, tessellation: 12 }, scene);
  rim.rotation.x = Math.PI / 2;
  rim.position.set(x, y, z - 0.007);
  group('strela-front', steel, [rim, round(0.117, 0.034, x, y, z - 0.024)]);
  const bell = CreateCylinder(
    'bell',
    { diameterBottom: 0.161, diameterTop: 0.102, height: 0.113, tessellation: 16 },
    scene,
  );
  bell.rotation.x = Math.PI / 2;
  bell.position.set(x, y, -0.332);
  group('strela-rear', steel, [bell]);
  group('end-caps', dark, [round(0.092, 0.005, x, y, z - 0.007), round(0.174, 0.018, x, y, -0.385)]);
  group('collars', webbing, [round(0.114, 0.024, x, y, -0.276), round(0.112, 0.022, x, y, 0.322)]);
  group('strela-grip', webbing, [
    box(0.073, 0.048, 0.169, x, 1.037, 0.191),
    box(0.058, 0.148, 0.066, x, 0.953, 0.197),
    box(0.077, 0.056, 0.132, x, 1.019, 0.387),
    box(0.064, 0.026, 0.111, x, 0.982, 0.387),
  ]);
  group('strela-pins', steel, [
    round(0.019, 0.082, x, 1.035, 0.127, 'x'),
    round(0.019, 0.082, x, 1.035, 0.254, 'x'),
  ]);
  const sights: Mesh[] = [];
  for (const [at, height] of [
    [0.088, 0.037],
    [0.382, 0.055],
  ] as const) {
    sights.push(box(0.051, 0.014, 0.04, x, 1.156, at), box(0.033, 0.009, 0.02, x, 1.16 + height, at));
    for (const side of [-1, 1]) {
      sights.push(box(0.009, height, 0.02, x + side * 0.012, 1.16 + height / 2, at));
    }
  }
  group('strela-sights', webbing, sights);
  return tip;
}
