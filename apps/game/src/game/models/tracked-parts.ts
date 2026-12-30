import type { Material } from '@babylonjs/core/Materials/material.js';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import type { Scene } from '@babylonjs/core/scene.js';

import { airframeDetails } from './airframe.js';
import type { BuildContext } from './ground-equipment.js';

export type Assembly = (name: string, material: Material, pieces: Mesh[], parent?: TransformNode) => void;

export function trackedAssembly({ prefix, part }: BuildContext): Assembly {
  // Merge fittings in hull or turret space before attaching them to the rig.
  return (name, material, pieces, parent) => {
    const mesh = pieces.length === 1 ? pieces[0] : Mesh.MergeMeshes(pieces, true);
    if (!mesh) throw new Error(`Could not assemble ${prefix} ${name}`);
    mesh.name = `${prefix}-${name}`;
    part(mesh, material, parent);
  };
}

export function trackBelt(
  scene: Scene,
  x: number,
  width: number,
  climb: readonly (readonly [z: number, y: number])[],
): Mesh[] {
  const { box } = airframeDetails(scene);
  const belt = [...climb, ...climb.map(([z, y]) => [-z, y] as const).reverse()];
  // An exact binary fraction keeps the merged tread vertices at Y = 0 in Float32.
  const linkThickness = 3 / 128;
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
    track.push(segment(0.5, 0.031, width - 0.02, 0.038, length + 0.014));
    const count = Math.max(1, Math.round(length / 0.083));
    for (let j = 0; j < count; j++) {
      track.push(
        segment((j + 0.5) / count, linkThickness / 2, width, linkThickness, (length / count) * 0.76),
      );
    }
  }

  return track;
}

export function addForwardBarrel(
  context: BuildContext,
  label: string,
  x: number,
  y: number,
  centerZ: number,
  length: number,
  diameter: number,
): TransformNode {
  const barrel = context.part(
    CreateCylinder(
      `${context.prefix}-${label}-barrel`,
      { height: length, diameter, tessellation: 8 },
      context.scene,
    ),
    context.materials.dark,
    context.swivel,
  );
  barrel.position.set(x, y, centerZ);
  barrel.rotation.x = Math.PI / 2;
  const anchor = new TransformNode(`${context.prefix}-${label}-muzzle`, context.scene);
  anchor.parent = context.swivel;
  anchor.position.set(x, y, centerZ + length / 2);
  return anchor;
}
